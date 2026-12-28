import { Download, HardDrive, History, ListVideo, Settings, type LucideIcon } from "lucide-react";
import { formatBytes } from "../lib/format";
import { useApp } from "../lib/store";
import type { Page } from "../lib/types";
import { Logo } from "./Logo";

const NAV: readonly { page: Page; label: string; icon: LucideIcon }[] = [
  { page: "download", label: "Download", icon: Download },
  { page: "queue", label: "Queue", icon: ListVideo },
  { page: "history", label: "History", icon: History },
  { page: "settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const current = useApp((state) => state.page);
  const setPage = useApp((state) => state.setPage);
  const queued = useApp((state) => state.queue.length);

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-surface">
      <div data-tauri-drag-region className="flex h-20 items-center gap-3 px-5">
        <span className="pointer-events-none">
          <Logo size={32} />
        </span>
        <span className="pointer-events-none leading-tight font-semibold">
          Universal
          <br />
          Video Downloader
        </span>
      </div>

      <nav aria-label="Main" className="flex flex-col gap-1 px-3 pt-2">
        {NAV.map(({ page, label, icon: Icon }) => (
          <button
            key={page}
            type="button"
            aria-current={page === current ? "page" : undefined}
            onClick={() => setPage(page)}
            className={`flex h-10 items-center gap-3 rounded-control px-3 font-medium transition ${
              page === current
                ? "bg-elevated text-platinum"
                : "text-secondary hover:bg-elevated/60 hover:text-platinum"
            }`}
          >
            <Icon size={18} strokeWidth={1.75} />
            {label}
            {page === "queue" && queued > 0 && (
              <span className="ml-auto min-w-6 rounded-full bg-platinum px-2 text-center text-xs leading-5 font-semibold text-canvas tabular-nums">
                {queued}
              </span>
            )}
          </button>
        ))}
      </nav>

      <SystemStatus />
    </aside>
  );
}

function SystemStatus() {
  const freeBytes = useApp((state) => state.freeBytes);
  const tools = useApp((state) => state.tools);

  return (
    <div className="mt-auto flex flex-col gap-1.5 border-t border-line px-6 py-5 text-xs text-secondary">
      {freeBytes !== null && (
        <span className="flex items-center gap-2 tabular-nums">
          <HardDrive size={14} strokeWidth={1.75} />
          {formatBytes(freeBytes)} free
        </span>
      )}
      <span className={tools?.ytDlp === null ? "text-danger" : ""}>
        {tools === null ? "Checking yt-dlp" : `yt-dlp ${tools.ytDlp ?? "not found"}`}
      </span>
    </div>
  );
}
