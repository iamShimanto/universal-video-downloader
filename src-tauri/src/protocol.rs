//! How the browser helper (`native-host`) and the app find and talk to each
//! other. Both programs include this file.
//!
//! The app listens on a named pipe on Windows and a Unix socket on Linux. The
//! helper sends one line of JSON and reads one line back. Unlike a local port,
//! neither can be reached by web pages.

use std::path::{Path, PathBuf};

/// Longest message accepted, far more than a link with its title needs.
pub const MAX_MESSAGE: u64 = 64 * 1024;

/// Pipes share one namespace, so the helper's folder and the user's name keep
/// different copies of the app apart.
#[cfg(windows)]
pub fn address(helper: &Path) -> PathBuf {
    use std::hash::{DefaultHasher, Hash, Hasher};

    let folder = helper.parent().unwrap_or(helper);
    let mut hasher = DefaultHasher::new();
    folder.to_string_lossy().to_lowercase().hash(&mut hasher);
    std::env::var("USERNAME").ok().hash(&mut hasher);
    format!(r"\\.\pipe\com.uvd.desktop.{:016x}", hasher.finish()).into()
}

#[cfg(unix)]
pub fn address(helper: &Path) -> PathBuf {
    helper.with_file_name("app.sock")
}

/// A file next to the helper that says where the app is. An AppImage can be
/// anywhere, and its contents move every time it starts.
#[cfg(unix)]
pub fn app_path_file(helper: &Path) -> PathBuf {
    helper.with_file_name("app-path")
}
