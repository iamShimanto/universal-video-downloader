import { backend, openFile, pickFolder, readClipboard, showInFolder } from "./backend";
import { useApp, type AppState } from "./store";
import type {
  AnalysisResult,
  BrowserLink,
  FormatOption,
  HistoryEntry,
  NewDownload,
  PlaylistEntry,
  PlaylistInfo,
  Quality,
  Settings,
  VideoInfo,
} from "./types";
import { extractUrls, looksLikeVideo } from "./url";

const app = useApp.getState;

const toastError = (error: unknown) => app().showToast("error", String(error));

/** Waits until the app is in a certain state. */
async function until(isReady: (state: AppState) => boolean) {
  while (!isReady(app())) {
    await new Promise<void>((resolve) => {
      const stop = useApp.subscribe(() => {
        stop();
        resolve();
      });
    });
  }
}

/** Links already suggested or used, so the same one isn't offered twice. */
let lastClipboardLink: string | null = null;

export async function analyze(text: string) {
  if (app().analysis.status === "loading") return;

  const links = extractUrls(text);
  const [link] = links;
  if (link === undefined) {
    toastError("That isn't a web link. Paste one that starts with https://");
    return;
  }
  lastClipboardLink = links.at(-1) ?? null;
  useApp.setState({ page: "download", linkText: text.trim(), suggestedLink: null });
  if (links.length > 1) {
    await addLinks(links);
    return;
  }

  await showAnalysis(link);
}

async function showAnalysis(link: string, page: Pick<BrowserLink, "title" | "referer"> | null = null) {
  const referer = page?.referer ?? null;
  useApp.setState({
    analysis: { status: "loading" },
    analyzedLink: link,
    analyzedReferer: referer,
  });
  try {
    const result = withTitle(await backend.analyze(link, referer), page?.title ?? null);
    useApp.setState({ analysis: { status: "ready", result } });
  } catch (error) {
    useApp.setState({ analysis: { status: "idle" } });
    toastError(error);
  }
}

/** A bare media file is better known by the title of its page than by its file name. */
const withTitle = (result: AnalysisResult, title: string | null): AnalysisResult =>
  result.kind === "video" && title !== null
    ? { ...result, video: { ...result.video, title } }
    : result;

export async function receiveBrowserLinks() {
  try {
    for (const link of await backend.takeBrowserLinks()) void receiveBrowserLink(link);
  } catch (error) {
    toastError(error);
  }
}

async function receiveBrowserLink({ url, quality, title, thumbnailUrl, referer }: BrowserLink) {
  if (quality !== null) {
    await addOne({
      url,
      quality,
      title,
      thumbnailUrl,
      referer,
      playlistItem: null,
      site: null,
      sizeBytes: null,
    });
    return;
  }
  await until((state) => state.analysis.status !== "loading");
  lastClipboardLink = url;
  useApp.setState({ page: "download", linkText: url, suggestedLink: null });
  await showAnalysis(url, { title, referer });
}

async function addLinks(links: string[]) {
  const quality = app().settings.defaultQuality;
  const added = await addToQueue(
    links.map((url) => ({
      url,
      quality,
      playlistItem: null,
      title: null,
      site: null,
      thumbnailUrl: null,
      sizeBytes: null,
    })),
  );
  if (added) useApp.setState({ page: "queue", linkText: "", analysis: { status: "idle" } });
}

export const showSkipped = (count: number) =>
  app().showToast("info", count === 1 ? "1 duplicate skipped" : `${count} duplicates skipped`);

/**
 * Adds several downloads, leaving out videos the user already has. One download
 * by itself asks about a duplicate instead. Returns whether anything was added.
 */
async function addToQueue(downloads: NewDownload[]): Promise<boolean> {
  const [only] = downloads;
  if (only !== undefined && downloads.length === 1) return addOne(only);
  try {
    const { added, skipped } = await backend.addDownloads(downloads, true);
    if (added > 0) {
      app().showToast(
        "info",
        added === 1 ? "Added to the queue" : `Added ${added} videos to the queue`,
      );
    }
    if (skipped > 0) showSkipped(skipped);
    return added > 0;
  } catch (error) {
    toastError(error);
    return false;
  }
}

async function addOne(download: NewDownload, { again = false } = {}): Promise<boolean> {
  try {
    const existing = await backend.findDuplicate(download);
    // Asking for a video again after deleting its file needs no second question.
    if (existing !== null && !(again && existing.filePath === null)) {
      // The browser can send another duplicate while the user is still deciding.
      await until((state) => state.duplicatePrompt === null);
      useApp.setState({ duplicatePrompt: { download, existing } });
      return false;
    }
    return await addWithoutChecking(download);
  } catch (error) {
    toastError(error);
    return false;
  }
}

export async function addWithoutChecking(download: NewDownload): Promise<boolean> {
  try {
    await backend.addDownloads([download], false);
    app().showToast("info", "Added to the queue");
    return true;
  } catch (error) {
    toastError(error);
    return false;
  }
}

export const downloadVideo = (video: VideoInfo, format: FormatOption) =>
  addToQueue([
    {
      url: video.url,
      playlistItem: video.playlistItem,
      title: video.title,
      site: video.site,
      thumbnailUrl: video.thumbnailUrl,
      quality: format.quality,
      sizeBytes: format.sizeBytes,
      referer: app().analyzedReferer,
    },
  ]);

export async function downloadPlaylist(
  playlist: PlaylistInfo,
  entries: PlaylistEntry[],
  quality: Quality,
) {
  const added = await addToQueue(
    entries.map((entry) => ({
      url: entry.url,
      playlistItem: entry.playlistItem,
      title: entry.title,
      site: playlist.site,
      thumbnailUrl: entry.thumbnailUrl,
      quality,
      sizeBytes: null,
      referer: app().analyzedReferer,
    })),
  );
  if (added) app().setPage("queue");
}

export const downloadAgain = (entry: HistoryEntry) =>
  addOne(
    {
      url: entry.url,
      playlistItem: entry.playlistItem,
      title: entry.title,
      site: entry.site,
      thumbnailUrl: entry.thumbnailUrl,
      quality: entry.quality,
      sizeBytes: entry.sizeBytes,
    },
    { again: true },
  );

export const pauseDownload = (id: number) => backend.pauseDownload(id).catch(toastError);

export const resumeDownloads = (ids: number[]) => backend.resumeDownloads(ids).catch(toastError);

export const cancelDownload = (id: number) => backend.cancelDownload(id).catch(toastError);

export async function removeHistoryEntry(id: number) {
  try {
    await backend.deleteHistory(id);
    useApp.setState((state) => ({ history: state.history.filter((entry) => entry.id !== id) }));
  } catch (error) {
    toastError(error);
  }
}

export async function openDownloadedFile(path: string) {
  try {
    await openFile(path);
  } catch {
    toastError("Can't open the file. It may have been moved or deleted.");
  }
}

export async function openContainingFolder(path: string) {
  try {
    await showInFolder(path);
  } catch {
    toastError("Can't open the folder. The file may have been moved or deleted.");
  }
}

export async function changeSettings(changes: Partial<Settings>) {
  const previous = app().settings;
  const settings = { ...previous, ...changes };
  useApp.setState({ settings });
  try {
    await backend.saveSettings(settings);
  } catch (error) {
    useApp.setState({ settings: previous });
    toastError(error);
  }
}

export async function refreshNotificationAccess() {
  try {
    useApp.setState({ notificationsBlocked: !(await backend.notificationsAllowed()) });
  } catch (error) {
    toastError(error);
  }
}

export const openNotificationSettings = () =>
  backend.openNotificationSettings().catch(toastError);

export async function refreshBridge() {
  try {
    useApp.setState({ bridge: await backend.bridgeStatus() });
  } catch (error) {
    toastError(error);
  }
}

export async function installBridge() {
  try {
    await backend.installBridge();
    app().showToast("success", "Bridge installed. Now add the extension to your browser.");
  } catch (error) {
    toastError(error);
  }
  await refreshBridge();
}

export async function removeBridge() {
  try {
    await backend.removeBridge();
    app().showToast("info", "Bridge removed. You can also remove the extension in your browser.");
  } catch (error) {
    toastError(error);
  }
  await refreshBridge();
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    app().showToast("info", "Copied");
  } catch {
    toastError("Can't copy to the clipboard.");
  }
}

export async function chooseDownloadFolder() {
  try {
    const downloadFolder = await pickFolder(app().settings.downloadFolder);
    if (downloadFolder === null) return;
    await changeSettings({ downloadFolder });
    await refreshFreeSpace();
  } catch (error) {
    toastError(`Can't use that folder: ${String(error)}`);
  }
}

export async function refreshFreeSpace() {
  try {
    useApp.setState({ freeBytes: await backend.freeSpace(app().settings.downloadFolder) });
  } catch {
    // The folder may be on a drive that isn't connected. Downloading reports that clearly.
    useApp.setState({ freeBytes: null });
  }
}

export async function loadToolVersions() {
  try {
    const tools = await backend.toolVersions();
    useApp.setState({ tools });
    if (tools.ytDlp === null) toastError("yt-dlp is missing or won't start. Reinstall the app.");
    if (tools.ffmpeg === null) toastError("ffmpeg is missing or won't start. Reinstall the app.");
  } catch (error) {
    toastError(error);
  }
}

/** With `quiet`, only an actual update is worth a message. */
export async function updateYtDlp({ quiet = false } = {}) {
  if (app().updatingYtDlp) return;
  useApp.setState({ updatingYtDlp: true });
  try {
    const { version, updated } = await backend.updateYtDlp();
    useApp.setState((state) => ({
      tools: { ffmpeg: state.tools?.ffmpeg ?? null, ytDlp: version },
    }));
    if (updated) app().showToast("success", `yt-dlp updated to ${version}`);
    else if (!quiet) app().showToast("info", "yt-dlp is already up to date");
  } catch (error) {
    if (!quiet) toastError(error);
  } finally {
    useApp.setState({ updatingYtDlp: false });
  }
}

/** For the tray menu and the global hotkey. */
export async function analyzeClipboard() {
  const text = await readClipboard().catch(() => "");
  if (extractUrls(text).length > 0) await analyze(text);
  else app().showToast("info", "Copy a video link first, then try again.");
}

export async function suggestClipboardLink() {
  let text: string;
  try {
    text = await readClipboard();
  } catch {
    // The clipboard is empty or holds something other than text.
    return;
  }
  const link = extractUrls(text).find(looksLikeVideo);
  if (link === undefined || link === lastClipboardLink) return;
  lastClipboardLink = link;
  useApp.setState({ suggestedLink: link });
}
