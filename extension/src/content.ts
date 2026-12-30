import { Overlay } from "./overlay";
import { boxOf, linkFor, scan, watchLoadedFiles } from "./scan";
import type { Found, Message } from "./types";

/** Busy pages change constantly; looking once per interval is enough. */
const SCAN_INTERVAL_MS = 1000;

let lastItems = "[]";
let timer: ReturnType<typeof setTimeout> | undefined;
let rightClicked: Found | null = null;

const overlay = new Overlay();
const observer = new MutationObserver(schedule);
const stopWatchingFiles = watchLoadedFiles(schedule);

function schedule() {
  timer ??= setTimeout(() => {
    timer = undefined;
    // Hidden tabs catch up when they are shown again.
    if (document.hidden) return;
    requestIdleCallback(report, { timeout: 2000 });
  }, SCAN_INTERVAL_MS);
}

/** After an update, the old copy of this script stays in open pages without a connection. */
function isOrphaned(): boolean {
  if (chrome.runtime?.id !== undefined) return false;
  observer.disconnect();
  stopWatchingFiles();
  overlay.remove();
  return true;
}

function report() {
  if (isOrphaned()) return;
  const items = JSON.stringify(scan().map((item) => item.url));
  if (items === lastItems) return;
  lastItems = items;
  // Rejects when no one is listening, which is fine.
  chrome.runtime.sendMessage({ type: "changed" } satisfies Message).catch(() => {});
}

chrome.runtime.onMessage.addListener((message: Message, _sender, respond) => {
  if (message.type === "right-clicked") respond(rightClicked);
  if (message.type === "scan") {
    const found: Message = { type: "found", id: message.id, items: scan() };
    chrome.runtime.sendMessage(found).catch(() => {});
    respond(true);
  }
  return false;
});

document.addEventListener(
  "contextmenu",
  ({ clientX: x, clientY: y }) => {
    const video = [...document.querySelectorAll("video")].find((candidate) => {
      const box = boxOf(candidate);
      return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    });
    rightClicked = video === undefined ? null : linkFor(video);
  },
  { capture: true, passive: true },
);
document.addEventListener("visibilitychange", schedule);
observer.observe(document.documentElement, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["src", "href"],
});
schedule();
