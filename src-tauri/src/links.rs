//! Receives links from the browser extension and from the command line.

use std::{
    io,
    path::Path,
    sync::{Arc, Mutex, PoisonError},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager, Url};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader};

use crate::{
    analyzer::Quality,
    bridge::Bridge,
    downloader::{Downloader, NewDownload, now_ms},
    protocol,
};

const READ_TIMEOUT: Duration = Duration::from_secs(5);
const RETRY_DELAY: Duration = Duration::from_secs(5);

/// Enough for any page; keeps a runaway sender from filling memory.
const MAX_WAITING: usize = 200;

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Link {
    pub url: String,
    /// Download right away in this quality. Without it, the app shows the
    /// video and lets the user choose.
    pub quality: Option<Quality>,
    pub title: Option<String>,
    pub thumbnail_url: Option<String>,
    /// The page a bare media file was found on.
    pub referer: Option<String>,
}

impl Link {
    /// Tidies a link that came from outside the app.
    fn checked(self) -> Result<Self, String> {
        let url = web_address(&self.url).ok_or("That isn't a web link.")?;
        Ok(Self {
            url,
            quality: self.quality,
            title: self
                .title
                .map(|title| title.trim().chars().take(300).collect::<String>())
                .filter(|title| !title.is_empty()),
            thumbnail_url: self
                .thumbnail_url
                .filter(|picture| picture.starts_with("https://")),
            referer: self.referer.as_deref().and_then(web_address),
        })
    }

    /// A command line is either a plain address, or JSON from the browser helper.
    pub fn from_args(args: &[String]) -> Option<Self> {
        args.iter().skip(1).find_map(|arg| {
            let link = if arg.starts_with('{') {
                serde_json::from_str(arg).ok()?
            } else {
                Self {
                    url: arg.clone(),
                    ..Self::default()
                }
            };
            link.checked().ok()
        })
    }

    fn as_download(&self, quality: Quality) -> NewDownload {
        NewDownload {
            url: self.url.clone(),
            playlist_item: None,
            title: self.title.clone(),
            site: None,
            thumbnail_url: self.thumbnail_url.clone(),
            quality,
            size_bytes: None,
            referer: self.referer.clone(),
        }
    }
}

/// Parsing also escapes line breaks and quotes, so the result is safe to use
/// as a request header.
fn web_address(text: &str) -> Option<String> {
    let url = Url::parse(text).ok()?;
    (matches!(url.scheme(), "http" | "https") && url.has_host()).then(|| url.into())
}

/// The last time an extension got in touch.
#[derive(Clone, Serialize)]
pub struct Contact {
    browser: String,
    /// Milliseconds since the Unix epoch.
    at: i64,
}

/// Links wait here until the window has loaded and collects them.
#[derive(Default)]
pub struct Links {
    waiting: Mutex<Vec<Link>>,
    contact: Mutex<Option<Contact>>,
}

impl Links {
    pub fn take(&self) -> Vec<Link> {
        std::mem::take(&mut self.waiting.lock().unwrap_or_else(PoisonError::into_inner))
    }

    pub fn contact(&self) -> Option<Contact> {
        self.contact
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

/// Passes a link to the window. Returns whether the user already has the video.
pub fn deliver(app: &AppHandle, link: Link) -> Result<bool, String> {
    let duplicate = match link.quality {
        Some(quality) => app
            .state::<Arc<Downloader>>()
            .find_duplicate(&link.as_download(quality))?
            .is_some(),
        None => false,
    };
    // A download that needs no answer stays out of the way.
    let needs_user = link.quality.is_none() || duplicate;
    {
        let links = app.state::<Links>();
        let mut waiting = links.waiting.lock().unwrap_or_else(PoisonError::into_inner);
        if waiting.len() >= MAX_WAITING {
            return Err("The app is still busy with earlier links.".into());
        }
        waiting.push(link);
    }
    // Before the window has loaded nobody hears this; it looks for links itself.
    let _ = app.emit("browser-links", ());
    if needs_user {
        crate::show_window(app);
    }
    Ok(duplicate)
}

/// Listens for the browser helper for as long as the app runs.
pub async fn listen(app: AppHandle) {
    let address = protocol::address(&app.state::<Bridge>().helper());
    loop {
        // Fails if the address is taken, for example by a copy that is just closing.
        let _ = accept(&app, &address).await;
        tokio::time::sleep(RETRY_DELAY).await;
    }
}

#[cfg(windows)]
async fn accept(app: &AppHandle, address: &Path) -> io::Result<()> {
    use tokio::net::windows::named_pipe::ServerOptions;

    let mut server = ServerOptions::new()
        .first_pipe_instance(true)
        .create(address)?;
    loop {
        server.connect().await?;
        // The next one has to exist first, or a helper could find no pipe at all.
        let next = ServerOptions::new().create(address)?;
        spawn_serve(app, std::mem::replace(&mut server, next));
    }
}

#[cfg(unix)]
async fn accept(app: &AppHandle, address: &Path) -> io::Result<()> {
    if let Some(dir) = address.parent() {
        std::fs::create_dir_all(dir)?;
    }
    // Left over from last time. Only one copy of the app runs, so nobody uses it.
    let _ = std::fs::remove_file(address);
    let listener = tokio::net::UnixListener::bind(address)?;
    loop {
        spawn_serve(app, listener.accept().await?.0);
    }
}

fn spawn_serve(app: &AppHandle, connected: impl AsyncRead + AsyncWrite + Unpin + Send + 'static) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        // A helper that disappears halfway has nobody left to tell.
        let _ = tokio::time::timeout(READ_TIMEOUT, serve(&app, connected)).await;
    });
}

async fn serve(app: &AppHandle, pipe: impl AsyncRead + AsyncWrite + Unpin) -> io::Result<()> {
    let mut pipe = BufReader::new(pipe);
    let mut line = String::new();
    (&mut pipe)
        .take(protocol::MAX_MESSAGE)
        .read_line(&mut line)
        .await?;
    let reply = answer(app, &line).unwrap_or_else(|error| json!({ "ok": false, "error": error }));
    pipe.write_all(format!("{reply}\n").as_bytes()).await?;
    // Closing the pipe drops anything the helper hasn't read yet, so wait for
    // it to hang up first.
    pipe.read_u8().await.map(drop)
}

#[derive(Deserialize)]
struct Request {
    browser: Option<String>,
    link: Option<Link>,
}

fn answer(app: &AppHandle, line: &str) -> Result<Value, String> {
    let request: Request =
        serde_json::from_str(line).map_err(|_| "The app can't read this link.".to_owned())?;
    let contact = Contact {
        browser: request.browser.map_or_else(
            || "a browser".into(),
            |name| name.chars().take(40).collect(),
        ),
        at: now_ms(),
    };
    *app.state::<Links>()
        .contact
        .lock()
        .unwrap_or_else(PoisonError::into_inner) = Some(contact);
    let _ = app.emit("extension-connected", ());

    let Some(link) = request.link else {
        return Ok(json!({ "ok": true }));
    };
    let duplicate = deliver(app, link.checked()?)?;
    Ok(json!({ "ok": true, "duplicate": duplicate }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|&arg| arg.to_owned()).collect()
    }

    #[test]
    fn reads_links_from_the_command_line() {
        let plain = Link::from_args(&args(&["app.exe", "https://youtu.be/a?x=1|2"])).unwrap();
        assert_eq!(plain.url, "https://youtu.be/a?x=1|2");
        assert_eq!(plain.quality, None);

        let json = r#"{"url":"https://a.b/v.mp4","quality":"720","title":" A | B ","referer":"https://a.b/"}"#;
        let full = Link::from_args(&args(&["app.exe", "--flag", json])).unwrap();
        assert_eq!(full.quality, Some(Quality::P720));
        assert_eq!(full.title.as_deref(), Some("A | B"));
        assert_eq!(full.referer.as_deref(), Some("https://a.b/"));

        assert_eq!(Link::from_args(&args(&["https://exe.name/"])), None);
        assert_eq!(Link::from_args(&args(&["app.exe", "--help"])), None);
    }

    #[test]
    fn refuses_links_that_are_not_web_pages() {
        for url in [
            "file:///C:/x",
            "javascript:alert(1)",
            "--exec=calc",
            "https://",
            "",
        ] {
            let link = Link {
                url: url.into(),
                ..Link::default()
            };
            assert!(link.checked().is_err(), "{url}");
        }
    }

    #[test]
    fn a_referer_cannot_add_headers() {
        let link = Link {
            url: "https://a.b/v.mp4".into(),
            referer: Some("https://a.b/\r\nCookie: x".into()),
            thumbnail_url: Some("http://a.b/x.jpg".into()),
            ..Link::default()
        };
        let link = link.checked().unwrap();
        assert!(!link.referer.unwrap().contains(['\r', '\n']));
        assert_eq!(link.thumbnail_url, None);
    }
}
