<div align="center">

<img src=".github/images/icon.png" width="88" alt="" />

# Universal Video Downloader

Paste a link, pick a quality, get the file. Video as MP4 or audio as MP3,<br />
from YouTube, Facebook, TikTok, Instagram, X, Vimeo and most other sites.

![Version 0.3.0](https://img.shields.io/badge/version-0.3.0-e8e8ea?labelColor=1a1a1d)
![Windows and Linux](https://img.shields.io/badge/Windows%20%7C%20Linux-e8e8ea?labelColor=1a1a1d)
![Built with Tauri 2](https://img.shields.io/badge/Tauri-2-e8e8ea?labelColor=1a1a1d)
![MIT license](https://img.shields.io/badge/license-MIT-e8e8ea?labelColor=1a1a1d)
![Powered by yt-dlp](https://img.shields.io/badge/powered%20by-yt--dlp-e8e8ea?labelColor=1a1a1d)

<img src=".github/images/queue.png" width="820" alt="The queue, with three videos downloading at once" />

</div>

## Features

**Downloading**

- Best available, 1080p, 720p, 480p, 360p or MP3, with the estimated size of each
- Up to five downloads at once, with speed and time left, and pause, resume and cancel
- Whole playlists, or just the videos you tick
- Several links at once, one per line, or drag a link onto the window
- Interrupted downloads continue after a restart, and existing files are never overwritten

**Staying organized**

- A searchable history: play a file, open its folder or download it again
- A warning before you download a video you already have
- A notification and a sound when downloads finish

**In your browser**

- A Download button on videos, a list of the videos on a page, and a right-click menu
- Works in Chrome, Edge and Brave, and in Chromium on Linux

<table>
  <tr>
    <td><img src=".github/images/history.png" alt="Download history" /></td>
    <td><img src=".github/images/duplicate.png" alt="Warning about a video that was already downloaded" /></td>
  </tr>
  <tr>
    <td align="center">Everything you downloaded</td>
    <td align="center">A check before downloading twice</td>
  </tr>
</table>

## Install

There are no ready-made downloads yet, so [build the installer](#build-the-installer) first. yt-dlp, ffmpeg and everything else the app needs are included in it.

| System | File | How |
| --- | --- | --- |
| Windows | `.msi` | Open it and follow the steps |
| Ubuntu, Debian | `.deb` | `sudo apt install ./<file>.deb` |
| Arch Linux | `.pkg.tar.zst` | `sudo pacman -U <file>.pkg.tar.zst` |
| Other Linux | `.AppImage` | `chmod +x <file>.AppImage`, then open it |

> [!NOTE]
> Linux support is new and still being tested.

## Add the browser extension

1. In the app, open **Settings**, go to **Browser Integration** and choose **Install Chrome Extension Bridge**.
2. In the browser, open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and pick the extension folder shown in the app.
4. Reload pages that were already open.

After updating the app, press the reload button on the extension's card in `chrome://extensions`.

## Videos that need you to sign in

In **Settings**, under **Account cookies**, choose the browser where you're signed in to the site. On Windows, Firefox is the most reliable, because Chrome and Edge often block access to their cookies.

## Linux notes

- **Tray icon:** the menu has Open, Paste & Analyze and Quit. GNOME needs the AppIndicator extension to show it, which Ubuntu includes.
- **Global hotkey:** <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>V</kbd> opens the app and analyzes the link you copied. This is for X11. Wayland doesn't let apps register global hotkeys, so use the tray menu there, or add a shortcut in your desktop's settings that runs `universal-video-downloader <link>`.
- **Coming to the front:** on Wayland, your desktop may show a notification instead of raising the window.
- **Snap and Flatpak browsers** are shut off from other programs, so the extension can't reach the app from them.
- **Blank window with an NVIDIA card:** start the app with `WEBKIT_DISABLE_DMABUF_RENDERER=1`.

## Development

You need [Node.js](https://nodejs.org) and [Rust](https://rustup.rs), plus:

- **Windows:** the Visual Studio C++ build tools
- **Ubuntu, Debian:** the packages listed in [scripts/linux/Dockerfile](scripts/linux/Dockerfile)
- **Arch Linux:** `sudo pacman -S --needed base-devel rustup unzip webkit2gtk-4.1 libayatana-appindicator`, then `rustup default stable`

```bash
npm install
npm run sidecars      # downloads yt-dlp, ffmpeg, ffprobe and Deno
npm run tauri dev
```

Before committing, run `npm run build`, then these in `src-tauri`:

```bash
cargo clippy --all-targets
cargo test
```

### Build the installer

| Command | Result |
| --- | --- |
| `npm run tauri build` | On Windows, an `.msi` in `src-tauri/target/release/bundle/msi` |
| `npm run build:linux` | A `.deb` and an `.AppImage` in `dist-linux`. Needs Docker, and also works on Windows |
| `npm run build:arch` | On Arch Linux, a `.pkg.tar.zst` in `dist-linux/arch`. Doesn't need Docker |

To build on Linux without Docker, run `NO_STRIP=true npm run tauri build`. Without `NO_STRIP`, the AppImage tool damages the bundled yt-dlp.

### Project layout

| Folder | Contents |
| --- | --- |
| `src` | The app's interface: React, TypeScript and Tailwind CSS |
| `src-tauri/src` | The Rust backend: analyzing, the queue, history, settings and notifications |
| `src-tauri/src/bin/native-host.rs` | The small program that connects the browser to the app |
| `extension` | The browser extension |
| `scripts` | Building the extension and the Linux packages, and fetching the bundled tools |

The extension can't talk to the app directly. The browser starts `native-host`, which passes links on over a named pipe (Windows) or a Unix socket (Linux). Web pages can't reach either one.

### Where data is kept

The data folder is `%LOCALAPPDATA%\com.uvd.desktop` on Windows and `~/.local/share/com.uvd.desktop` on Linux.

| What | Where |
| --- | --- |
| Settings, queue and history | `app.db` in the data folder |
| The copy of yt-dlp that updates itself | `bin` in the data folder |
| Browser bridge | `native-host` in the data folder |
| Unfinished downloads | `.uvd` in your download folder, removed when they finish or are cancelled |

## Credits

Built on [yt-dlp](https://github.com/yt-dlp/yt-dlp), [FFmpeg](https://ffmpeg.org), [Deno](https://deno.com) and [Tauri](https://tauri.app).

## License

[MIT](LICENSE). The installers also contain yt-dlp, FFmpeg and Deno, which keep their own licenses. The included FFmpeg builds are under the GPL.

Made for personal use. Only download videos you have the right to, and respect each site's terms.
