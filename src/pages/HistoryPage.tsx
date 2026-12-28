import { History, LayoutGrid, List, Search, SearchX } from "lucide-react";
import { useState } from "react";
import { Button, IconButton } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { HistoryRow, HistoryTile } from "../components/HistoryItem";
import { PageLayout } from "../components/PageLayout";
import { useApp } from "../lib/store";

export function HistoryPage() {
  const history = useApp((state) => state.history);
  const setPage = useApp((state) => state.setPage);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"list" | "grid">("list");

  if (history.length === 0) {
    return (
      <PageLayout title="History">
        <EmptyState
          icon={History}
          title="Nothing downloaded yet"
          text="Finished downloads are kept here so you can open them, find them on disk or download them again."
          action={<Button onClick={() => setPage("download")}>Add a link</Button>}
        />
      </PageLayout>
    );
  }

  const needle = query.trim().toLowerCase();
  const matches = history.filter((entry) =>
    `${entry.title} ${entry.site}`.toLowerCase().includes(needle),
  );

  const toolbar = (
    <div className="flex items-center gap-1">
      <label className="mr-2 flex h-10 w-72 items-center gap-2.5 rounded-control border border-line bg-surface px-3 transition focus-within:border-muted hover:border-muted">
        <Search size={16} className="shrink-0 text-secondary" />
        <input
          type="search"
          aria-label="Search history"
          placeholder="Search by title or site"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-0 flex-1 bg-transparent outline-none select-text placeholder:text-secondary"
        />
      </label>
      <IconButton
        icon={List}
        label="List view"
        pressed={view === "list"}
        onClick={() => setView("list")}
      />
      <IconButton
        icon={LayoutGrid}
        label="Grid view"
        pressed={view === "grid"}
        onClick={() => setView("grid")}
      />
    </div>
  );

  return (
    <PageLayout title="History" toolbar={toolbar}>
      {matches.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title={`No matches for "${query.trim()}"`}
          text="Try a shorter word, or search by site name."
          action={<Button onClick={() => setQuery("")}>Clear search</Button>}
        />
      ) : view === "list" ? (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          {matches.map((entry) => (
            <HistoryRow key={entry.id} entry={entry} />
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-3 gap-4">
          {matches.map((entry) => (
            <HistoryTile key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </PageLayout>
  );
}
