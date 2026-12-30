import type { Quality } from "./types";

const QUALITY_LABELS: Record<Quality, string> = {
  best: "Best available",
  "1080": "1080p",
  "720": "720p",
  "480": "480p",
  "360": "360p",
  mp3: "Audio only",
};

export const qualityLabel = (quality: Quality) => QUALITY_LABELS[quality];

const QUALITIES: readonly Quality[] = ["best", "1080", "720", "480", "360", "mp3"];

export const QUALITY_OPTIONS = QUALITIES.map((value) => ({ value, label: qualityLabel(value) }));

export const containerLabel = (quality: Quality) => (quality === "mp3" ? "MP3" : "MP4");

/** For example "1080p MP4", or "MP3" for audio. */
export const formatLabel = (quality: Quality) =>
  quality === "mp3" ? "MP3" : `${qualityLabel(quality)} MP4`;

export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit >= 2 && value < 100 ? 1 : 0;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.round(totalSeconds);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
}

export function isToday(timestamp: number): boolean {
  return new Date(timestamp).toDateString() === new Date().toDateString();
}

export const formatDay = (timestamp: number) =>
  new Date(timestamp).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  if (isToday(timestamp)) {
    return `Today, ${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  }
  return formatDay(timestamp);
}
