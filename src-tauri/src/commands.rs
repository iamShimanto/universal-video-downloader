//! Everything the UI can ask the backend to do.

use std::{path::PathBuf, sync::Arc, time::Duration};

use serde::Serialize;
use tauri::State;

use crate::{
    analyzer::{self, Analysis},
    bridge::{Bridge, BrowserStatus},
    db::HistoryEntry,
    downloader::{AddResult, Downloader, NewDownload, QueueItem},
    duplicates::Duplicate,
    errors,
    links::{Contact, Link, Links},
    settings::Settings,
};

const UPDATE_TIMEOUT: Duration = Duration::from_secs(300);

type App<'a> = State<'a, Arc<Downloader>>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedState {
    settings: Settings,
    queue: Vec<QueueItem>,
    history: Vec<HistoryEntry>,
}

/// Versions of the bundled tools. `None` means the tool is missing or won't run.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolVersions {
    yt_dlp: Option<String>,
    ffmpeg: Option<String>,
}

#[derive(Serialize)]
pub struct UpdateResult {
    version: String,
    updated: bool,
}

#[tauri::command]
pub async fn load_state(app: App<'_>) -> Result<SavedState, String> {
    Ok(SavedState {
        settings: app.settings(),
        queue: app.queue(),
        history: app.history()?,
    })
}

#[tauri::command]
pub async fn save_settings(app: App<'_>, settings: Settings) -> Result<(), String> {
    let current_folder = app.settings().download_folder;
    app.save_settings(settings.checked(&current_folder))
}

#[tauri::command]
pub async fn analyze(
    app: App<'_>,
    url: String,
    referer: Option<String>,
) -> Result<Analysis, String> {
    let cookies = app.settings().cookies_browser;
    Ok(analyzer::analyze(&app.tools, &url, cookies, referer.as_deref()).await?)
}

#[tauri::command]
pub async fn find_duplicate(
    app: App<'_>,
    download: NewDownload,
) -> Result<Option<Duplicate>, String> {
    app.find_duplicate(&download)
}

/// Whether Windows lets this app show notifications.
#[tauri::command]
pub async fn notifications_allowed(app: App<'_>) -> Result<bool, String> {
    Ok(app.notifier.allowed())
}

#[tauri::command]
pub async fn open_notification_settings() -> Result<(), String> {
    tauri_plugin_opener::open_url("ms-settings:notifications", None::<&str>)
        .map_err(|error| format!("Can't open Windows Settings: {error}"))
}

#[tauri::command]
pub async fn add_downloads(
    app: App<'_>,
    downloads: Vec<NewDownload>,
    skip_duplicates: bool,
) -> Result<AddResult, String> {
    app.add(downloads, skip_duplicates)
}

#[tauri::command]
pub async fn pause_download(app: App<'_>, id: i64) -> Result<(), String> {
    app.pause(id)
}

#[tauri::command]
pub async fn resume_downloads(app: App<'_>, ids: Vec<i64>) -> Result<(), String> {
    app.resume(&ids)
}

#[tauri::command]
pub async fn cancel_download(app: App<'_>, id: i64) -> Result<(), String> {
    app.cancel(id)
}

#[tauri::command]
pub async fn delete_history(app: App<'_>, id: i64) -> Result<(), String> {
    app.delete_history(id)
}

#[tauri::command]
pub async fn tool_versions(app: App<'_>) -> Result<ToolVersions, String> {
    let (yt_dlp, ffmpeg) = tokio::join!(app.tools.yt_dlp_version(), app.tools.ffmpeg_version());
    Ok(ToolVersions { yt_dlp, ffmpeg })
}

#[tauri::command]
pub async fn update_yt_dlp(app: App<'_>) -> Result<UpdateResult, String> {
    let before = app.tools.yt_dlp_version().await;
    let output = app
        .tools
        .run_yt_dlp(&["--update".to_owned()], UPDATE_TIMEOUT)
        .await
        .map_err(|error| errors::from_start(&error))?;
    if !output.success {
        let reason = if output.stderr.contains("rate limit") {
            "GitHub is limiting requests right now. Try again in an hour."
        } else {
            "Check your internet connection and try again."
        };
        return Err(format!("Can't update yt-dlp. {reason}"));
    }
    let version = app
        .tools
        .yt_dlp_version()
        .await
        .ok_or("yt-dlp won't start after the update. Reinstall the app.")?;
    Ok(UpdateResult {
        updated: before.as_ref() != Some(&version),
        version,
    })
}

/// Links from the browser that the window hasn't handled yet.
#[tauri::command]
pub async fn take_browser_links(links: State<'_, Links>) -> Result<Vec<Link>, String> {
    Ok(links.take())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeStatus {
    /// Supported browsers on this computer.
    browsers: Vec<BrowserStatus>,
    extension_folder: String,
    /// `None` until an extension gets in touch.
    last_contact: Option<Contact>,
}

#[tauri::command]
pub async fn bridge_status(
    bridge: State<'_, Bridge>,
    links: State<'_, Links>,
) -> Result<BridgeStatus, String> {
    Ok(BridgeStatus {
        browsers: bridge.browsers(),
        extension_folder: bridge.extension_folder(),
        last_contact: links.contact(),
    })
}

#[tauri::command]
pub async fn install_bridge(bridge: State<'_, Bridge>) -> Result<(), String> {
    bridge.install()
}

#[tauri::command]
pub async fn remove_bridge(bridge: State<'_, Bridge>) -> Result<(), String> {
    bridge.remove()
}

/// Bytes available to the user on the drive that holds `path`.
#[tauri::command]
pub async fn free_space(path: PathBuf) -> Result<u64, String> {
    fs4::available_space(&path)
        .map_err(|error| format!("Can't read free space for {}: {error}", path.display()))
}
