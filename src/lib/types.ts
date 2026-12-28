export type Quality = "best" | "1080" | "720" | "480" | "360" | "mp3";
export type CookiesBrowser = "none" | "chrome" | "edge" | "firefox";
export type Page = "download" | "queue" | "history" | "settings";

export interface FormatOption {
  quality: Quality;
  sizeBytes: number | null;
}

export interface VideoInfo {
  url: string;
  title: string;
  uploader: string | null;
  site: string;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  formats: FormatOption[];
}

export type Analysis =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; video: VideoInfo };

export type QueueStatus = "queued" | "downloading" | "paused" | "interrupted" | "failed";

export interface QueueItem {
  id: string;
  url: string;
  title: string;
  site: string;
  thumbnailUrl: string | null;
  quality: Quality;
  status: QueueStatus;
  percent: number;
  speedBytesPerSecond: number | null;
  etaSeconds: number | null;
  sizeBytes: number | null;
  error: string | null;
}

export interface HistoryEntry {
  id: string;
  url: string;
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
  downloadFolder: string | null;
  defaultQuality: Quality;
  parallelDownloads: number;
  cookiesBrowser: CookiesBrowser;
  autoUpdateYtDlp: boolean;
}

export interface ToolVersions {
  ytDlp: string | null;
  ffmpeg: string | null;
}
