import { collect } from "./collect";
import { Host } from "./host";
import { isMediaFile, videoLink } from "./sites";
import { linkTo, type Found, type Link, type Message, type SendResult } from "./types";

const MENU_ID = "download";

async function send(link: Link): Promise<SendResult> {
  const host = new Host();
  try {
    const result = await host.send(link);
    // The popup explains how to set up the app. It can't open while another window has focus.
    if (result.status === "missing") void chrome.action.openPopup().catch(() => {});
    return result;
  } finally {
    host.close();
  }
}

/** Lets the app show that the extension is connected. Never starts the app. */
async function greet() {
  const host = new Host();
  await host.status();
  host.close();
}

async function refreshBadge(tabId: number) {
  const count = (await collect(tabId))?.length ?? 0;
  const text = count === 0 ? "" : count > 99 ? "99+" : String(count);
  try {
    await chrome.action.setBadgeText({ tabId, text });
  } catch {
    // The tab was closed meanwhile.
  }
}

const refreshing = new Map<number, ReturnType<typeof setTimeout>>();

/** Several frames often change together; one refresh covers them all. */
function scheduleBadge(tabId: number) {
  clearTimeout(refreshing.get(tabId));
  refreshing.set(
    tabId,
    setTimeout(() => {
      refreshing.delete(tabId);
      void refreshBadge(tabId);
    }, 200),
  );
}

chrome.runtime.onMessage.addListener((message: Message, sender, respond) => {
  if (message.type === "changed" && sender.tab?.id !== undefined) scheduleBadge(sender.tab.id);
  if (message.type !== "send") return false;
  void send(message.link).then(respond);
  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Download video with Video Downloader",
      contexts: ["page", "link", "video"],
      documentUrlPatterns: ["http://*/*", "https://*/*"],
    });
  });
  void greet();
});

chrome.runtime.onStartup.addListener(() => void greet());

void chrome.action.setBadgeBackgroundColor({ color: "#E8E8EA" });
void chrome.action.setBadgeTextColor({ color: "#101012" });

const plainLink = (url: string, referer: string | null = null): Link => ({
  url,
  quality: null,
  title: null,
  thumbnailUrl: null,
  referer,
});

/** The menu shows the video in the app, where every quality can be chosen. */
async function linkFromMenu(
  info: chrome.contextMenus.OnClickData,
  tab: chrome.tabs.Tab | undefined,
): Promise<Link | null> {
  const page = info.frameUrl ?? info.pageUrl ?? null;
  if (info.linkUrl !== undefined) {
    const url = URL.parse(info.linkUrl);
    if (url === null || !/^https?:$/.test(url.protocol)) return null;
    return plainLink(videoLink(url)?.url ?? url.href, isMediaFile(url) ? page : null);
  }
  if (tab?.id !== undefined) {
    try {
      const found: Found | null = await chrome.tabs.sendMessage(
        tab.id,
        { type: "right-clicked" } satisfies Message,
        { frameId: info.frameId ?? 0 },
      );
      if (found) return linkTo(found, null);
    } catch {
      // The tab was open before the extension was installed.
    }
  }
  const url = page === null ? null : URL.parse(page);
  return url === null ? null : plainLink(videoLink(url)?.url ?? url.href);
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  void linkFromMenu(info, tab).then((link) => link && send(link));
});
