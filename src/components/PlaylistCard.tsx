import { Check, Download, Minus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { downloadPlaylist } from "../lib/actions";
import { formatDuration, QUALITY_OPTIONS } from "../lib/format";
import { useApp } from "../lib/store";
import type { PlaylistEntry, PlaylistInfo } from "../lib/types";
import { Button } from "./Button";
import { Select } from "./Select";
import { SiteBadge } from "./SiteBadge";
import { Thumbnail } from "./Thumbnail";

export function PlaylistCard({ playlist }: { playlist: PlaylistInfo }) {
  const { entries } = playlist;
  const [quality, setQuality] = useState(useApp.getState().settings.defaultQuality);
  const [selected, setSelected] = useState<ReadonlySet<PlaylistEntry>>(() => new Set(entries));
  const allSelected = selected.size === entries.length;

  const toggle = (entry: PlaylistEntry) => {
    const next = new Set(selected);
    if (!next.delete(entry)) next.add(entry);
    setSelected(next);
  };

  return (
    <section className="animate-fade-in rounded-card border border-line bg-surface">
      <div className="p-5">
        <h2 className="line-clamp-2 text-lg leading-7 font-semibold select-text">
          {playlist.title}
        </h2>
        <div className="mt-2 flex items-center gap-3 text-secondary">
          <SiteBadge site={playlist.site} />
          {playlist.truncated ? `First ${entries.length} videos` : countLabel(entries.length)}
        </div>
      </div>

      <div className="border-y border-line px-2 py-1">
        <CheckRow
          state={allSelected ? "all" : selected.size > 0 ? "some" : "none"}
          onToggle={() => setSelected(new Set(allSelected ? [] : entries))}
        >
          <span className="font-medium">Select all</span>
          <span className="ml-auto text-secondary tabular-nums">{selected.size} selected</span>
        </CheckRow>
      </div>

      <ul className="max-h-96 overflow-y-auto p-2">
        {entries.map((entry, index) => (
          <li key={index} className="[contain-intrinsic-height:56px] [content-visibility:auto]">
            <CheckRow
              state={selected.has(entry) ? "all" : "none"}
              onToggle={() => toggle(entry)}
            >
              <Thumbnail url={entry.thumbnailUrl} className="w-18" />
              <span className="min-w-0 flex-1 truncate">{entry.title ?? entry.url}</span>
              {entry.durationSeconds !== null && (
                <span className="text-secondary tabular-nums">
                  {formatDuration(entry.durationSeconds)}
                </span>
              )}
            </CheckRow>
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-end gap-3 border-t border-line p-5">
        <Select
          label="Quality for these videos"
          value={quality}
          options={QUALITY_OPTIONS}
          onChange={setQuality}
        />
        <Button
          variant="primary"
          size="lg"
          icon={Download}
          disabled={selected.size === 0}
          onClick={() =>
            void downloadPlaylist(
              playlist,
              entries.filter((entry) => selected.has(entry)),
              quality,
            )
          }
        >
          Download {countLabel(selected.size)}
        </Button>
      </div>
    </section>
  );
}

const countLabel = (count: number) => (count === 1 ? "1 video" : `${count} videos`);

interface CheckRowProps {
  state: "all" | "some" | "none";
  onToggle: () => void;
  children: ReactNode;
}

function CheckRow({ state, onToggle, children }: CheckRowProps) {
  const Mark = state === "all" ? Check : Minus;

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === "some" ? "mixed" : state === "all"}
      onClick={onToggle}
      className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 py-1.5 text-left transition -outline-offset-2 hover:bg-elevated/60"
    >
      <span
        className={`grid size-[18px] shrink-0 place-items-center rounded-[5px] border transition ${
          state === "none" ? "border-muted" : "border-platinum bg-platinum text-canvas"
        }`}
      >
        {state !== "none" && <Mark size={13} strokeWidth={3} />}
      </span>
      {children}
    </button>
  );
}
