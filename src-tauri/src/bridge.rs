//! Registers the browser helper, so the extension can reach this app.

#[cfg_attr(windows, path = "bridge/windows.rs")]
#[cfg_attr(target_os = "linux", path = "bridge/linux.rs")]
mod system;

use std::{
    io,
    path::{Path, PathBuf},
};

use serde::Serialize;
use serde_json::json;
use tauri::AppHandle;

use system::{BROWSERS, Browser, System};

const HOST_NAME: &str = "com.uvd.desktop";

/// Follows from the `key` in `extension/manifest.json`, so it's the same on
/// every computer. `scripts/build-extension.mjs` checks that the two match.
const EXTENSION_ID: &str = "hmcnhbffnjjikojlbedbkogcmngdhfig";

pub struct Bridge(System);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserStatus {
    name: &'static str,
    registered: bool,
}

impl Bridge {
    pub fn new(app: &AppHandle, data_dir: &Path) -> io::Result<Self> {
        let system = System::new(app, data_dir)?;
        // If this fails, installing the bridge again shows the reason.
        let _ = system.refresh();
        Ok(Self(system))
    }

    /// The program browsers start.
    pub fn helper(&self) -> PathBuf {
        self.0.helper()
    }

    /// The folder to pick with "Load unpacked".
    pub fn extension_folder(&self) -> String {
        self.0.extension_folder().display().to_string()
    }

    /// The supported browsers on this computer.
    pub fn browsers(&self) -> Vec<BrowserStatus> {
        installed()
            .map(|browser| BrowserStatus {
                name: browser.name,
                registered: self.0.is_registered(browser),
            })
            .collect()
    }

    pub fn install(&self) -> Result<(), String> {
        if installed().next().is_none() {
            return Err("No supported browser was found on this computer.".into());
        }
        self.0
            .prepare()
            .map_err(|error| format!("Can't set up the bridge: {error}"))?;
        if !self.helper().is_file() {
            return Err("The browser helper is missing. Reinstall the app.".into());
        }
        for browser in installed() {
            self.0
                .register(browser)
                .map_err(|error| format!("Can't register with {}: {error}", browser.name))?;
        }
        Ok(())
    }

    /// Only removes what this copy of the app registered.
    pub fn remove(&self) -> Result<(), String> {
        for browser in &BROWSERS {
            self.0
                .unregister(browser)
                .map_err(|error| format!("Can't remove it from {}: {error}", browser.name))?;
        }
        self.0
            .clean_up()
            .map_err(|error| format!("Can't delete the bridge file: {error}"))
    }
}

fn installed() -> impl Iterator<Item = &'static Browser> {
    BROWSERS.iter().filter(|browser| browser.is_installed())
}

fn manifest(helper: &Path) -> String {
    let manifest = json!({
        "name": HOST_NAME,
        "description": "Sends videos to Universal Video Downloader",
        "path": helper,
        "type": "stdio",
        "allowed_origins": [format!("chrome-extension://{EXTENSION_ID}/")],
    });
    format!("{manifest:#}\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manifest_allows_only_this_extension() {
        let text = manifest(Path::new(r"C:\Program Files\UVD\native-host.exe"));
        let value: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(value["path"], r"C:\Program Files\UVD\native-host.exe");
        assert_eq!(
            value["allowed_origins"],
            json!([format!("chrome-extension://{EXTENSION_ID}/")])
        );
    }
}
