import { create } from "zustand";
import type {
  Analysis,
  HistoryEntry,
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

interface AppState {
  page: Page;
  analysis: Analysis;
  queue: QueueItem[];
  history: HistoryEntry[];
  settings: Settings;
  /** `null` until the backend has answered. */
  tools: ToolVersions | null;
  freeBytes: number | null;
  toasts: Toast[];
  setPage: (page: Page) => void;
  updateSettings: (changes: Partial<Settings>) => void;
  removeHistoryEntry: (id: string) => void;
  showToast: (kind: ToastKind, message: string) => void;
  dismissToast: (id: number) => void;
}

let nextToastId = 1;

export const useApp = create<AppState>()((set) => ({
  page: "download",
  analysis: { status: "idle" },
  queue: [],
  history: [],
  settings: {
    downloadFolder: null,
    defaultQuality: "best",
    parallelDownloads: 3,
    cookiesBrowser: "none",
    autoUpdateYtDlp: true,
  },
  tools: null,
  freeBytes: null,
  toasts: [],
  setPage: (page) => set({ page }),
  updateSettings: (changes) =>
    set((state) => ({ settings: { ...state.settings, ...changes } })),
  removeHistoryEntry: (id) =>
    set((state) => ({ history: state.history.filter((entry) => entry.id !== id) })),
  showToast: (kind, message) =>
    set((state) => ({ toasts: [...state.toasts, { id: nextToastId++, kind, message }] })),
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}));
