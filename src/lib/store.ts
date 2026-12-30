import { create } from "zustand";
import type {
  AnalysisState,
  BridgeStatus,
  Duplicate,
  HistoryEntry,
  NewDownload,
  Page,
  QueueItem,
  Settings,
  ToolVersions,
} from "./types";

export type ToastKind = "success" | "error" | "info";

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

export interface AppState {
  page: Page;
  /** What is typed in the paste box. Kept here so it survives switching pages. */
  linkText: string;
  /** The link the current analysis was made from. */
  analyzedLink: string | null;
  /** The page `analyzedLink` was found on, if the browser extension sent it. */
  analyzedReferer: string | null;
  analysis: AnalysisState;
  /** A video link found on the clipboard, offered as a suggestion. */
  suggestedLink: string | null;
  queue: QueueItem[];
  history: HistoryEntry[];
  settings: Settings;
  /** Windows itself has notifications turned off for this app. */
  notificationsBlocked: boolean;
  /** A download waiting for the user to decide whether they want it again. */
  duplicatePrompt: { download: NewDownload; existing: Duplicate } | null;
  /** `null` until the backend has answered. */
  bridge: BridgeStatus | null;
  /** `null` until the backend has answered. */
  tools: ToolVersions | null;
  updatingYtDlp: boolean;
  freeBytes: number | null;
  toasts: Toast[];
  setPage: (page: Page) => void;
  setLinkText: (linkText: string) => void;
  showToast: (kind: ToastKind, message: string) => void;
  dismissToast: (id: number) => void;
}

const MAX_TOASTS = 4;

let nextToastId = 1;

export const useApp = create<AppState>()((set) => ({
  page: "download",
  linkText: "",
  analyzedLink: null,
  analyzedReferer: null,
  analysis: { status: "idle" },
  suggestedLink: null,
  queue: [],
  history: [],
  settings: {
    downloadFolder: "",
    defaultQuality: "best",
    parallelDownloads: 3,
    cookiesBrowser: "none",
    autoUpdateYtDlp: true,
    warnOnDuplicates: true,
    desktopNotifications: true,
    completionSound: true,
  },
  notificationsBlocked: false,
  duplicatePrompt: null,
  bridge: null,
  tools: null,
  updatingYtDlp: false,
  freeBytes: null,
  toasts: [],
  setPage: (page) => set({ page }),
  setLinkText: (linkText) => set({ linkText }),
  showToast: (kind, message) =>
    set((state) => ({
      toasts: [...state.toasts, { id: nextToastId++, kind, message }].slice(-MAX_TOASTS),
    })),
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}));
