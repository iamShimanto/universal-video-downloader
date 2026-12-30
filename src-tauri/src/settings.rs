//! User preferences, stored as JSON in the database.

use serde::{Deserialize, Serialize};

use crate::analyzer::Quality;

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum CookiesBrowser {
    #[default]
    None,
    Chrome,
    Chromium,
    Brave,
    Edge,
    Firefox,
}

impl CookiesBrowser {
    pub fn yt_dlp_args(self) -> Vec<String> {
        let name = match self {
            Self::None => return Vec::new(),
            Self::Chrome => "chrome",
            Self::Chromium => "chromium",
            Self::Brave => "brave",
            Self::Edge => "edge",
            Self::Firefox => "firefox",
        };
        vec!["--cookies-from-browser".into(), name.into()]
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub download_folder: String,
    pub default_quality: Quality,
    pub parallel_downloads: usize,
    pub cookies_browser: CookiesBrowser,
    pub auto_update_yt_dlp: bool,
    pub warn_on_duplicates: bool,
    pub desktop_notifications: bool,
    pub completion_sound: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            download_folder: String::new(),
            default_quality: Quality::Best,
            parallel_downloads: 3,
            cookies_browser: CookiesBrowser::None,
            auto_update_yt_dlp: true,
            warn_on_duplicates: true,
            desktop_notifications: true,
            completion_sound: true,
        }
    }
}

impl Settings {
    /// Reads saved settings, filling anything missing or unreadable with defaults.
    pub fn restore(saved: Option<&str>, default_folder: &str) -> Self {
        let settings: Self = saved
            .and_then(|json| serde_json::from_str(json).ok())
            .unwrap_or_default();
        settings.checked(default_folder)
    }

    pub fn checked(mut self, default_folder: &str) -> Self {
        self.parallel_downloads = self.parallel_downloads.clamp(1, 5);
        if self.download_folder.is_empty() {
            self.download_folder = default_folder.into();
        }
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restores_partial_and_broken_settings() {
        let partial = Settings::restore(Some(r#"{"parallelDownloads":99}"#), "D:\\Videos");
        assert_eq!(partial.parallel_downloads, 5);
        assert_eq!(partial.download_folder, "D:\\Videos");
        assert!(partial.auto_update_yt_dlp);
        // Settings saved before these existed turn them on.
        assert!(partial.warn_on_duplicates);
        assert!(partial.desktop_notifications && partial.completion_sound);

        let broken = Settings::restore(Some("not json"), "D:\\Videos");
        assert_eq!(broken, Settings::restore(None, "D:\\Videos"));
    }
}
