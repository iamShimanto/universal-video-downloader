//! This uses the library beneath Tauri's notification plugin, because the
//! plugin itself can't react to clicks.

use std::{io::Cursor, path::Path};

use notify_rust::Notification;
use tauri::AppHandle;

use super::{Notice, follow_click};

/// Desktops don't tell apps whether the user silenced them.
pub fn allowed(_app: &AppHandle) -> bool {
    true
}

pub fn show(app: &AppHandle, notice: &Notice, picture: Option<&Path>) {
    let mut notification = Notification::new();
    notification
        .appname("Universal Video Downloader")
        .icon("universal-video-downloader")
        .summary(&notice.title)
        .body(&escape(&notice.body))
        // What a click on the notification itself does.
        .action("default", "Open");
    if let Some(picture) = picture {
        notification.image_path(&picture.display().to_string());
    }
    let (app, on_click) = (app.clone(), notice.on_click.clone());
    // Waits until the notification is clicked or gone.
    std::thread::spawn(move || {
        // The same news is already in the app as an in-app message.
        if let Ok(shown) = notification.show() {
            shown.wait_for_action(|action| {
                if action == "default" {
                    follow_click(&app, &on_click);
                }
            });
        }
    });
}

/// Desktops read the text as simple HTML.
fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// `sound` is a whole WAV file.
pub fn play(sound: &'static [u8]) {
    std::thread::spawn(move || {
        // Without a sound device there is nothing to play on.
        let Ok(mut device) = rodio::DeviceSinkBuilder::open_default_sink() else {
            return;
        };
        device.log_on_drop(false);
        if let Ok(player) = rodio::play(device.mixer(), Cursor::new(sound)) {
            player.sleep_until_end();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn titles_are_not_read_as_html() {
        assert_eq!(escape("<b>A & B</b>"), "&lt;b&gt;A &amp; B&lt;/b&gt;");
    }
}
