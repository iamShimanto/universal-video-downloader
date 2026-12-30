//! The download queue: scheduling, running yt-dlp, and reporting progress.

use std::{
    collections::HashMap,
    fs, io,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio::{
    io::{AsyncBufReadExt, AsyncRead, BufReader},
    sync::{mpsc, oneshot},
};

use crate::{
    analyzer::{self, Analysis, Quality},
    db::{Db, HistoryEntry},
    duplicates::{Duplicate, Library},
    errors::{self, Failure},
    notifier::{Notice, Notifier, OnClick},
    settings::Settings,
    tools::Tools,
};

/// Folder inside the download folder that holds unfinished files.
const PARTIAL_DIR: &str = ".uvd";

const PROGRESS_INTERVAL: Duration = Duration::from_millis(250);

/// Waits before each automatic retry.
const RETRY_DELAYS: [Duration; 2] = [Duration::from_secs(3), Duration::from_secs(10)];

const STOP_GRACE: Duration = Duration::from_millis(500);

/// Longest file name, leaving room for the folder inside Windows' 260 characters.
const MAX_NAME_CHARS: usize = 120;

/// Linux counts bytes instead, 255 at most. This leaves room for " (99).mp4".
const MAX_NAME_BYTES: usize = 240;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum QueueStatus {
    Queued,
    Downloading,
    Paused,
    Interrupted,
    Failed,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueItem {
    pub id: i64,
    url: String,
    playlist_item: Option<u32>,
    title: String,
    site: String,
    thumbnail_url: Option<String>,
    quality: Quality,
    status: QueueStatus,
    percent: f64,
    speed_bytes_per_second: Option<f64>,
    eta_seconds: Option<f64>,
    size_bytes: Option<u64>,
    error: Option<String>,
    /// Added from a bare link, so the title is looked up before downloading.
    needs_details: bool,
    /// Fixed when the download first starts, so changing the setting can't
    /// separate an item from its partial files.
    folder: Option<String>,
    /// Added with several others, so a duplicate found after looking up the
    /// title is left out without asking. Missing from queues saved by 0.1.0.
    #[serde(default)]
    skip_duplicate: bool,
    /// The page a bare media file was found on.
    referer: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewDownload {
    pub url: String,
    pub playlist_item: Option<u32>,
    pub title: Option<String>,
    pub site: Option<String>,
    pub thumbnail_url: Option<String>,
    pub quality: Quality,
    pub size_bytes: Option<u64>,
    pub referer: Option<String>,
}

#[derive(Serialize)]
pub struct AddResult {
    added: usize,
    skipped: usize,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProgressEvent {
    id: i64,
    percent: f64,
    speed_bytes_per_second: Option<f64>,
    eta_seconds: Option<f64>,
    size_bytes: Option<u64>,
}

#[derive(Clone, Serialize)]
struct FailedEvent {
    title: String,
    error: String,
}

/// What happened since the queue was last idle.
#[derive(Default)]
struct Session {
    finished: usize,
    failed: usize,
    skipped: usize,
    last_finished: Option<HistoryEntry>,
}

enum Outcome {
    Finished(HistoryEntry),
    /// Turned out to be a video the user already has.
    Duplicate,
}

struct State {
    settings: Settings,
    items: Vec<QueueItem>,
    /// Downloads with a live task. Sending (or dropping) stops the task.
    running: HashMap<i64, oneshot::Sender<()>>,
    last_id: i64,
    session: Session,
}

impl State {
    fn is_idle(&self) -> bool {
        !self
            .items
            .iter()
            .any(|item| matches!(item.status, QueueStatus::Queued | QueueStatus::Downloading))
    }
}

pub struct Downloader {
    app: AppHandle,
    db: Db,
    pub tools: Tools,
    pub notifier: Notifier,
    state: Mutex<State>,
}

impl Downloader {
    pub fn new(
        app: AppHandle,
        db: Db,
        tools: Tools,
        notifier: Notifier,
        settings: Settings,
    ) -> rusqlite::Result<Self> {
        let mut items = db.queue()?;
        for item in &mut items {
            // Nothing is running yet, so these were cut off when the app closed.
            if matches!(item.status, QueueStatus::Queued | QueueStatus::Downloading) {
                item.status = QueueStatus::Interrupted;
            }
            item.speed_bytes_per_second = None;
            item.eta_seconds = None;
        }
        let state = State {
            settings,
            last_id: items.iter().map(|item| item.id).max().unwrap_or(0),
            items,
            running: HashMap::new(),
            session: Session::default(),
        };
        Ok(Self {
            app,
            db,
            tools,
            notifier,
            state: Mutex::new(state),
        })
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn settings(&self) -> Settings {
        self.lock().settings.clone()
    }

    pub fn queue(&self) -> Vec<QueueItem> {
        self.lock().items.clone()
    }

    pub fn history(&self) -> Result<Vec<HistoryEntry>, String> {
        self.db.history().map_err(storage_error)
    }

    pub fn delete_history(&self, id: i64) -> Result<(), String> {
        self.db.delete_history(id).map_err(storage_error)
    }

    pub fn save_settings(self: &Arc<Self>, settings: Settings) -> Result<(), String> {
        let json = serde_json::to_string(&settings).map_err(|error| error.to_string())?;
        self.db.save_settings(&json).map_err(storage_error)?;
        self.lock().settings = settings;
        self.start_waiting();
        Ok(())
    }

    /// Looks for an earlier download of the same video, unless the user
    /// turned that off.
    pub fn find_duplicate(&self, new: &NewDownload) -> Result<Option<Duplicate>, String> {
        let settings = self.settings();
        if !settings.warn_on_duplicates {
            return Ok(None);
        }
        let history = self.history()?;
        let library = Library::new(&history, Path::new(&settings.download_folder));
        Ok(library.find(
            &new.url,
            new.playlist_item,
            new.quality,
            new.title.as_deref(),
        ))
    }

    /// Queues downloads. With `skip_duplicates`, videos whose file is still
    /// there are left out; if the file was deleted, the user may want it back.
    pub fn add(
        self: &Arc<Self>,
        mut downloads: Vec<NewDownload>,
        skip_duplicates: bool,
    ) -> Result<AddResult, String> {
        let settings = self.settings();
        let skip_duplicates = skip_duplicates && settings.warn_on_duplicates;
        let requested = downloads.len();
        if skip_duplicates {
            let history = self.history()?;
            let library = Library::new(&history, Path::new(&settings.download_folder));
            downloads.retain(|new| {
                let title = new.title.as_deref();
                !library
                    .find(&new.url, new.playlist_item, new.quality, title)
                    .is_some_and(|duplicate| duplicate.file_path.is_some())
            });
        }
        let result = AddResult {
            added: downloads.len(),
            skipped: requested - downloads.len(),
        };
        if downloads.is_empty() {
            return Ok(result);
        }
        {
            let mut state = self.lock();
            for new in downloads {
                // Time-based ids stay unique across restarts, which keeps old
                // partial folders from being mistaken for a new item's.
                state.last_id = now_ms().max(state.last_id + 1);
                let id = state.last_id;
                state.items.push(QueueItem {
                    id,
                    needs_details: new.title.is_none(),
                    title: new.title.unwrap_or_else(|| new.url.clone()),
                    site: new.site.unwrap_or_else(|| host(&new.url).to_owned()),
                    url: new.url,
                    playlist_item: new.playlist_item,
                    thumbnail_url: new.thumbnail_url,
                    quality: new.quality,
                    status: QueueStatus::Queued,
                    percent: 0.0,
                    speed_bytes_per_second: None,
                    eta_seconds: None,
                    size_bytes: new.size_bytes,
                    error: None,
                    folder: None,
                    skip_duplicate: skip_duplicates,
                    referer: new.referer,
                });
            }
        }
        self.publish_queue()?;
        self.start_waiting();
        Ok(result)
    }

    pub fn pause(self: &Arc<Self>, id: i64) -> Result<(), String> {
        {
            let mut state = self.lock();
            let Some(item) = state.items.iter_mut().find(|item| item.id == id) else {
                return Ok(());
            };
            item.status = QueueStatus::Paused;
            item.speed_bytes_per_second = None;
            item.eta_seconds = None;
            stop(&mut state, id);
        }
        self.end_session_quietly();
        self.publish_queue()
    }

    pub fn resume(self: &Arc<Self>, ids: &[i64]) -> Result<(), String> {
        for item in &mut self.lock().items {
            if ids.contains(&item.id) && item.status != QueueStatus::Downloading {
                item.status = QueueStatus::Queued;
                item.error = None;
            }
        }
        self.publish_queue()?;
        self.start_waiting();
        Ok(())
    }

    pub fn cancel(self: &Arc<Self>, id: i64) -> Result<(), String> {
        let folder = {
            let mut state = self.lock();
            let Some(index) = state.items.iter().position(|item| item.id == id) else {
                return Ok(());
            };
            stop(&mut state, id);
            state.items.remove(index).folder
        };
        if let Some(folder) = folder {
            tauri::async_runtime::spawn(remove_partial_files(folder, id));
        }
        self.end_session_quietly();
        self.publish_queue()
    }

    /// Saves the latest progress before the app closes.
    pub fn save_queue(&self) -> Result<(), String> {
        let items = self.queue();
        self.db.save_queue(&items).map_err(storage_error)
    }

    fn publish_queue(&self) -> Result<(), String> {
        self.emit("queue-changed", self.queue());
        self.save_queue()
    }

    fn emit(&self, event: &str, payload: impl Serialize + Clone) {
        // Fails only while the window is closing, when nobody is listening.
        let _ = self.app.emit(event, payload);
    }

    fn update(&self, id: i64, change: impl FnOnce(&mut QueueItem)) {
        if let Some(item) = self.lock().items.iter_mut().find(|item| item.id == id) {
            change(item);
        }
    }

    /// Starts queued items until every parallel slot is taken.
    fn start_waiting(self: &Arc<Self>) {
        let mut started = false;
        loop {
            let (id, stopped) = {
                let mut state = self.lock();
                let State {
                    settings,
                    items,
                    running,
                    ..
                } = &mut *state;
                if running.len() >= settings.parallel_downloads {
                    break;
                }
                // An item resumed right after a pause waits for its old task to end.
                let Some(item) = items.iter_mut().find(|item| {
                    item.status == QueueStatus::Queued && !running.contains_key(&item.id)
                }) else {
                    break;
                };
                item.status = QueueStatus::Downloading;
                let (stop, stopped) = oneshot::channel();
                running.insert(item.id, stop);
                (item.id, stopped)
            };
            started = true;
            let downloader = Arc::clone(self);
            tauri::async_runtime::spawn(async move {
                let result = tokio::select! {
                    result = downloader.download_with_retries(id) => Some(result),
                    // Dropping the download stops yt-dlp and everything it started.
                    _ = stopped => None,
                };
                if result.is_none() {
                    // Let Windows release the partial files before a resume needs them.
                    tokio::time::sleep(STOP_GRACE).await;
                }
                downloader.finish(id, result);
            });
        }
        if started {
            self.report(self.publish_queue());
        }
    }

    fn finish(self: &Arc<Self>, id: i64, result: Option<Result<Outcome, Failure>>) {
        match result {
            Some(Ok(Outcome::Duplicate)) => {
                let mut state = self.lock();
                state.items.retain(|item| item.id != id);
                state.session.skipped += 1;
            }
            Some(Ok(Outcome::Finished(entry))) => {
                {
                    let mut state = self.lock();
                    state.items.retain(|item| item.id != id);
                    state.session.finished += 1;
                    state.session.last_finished = Some(entry.clone());
                }
                self.report(self.db.add_history(&entry).map_err(storage_error));
                self.emit("download-finished", entry);
            }
            Some(Err(failure)) => {
                let mut failed = None;
                self.update(id, |item| {
                    // A pause that landed at the same moment wins.
                    if item.status == QueueStatus::Downloading {
                        item.status = QueueStatus::Failed;
                        item.error = Some(failure.message.clone());
                        item.speed_bytes_per_second = None;
                        item.eta_seconds = None;
                        failed = Some(FailedEvent {
                            title: item.title.clone(),
                            error: failure.message,
                        });
                    }
                });
                if let Some(event) = failed {
                    self.lock().session.failed += 1;
                    self.notify(failure_notice(&event.title, &event.error), None);
                    self.emit("download-failed", event);
                }
            }
            None => {}
        }
        self.lock().running.remove(&id);
        self.announce_if_idle();
        self.report(self.publish_queue());
        self.start_waiting();
    }

    /// Sums up a session once its last download has ended by itself.
    fn announce_if_idle(self: &Arc<Self>) {
        let (session, all_done, settings) = {
            let mut state = self.lock();
            if !state.is_idle() {
                return;
            }
            let stopped = state
                .items
                .iter()
                .any(|item| matches!(item.status, QueueStatus::Paused | QueueStatus::Interrupted));
            let session = std::mem::take(&mut state.session);
            (session, !stopped, state.settings.clone())
        };
        self.report_skipped(&session);
        let Some(last) = session.last_finished else {
            return;
        };
        if settings.completion_sound {
            self.notifier.play_complete_sound();
        }
        if session.finished == 1 && session.failed == 0 {
            self.notify(single_notice(&last), Some(last));
        } else {
            let notice =
                summary_notice(session.finished, session.failed, all_done, &last.file_path);
            self.notify(notice, None);
        }
    }

    /// Ends the session without a notification when the user paused or
    /// cancelled the last download: they are looking at the app already.
    fn end_session_quietly(&self) {
        let session = {
            let mut state = self.lock();
            if !state.is_idle() {
                return;
            }
            std::mem::take(&mut state.session)
        };
        self.report_skipped(&session);
    }

    fn report_skipped(&self, session: &Session) {
        if session.skipped > 0 {
            self.emit("duplicates-skipped", session.skipped);
        }
    }

    /// Shows a Windows notification if the user wants them and is busy elsewhere.
    fn notify(self: &Arc<Self>, notice: Notice, pictured: Option<HistoryEntry>) {
        if !self.settings().desktop_notifications
            || !self.notifier.in_background()
            || !self.notifier.allowed()
        {
            return;
        }
        let downloader = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            let picture = match pictured {
                Some(entry) => downloader.picture(&entry).await,
                None => None,
            };
            downloader.notifier.show(&notice, picture.as_deref());
        });
    }

    async fn picture(&self, entry: &HistoryEntry) -> Option<PathBuf> {
        let url = entry.thumbnail_url.as_deref()?;
        let path = self.notifier.picture_path(entry.id)?;
        self.tools.save_picture(url, &path).await.then_some(path)
    }

    /// Shows errors from background work, which has no caller to return them to.
    fn report(&self, result: Result<(), String>) {
        if let Err(message) = result {
            self.emit("background-error", message);
        }
    }

    async fn download_with_retries(&self, id: i64) -> Result<Outcome, Failure> {
        let mut delays = RETRY_DELAYS.iter();
        loop {
            match self.download(id).await {
                Err(failure) if failure.retryable => match delays.next() {
                    Some(delay) => tokio::time::sleep(*delay).await,
                    None => return Err(failure),
                },
                result => return result,
            }
        }
    }

    fn item(&self, id: i64) -> Result<QueueItem, Failure> {
        self.lock()
            .items
            .iter()
            .find(|item| item.id == id)
            .cloned()
            .ok_or_else(|| Failure::new("This download was cancelled."))
    }

    async fn download(&self, id: i64) -> Result<Outcome, Failure> {
        let settings = self.settings();
        if self.item(id)?.needs_details {
            self.look_up_details(id, &settings).await?;
            if self.item(id)?.skip_duplicate && self.is_duplicate(id, &settings)? {
                return Ok(Outcome::Duplicate);
            }
        }

        let mut item = self.item(id)?;
        let folder = item
            .folder
            .get_or_insert_with(|| settings.download_folder.clone())
            .clone();
        self.update(id, |item| item.folder = Some(folder.clone()));
        let partial = partial_dir(&folder, id);
        fs::create_dir_all(&partial).map_err(|error| errors::from_folder(&error, &folder))?;

        let mut args = download_args(&item, &partial);
        args.splice(0..0, settings.cookies_browser.yt_dlp_args());
        let downloaded = self.run(id, &args, item.percent).await?;

        let finished = move_to_folder(&downloaded, Path::new(&folder), &item.title)
            .map_err(|error| errors::from_folder(&error, &folder))?;
        let size_bytes = fs::metadata(&finished).map_or(0, |metadata| metadata.len());
        remove_partial_files(folder, id).await;

        Ok(Outcome::Finished(HistoryEntry {
            id,
            url: item.url,
            playlist_item: item.playlist_item,
            title: item.title,
            site: item.site,
            thumbnail_url: item.thumbnail_url,
            quality: item.quality,
            size_bytes,
            file_path: finished.display().to_string(),
            downloaded_at: now_ms(),
        }))
    }

    /// Checks again now that the title and the video's own link are known.
    fn is_duplicate(&self, id: i64, settings: &Settings) -> Result<bool, Failure> {
        let item = self.item(id)?;
        let history = self.history().map_err(Failure::new)?;
        let library = Library::new(&history, Path::new(&settings.download_folder));
        Ok(library
            .find(
                &item.url,
                item.playlist_item,
                item.quality,
                Some(&item.title),
            )
            .is_some_and(|duplicate| duplicate.file_path.is_some()))
    }

    async fn look_up_details(&self, id: i64, settings: &Settings) -> Result<(), Failure> {
        let QueueItem { url, referer, .. } = self.item(id)?;
        let cookies = settings.cookies_browser;
        match analyzer::analyze(&self.tools, &url, cookies, referer.as_deref()).await? {
            Analysis::Video { video } => {
                self.update(id, |item| {
                    item.title = video.title;
                    item.site = video.site;
                    item.url = video.url;
                    item.playlist_item = video.playlist_item;
                    item.thumbnail_url = video.thumbnail_url;
                    item.needs_details = false;
                });
                self.report(self.publish_queue());
                Ok(())
            }
            Analysis::Playlist { .. } => Err(Failure::new(
                "This link is a playlist. Paste it by itself to choose its videos.",
            )),
        }
    }

    /// Runs yt-dlp and returns the file it made.
    async fn run(&self, id: i64, args: &[String], start: f64) -> Result<PathBuf, Failure> {
        let mut child = self
            .tools
            .spawn_yt_dlp(args)
            .map_err(|error| errors::from_start(&error))?;

        // Both streams feed one channel, which closes when both have ended.
        let (sender, mut lines) = mpsc::channel(64);
        if let Some(stdout) = child.stdout().take() {
            tauri::async_runtime::spawn(forward_lines(stdout, sender.clone()));
        }
        if let Some(stderr) = child.stderr().take() {
            tauri::async_runtime::spawn(forward_lines(stderr, sender.clone()));
        }
        drop(sender);

        let mut progress = Progress::new(start);
        let mut file = None;
        let mut errors = String::new();
        let mut last_report: Option<Instant> = None;
        while let Some(line) = lines.recv().await {
            match parse_line(&line) {
                Line::File(path) => file = Some(path),
                Line::Error => {
                    errors.push_str(&line);
                    errors.push('\n');
                }
                Line::Other => {}
                Line::Progress(step) => {
                    let urgent = matches!(step, Step::Processing);
                    progress.apply(step);
                    if urgent || last_report.is_none_or(|at| at.elapsed() >= PROGRESS_INTERVAL) {
                        last_report = Some(Instant::now());
                        self.report_progress(id, &progress);
                    }
                }
            }
        }

        let status = child
            .wait()
            .await
            .map_err(|error| errors::from_start(&error))?;
        match file {
            Some(file) if status.success() => Ok(file),
            _ => Err(errors::from_yt_dlp(&errors)),
        }
    }

    fn report_progress(&self, id: i64, progress: &Progress) {
        let mut event = None;
        self.update(id, |item| {
            if item.status != QueueStatus::Downloading {
                return;
            }
            item.percent = progress.percent;
            item.speed_bytes_per_second = progress.speed;
            item.eta_seconds = progress.eta();
            item.size_bytes = progress.total().or(item.size_bytes);
            event = Some(ProgressEvent {
                id,
                percent: item.percent,
                speed_bytes_per_second: item.speed_bytes_per_second,
                eta_seconds: item.eta_seconds,
                size_bytes: item.size_bytes,
            });
        });
        if let Some(event) = event {
            self.emit("queue-progress", event);
        }
    }
}

fn single_notice(entry: &HistoryEntry) -> Notice {
    Notice {
        title: "Download complete".into(),
        body: entry.title.clone(),
        on_click: OnClick::Open(entry.file_path.clone()),
    }
}

fn failure_notice(title: &str, error: &str) -> Notice {
    Notice {
        title: format!("Download failed: {title}"),
        body: error.into(),
        on_click: OnClick::ShowApp,
    }
}

/// `all_done` is false while paused downloads remain.
fn summary_notice(finished: usize, failed: usize, all_done: bool, last_file: &str) -> Notice {
    let files = if finished == 1 {
        "1 file".to_owned()
    } else {
        format!("{finished} files")
    };
    let title = match failed {
        0 if all_done => format!("All downloads complete ({files})"),
        0 => format!("Downloads finished ({files})"),
        _ => format!("Downloads finished ({files}, {failed} failed)"),
    };
    let folder = Path::new(last_file)
        .parent()
        .map_or_else(String::new, |folder| folder.display().to_string());
    Notice {
        title,
        body: folder.clone(),
        on_click: OnClick::Open(folder),
    }
}

fn stop(state: &mut State, id: i64) {
    // The entry stays in `running` until the task has really ended. Replacing
    // the sender drops the old one, which wakes the task.
    if let Some(sender) = state.running.get_mut(&id) {
        *sender = oneshot::channel().0;
    }
}

fn download_args(item: &QueueItem, partial: &Path) -> Vec<String> {
    let mut args = item.quality.yt_dlp_args();
    args.extend(analyzer::referer_args(item.referer.as_deref()));
    args.extend(
        [
            "--no-playlist",
            "--playlist-items",
            &item.playlist_item.unwrap_or(1).to_string(),
            "--continue",
            "--newline",
            "--progress",
            "--progress-template",
            "download:uvd-progress|%(info.format_id)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s",
            "--progress-template",
            "postprocess:uvd-post|",
            "--print",
            "before_dl:uvd-total|%(filesize,filesize_approx)s",
            // JSON, because it stays plain ASCII whatever the folder is called.
            "--print",
            "after_move:uvd-file|%(filepath)j",
            "-P",
            &format!("home:{}", partial.display()),
            "-o",
            "video.%(ext)s",
            "--",
            &item.url,
        ]
        .map(str::to_owned),
    );
    args
}

#[derive(Debug, PartialEq)]
enum Step {
    /// Expected size of all streams together.
    Total(f64),
    Stream {
        format: String,
        downloaded: Option<f64>,
        total: Option<f64>,
        speed: Option<f64>,
    },
    /// Merging or converting.
    Processing,
}

#[derive(Debug, PartialEq)]
enum Line {
    Progress(Step),
    File(PathBuf),
    Error,
    Other,
}

fn parse_line(line: &str) -> Line {
    if line.starts_with("ERROR: ") {
        return Line::Error;
    }
    let Some((kind, rest)) = line.split_once('|') else {
        return Line::Other;
    };
    match kind {
        "uvd-total" => rest
            .parse()
            .map_or(Line::Other, |total| Line::Progress(Step::Total(total))),
        "uvd-post" => Line::Progress(Step::Processing),
        "uvd-file" => serde_json::from_str(rest).map_or(Line::Other, Line::File),
        "uvd-progress" => {
            // Missing values are printed as "NA", which doesn't parse.
            let mut fields = rest.split('|');
            let format = fields.next().unwrap_or_default().to_owned();
            let mut number = || fields.next().and_then(|text| text.parse::<f64>().ok());
            let (downloaded, exact, estimate, speed) = (number(), number(), number(), number());
            Line::Progress(Step::Stream {
                format,
                downloaded,
                total: exact.or(estimate),
                speed,
            })
        }
        _ => Line::Other,
    }
}

/// Combines the separate video and audio streams into one steady percentage.
struct Progress {
    percent: f64,
    speed: Option<f64>,
    expected_total: Option<f64>,
    /// Bytes from streams that came before the current one.
    earlier: f64,
    stream: Option<String>,
    stream_downloaded: f64,
    stream_total: Option<f64>,
}

impl Progress {
    fn new(start: f64) -> Self {
        Self {
            percent: start,
            speed: None,
            expected_total: None,
            earlier: 0.0,
            stream: None,
            stream_downloaded: 0.0,
            stream_total: None,
        }
    }

    fn apply(&mut self, step: Step) {
        match step {
            Step::Total(total) => self.expected_total = Some(total),
            Step::Processing => {
                self.percent = 100.0;
                self.speed = None;
            }
            Step::Stream {
                format,
                downloaded,
                total,
                speed,
            } => {
                if self.stream.as_ref() != Some(&format) {
                    self.earlier += self.stream_downloaded;
                    self.stream = Some(format);
                }
                self.stream_downloaded = downloaded.unwrap_or(0.0);
                self.stream_total = total;
                self.speed = speed;
                if let Some(total) = self.full_size() {
                    let percent = (self.earlier + self.stream_downloaded) / total * 100.0;
                    // Never step back, and leave 100 for when the file is ready.
                    self.percent = percent.min(99.0).max(self.percent);
                }
            }
        }
    }

    fn full_size(&self) -> Option<f64> {
        let known = self.stream_total.map(|total| self.earlier + total);
        match (self.expected_total, known) {
            (Some(expected), Some(known)) => Some(expected.max(known)),
            (expected, known) => expected.or(known),
        }
        .filter(|total| *total > 0.0)
    }

    fn total(&self) -> Option<u64> {
        self.full_size().map(|total| total as u64)
    }

    fn eta(&self) -> Option<f64> {
        let left = self.full_size()? - self.earlier - self.stream_downloaded;
        self.speed
            .filter(|speed| *speed > 0.0)
            .map(|speed| (left / speed).max(0.0))
    }
}

async fn forward_lines(stream: impl AsyncRead + Unpin, sender: mpsc::Sender<String>) {
    let mut lines = BufReader::new(stream).split(b'\n');
    while let Ok(Some(line)) = lines.next_segment().await {
        let line = String::from_utf8_lossy(&line).trim_end().to_owned();
        if sender.send(line).await.is_err() {
            return;
        }
    }
}

fn partial_dir(folder: &str, id: i64) -> PathBuf {
    Path::new(folder).join(PARTIAL_DIR).join(id.to_string())
}

async fn remove_partial_files(folder: String, id: i64) {
    let dir = partial_dir(&folder, id);
    // Windows keeps files locked for a moment after a stopped process ends.
    for _ in 0..20 {
        match fs::remove_dir_all(&dir) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => {
                tokio::time::sleep(Duration::from_millis(250)).await;
            }
            _ => break,
        }
    }
    // Only succeeds once no other download is using it.
    let _ = fs::remove_dir(Path::new(&folder).join(PARTIAL_DIR));
}

/// Moves a finished file next to the user's other downloads without ever
/// replacing one: "Title.mp4", then "Title (1).mp4", "Title (2).mp4".
fn move_to_folder(file: &Path, folder: &Path, title: &str) -> io::Result<PathBuf> {
    // One move at a time, so two downloads can't settle on the same name.
    static MOVING: Mutex<()> = Mutex::new(());
    let _guard = MOVING.lock().unwrap_or_else(PoisonError::into_inner);

    let name = safe_file_name(title);
    let extension = file
        .extension()
        .map_or_else(|| "mp4".into(), |extension| extension.to_string_lossy());
    let mut target = folder.join(format!("{name}.{extension}"));
    let mut copy = 0;
    while target.exists() {
        copy += 1;
        target = folder.join(format!("{name} ({copy}).{extension}"));
    }
    fs::rename(file, &target)?;
    Ok(target)
}

pub fn safe_file_name(title: &str) -> String {
    const RESERVED: [&str; 4] = ["con", "prn", "aux", "nul"];

    let cleaned: String = title
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => ' ',
            c if c.is_control() => ' ',
            c => c,
        })
        .collect();
    let words = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut short: String = words.chars().take(MAX_NAME_CHARS).collect();
    if cfg!(target_os = "linux") {
        short.truncate(short.floor_char_boundary(MAX_NAME_BYTES));
    }
    // Windows drops trailing dots and spaces, so the saved name would differ.
    let name = short.trim_matches([' ', '.']);

    let base = name
        .split('.')
        .next()
        .unwrap_or_default()
        .trim()
        .to_lowercase();
    let is_port = matches!(base.strip_prefix("com").or(base.strip_prefix("lpt")),
        Some(digit) if digit.len() == 1 && digit.chars().all(|c| c.is_ascii_digit()));
    if name.is_empty() {
        "video".into()
    } else if RESERVED.contains(&base.as_str()) || is_port {
        format!("_{name}")
    } else {
        name.into()
    }
}

fn host(url: &str) -> &str {
    let rest = url.split_once("://").map_or(url, |(_, rest)| rest);
    let host = rest.split(['/', '?', '#']).next().unwrap_or(rest);
    host.strip_prefix("www.").unwrap_or(host)
}

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_millis() as i64)
}

fn storage_error(error: rusqlite::Error) -> String {
    format!("Can't save your data: {error}")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn percent_after(progress: &mut Progress, line: &str) -> f64 {
        let Line::Progress(step) = parse_line(line) else {
            panic!("not a progress line: {line}");
        };
        progress.apply(step);
        progress.percent
    }

    #[test]
    fn combines_video_and_audio_progress() {
        let mut progress = Progress::new(0.0);
        assert_eq!(percent_after(&mut progress, "uvd-total|1000"), 0.0);
        assert_eq!(
            percent_after(&mut progress, "uvd-progress|397|400|800|NA|100"),
            40.0
        );
        assert_eq!(progress.eta(), Some(6.0));
        assert_eq!(
            percent_after(&mut progress, "uvd-progress|397|800|800|NA|NA"),
            80.0
        );
        assert_eq!(
            percent_after(&mut progress, "uvd-progress|140|100|200|NA|50"),
            90.0
        );
        assert_eq!(
            percent_after(&mut progress, "uvd-progress|140|200|200|NA|NA"),
            99.0
        );
        assert_eq!(percent_after(&mut progress, "uvd-post|"), 100.0);
    }

    #[test]
    fn progress_without_known_size_or_after_resume() {
        let mut unknown = Progress::new(0.0);
        percent_after(&mut unknown, "uvd-progress|0|50|NA|NA|10");
        assert_eq!((unknown.percent, unknown.eta()), (0.0, None));

        let mut resumed = Progress::new(60.0);
        assert_eq!(
            percent_after(&mut resumed, "uvd-progress|140|1|10|NA|NA"),
            60.0
        );
    }

    #[test]
    fn reads_other_output_lines() {
        assert_eq!(
            parse_line(r#"uvd-file|"D:\\\u098f\\video.mp4""#),
            Line::File(PathBuf::from("D:\\এ\\video.mp4"))
        );
        assert_eq!(parse_line("ERROR: a | b"), Line::Error);
        assert_eq!(parse_line("[download] something"), Line::Other);
        assert_eq!(parse_line("uvd-total|NA"), Line::Other);
    }

    #[test]
    fn long_names_can_be_saved() {
        let dir = tempfile::tempdir().unwrap();
        let name = safe_file_name(&"ভিডিও ".repeat(60));
        assert!(name.chars().count() > 60);
        fs::write(dir.path().join(format!("{name} (99).mp4")), "").unwrap();
    }

    #[test]
    fn file_names_are_safe_on_windows() {
        assert_eq!(
            safe_file_name("AC/DC: \"Live\"?  50% | HD..."),
            "AC DC Live 50% HD"
        );
        assert_eq!(safe_file_name("একাকী মন"), "একাকী মন");
        assert_eq!(safe_file_name("???"), "video");
        assert_eq!(safe_file_name("con.txt"), "_con.txt");
        assert_eq!(safe_file_name("COM1"), "_COM1");
        assert_eq!(safe_file_name("Common sense"), "Common sense");
        assert_eq!(
            safe_file_name(&"k".repeat(300)).chars().count(),
            MAX_NAME_CHARS
        );
    }

    #[test]
    fn never_overwrites_an_existing_file() {
        let dir = tempfile::tempdir().unwrap();
        let mut names = Vec::new();
        for content in ["a", "b", "c"] {
            let source = dir.path().join("video.mp4");
            fs::write(&source, content).unwrap();
            let target = move_to_folder(&source, dir.path(), "My: clip").unwrap();
            assert_eq!(fs::read_to_string(&target).unwrap(), content);
            names.push(target.file_name().unwrap().to_string_lossy().into_owned());
        }
        assert_eq!(names, ["My clip.mp4", "My clip (1).mp4", "My clip (2).mp4"]);
    }

    #[test]
    fn summary_says_what_really_happened() {
        let folder = Path::new("Videos").join("New");
        let file = folder.join("a.mp4").display().to_string();
        let title =
            |finished, failed, all_done| summary_notice(finished, failed, all_done, &file).title;
        assert_eq!(title(3, 0, true), "All downloads complete (3 files)");
        assert_eq!(title(2, 0, false), "Downloads finished (2 files)");
        assert_eq!(title(1, 2, true), "Downloads finished (1 file, 2 failed)");
        let notice = summary_notice(3, 0, true, &file);
        assert_eq!(notice.on_click, OnClick::Open(folder.display().to_string()));
    }

    #[test]
    fn reads_queue_items_saved_by_the_first_version() {
        let saved = r#"{"id":1,"url":"https://youtu.be/a","playlistItem":null,"title":"A",
            "site":"YouTube","thumbnailUrl":null,"quality":"720","status":"paused",
            "percent":12.5,"speedBytesPerSecond":null,"etaSeconds":null,"sizeBytes":null,
            "error":null,"needsDetails":false,"folder":"D:\\Videos"}"#;
        let item: QueueItem = serde_json::from_str(saved).unwrap();
        assert!(!item.skip_duplicate);
    }

    #[test]
    fn finds_the_host() {
        assert_eq!(host("https://www.youtube.com/watch?v=1"), "youtube.com");
        assert_eq!(host("https://youtu.be"), "youtu.be");
    }
}
