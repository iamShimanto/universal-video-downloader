//! Browsers on Windows find helpers through the registry.

use std::{
    fs, io,
    path::{Path, PathBuf},
};

use tauri::AppHandle;
use windows_registry::{CURRENT_USER, LOCAL_MACHINE};

use super::{HOST_NAME, manifest};

pub struct Browser {
    pub name: &'static str,
    program: &'static str,
    /// Where it looks for helpers, below `HKEY_CURRENT_USER`.
    hosts_key: &'static str,
}

const CHROME_HOSTS: &str = r"Software\Google\Chrome\NativeMessagingHosts";

pub const BROWSERS: [Browser; 3] = [
    Browser {
        name: "Chrome",
        program: "chrome.exe",
        hosts_key: CHROME_HOSTS,
    },
    Browser {
        name: "Edge",
        program: "msedge.exe",
        hosts_key: r"Software\Microsoft\Edge\NativeMessagingHosts",
    },
    // On Windows, Brave reads Chrome's key and has none of its own.
    Browser {
        name: "Brave",
        program: "brave.exe",
        hosts_key: CHROME_HOSTS,
    },
];

impl Browser {
    pub fn is_installed(&self) -> bool {
        let key = format!(
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{}",
            self.program
        );
        [LOCAL_MACHINE, CURRENT_USER].iter().any(|root| {
            root.open(&key)
                .and_then(|key| key.get_string(""))
                .is_ok_and(|path| Path::new(path.trim_matches('"')).is_file())
        })
    }

    fn host_key(&self) -> String {
        format!(r"{}\{HOST_NAME}", self.hosts_key)
    }

    /// The manifest this browser would use now.
    fn registered(&self) -> Option<PathBuf> {
        let key = CURRENT_USER.open(self.host_key()).ok()?;
        key.get_string("").ok().map(PathBuf::from)
    }
}

pub struct System {
    /// The folder with the app, the helper and the extension.
    program_dir: PathBuf,
    /// Tells browsers where the helper is and which extension may use it.
    manifest: PathBuf,
}

impl System {
    pub fn new(_app: &AppHandle, data_dir: &Path) -> io::Result<Self> {
        let program = std::env::current_exe()?;
        Ok(Self {
            program_dir: program.parent().map(PathBuf::from).unwrap_or_default(),
            manifest: data_dir
                .join("native-host")
                .join(format!("{HOST_NAME}.json")),
        })
    }

    pub fn helper(&self) -> PathBuf {
        self.program_dir.join("native-host.exe")
    }

    pub fn extension_folder(&self) -> PathBuf {
        self.program_dir.join("extension")
    }

    pub fn is_registered(&self, browser: &Browser) -> bool {
        self.manifest.exists() && self.is_ours(browser)
    }

    fn is_ours(&self, browser: &Browser) -> bool {
        browser.registered().as_deref() == Some(&self.manifest)
    }

    /// Keeps the helper's path right after the app was installed elsewhere.
    pub fn refresh(&self) -> io::Result<()> {
        if self.manifest.exists() {
            self.prepare()?;
        }
        Ok(())
    }

    pub fn prepare(&self) -> io::Result<()> {
        if let Some(dir) = self.manifest.parent() {
            fs::create_dir_all(dir)?;
        }
        fs::write(&self.manifest, manifest(&self.helper()))
    }

    pub fn register(&self, browser: &Browser) -> io::Result<()> {
        CURRENT_USER
            .create(browser.host_key())
            .and_then(|key| key.set_string("", self.manifest.display().to_string()))
            .map_err(io::Error::from)
    }

    pub fn unregister(&self, browser: &Browser) -> io::Result<()> {
        if self.is_ours(browser) {
            CURRENT_USER.remove_tree(browser.host_key())?;
        }
        Ok(())
    }

    pub fn clean_up(&self) -> io::Result<()> {
        match fs::remove_file(&self.manifest) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
            _ => Ok(()),
        }
    }
}
