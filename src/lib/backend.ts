import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";
import type {
  AddResult,
  AnalysisResult,
  BridgeStatus,
  BrowserLink,
  Duplicate,
  HistoryEntry,
  NewDownload,
  QueueItem,
  QueueProgress,
  SavedState,
  Settings,
  ToolVersions,
  UpdateResult,
} from "./types";

interface BackendEvents {
  "queue-changed": QueueItem[];
  "queue-progress": QueueProgress;
  "download-finished": HistoryEntry;
  "download-failed": { title: string; error: string };
  "duplicates-skipped": number;
  "background-error": string;
  "browser-links": null;
  "analyze-clipboard": null;
  "extension-connected": null;
}

export const backend = {
  loadState: () => invoke<SavedState>("load_state"),
  saveSettings: (settings: Settings) => invoke<void>("save_settings", { settings }),
  analyze: (url: string, referer: string | null) =>
    invoke<AnalysisResult>("analyze", { url, referer }),
  findDuplicate: (download: NewDownload) =>
    invoke<Duplicate | null>("find_duplicate", { download }),
  notificationsAllowed: () => invoke<boolean>("notifications_allowed"),
  openNotificationSettings: () => invoke<void>("open_notification_settings"),
  addDownloads: (downloads: NewDownload[], skipDuplicates: boolean) =>
    invoke<AddResult>("add_downloads", { downloads, skipDuplicates }),
  pauseDownload: (id: number) => invoke<void>("pause_download", { id }),
  resumeDownloads: (ids: number[]) => invoke<void>("resume_downloads", { ids }),
  cancelDownload: (id: number) => invoke<void>("cancel_download", { id }),
  deleteHistory: (id: number) => invoke<void>("delete_history", { id }),
  toolVersions: () => invoke<ToolVersions>("tool_versions"),
  updateYtDlp: () => invoke<UpdateResult>("update_yt_dlp"),
  takeBrowserLinks: () => invoke<BrowserLink[]>("take_browser_links"),
  bridgeStatus: () => invoke<BridgeStatus>("bridge_status"),
  installBridge: () => invoke<void>("install_bridge"),
  removeBridge: () => invoke<void>("remove_bridge"),
  freeSpace: (path: string) => invoke<number>("free_space", { path }),
};

export const onBackendEvent = <Name extends keyof BackendEvents>(
  name: Name,
  handler: (payload: BackendEvents[Name]) => void,
) => listen<BackendEvents[Name]>(name, (event) => handler(event.payload));

export const onWindowFocus = (handler: () => void) =>
  getCurrentWindow().onFocusChanged((event) => {
    if (event.payload) handler();
  });

export const pickFolder = (current: string) =>
  open({ directory: true, title: "Choose download folder", defaultPath: current });

export const openFile = (path: string) => openPath(path);

export const showInFolder = (path: string) => revealItemInDir(path);

export const readClipboard = () => readText();
