//! Desktop notifications and the completion sound.

#[cfg_attr(windows, path = "notifier/windows.rs")]
#[cfg_attr(target_os = "linux", path = "notifier/linux.rs")]
mod system;

use std::{
    fs,
    path::{Path, PathBuf},
};

use tauri::{AppHandle, Manager};

static COMPLETE_SOUND: &[u8] = include_bytes!("../assets/complete.wav");

/// What clicking a notification does.
#[derive(Clone, Debug, PartialEq)]
pub enum OnClick {
    /// Opens a file or a folder.
    Open(String),
    ShowApp,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Notice {
    pub title: String,
    pub body: String,
    pub on_click: OnClick,
}

pub struct Notifier {
    app: AppHandle,
    picture_dir: PathBuf,
}

impl Notifier {
    pub fn new(app: AppHandle, data_dir: &Path) -> Self {
        let picture_dir = data_dir.join("notifications");
        // Left over from last time. Missing on a first start.
        let _ = fs::remove_dir_all(&picture_dir);
        Self { app, picture_dir }
    }

    /// Notifications are for when the user is doing something else; in the
    /// app itself the in-app messages are enough.
    pub fn in_background(&self) -> bool {
        self.app
            .get_webview_window("main")
            .is_none_or(|window| !window.is_focused().unwrap_or(false))
    }

    pub fn allowed(&self) -> bool {
        system::allowed(&self.app)
    }

    /// Where to save the picture for a notification about download `id`.
    pub fn picture_path(&self, id: i64) -> Option<PathBuf> {
        fs::create_dir_all(&self.picture_dir).ok()?;
        Some(self.picture_dir.join(format!("{id}.jpg")))
    }

    pub fn show(&self, notice: &Notice, picture: Option<&Path>) {
        system::show(&self.app, notice, picture);
    }

    pub fn play_complete_sound(&self) {
        system::play(COMPLETE_SOUND);
    }
}

fn follow_click(app: &AppHandle, on_click: &OnClick) {
    let opened = match on_click {
        OnClick::Open(path) => {
            Path::new(path).exists() && tauri_plugin_opener::open_path(path, None::<&str>).is_ok()
        }
        OnClick::ShowApp => false,
    };
    if !opened {
        crate::show_window(app);
    }
}
