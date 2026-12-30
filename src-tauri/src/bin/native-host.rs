//! The helper a browser starts to reach the app. It speaks Chrome's native
//! messaging protocol on stdin and stdout: each message is JSON with its
//! length in front, as four bytes.

#![cfg_attr(windows, windows_subsystem = "windows")]

#[path = "../protocol.rs"]
mod protocol;

use std::{
    io::{self, BufRead, BufReader, Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread::sleep,
    time::{Duration, Instant},
};

use serde_json::{Value, json};

/// A first start has to unpack yt-dlp before the app is ready.
const LAUNCH_TIMEOUT: Duration = Duration::from_secs(20);

fn main() -> io::Result<()> {
    system::keep_pipes_private();
    let program = std::env::current_exe()?;
    let host = Host {
        app: system::app(&program)?,
        address: protocol::address(&program),
    };
    let (mut input, mut output) = (io::stdin().lock(), io::stdout().lock());
    // Ends when the browser closes the connection.
    while let Some(message) = read_message(&mut input)? {
        let mut reply = host.answer(&message);
        reply["id"] = message["id"].clone();
        write_message(&mut output, &reply)?;
    }
    Ok(())
}

#[cfg(windows)]
mod system {
    use std::{
        fs::{File, OpenOptions},
        io,
        os::windows::process::CommandExt,
        path::{Path, PathBuf},
        process::Command,
        thread::sleep,
        time::Duration,
    };

    use windows::Win32::{
        Foundation::{HANDLE_FLAG_INHERIT, HANDLE_FLAGS, SetHandleInformation},
        System::Console::{GetStdHandle, STD_ERROR_HANDLE, STD_INPUT_HANDLE, STD_OUTPUT_HANDLE},
        UI::WindowsAndMessaging::{ASFW_ANY, AllowSetForegroundWindow},
    };

    const ERROR_PIPE_BUSY: i32 = 231;

    const DETACHED_PROCESS: u32 = 0x0000_0008;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;

    /// The app outlives this helper. If it inherited the browser's pipes, the
    /// browser would never see them close.
    pub fn keep_pipes_private() {
        for id in [STD_INPUT_HANDLE, STD_OUTPUT_HANDLE, STD_ERROR_HANDLE] {
            // SAFETY: both calls only take a handle this process owns. A missing
            // handle makes them fail, and then there is nothing to inherit.
            unsafe {
                if let Ok(handle) = GetStdHandle(id) {
                    let _ = SetHandleInformation(handle, HANDLE_FLAG_INHERIT.0, HANDLE_FLAGS(0));
                }
            }
        }
    }

    /// The app is installed next to its helper.
    pub fn app(helper: &Path) -> io::Result<PathBuf> {
        Ok(helper.with_file_name("universal-video-downloader.exe"))
    }

    /// The browser is in front, so it may pass on the right to come to the
    /// front. Without this the app could only flash in the taskbar.
    pub fn let_app_come_forward() {
        // SAFETY: takes no pointers.
        let _ = unsafe { AllowSetForegroundWindow(ASFW_ANY) };
    }

    pub fn connect(address: &Path) -> io::Result<File> {
        let mut attempts = 0;
        loop {
            match OpenOptions::new().read(true).write(true).open(address) {
                Err(error) if error.raw_os_error() == Some(ERROR_PIPE_BUSY) && attempts < 40 => {
                    attempts += 1;
                    sleep(Duration::from_millis(25));
                }
                result => return result,
            }
        }
    }

    pub fn detach(command: &mut Command) {
        command.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
    }
}

#[cfg(unix)]
mod system {
    use std::{
        ffi::OsString,
        fs, io,
        os::unix::{ffi::OsStringExt, net::UnixStream, process::CommandExt},
        path::{Path, PathBuf},
        process::Command,
    };

    use crate::protocol;

    /// Programs started from here get their own stdin and stdout.
    pub fn keep_pipes_private() {}

    pub fn app(helper: &Path) -> io::Result<PathBuf> {
        fs::read(protocol::app_path_file(helper)).map(|path| OsString::from_vec(path).into())
    }

    /// The desktop decides which window comes to the front.
    pub fn let_app_come_forward() {}

    pub fn connect(address: &Path) -> io::Result<UnixStream> {
        UnixStream::connect(address)
    }

    pub fn detach(command: &mut Command) {
        command.process_group(0);
    }
}

struct Host {
    app: PathBuf,
    address: PathBuf,
}

impl Host {
    fn answer(&self, message: &Value) -> Value {
        system::let_app_come_forward();

        match message["type"].as_str() {
            Some("status") => match self.ask_app(message) {
                Ok(reply) => reply,
                Err(_) => json!({ "running": false }),
            },
            Some("launch") => self.launch_and_wait(message),
            Some("send") => match self.ask_app(message) {
                Ok(reply) => reply,
                Err(_) => match launch(&self.app, Some(&message["link"])) {
                    Ok(()) => json!({ "running": false, "ok": true }),
                    Err(error) => cant_start(&error),
                },
            },
            _ => json!({ "running": false, "ok": false, "error": "Unknown request." }),
        }
    }

    /// Fails when the app isn't running.
    fn ask_app(&self, message: &Value) -> io::Result<Value> {
        let mut pipe = system::connect(&self.address)?;
        pipe.write_all(format!("{message}\n").as_bytes())?;
        let mut line = String::new();
        BufReader::new(pipe.take(protocol::MAX_MESSAGE)).read_line(&mut line)?;
        let mut reply: Value = serde_json::from_str(&line)?;
        reply["running"] = true.into();
        Ok(reply)
    }

    fn launch_and_wait(&self, message: &Value) -> Value {
        if let Err(error) = launch(&self.app, None) {
            return cant_start(&error);
        }
        let started = Instant::now();
        while started.elapsed() < LAUNCH_TIMEOUT {
            if let Ok(reply) = self.ask_app(message) {
                return reply;
            }
            sleep(Duration::from_millis(200));
        }
        json!({ "running": false })
    }
}

fn cant_start(error: &io::Error) -> Value {
    json!({ "running": false, "ok": false, "error": format!("Can't start the app: {error}") })
}

/// The app reads a link from its command line. If it is already running after
/// all, the second copy hands the link over and exits.
fn launch(app: &Path, link: Option<&Value>) -> io::Result<()> {
    let mut command = Command::new(app);
    if let Some(link) = link {
        command.arg(link.to_string());
    }
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    system::detach(&mut command);
    command.spawn().map(drop)
}

fn read_message(input: &mut impl Read) -> io::Result<Option<Value>> {
    let mut length = [0; 4];
    match input.read_exact(&mut length) {
        Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(None),
        result => result?,
    }
    let length = u32::from_ne_bytes(length);
    if u64::from(length) > protocol::MAX_MESSAGE {
        return Err(io::Error::from(io::ErrorKind::InvalidData));
    }
    let mut json = vec![0; length as usize];
    input.read_exact(&mut json)?;
    Ok(Some(serde_json::from_slice(&json)?))
}

fn write_message(output: &mut impl Write, message: &Value) -> io::Result<()> {
    let json = message.to_string();
    let length = u32::try_from(json.len()).map_err(io::Error::other)?;
    output.write_all(&length.to_ne_bytes())?;
    output.write_all(json.as_bytes())?;
    output.flush()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn messages_survive_a_round_trip() {
        let message = json!({ "id": 1, "title": "ভিডিও | \"x\"" });
        let mut bytes = Vec::new();
        write_message(&mut bytes, &message).unwrap();
        assert_eq!(bytes[..4], (bytes.len() as u32 - 4).to_ne_bytes());

        let mut input = bytes.as_slice();
        assert_eq!(read_message(&mut input).unwrap(), Some(message));
        assert_eq!(read_message(&mut input).unwrap(), None);
    }

    #[test]
    fn refuses_huge_and_cut_off_messages() {
        assert!(read_message(&mut [0xff; 8].as_slice()).is_err());
        assert!(read_message(&mut [9, 0, 0, 0, b'{'].as_slice()).is_err());
    }
}
