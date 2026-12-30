import { ListVideo, Play } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { HistoryRow } from "../components/HistoryItem";
import { PageLayout } from "../components/PageLayout";
import { QueueCard } from "../components/QueueCard";
import { resumeDownloads } from "../lib/actions";
import { isToday } from "../lib/format";
import { useApp } from "../lib/store";

export function QueuePage() {
  const queue = useApp((state) => state.queue);
  const history = useApp((state) => state.history);
  const setPage = useApp((state) => state.setPage);

  const waiting = queue.filter((item) => item.status === "queued");
  const active = queue.filter((item) => item.status !== "queued");
  const stopped = queue.filter(
    (item) => item.status === "paused" || item.status === "interrupted",
  );
  const completedToday = history.filter((entry) => isToday(entry.downloadedAt));

  if (queue.length === 0 && completedToday.length === 0) {
    return (
      <PageLayout title="Queue">
        <EmptyState
          icon={ListVideo}
          title="No downloads in progress"
          text="Start a download and you can follow its progress, pause it or cancel it here."
          action={<Button onClick={() => setPage("download")}>Add a link</Button>}
        />
      </PageLayout>
    );
  }

  const toolbar = stopped.length > 1 && (
    <Button icon={Play} onClick={() => void resumeDownloads(stopped.map((item) => item.id))}>
      Resume all
    </Button>
  );

  return (
    <PageLayout title="Queue" toolbar={toolbar}>
      <div className="flex flex-col gap-8">
        {active.length > 0 && (
          <Section title="Active">
            <ul className="flex flex-col gap-3">
              {active.map((item) => (
                <QueueCard key={item.id} item={item} />
              ))}
            </ul>
          </Section>
        )}
        {waiting.length > 0 && (
          <Section title="Up next">
            <ul className="flex flex-col gap-3">
              {waiting.map((item) => (
                <QueueCard key={item.id} item={item} />
              ))}
            </ul>
          </Section>
        )}
        {completedToday.length > 0 && (
          <Section title="Completed today">
            <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
              {completedToday.map((entry) => (
                <HistoryRow key={entry.id} entry={entry} />
              ))}
            </ul>
          </Section>
        )}
      </div>
    </PageLayout>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-[15px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}
