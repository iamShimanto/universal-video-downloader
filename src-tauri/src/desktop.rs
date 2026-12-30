//! The tray icon and the global hotkey of the Linux version.

use tauri::{
    App, AppHandle, Emitter,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

const HOTKEY: &str = "Ctrl+Alt+V";

pub fn setup(app: &App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open", true, None::<&str>)?;
    let paste = MenuItem::with_id(app, "paste", "Paste & Analyze", true, Some(HOTKEY))?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let line = PredefinedMenuItem::separator(app)?;
    let mut tray = TrayIconBuilder::new()
        .tooltip("Universal Video Downloader")
        .menu(&Menu::with_items(app, &[&open, &paste, &line, &quit])?)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => crate::show_window(app),
            "paste" => analyze_clipboard(app),
            "quit" => app.exit(0),
            _ => {}
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;

    app.handle()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())?;
    // Another program may own the hotkey, and Wayland has none for apps to
    // take. The tray menu does the same.
    let _ = app.global_shortcut().on_shortcut(HOTKEY, |app, _, event| {
        if event.state == ShortcutState::Pressed {
            analyze_clipboard(app);
        }
    });
    Ok(())
}

fn analyze_clipboard(app: &AppHandle) {
    crate::show_window(app);
    // Fails only while the window is closing.
    let _ = app.emit("analyze-clipboard", ());
}
