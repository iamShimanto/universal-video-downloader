export type Quality = "best" | "1080" | "720" | "480" | "360" | "mp3";
export type CookiesBrowser = "none" | "chrome" | "chromium" | "brave" | "edge" | "firefox";
export type Page = "download" | "queue" | "history" | "settings";

export interface FormatOption {
  quality: Quality;
  sizeBytes: number | null;
}

export interface VideoInfo {
  url: string;
  /** Position inside `url`, for posts whose videos have no link of their own. */
  playlistItem: number | null;
  title: string;
  uploader: string | null;
  site: string;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  formats: FormatOption[];
}

export interface PlaylistEntry {
  url: string;
  playlistItem: number | null;
  title: string | null;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
}

export interface PlaylistInfo {
  url: string;
  title: string;
  site: string;
  entries: PlaylistEntry[];
  truncated: boolean;
}

export type AnalysisResult =
  | { kind: "video"; video: VideoInfo }
  | { kind: "playlist"; playlist: PlaylistInfo };

export type AnalysisState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; result: AnalysisResult };

/** Leave `title` null for a bare link: the backend looks it up before downloading. */
export interface NewDownload {
  url: string;
  playlistItem: number | null;
  title: string | null;
  site: string | null;
  thumbnailUrl: string | null;
  quality: Quality;
  sizeBytes: number | null;
  /** The page a bare media file was found on. Some servers insist on it. */
  referer?: string | null;
}

/** A link sent by the browser extension, or given on the command line. */
export interface BrowserLink {
  url: string;
  /** Download right away in this quality, or `null` to show the video first. */
  quality: Quality | null;
  title: string | null;
  thumbnailUrl: string | null;
  referer: string | null;
}

export interface BridgeStatus {
  /** Supported browsers on this computer. */
  browsers: { name: string; registered: boolean }[];
  extensionFolder: string;
  /** `null` until the extension gets in touch. `at` is in milliseconds since the Unix epoch. */
  lastContact: { browser: string; at: number } | null;
}

/** An earlier download of the same video. */
export interface Duplicate {
  /** Milliseconds since the Unix epoch. */
  downloadedAt: number;
  sizeBytes: number;
  /** `null` when history remembers the video but its file is gone. */
  filePath: string | null;
}

export interface AddResult {
  added: number;
  skipped: number;
}

export type QueueStatus = "queued" | "downloading" | "paused" | "interrupted" | "failed";

export interface QueueProgress {
  id: number;
  percent: number;
  speedBytesPerSecond: number | null;
  etaSeconds: number | null;
  sizeBytes: number | null;
}

export interface QueueItem extends QueueProgress {
  url: string;
  title: string;
  site: string;
  thumbnailUrl: string | null;
  quality: Quality;
  status: QueueStatus;
  error: string | null;
  needsDetails: boolean;
}

export interface HistoryEntry {
  id: number;
  url: string;
  playlistItem: number | null;
  title: string;
  site: string;
  thumbnailUrl: string | null;
  quality: Quality;
  sizeBytes: number;
  filePath: string;
  /** Milliseconds since the Unix epoch. */
  downloadedAt: number;
}

export interface Settings {
  downloadFolder: string;
  defaultQuality: Quality;
  parallelDownloads: number;
  cookiesBrowser: CookiesBrowser;
  autoUpdateYtDlp: boolean;
  warnOnDuplicates: boolean;
  desktopNotifications: boolean;
  completionSound: boolean;
}

export interface SavedState {
  settings: Settings;
  queue: QueueItem[];
  history: HistoryEntry[];
}

export interface UpdateResult {
  version: string;
  updated: boolean;
}

export interface ToolVersions {
  ytDlp: string | null;
  ffmpeg: string | null;
}
