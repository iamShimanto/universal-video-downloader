import { Download, ListVideo } from "lucide-react";
import { useState } from "react";
import { analyze, downloadVideo } from "../lib/actions";
import { containerLabel, formatBytes, formatDuration, qualityLabel } from "../lib/format";
import { useApp } from "../lib/store";
import type { FormatOption, Quality, VideoInfo } from "../lib/types";
import { Button } from "./Button";
import { SiteBadge } from "./SiteBadge";
import { Thumbnail } from "./Thumbnail";

interface VideoCardProps {
  video: VideoInfo;
  /** Set when the pasted link also named the playlist this video belongs to. */
  playlistUrl: string | null;
}

export function VideoCard({ video, playlistUrl }: VideoCardProps) {
  const defaultQuality = useApp((state) => state.settings.defaultQuality);
  const [picked, setPicked] = useState<Quality | null>(null);
  // The preferred quality may not exist for this video, so fall back to the first one offered.
  const selected =
    video.formats.find((format) => format.quality === (picked ?? defaultQuality)) ??
    video.formats[0];

  return (
    <section className="animate-fade-in rounded-card border border-line bg-surface">
      <div className="flex gap-6 p-5">
        <Thumbnail url={video.thumbnailUrl} className="w-64" />
        <div className="flex min-w-0 flex-col items-start py-1">
          <h2 className="line-clamp-3 text-lg leading-7 font-semibold select-text">
            {video.title}
          </h2>
          {video.uploader && <p className="mt-1 text-secondary">{video.uploader}</p>}
          <div className="mt-auto flex items-center gap-3 pt-3">
            <SiteBadge site={video.site} />
            {video.durationSeconds !== null && (
              <span className="text-secondary tabular-nums">
                {formatDuration(video.durationSeconds)}
              </span>
            )}
          </div>
        </div>
      </div>

      <fieldset className="border-t border-line p-2">
        <legend className="sr-only">Quality</legend>
        {video.formats.map((format) => (
          <QualityRow
            key={format.quality}
            format={format}
            checked={format === selected}
            onSelect={() => setPicked(format.quality)}
          />
        ))}
      </fieldset>

      <div className="flex justify-end gap-3 border-t border-line p-5">
        {playlistUrl !== null && (
          <Button size="lg" icon={ListVideo} onClick={() => void analyze(playlistUrl)}>
            Show whole playlist
          </Button>
        )}
        <Button
          variant="primary"
          size="lg"
          icon={Download}
          disabled={selected === undefined}
          onClick={() => selected && void downloadVideo(video, selected)}
        >
          Download {selected && containerLabel(selected.quality)}
        </Button>
      </div>
    </section>
  );
}

interface QualityRowProps {
  format: FormatOption;
  checked: boolean;
  onSelect: () => void;
}

function QualityRow({ format, checked, onSelect }: QualityRowProps) {
  return (
    <label
      className={`flex h-11 cursor-pointer items-center gap-3 rounded-control px-3 transition has-focus-visible:outline-2 has-focus-visible:outline-secondary ${
        checked ? "bg-elevated" : "hover:bg-elevated/60"
      }`}
    >
      <input
        type="radio"
        name="quality"
        checked={checked}
        onChange={onSelect}
        className="size-[18px] appearance-none rounded-full border border-muted transition-all outline-none checked:border-[5px] checked:border-platinum"
      />
      <span className="w-32 font-medium">{qualityLabel(format.quality)}</span>
      <span className="text-secondary">{containerLabel(format.quality)}</span>
      <span className="ml-auto text-secondary tabular-nums">
        {format.sizeBytes === null ? "Size unknown" : `About ${formatBytes(format.sizeBytes)}`}
      </span>
    </label>
  );
}

export function VideoCardSkeleton() {
  return (
    <section
      aria-label="Analyzing link"
      aria-busy="true"
      className="animate-pulse rounded-card border border-line bg-surface"
    >
      <div className="flex gap-6 p-5">
        <div className="aspect-video w-64 rounded-control bg-elevated" />
        <div className="flex flex-1 flex-col gap-3 py-2">
          <div className="h-5 w-4/5 rounded bg-elevated" />
          <div className="h-5 w-1/2 rounded bg-elevated" />
          <div className="mt-auto h-5 w-32 rounded-full bg-elevated" />
        </div>
      </div>
      <div className="flex flex-col gap-2 border-t border-line p-2">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="h-9 rounded-control bg-elevated/60" />
        ))}
      </div>
    </section>
  );
}
