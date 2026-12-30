//! Browsers on Linux find helpers through files in their settings folder.
//!
//! An AppImage's contents are only there while it runs, at a different place
//! each time. So the helper and the extension are copied to the app's data
//! folder, where browsers can count on them.

use std::{
    env, fs, io,
    os::unix::ffi::OsStrExt,
    path::{Path, PathBuf},
};

use tauri::{AppHandle, Manager};

use super::{HOST_NAME, manifest};
use crate::protocol;

pub struct Browser {
    pub name: &'static str,
    programs: &'static [&'static str],
    /// Its settings folder, usually below `~/.config`.
    settings: &'static str,
}

pub const BROWSERS: [Browser; 4] = [
    Browser {
        name: "Chrome",
        programs: &["google-chrome", "google-chrome-stable"],
        settings: "google-chrome",
    },
    Browser {
        name: "Chromium",
        programs: &["chromium", "chromium-browser"],
        settings: "chromium",
    },
    Browser {
        name: "Brave",
        programs: &["brave-browser", "brave"],
        settings: "BraveSoftware/Brave-Browser",
    },
    Browser {
        name: "Edge",
        programs: &["microsoft-edge", "microsoft-edge-stable"],
        settings: "microsoft-edge",
    },
];

impl Browser {
    pub fn is_installed(&self) -> bool {
        let folders = env::var_os("PATH").unwrap_or_default();
        env::split_paths(&folders).any(|folder| {
            self.programs
                .iter()
                .any(|program| folder.join(program).is_file())
        })
    }
}

pub struct System {
    /// The file to start for the app: the AppImage itself, not what's inside.
    app: PathBuf,
    /// Where this version keeps its helper and extension.
    bundled_helper: PathBuf,
    bundled_extension: PathBuf,
    data_dir: PathBuf,
    config_dir: PathBuf,
}

impl System {
    pub fn new(app: &AppHandle, data_dir: &Path) -> io::Result<Self> {
        let program = env::current_exe()?;
        let paths = app.path();
        Ok(Self {
            bundled_helper: program.with_file_name("native-host"),
            bundled_extension: paths
                .resource_dir()
                .map_err(io::Error::other)?
                .join("extension"),
            app: app.env().appimage.map_or(program, PathBuf::from),
            data_dir: data_dir.to_owned(),
            config_dir: paths.config_dir().map_err(io::Error::other)?,
        })
    }

    pub fn helper(&self) -> PathBuf {
        self.data_dir.join("native-host").join("native-host")
    }

    pub fn extension_folder(&self) -> PathBuf {
        self.data_dir.join("extension")
    }

    fn manifest_file(&self, browser: &Browser) -> PathBuf {
        self.config_dir
            .join(browser.settings)
            .join("NativeMessagingHosts")
            .join(format!("{HOST_NAME}.json"))
    }

    pub fn is_registered(&self, browser: &Browser) -> bool {
        fs::read_to_string(self.manifest_file(browser))
            .is_ok_and(|text| text == manifest(&self.helper()))
    }

    /// Brings the copies up to date after the app was updated or moved.
    pub fn refresh(&self) -> io::Result<()> {
        if BROWSERS.iter().any(|browser| self.is_registered(browser)) {
            self.prepare()?;
        }
        Ok(())
    }

    pub fn prepare(&self) -> io::Result<()> {
        let helper = self.helper();
        if let Some(dir) = helper.parent() {
            fs::create_dir_all(dir)?;
        }
        // A running program can't be overwritten, only replaced.
        let partial = helper.with_extension("partial");
        fs::copy(&self.bundled_helper, &partial)?;
        fs::rename(&partial, &helper)?;
        fs::write(
            protocol::app_path_file(&helper),
            self.app.as_os_str().as_bytes(),
        )?;
        copy_folder(&self.bundled_extension, &self.extension_folder())
    }

    pub fn register(&self, browser: &Browser) -> io::Result<()> {
        let file = self.manifest_file(browser);
        if let Some(dir) = file.parent() {
            fs::create_dir_all(dir)?;
        }
        fs::write(file, manifest(&self.helper()))
    }

    pub fn unregister(&self, browser: &Browser) -> io::Result<()> {
        if self.is_registered(browser) {
            fs::remove_file(self.manifest_file(browser))?;
        }
        Ok(())
    }

    /// The copies stay: the browser may still have the extension loaded.
    pub fn clean_up(&self) -> io::Result<()> {
        Ok(())
    }
}

fn copy_folder(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_folder(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}
