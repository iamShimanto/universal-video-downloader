import { Pause, Play, RotateCw, X } from "lucide-react";
import { cancelDownload, pauseDownload, resumeDownloads } from "../lib/actions";
import { formatBytes, formatDuration, formatLabel } from "../lib/format";
import type { QueueItem, QueueStatus } from "../lib/types";
import { IconButton } from "./Button";
import { SiteBadge } from "./SiteBadge";
import { Thumbnail } from "./Thumbnail";

export function QueueCard({ item }: { item: QueueItem }) {
  return (
    <li className="flex items-center gap-5 rounded-card border border-line bg-surface p-4 transition hover:border-muted">
      <Thumbnail url={item.thumbnailUrl} audio={item.quality === "mp3"} className="w-36" />

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-center gap-3">
          <h3 className="truncate font-medium" title={item.title}>
            {item.title}
          </h3>
          <SiteBadge site={item.site} />
        </div>
        {item.status !== "queued" && (
          <ProgressBar percent={item.percent} title={item.title} status={item.status} />
        )}
        <div className="flex justify-between gap-4 text-[13px] text-secondary tabular-nums">
          <StatusText item={item} />
          <span className="shrink-0">
            {formatLabel(item.quality)}
            {item.sizeBytes !== null && `, ${formatBytes(item.sizeBytes)}`}
          </span>
        </div>
      </div>

      <div className="flex">
        <PrimaryControl item={item} />
        <IconButton icon={X} label="Cancel" danger onClick={() => void cancelDownload(item.id)} />
      </div>
    </li>
  );
}

function PrimaryControl({ item }: { item: QueueItem }) {
  switch (item.status) {
    case "downloading":
      return <IconButton icon={Pause} label="Pause" onClick={() => void pauseDownload(item.id)} />;
    case "paused":
    case "interrupted":
      return <IconButton icon={Play} label="Resume" onClick={() => void resumeDownloads([item.id])} />;
    case "failed":
      return <IconButton icon={RotateCw} label="Try again" onClick={() => void resumeDownloads([item.id])} />;
    case "queued":
      return null;
  }
}

function StatusText({ item }: { item: QueueItem }) {
  switch (item.status) {
    case "queued":
      return <span>Waiting for a free slot</span>;
    case "paused":
      return <span>Paused at {Math.round(item.percent)}%</span>;
    case "interrupted":
      return <span>Interrupted at {Math.round(item.percent)}%. Resume to continue.</span>;
    case "failed":
      return <span className="text-danger">{item.error ?? "Download failed"}</span>;
    case "downloading":
      if (item.needsDetails) return <span>Getting video details</span>;
      if (item.percent >= 100) return <span>Finishing up</span>;
      return (
        <span className="flex gap-4">
          <span className="w-9 font-medium text-platinum">{Math.round(item.percent)}%</span>
          {item.speedBytesPerSecond !== null && (
            <span className="w-20">{formatBytes(item.speedBytesPerSecond)}/s</span>
          )}
          {item.etaSeconds !== null && <span>{formatDuration(item.etaSeconds)} left</span>}
        </span>
      );
  }
}

interface ProgressBarProps {
  percent: number;
  title: string;
  status: QueueStatus;
}

function ProgressBar({ percent, title, status }: ProgressBarProps) {
  const fill =
    status === "downloading" ? "bg-platinum" : status === "failed" ? "bg-danger" : "bg-muted";

  return (
    <div
      role="progressbar"
      aria-label={title}
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-1.5 overflow-hidden rounded-full bg-elevated"
    >
      <div
        className={`h-full rounded-full transition-[width,background-color] duration-200 ease-linear ${fill}`}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
