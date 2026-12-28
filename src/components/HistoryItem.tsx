import { FolderOpen, Play, RotateCw, Trash2 } from "lucide-react";
import { downloadAgain, openContainingFolder, openDownloadedFile } from "../lib/actions";
import { formatBytes, formatDate } from "../lib/format";
import { useApp } from "../lib/store";
import type { HistoryEntry } from "../lib/types";
import { IconButton } from "./Button";
import { SiteBadge } from "./SiteBadge";
import { Thumbnail } from "./Thumbnail";

interface HistoryItemProps {
  entry: HistoryEntry;
}

export function HistoryRow({ entry }: HistoryItemProps) {
  return (
    <li className="flex items-center gap-4 p-3 transition hover:bg-elevated/40">
      <Thumbnail url={entry.thumbnailUrl} audio={entry.quality === "mp3"} className="w-24" />
      <div className="min-w-0 flex-1">
        <h3 className="truncate font-medium" title={entry.title}>
          {entry.title}
        </h3>
        <Details entry={entry} />
      </div>
      <Actions entry={entry} />
    </li>
  );
}

export function HistoryTile({ entry }: HistoryItemProps) {
  return (
    <li className="flex flex-col rounded-card border border-line bg-surface p-3 transition hover:border-muted">
      <Thumbnail url={entry.thumbnailUrl} audio={entry.quality === "mp3"} className="w-full" />
      <h3 className="mt-3 line-clamp-2 min-h-10 px-1 leading-5 font-medium" title={entry.title}>
        {entry.title}
      </h3>
      <div className="mb-3 px-1">
        <Details entry={entry} />
      </div>
      <div className="mt-auto border-t border-line pt-2">
        <Actions entry={entry} />
      </div>
    </li>
  );
}

function Details({ entry }: HistoryItemProps) {
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-secondary tabular-nums">
      <SiteBadge site={entry.site} />
      <span>{formatBytes(entry.sizeBytes)}</span>
      <span>{formatDate(entry.downloadedAt)}</span>
    </div>
  );
}

function Actions({ entry }: HistoryItemProps) {
  const removeHistoryEntry = useApp((state) => state.removeHistoryEntry);

  return (
    <div className="flex">
      <IconButton
        icon={Play}
        label="Open file"
        onClick={() => void openDownloadedFile(entry.filePath)}
      />
      <IconButton
        icon={FolderOpen}
        label="Open folder"
        onClick={() => void openContainingFolder(entry.filePath)}
      />
      <IconButton
        icon={RotateCw}
        label="Download again"
        onClick={() => downloadAgain(entry.url, entry.quality)}
      />
      <IconButton
        icon={Trash2}
        label="Remove from history"
        danger
        onClick={() => removeHistoryEntry(entry.id)}
      />
    </div>
  );
}
