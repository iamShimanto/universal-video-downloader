import { useEffect, type ComponentType } from "react";
import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { Toaster } from "./components/Toaster";
import { loadDownloadFolder, loadToolVersions } from "./lib/actions";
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

  useEffect(() => {
    void loadDownloadFolder();
    void loadToolVersions();
  }, []);

  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TitleBar />
        <main key={page} className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
          <CurrentPage />
        </main>
      </div>
      <Toaster />
    </div>
  );
}
