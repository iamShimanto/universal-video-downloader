use std::path::PathBuf;

use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_shell::ShellExt;

/// Versions of the bundled tools. `None` means the tool is missing or won't run.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolVersions {
    yt_dlp: Option<String>,
    ffmpeg: Option<String>,
}

#[tauri::command]
pub async fn tool_versions(app: AppHandle) -> ToolVersions {
    ToolVersions {
        yt_dlp: first_line(&app, "yt-dlp", "--version").await,
        ffmpeg: first_line(&app, "ffmpeg", "-version")
            .await
            .and_then(|line| ffmpeg_version(&line)),
    }
}

/// Bytes available to the user on the drive that holds `path`.
#[tauri::command]
pub async fn free_space(path: PathBuf) -> Result<u64, String> {
    fs4::available_space(&path)
        .map_err(|error| format!("Can't read free space for {}: {error}", path.display()))
}

async fn first_line(app: &AppHandle, tool: &str, flag: &str) -> Option<String> {
    let command = app.shell().sidecar(tool).ok()?;
    let output = command.arg(flag).output().await.ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    stdout.lines().next().map(|line| line.trim().to_owned())
}

/// "ffmpeg version 9.1-essentials_build-www.gyan.dev Copyright ..." becomes "9.1".
fn ffmpeg_version(line: &str) -> Option<String> {
    let version = line.strip_prefix("ffmpeg version ")?;
    version.split(['-', ' ']).next().map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::ffmpeg_version;

    #[test]
    fn reads_version_number_from_ffmpeg_banner() {
        let banner = "ffmpeg version 9.1-essentials_build-www.gyan.dev Copyright (c) 2000-2026";
        assert_eq!(ffmpeg_version(banner).as_deref(), Some("9.1"));
        assert_eq!(ffmpeg_version("something else"), None);
    }
}
