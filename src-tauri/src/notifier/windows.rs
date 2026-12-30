//! This talks to Windows directly instead of through Tauri's notification
//! plugin, which on Windows can't show a picture, can't tell whether the user
//! has turned notifications off, and stops noticing clicks once the banner
//! has moved to the notification center.

use std::path::Path;

use tauri::AppHandle;
use tauri_winrt_notification::Toast;
use windows::{
    UI::Notifications::{NotificationSetting, ToastNotificationManager},
    Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_MEMORY, SND_NODEFAULT},
    core::{HSTRING, PCWSTR},
};

use super::{Notice, follow_click};

/// Windows has no permission prompt for desktop apps. The user can only
/// turn notifications off in Windows Settings, and this reads that choice.
pub fn allowed(app: &AppHandle) -> bool {
    ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(app_id(app)))
        .and_then(|notifier| notifier.Setting())
        // Windows reports an error until an app has shown its first one.
        .map_or(true, |setting| setting == NotificationSetting::Enabled)
}

pub fn show(app: &AppHandle, notice: &Notice, picture: Option<&Path>) {
    let on_click = notice.on_click.clone();
    let clicked = app.clone();
    let mut toast = Toast::new(&app_id(app))
        .title(&notice.title)
        .text1(&notice.body)
        // The app plays its own sound, which has its own setting.
        .sound(None)
        .on_activated(move |_| {
            let (app, on_click) = (clicked.clone(), on_click.clone());
            // Opening a file can take a moment; Windows expects a quick answer.
            std::thread::spawn(move || follow_click(&app, &on_click));
            Ok(())
        });
    if let Some(picture) = picture {
        toast = toast.hero(picture, "");
    }
    // The same news is already in the app as an in-app message.
    let _ = toast.show();
}

/// `sound` is a whole WAV file.
pub fn play(sound: &'static [u8]) {
    let sound = PCWSTR(sound.as_ptr().cast());
    // SAFETY: with SND_MEMORY the pointer is read as a WAV file in memory. The
    // bytes are static, so they outlive the playback SND_ASYNC leaves running.
    let _ = unsafe { PlaySoundW(sound, None, SND_MEMORY | SND_ASYNC | SND_NODEFAULT) };
}

/// Windows only shows notifications from apps it knows. The installer registers
/// this app's id; a development build borrows PowerShell's.
fn app_id(app: &AppHandle) -> String {
    let in_development = std::env::current_exe().is_ok_and(|exe| {
        exe.parent()
            .is_some_and(|dir| dir.ends_with(r"target\debug") || dir.ends_with(r"target\release"))
    });
    if in_development {
        Toast::POWERSHELL_APP_ID.to_owned()
    } else {
        app.config().identifier.clone()
    }
}
