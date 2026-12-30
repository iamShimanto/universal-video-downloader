import { collect } from "./collect";
import { Host } from "./host";
import { isKnownSite, videoLink } from "./sites";
import { load, saveQuality, setSiteHidden } from "./storage";
import { linkTo, type Found, type Message, type Quality, type SendResult } from "./types";

const QUALITIES: readonly { value: Quality; label: string }[] = [
  { value: "best", label: "Best" },
  { value: "1080", label: "1080p" },
  { value: "720", label: "720p" },
  { value: "480", label: "480p" },
  { value: "mp3", label: "MP3" },
];

const ICONS = {
  check: ["m5 12 5 5L20 7"],
  download: ["M12 4v11", "m7 11 5 5 5-5", "M5 20h14"],
  open: ["M14 4h6v6", "M20 4 11 13", "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"],
  video: ["M4 6h16v12H4z", "m10 9 5 3-5 3z"],
} as const;

const host = new Host();
let quality: Quality;
let tab: chrome.tabs.Tab;
/** What happened to each video sent from this popup, kept across refreshes of the list. */
const results = new Map<string, { text: string; failed: boolean }>();

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element as T;
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className !== "") element.className = className;
  element.append(...children);
  return element;
}

function icon(name: keyof typeof ICONS): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const d of ICONS[name]) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

function iconButton(name: keyof typeof ICONS, label: string, onClick: () => void) {
  const button = make("button", "icon", icon(name));
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", onClick);
  return button;
}

function showStatus(status: "connected" | "stopped" | "missing" | "starting") {
  byId("setup").hidden = status !== "missing";
  const box = byId("status");
  if (status === "connected") {
    box.replaceChildren(make("span", "", icon("check"), "App connected"));
  } else if (status === "stopped") {
    const launch = make("button", "", "App not running. Click to launch");
    launch.type = "button";
    launch.addEventListener("click", async () => {
      showStatus("starting");
      showStatus(await host.launch());
    });
    box.replaceChildren(launch);
  } else {
    box.replaceChildren(status === "starting" ? "Starting the app" : "Not set up");
  }
}

function describe(result: SendResult, quick: boolean): string {
  switch (result.status) {
    case "sent":
      return quick ? "Sent. It's downloading in the app." : "Opened in the app.";
    case "launched":
      return "Starting the app with this video.";
    case "duplicate":
      return "You already have this one. The app is asking what to do.";
    case "missing":
      return "The app isn't set up for this browser yet.";
    case "failed":
      return result.error;
  }
}

async function send(item: Found, quick: boolean, buttons: HTMLButtonElement[]) {
  for (const button of buttons) button.disabled = true;
  const result = await host.send(linkTo(item, quick ? quality : null));
  results.set(item.url, {
    text: describe(result, quick),
    failed: result.status === "failed" || result.status === "missing",
  });
  if (result.status === "missing") showStatus("missing");
  if (result.status === "launched") {
    showStatus("starting");
    showStatus(await host.launch());
  } else if (result.status !== "failed" && result.status !== "missing") {
    showStatus("connected");
  }
  await showVideos();
}

function detailOf(item: Found): string {
  const { hostname, pathname } = new URL(item.url);
  const site = hostname.replace(/^www\./, "");
  if (item.kind !== "file") return site;
  return `${pathname.split("/").at(-1) ?? ""} from ${site}`;
}

function row(item: Found): HTMLLIElement {
  const picture = make("div", "picture");
  if (item.thumbnailUrl === null) {
    picture.append(icon("video"));
  } else {
    const image = make("img");
    image.alt = "";
    image.src = item.thumbnailUrl;
    image.addEventListener("error", () => picture.replaceChildren(icon("video")));
    picture.append(image);
  }

  const title = make("p", "title", item.title);
  title.title = item.title;
  const result = results.get(item.url);
  const detail = make("p", result?.failed ? "detail failed" : "detail", result?.text ?? detailOf(item));
  if (result !== undefined) detail.setAttribute("role", "status");

  const open = iconButton("open", "Show in app to choose a quality", () => void send(item, false, buttons));
  const download = iconButton("download", "Download", () => void send(item, true, buttons));
  download.classList.add("main");
  const buttons = [open, download];
  return make("li", "", picture, make("div", "text", title, detail), make("div", "actions", ...buttons));
}

function group(heading: string, items: Found[]): Node[] {
  if (items.length === 0) return [];
  return [make("h2", "", heading), make("ul", "", ...items.map(row))];
}

function empty(heading: string, text: string, action?: Node): HTMLElement {
  return make("div", "empty", make("h2", "", heading), make("p", "", text), ...(action ? [action] : []));
}

/** Works even where the page couldn't be looked at, such as tabs opened before installing. */
function wholePage(url: URL): Found {
  const known = videoLink(url);
  return {
    kind: "page",
    url: known?.url ?? url.href,
    title: tab.title ?? url.hostname,
    thumbnailUrl: known?.thumbnailUrl ?? null,
    referer: null,
  };
}

async function showVideos() {
  const list = byId("list");
  // The address is only known when the popup was opened by a click on the icon.
  const url = URL.parse(tab.url ?? "");
  const items = tab.id === undefined ? null : await collect(tab.id);
  if (!items?.length && (url === null || !/^https?:$/.test(url.protocol))) {
    list.replaceChildren(empty("Nothing to download here", "Open a page with a video and try again."));
    return;
  }

  const known = url && videoLink(url);
  const found = items ?? (known && url ? [wholePage(url)] : []);
  if (found.length === 0 && url !== null) {
    const page = wholePage(url);
    const result = results.get(page.url);
    const tryAnyway = make("button", "", "Try this page anyway");
    tryAnyway.type = "button";
    tryAnyway.addEventListener("click", () => void send(page, false, [tryAnyway]));
    const hint =
      items === null
        ? "Reload the page so it can be checked for videos."
        : isKnownSite(url)
          ? "Open a video on this site, or play one first."
          : "If there is a video, play it for a moment first.";
    list.replaceChildren(empty("No videos found", result?.text ?? hint, tryAnyway));
    return;
  }
  const scroll = list.scrollTop;
  list.replaceChildren(
    ...group("On this page", found.filter((item) => item.kind !== "link")),
    ...group("Linked from this page", found.filter((item) => item.kind === "link")),
  );
  list.scrollTop = scroll;
}

function showQualities() {
  const inputs = QUALITIES.map(({ value, label }) => {
    const input = make("input");
    input.type = "radio";
    input.name = "quality";
    input.checked = value === quality;
    input.addEventListener("change", () => {
      quality = value;
      void saveQuality(value);
    });
    return make("label", "", input, label);
  });
  byId("qualities").append(...inputs);
}

function showSiteSwitch(hiddenSites: string[]) {
  const url = URL.parse(tab.url ?? "");
  if (url === null || !/^https?:$/.test(url.protocol)) return;
  const site = url.hostname;
  const control = byId<HTMLInputElement>("site-switch");
  byId("site").hidden = false;
  byId("site-label").textContent = `Show button on videos at ${site.replace(/^www\./, "")}`;
  control.checked = !hiddenSites.includes(site);
  control.addEventListener("change", () => void setSiteHidden(site, !control.checked));
}

async function start() {
  const [stored, [active]] = await Promise.all([
    load(),
    chrome.tabs.query({ active: true, currentWindow: true }),
  ]);
  if (active === undefined) return;
  quality = stored.quality;
  tab = active;
  showQualities();
  showSiteSwitch(stored.hiddenSites);
  chrome.runtime.onMessage.addListener((message: Message, sender) => {
    if (message.type === "changed" && sender.tab?.id === tab.id) void showVideos();
  });
  await Promise.all([showVideos(), host.status().then(showStatus)]);
}

void start();
