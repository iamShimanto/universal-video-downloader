/** The "Download" button that appears over a video. */

import { boxOf, isWatchable, linkFor } from "./scan";
import { load, setSiteHidden } from "./storage";
import { linkTo, type Message, type SendResult } from "./types";

const HIDE_MS = 1500;
const RESULT_MS = 2500;
const MARGIN = 12;

const STYLE = `
  :host { all: initial; }
  .bar {
    position: fixed; z-index: 2147483647; display: flex; align-items: stretch;
    height: 34px; border: 1px solid #2A2A2E; border-radius: 10px; overflow: hidden;
    background: #1A1A1D; color: #E8E8EA; opacity: 0; visibility: hidden;
    transition: opacity 150ms ease-out, visibility 150ms;
    font: 500 13px/1 "Inter Variable", Inter, system-ui, sans-serif;
  }
  .bar.shown { opacity: 1; visibility: visible; }
  button {
    all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 7px;
    padding: 0 12px; cursor: pointer; white-space: nowrap;
  }
  button:hover { background: #222226; }
  button:focus-visible { outline: 2px solid #9C9CA3; outline-offset: -2px; }
  .close { padding: 0 9px; border-left: 1px solid #2A2A2E; color: #9C9CA3; }
  .close:hover { color: #E8E8EA; }
  svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2;
        stroke-linecap: round; stroke-linejoin: round; }
  @media (prefers-reduced-motion: reduce) { .bar { transition: none; } }
`;

const RESULTS: Record<SendResult["status"], string> = {
  sent: "Sent to app",
  launched: "Starting the app",
  duplicate: "Already downloaded, see app",
  failed: "Couldn't send",
  missing: "App not set up",
};

function icon(...paths: string[]): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  for (const d of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/** Players cover their video with controls, sometimes inside a shadow root. */
function videoAt(x: number, y: number): HTMLVideoElement | null {
  let root: Document | ShadowRoot = document;
  for (let depth = 0; depth < 5; depth++) {
    for (const video of root.querySelectorAll("video")) {
      const box = boxOf(video);
      const inside = x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
      if (inside && isWatchable(video)) return video;
    }
    const inner: ShadowRoot | null | undefined = root.elementFromPoint(x, y)?.shadowRoot;
    if (!inner || inner === root) return null;
    root = inner;
  }
  return null;
}

export class Overlay {
  #host = document.createElement("div");
  #bar = document.createElement("div");
  #label = document.createElement("span");
  #video: HTMLVideoElement | null = null;
  #busy = false;
  #hidden = true;
  #hideTimer: ReturnType<typeof setTimeout> | undefined;
  #frame = 0;
  #stop = new AbortController();

  constructor() {
    const download = document.createElement("button");
    download.type = "button";
    download.append(icon("M12 4v11", "m7 11 5 5 5-5", "M5 20h14"), this.#label);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "close";
    close.title = "Hide on this site";
    close.setAttribute("aria-label", close.title);
    close.append(icon("M6 6l12 12", "M18 6 6 18"));
    const style = document.createElement("style");
    style.textContent = STYLE;
    this.#label.textContent = "Download";
    this.#bar.className = "bar";
    this.#bar.append(download, close);
    // Closed, so scripts on the page can't reach the buttons.
    this.#host.attachShadow({ mode: "closed" }).append(style, this.#bar);

    const { signal } = this.#stop;
    // Keep the player underneath from pausing or opening something.
    for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick"]) {
      this.#bar.addEventListener(type, (event) => event.stopPropagation());
    }
    download.addEventListener("click", (event) => {
      if (event.isTrusted) void this.#send();
    });
    close.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      this.#hide();
      void setSiteHidden(location.hostname, true);
    });
    document.addEventListener("pointermove", (event) => this.#follow(event), {
      signal,
      passive: true,
      capture: true,
    });
    document.addEventListener("scroll", () => this.#hide(), { signal, passive: true, capture: true });
    void this.#readSites();
    chrome.storage.onChanged.addListener(this.#readSites);
  }

  #readSites = async () => {
    this.#hidden = (await load()).hiddenSites.includes(location.hostname);
    if (this.#hidden) this.#hide();
  };

  #follow(event: PointerEvent) {
    if (this.#hidden || this.#frame !== 0) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      if (event.composedPath().includes(this.#host)) {
        clearTimeout(this.#hideTimer);
        return;
      }
      const video = videoAt(event.clientX, event.clientY);
      if (video !== null) this.#show(video);
      else if (!this.#busy) this.#hide();
    });
  }

  #show(video: HTMLVideoElement) {
    if (this.#busy) return;
    if (video !== this.#video || !this.#bar.classList.contains("shown")) {
      if (linkFor(video) === null) return;
      this.#video = video;
    }
    // Only the fullscreen element and what's inside it is visible.
    const full = document.fullscreenElement;
    const parent = full === null || full instanceof HTMLVideoElement ? document.documentElement : full;
    if (this.#host.parentNode !== parent) parent.append(this.#host);
    const box = boxOf(video);
    this.#bar.style.top = `${Math.max(box.top, 0) + MARGIN}px`;
    this.#bar.style.right = `${Math.max(document.documentElement.clientWidth - box.right, 0) + MARGIN}px`;
    this.#bar.classList.add("shown");
    clearTimeout(this.#hideTimer);
    this.#hideTimer = setTimeout(() => this.#hide(), HIDE_MS);
  }

  #hide() {
    clearTimeout(this.#hideTimer);
    if (!this.#busy) this.#bar.classList.remove("shown");
  }

  async #send() {
    // Looked up at the click: a feed can put another video in the same player.
    const found = this.#video && linkFor(this.#video);
    if (this.#busy || !found) return;
    this.#busy = true;
    clearTimeout(this.#hideTimer);
    this.#label.textContent = "Sending";
    let result: SendResult;
    try {
      const { quality } = await load();
      result = await chrome.runtime.sendMessage({
        type: "send",
        link: linkTo(found, quality),
      } satisfies Message);
    } catch {
      // The extension was updated or removed since this page loaded.
      result = { status: "failed", error: "Reload the page and try again." };
    }
    this.#label.textContent = RESULTS[result.status];
    if (result.status === "failed") this.#bar.title = result.error;
    setTimeout(() => {
      this.#busy = false;
      this.#label.textContent = "Download";
      this.#bar.removeAttribute("title");
      this.#hide();
    }, RESULT_MS);
  }

  remove() {
    this.#stop.abort();
    this.#host.remove();
  }
}
