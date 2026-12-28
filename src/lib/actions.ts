import {
  getDefaultDownloadFolder,
  getFreeSpace,
  getToolVersions,
  openFile,
  pickFolder,
  showInFolder,
} from "./backend";
import { useApp } from "./store";
import type { Quality, VideoInfo } from "./types";
import { extractUrls } from "./url";

const toastError = (message: string) => useApp.getState().showToast("error", message);

/** Every feature that later build phases connect to the backend goes through here. */
const notConnected = (feature: string) =>
  useApp.getState().showToast("info", `${feature} isn't connected yet.`);

export async function loadToolVersions() {
  try {
    const tools = await getToolVersions();
    useApp.setState({ tools });
    if (tools.ytDlp === null) toastError("yt-dlp is missing or won't start. Reinstall the app.");
    if (tools.ffmpeg === null) toastError("ffmpeg is missing or won't start. Reinstall the app.");
  } catch (error) {
    toastError(`Can't check the bundled tools: ${String(error)}`);
  }
}

export async function loadDownloadFolder() {
  try {
    await setDownloadFolder(await getDefaultDownloadFolder());
  } catch (error) {
    toastError(`Can't find your Downloads folder: ${String(error)}`);
  }
}

async function setDownloadFolder(downloadFolder: string) {
  useApp.getState().updateSettings({ downloadFolder });
  useApp.setState({ freeBytes: await getFreeSpace(downloadFolder) });
}

export async function chooseDownloadFolder() {
  try {
    const folder = await pickFolder(useApp.getState().settings.downloadFolder);
    if (folder !== null) await setDownloadFolder(folder);
  } catch (error) {
    toastError(`Can't use that folder: ${String(error)}`);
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

export function analyze(text: string) {
  if (extractUrls(text).length === 0) {
    toastError("That isn't a web link. Paste one that starts with https://");
    return;
  }
  notConnected("Analyzing links");
}

export function startDownload(_video: VideoInfo, _quality: Quality) {
  notConnected("Downloading");
}

export function downloadAgain(_url: string, _quality: Quality) {
  notConnected("Downloading again");
}

export function pauseDownload(_id: string) {
  notConnected("Pausing");
}

export function resumeDownload(_id: string) {
  notConnected("Resuming");
}

export function cancelDownload(_id: string) {
  notConnected("Cancelling");
}

export function updateYtDlp() {
  notConnected("Updating yt-dlp");
}
