import {
  analyzeClipboard,
  loadToolVersions,
  receiveBrowserLinks,
  refreshBridge,
  refreshFreeSpace,
  refreshNotificationAccess,
  showSkipped,
  suggestClipboardLink,
  updateYtDlp,
} from "./actions";
import { backend, onBackendEvent, onWindowFocus } from "./backend";
import { useApp } from "./store";

/** Connects the UI to the backend and loads everything saved from last time. */
export async function start() {
  const { showToast } = useApp.getState();
  try {
    await Promise.all([
      onBackendEvent("queue-changed", (queue) => useApp.setState({ queue })),
      onBackendEvent("queue-progress", (progress) =>
        useApp.setState((state) => ({
          queue: state.queue.map((item) =>
            item.id === progress.id ? { ...item, ...progress } : item,
          ),
        })),
      ),
      onBackendEvent("download-finished", (entry) => {
        useApp.setState((state) => ({ history: [entry, ...state.history] }));
        showToast("success", `Downloaded ${entry.title}`);
        void refreshFreeSpace();
      }),
      onBackendEvent("download-failed", ({ title, error }) =>
        showToast("error", `${title}: ${error}`),
      ),
      onBackendEvent("duplicates-skipped", showSkipped),
      onBackendEvent("background-error", (message) => showToast("error", message)),
      onBackendEvent("browser-links", () => void receiveBrowserLinks()),
      onBackendEvent("analyze-clipboard", () => void analyzeClipboard()),
      onBackendEvent("extension-connected", () => void refreshBridge()),
      onWindowFocus(() => {
        void suggestClipboardLink();
        // The user may be coming back from Windows Settings.
        void refreshNotificationAccess();
      }),
    ]);
    useApp.setState(await backend.loadState());
  } catch (error) {
    showToast("error", `Can't load your saved data: ${String(error)}`);
    return;
  }

  // Links that arrived before the window was listening.
  void receiveBrowserLinks();
  void refreshBridge();
  void refreshFreeSpace();
  void suggestClipboardLink();
  void refreshNotificationAccess();
  await loadToolVersions();
  if (useApp.getState().settings.autoUpdateYtDlp) await updateYtDlp({ quiet: true });
}
