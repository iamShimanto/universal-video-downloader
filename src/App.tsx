import type { ComponentType } from "react";
import { DropOverlay } from "./components/DropOverlay";
import { DuplicateDialog } from "./components/DuplicateDialog";
import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { Toaster } from "./components/Toaster";
import { useApp } from "./lib/store";
import type { Page } from "./lib/types";
import { DownloadPage } from "./pages/DownloadPage";
import { HistoryPage } from "./pages/HistoryPage";
import { QueuePage } from "./pages/QueuePage";
import { SettingsPage } from "./pages/SettingsPage";

const PAGES: Record<Page, ComponentType> = {
  download: DownloadPage,
  queue: QueuePage,
  history: HistoryPage,
  settings: SettingsPage,
};

export function App() {
  const page = useApp((state) => state.page);
  const CurrentPage = PAGES[page];

  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TitleBar />
        <main key={page} className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
          <CurrentPage />
        </main>
      </div>
      <DuplicateDialog />
      <DropOverlay />
      <Toaster />
    </div>
  );
}
