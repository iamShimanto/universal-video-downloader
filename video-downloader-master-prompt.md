# MASTER PROMPT — Universal Video Downloader (Windows Desktop App)

Copy everything below and give it to Claude.

---

Build me a production-grade Windows desktop app: **Universal Video Downloader** for personal use. Paste any video link (YouTube, Facebook, TikTok, Instagram, X, Vimeo, any website) and download it in chosen quality (MP4) or audio only (MP3).

## Tech Stack (use latest stable versions, check official docs)
- **Tauri 2** (Rust backend + WebView frontend) — small binary, low RAM
- **React + TypeScript + Tailwind CSS** (latest stable)
- **yt-dlp** bundled as sidecar binary (download engine, 1800+ sites)
- **ffmpeg** bundled as sidecar binary (merge video+audio, MP3 extract)
- **SQLite** for download history + settings

## Core Features
1. **Link Analyzer** — paste URL → run `yt-dlp -j` → show thumbnail, title, duration, uploader, and format list with quality + file size
2. **Format Picker** — Best / 1080p / 720p / 480p / 360p / Audio MP3, each showing estimated size
3. **Download Queue** — max 3 parallel (configurable), pause / resume / cancel per item, live progress bar with speed + ETA (parse yt-dlp `--progress-template` output), auto-retry on failure
4. **Playlist Support** — detect playlist, list all entries with checkboxes, download selected/all
5. **Batch Paste** — paste multiple links at once (one per line), all queued
6. **Cookies Support** — settings option `--cookies-from-browser chrome/edge/firefox` for login-required videos (Facebook private, age-restricted YouTube)
7. **History** — SQLite-backed: thumbnail, title, source site, size, date; search, open file, open folder, re-download, delete entry
8. **Settings** — download folder picker, default quality, parallel count, cookies browser, yt-dlp auto-update on start toggle
9. **Clipboard Watch** — when app focused and clipboard contains a video URL, show "Paste & Analyze" suggestion chip
10. **Drag & Drop** — drop a link/text onto window to analyze

## yt-dlp Commands (use these patterns)
```bash
# Analyze single
yt-dlp -j --no-playlist <url>
# Analyze playlist (flat)
yt-dlp -j --flat-playlist <url>
# Best MP4
yt-dlp -f "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b" --merge-output-format mp4 -o "%(title)s.%(ext)s" <url>
# Capped quality (e.g. 720)
yt-dlp -f "bv*[height<=720]+ba/b[height<=720]" --merge-output-format mp4 <url>
# MP3
yt-dlp -x --audio-format mp3 --audio-quality 0 <url>
# Progress (parse stdout lines)
--progress-template "download:%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress._total_bytes_str)s"
# Cookies
--cookies-from-browser chrome
```
- Sanitize output filenames, never overwrite (append ` (1)`, ` (2)`)
- `--continue` for resume support

## UI / Design — PREMIUM, this matters most
Design language: **Platinum Mono premium dark**
- Background `#101012`, card/surface `#1A1A1D`, elevated surface `#222226`
- Primary text platinum `#E8E8EA`, secondary text `#9C9CA3`, muted `#6B6B72`
- Hairline borders `#2A2A2E` (1px), NO gradients, NO glow, NO purple/blue "AI colour"
- Accent: platinum white for primary actions (filled button = `#E8E8EA` bg, `#101012` text); success green `#4ADE80` sparingly, error red `#F87171` sparingly
- Font: Inter (or system UI), weight max semibold 600 — never bold 700+
- Radius: cards 14px, buttons/inputs 10px, chips full-round
- Spacing: generous, 8px grid; content max-width comfortable, never cramped, no empty dead space
- Sidebar layout: left sidebar (logo + nav: Download, Queue, History, Settings; bottom: storage/yt-dlp version), main content right
- Micro-interactions: smooth 150–200ms transitions, hover states on every interactive element, skeleton loading while analyzing, animated progress bars (smooth width transition), thumbnail fade-in
- Toast notifications (bottom-right) for download complete / errors — never inline banners
- Empty states with icon + helpful text (no blank screens)
- Custom scrollbar, thin, dark
- Icons: Lucide (consistent stroke), never emoji as icons
- Window: custom title bar matching theme, min size 960×640, remember window size/position

### Screens
1. **Download (home)** — hero paste box (large, centered-top), Analyze button, clipboard suggestion chip; after analyze: video card (thumbnail left, title/meta right) + quality option rows (radio-style, size shown) + big Download button; below: "Recent" strip
2. **Queue** — active downloads as cards: thumbnail, title, progress bar, %/speed/ETA, pause/cancel buttons; queued items below; completed today section
3. **History** — searchable list/grid toggle, each row: thumbnail, title, site badge (YouTube/Facebook/etc.), size, date, actions (open, folder, re-download, delete)
4. **Settings** — grouped cards: Downloads (folder, quality, parallel), Account/Cookies (browser select), Updates (yt-dlp version + update now), About

## Code Quality Rules
- Component-based, clean layered structure — no dead code, no dummy/placeholder code
- Rust: separate modules `commands.rs`, `downloader.rs` (process mgmt + progress parsing), `db.rs` (SQLite), `settings.rs`
- React: components / pages / lib separation, typed Tauri command wrappers, no `any`
- Proper error handling everywhere: invalid URL, unsupported site, network fail, disk full, yt-dlp missing — each with a clear user-facing message
- All settings persisted; app state restored on restart (queue items marked interrupted can resume)
- Read all code you write before calling it done; build must pass with zero warnings ideally

## Build Phases (do in order, verify each before next)
1. Tauri + React + Tailwind setup, sidecar binaries (yt-dlp, ffmpeg), theme + sidebar shell + all 4 screens as UI
2. Analyze flow (yt-dlp -j → video card + formats)
3. Single download with live progress + toast + history save
4. Queue (parallel, pause/cancel), batch paste, playlist
5. MP3 mode, cookies setting, settings persistence
6. Polish: animations, empty states, error states, clipboard chip
7. Package Windows installer (.msi) via Tauri bundler; final test: YouTube, Facebook, TikTok links


Start with Phase 1 and show me the running app screenshot/structure before continuing.
