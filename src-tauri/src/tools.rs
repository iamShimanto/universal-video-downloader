//! Locates and runs the bundled command-line tools.

use std::{
    fs, io,
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};

use process_wrap::tokio::{ChildWrapper, CommandWrap, KillOnDrop};

const VERSION_TIMEOUT: Duration = Duration::from_secs(30);

/// A notification shouldn't wait long for its picture.
const PICTURE_TIMEOUT: Duration = Duration::from_secs(6);

pub struct Tools {
    /// Where the installer put the tools.
    bundled: PathBuf,
    /// yt-dlp updates itself in place, which it can't do inside Program Files,
    /// so the app runs a copy from its own data folder.
    yt_dlp: PathBuf,
}

pub struct Output {
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
}

impl Tools {
    pub fn new(bundled: PathBuf, data_dir: &Path) -> Self {
        let tools = Self {
            bundled,
            yt_dlp: data_dir.join("bin").join(program("yt-dlp")),
        };
        if !tools.yt_dlp.exists() {
            // A missing bundled file is reported when the version check fails.
            let _ = tools.restore_yt_dlp();
        }
        tools
    }

    fn bundled(&self, name: &str) -> PathBuf {
        self.bundled.join(program(name))
    }

    /// Replaces the working copy of yt-dlp with the one the app shipped with.
    fn restore_yt_dlp(&self) -> io::Result<()> {
        if let Some(dir) = self.yt_dlp.parent() {
            fs::create_dir_all(dir)?;
        }
        let partial = self.yt_dlp.with_extension("partial");
        fs::copy(self.bundled("yt-dlp"), &partial)?;
        fs::rename(&partial, &self.yt_dlp)
    }

    pub async fn yt_dlp_version(&self) -> Option<String> {
        if let Some(version) = self.first_line(self.yt_dlp.clone(), "--version").await {
            return Some(version);
        }
        self.restore_yt_dlp().ok()?;
        self.first_line(self.yt_dlp.clone(), "--version").await
    }

    pub async fn ffmpeg_version(&self) -> Option<String> {
        let line = self.first_line(self.bundled("ffmpeg"), "-version").await?;
        parse_ffmpeg_version(&line)
    }

    async fn first_line(&self, program: PathBuf, flag: &str) -> Option<String> {
        let output = run(program, &[flag.to_owned()], VERSION_TIMEOUT)
            .await
            .ok()?;
        let line = output.stdout.lines().next()?.trim();
        (output.success && !line.is_empty()).then(|| line.to_owned())
    }

    /// Saves a picture from the web as a JPEG in the shape Windows shows at the
    /// top of a notification. Sites serve WebP, which notifications can't show.
    pub async fn save_picture(&self, url: &str, target: &Path) -> bool {
        if !url.starts_with("https://") {
            return false;
        }
        let mut args = [
            "-v",
            "error",
            "-y",
            "-i",
            url,
            "-frames:v",
            "1",
            "-vf",
            "scale=728:360:force_original_aspect_ratio=increase,crop=728:360",
        ]
        .map(str::to_owned)
        .to_vec();
        args.push(target.display().to_string());
        run(self.bundled("ffmpeg"), &args, PICTURE_TIMEOUT)
            .await
            .is_ok_and(|output| output.success)
    }

    /// Runs yt-dlp to completion.
    pub async fn run_yt_dlp(&self, args: &[String], timeout: Duration) -> io::Result<Output> {
        run(self.yt_dlp.clone(), &self.with_common_args(args), timeout).await
    }

    /// Starts yt-dlp with its output piped. Dropping the child stops it.
    pub fn spawn_yt_dlp(&self, args: &[String]) -> io::Result<Box<dyn ChildWrapper>> {
        spawn(self.yt_dlp.clone(), &self.with_common_args(args))
    }

    fn with_common_args(&self, args: &[String]) -> Vec<String> {
        let mut all = vec![
            "--ignore-config".to_owned(),
            "--no-warnings".to_owned(),
            "--socket-timeout".to_owned(),
            "20".to_owned(),
            "--js-runtimes".to_owned(),
            format!("deno:{}", self.bundled("deno").display()),
            "--ffmpeg-location".to_owned(),
            self.bundled.display().to_string(),
        ];
        all.extend_from_slice(args);
        all
    }
}

fn program(name: &str) -> String {
    format!("{name}{}", std::env::consts::EXE_SUFFIX)
}

fn spawn(program: PathBuf, args: &[String]) -> io::Result<Box<dyn ChildWrapper>> {
    let mut command = CommandWrap::with_new(program, |command| {
        command
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        // An AppImage points this at its own libraries, which only fit the app.
        #[cfg(unix)]
        command.env_remove("LD_LIBRARY_PATH");
    });
    command.wrap(KillOnDrop);
    stop_family_together(&mut command);
    command.spawn()
}

/// yt-dlp starts ffmpeg and Deno, which have to stop when it does.
#[cfg(windows)]
fn stop_family_together(command: &mut CommandWrap) {
    use process_wrap::tokio::{CreationFlags, JobObject};

    /// Runs console tools without flashing a console window.
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    // A job object works even if this app crashes.
    command
        .wrap(CreationFlags(CREATE_NO_WINDOW))
        .wrap(JobObject);
}

#[cfg(unix)]
fn stop_family_together(command: &mut CommandWrap) {
    use process_wrap::tokio::ProcessGroup;

    command
        .wrap(ProcessGroup::leader())
        .wrap(group::StopGroupOnDrop);
}

/// Dropping a process on Unix leaves the ones it started running.
#[cfg(unix)]
mod group {
    use std::{io, pin::Pin, process::ExitStatus};

    use process_wrap::tokio::{ChildWrapper, CommandWrap, CommandWrapper};

    #[derive(Debug)]
    pub struct StopGroupOnDrop;

    impl CommandWrapper for StopGroupOnDrop {
        fn wrap_child(
            &mut self,
            inner: Box<dyn ChildWrapper>,
            _command: &CommandWrap,
        ) -> io::Result<Box<dyn ChildWrapper>> {
            let id = inner.id().and_then(|id| libc::pid_t::try_from(id).ok());
            Ok(Box::new(Child {
                group: Group(id),
                inner,
            }))
        }
    }

    #[derive(Debug)]
    struct Child {
        group: Group,
        inner: Box<dyn ChildWrapper>,
    }

    /// The group's id until the whole group has ended.
    #[derive(Debug)]
    struct Group(Option<libc::pid_t>);

    impl Drop for Group {
        fn drop(&mut self) {
            if let Some(id) = self.0 {
                // SAFETY: takes no pointers. The leader hasn't been waited for,
                // so its id can't belong to anything else yet.
                unsafe { libc::killpg(id, libc::SIGKILL) };
            }
        }
    }

    impl ChildWrapper for Child {
        fn inner(&self) -> &dyn ChildWrapper {
            self.inner.as_ref()
        }

        fn inner_mut(&mut self) -> &mut dyn ChildWrapper {
            self.inner.as_mut()
        }

        fn into_inner(self: Box<Self>) -> Box<dyn ChildWrapper> {
            self.inner
        }

        fn wait(&mut self) -> Pin<Box<dyn Future<Output = io::Result<ExitStatus>> + Send + '_>> {
            Box::pin(async {
                let status = self.inner.wait().await?;
                self.group.0 = None;
                Ok(status)
            })
        }
    }
}

async fn run(program: PathBuf, args: &[String], timeout: Duration) -> io::Result<Output> {
    let child = spawn(program, args)?;
    let output = tokio::time::timeout(timeout, Box::into_pin(child.wait_with_output()))
        .await
        .map_err(|_| io::Error::from(io::ErrorKind::TimedOut))??;
    Ok(Output {
        success: output.status.success(),
        stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
    })
}

/// "ffmpeg version 9.1-essentials_build-www.gyan.dev Copyright ..." becomes "9.1",
/// and so does "ffmpeg version n9.1-68-g08fe207199-20261228 ...".
fn parse_ffmpeg_version(line: &str) -> Option<String> {
    let version = line
        .strip_prefix("ffmpeg version ")?
        .trim_start_matches('n');
    version.split(['-', ' ']).next().map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_version_number_from_ffmpeg_banner() {
        let banner = "ffmpeg version 9.1-essentials_build-www.gyan.dev Copyright (c) 2000-2026";
        assert_eq!(parse_ffmpeg_version(banner).as_deref(), Some("9.1"));
        let linux = "ffmpeg version n9.1-68-g08fe207199-20261228 Copyright (c) 2000-2026";
        assert_eq!(parse_ffmpeg_version(linux).as_deref(), Some("9.1"));
        assert_eq!(parse_ffmpeg_version("something else"), None);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn stops_everything_a_program_started() {
        let dir = tempfile::tempdir().unwrap();
        let mark = dir.path().join("still-running");
        let script = format!("(sleep 1; touch '{}') & wait", mark.display());
        let args = ["-c".to_owned(), script];
        let result = run("/bin/sh".into(), &args, Duration::from_millis(200)).await;
        assert!(result.is_err());
        tokio::time::sleep(Duration::from_millis(1500)).await;
        assert!(!mark.exists());
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn stops_programs_that_take_too_long() {
        let ping = PathBuf::from(r"C:\Windows\System32\ping.exe");
        let args = ["-n", "30", "127.0.0.1"].map(str::to_owned);
        let result = run(ping, &args, Duration::from_millis(300)).await;
        assert_eq!(
            result.err().map(|e| e.kind()),
            Some(io::ErrorKind::TimedOut)
        );
    }
}
