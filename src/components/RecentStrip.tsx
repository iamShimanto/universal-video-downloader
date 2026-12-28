import { Download } from "lucide-react";
import { openDownloadedFile } from "../lib/actions";
import { formatBytes } from "../lib/format";
import { useApp } from "../lib/store";
import { Thumbnail } from "./Thumbnail";

const RECENT_COUNT = 4;

export function RecentStrip() {
  const history = useApp((state) => state.history);
  const setPage = useApp((state) => state.setPage);

  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">Recent</h2>
        {history.length > 0 && (
          <button
            type="button"
            onClick={() => setPage("history")}
            className="rounded text-secondary transition hover:text-platinum"
          >
            See all
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="flex items-center gap-4 rounded-card border border-dashed border-line p-6 text-secondary">
          <Download size={20} strokeWidth={1.5} className="shrink-0" />
          Videos you download will show up here, ready to open.
        </div>
      ) : (
        <ul className="grid grid-cols-4 gap-4">
          {history.slice(0, RECENT_COUNT).map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                title={`Open ${entry.title}`}
                onClick={() => void openDownloadedFile(entry.filePath)}
                className="group w-full rounded-control text-left"
              >
                <Thumbnail
                  url={entry.thumbnailUrl}
                  audio={entry.quality === "mp3"}
                  className="w-full transition group-hover:opacity-80"
                />
                <span className="mt-2 block truncate font-medium">{entry.title}</span>
                <span className="text-[13px] text-secondary tabular-nums">
                  {formatBytes(entry.sizeBytes)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
