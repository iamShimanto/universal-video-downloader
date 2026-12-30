mod analyzer;
mod bridge;
mod commands;
mod db;
#[cfg(target_os = "linux")]
mod desktop;
mod downloader;
mod duplicates;
mod errors;
mod links;
mod notifier;
mod protocol;
mod settings;
mod tools;

use std::{error::Error, fs, path::PathBuf, sync::Arc};

use tauri::{App, AppHandle, Manager, RunEvent};
use tauri_plugin_window_state::StateFlags;

use crate::{
    bridge::Bridge,
    db::Db,
    downloader::Downloader,
    links::{Link, Links},
    notifier::Notifier,
    settings::Settings,
    tools::Tools,
};

pub fn run() {
    tauri::Builder::default()
        // Must be registered first so a second launch exits before doing any work.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            show_window(app);
            deliver_from_args(app, &args);
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| setup(app))
        .invoke_handler(tauri::generate_handler![
            commands::load_state,
            commands::save_settings,
            commands::analyze,
            commands::find_duplicate,
            commands::notifications_allowed,
            commands::open_notification_settings,
            commands::add_downloads,
            commands::pause_download,
            commands::resume_downloads,
            commands::cancel_download,
            commands::delete_history,
            commands::tool_versions,
            commands::update_yt_dlp,
            commands::free_space,
            commands::take_browser_links,
            commands::bridge_status,
            commands::install_bridge,
            commands::remove_bridge,
        ])
        .build(tauri::generate_context!())
        .expect("failed to start Universal Video Downloader")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                // The window is gone, so a failure here can't be shown. The queue
                // was also saved at its last change.
                let _ = app.state::<Arc<Downloader>>().save_queue();
            }
        });
}

fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        // Failing to raise the window is harmless: the app is still running.
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn deliver_from_args(app: &AppHandle, args: &[String]) {
    if let Some(link) = Link::from_args(args) {
        // Fails only if saved data can't be read, which the window reports itself.
        let _ = links::deliver(app, link);
    }
}

fn setup(app: &App) -> Result<(), Box<dyn Error>> {
    let data_dir = app.path().app_local_data_dir()?;
    fs::create_dir_all(&data_dir)?;
    // Linux has no Downloads folder until xdg-user-dirs sets one up.
    let default_folder = app
        .path()
        .download_dir()
        .or_else(|_| app.path().home_dir().map(|home| home.join("Downloads")))?
        .display()
        .to_string();

    let db = Db::open(&data_dir.join("app.db"))?;
    let settings = Settings::restore(db.settings()?.as_deref(), &default_folder);
    let notifier = Notifier::new(app.handle().clone(), &data_dir);
    app.manage(Bridge::new(app.handle(), &data_dir)?);
    app.manage(Links::default());
    let tools = Tools::new(tools_dir(app)?, &data_dir);
    let downloader = Downloader::new(app.handle().clone(), db, tools, notifier, settings)?;
    app.manage(Arc::new(downloader));
    let args: Vec<String> = std::env::args().collect();
    deliver_from_args(app.handle(), &args);
    tauri::async_runtime::spawn(links::listen(app.handle().clone()));
    #[cfg(target_os = "linux")]
    desktop::setup(app)?;
    Ok(())
}

/// Sidecars are installed next to the app.
#[cfg(windows)]
fn tools_dir(_app: &App) -> Result<PathBuf, Box<dyn Error>> {
    let program = std::env::current_exe()?;
    Ok(program.parent().map(PathBuf::from).unwrap_or_default())
}

/// On Linux that would be `/usr/bin`, where they would clash with the system's
/// own ffmpeg, so they are packaged as resources.
#[cfg(target_os = "linux")]
fn tools_dir(app: &App) -> Result<PathBuf, Box<dyn Error>> {
    Ok(app.path().resource_dir()?.join("tools"))
}
