/** Finds the videos in this frame. */

import { cleanTitle, isKnownSite, isMediaFile, videoLink } from "./sites";
import type { Found } from "./types";

const MAX_LINKS = 50;
const MAX_FILES = 30;
const MAX_ANCHORS = 4000;

/** Where a video is on screen. YouTube parks it outside its player until it starts. */
export const boxOf = (video: HTMLVideoElement) =>
  (video.closest(".html5-video-player") ?? video).getBoundingClientRect();

/** Smaller videos are usually ads, previews or decoration. */
export const isWatchable = (video: HTMLVideoElement) => {
  const { width, height } = boxOf(video);
  return width >= 200 && height >= 110 && video.checkVisibility({ visibilityProperty: true });
};

const isEmbedded = window !== window.top;

const here = () => new URL(location.href);

const pageTitle = () => cleanTitle(document.title) || location.hostname;

/** An embedded player often only works for the page it was made for. */
const pageReferer = () => (isEmbedded && document.referrer !== "" ? document.referrer : null);

const secure = (url: string | null | undefined) => (url?.startsWith("https://") ? url : null);

function pagePicture(): string | null {
  const image = document.querySelector<HTMLMetaElement>('meta[property="og:image"]')?.content;
  return secure(image);
}

const isWeb = (url: URL | null): url is URL => url !== null && /^https?:$/.test(url.protocol);

/** Media files this page has loaded so far, which includes streams behind blob: players. */
const loaded = new Set<string>();
let loadedFor = location.href;

export function watchLoadedFiles(onFound: () => void) {
  const observer = new PerformanceObserver((list) => {
    forgetPreviousPage();
    const before = loaded.size;
    for (const entry of list.getEntriesByType("resource")) {
      const url = URL.parse(entry.name);
      if (!isWeb(url) || loaded.size >= MAX_FILES) continue;
      const fromVideo = (entry as PerformanceResourceTiming).initiatorType === "video";
      if (fromVideo || isMediaFile(url)) loaded.add(url.href);
    }
    if (loaded.size > before) onFound();
  });
  observer.observe({ type: "resource", buffered: true });
  return () => observer.disconnect();
}

/** Single-page sites change the address without loading a new page. */
function forgetPreviousPage() {
  if (loadedFor === location.href) return;
  loadedFor = location.href;
  loaded.clear();
}

/** A stream's index lists further indexes, one per quality, usually in folders below it. */
function withoutVariants(files: URL[]): URL[] {
  const isIndex = (url: URL) => /\.m3u8$/i.test(url.pathname);
  const folder = (url: URL) => url.origin + url.pathname.replace(/[^/]*$/, "");
  return files.filter(
    (file, index) =>
      !isIndex(file) ||
      !files
        .slice(0, index)
        .some((earlier) => isIndex(earlier) && folder(file) !== folder(earlier) && folder(file).startsWith(folder(earlier))),
  );
}

function mediaFiles(videos: HTMLVideoElement[]): URL[] {
  if (isKnownSite(here())) return [];
  forgetPreviousPage();
  const sources = videos.flatMap((video) => [
    video.currentSrc || video.src,
    ...[...video.querySelectorAll("source")].map((source) => source.src),
  ]);
  const urls = new Map<string, URL>();
  for (const text of [...sources, ...loaded]) {
    const url = URL.parse(text);
    if (isWeb(url)) urls.set(url.href, url);
  }
  return withoutVariants([...urls.values()]).slice(0, MAX_FILES);
}

const asFile = (url: URL, title: string): Found => ({
  kind: "file",
  url: url.href,
  title,
  thumbnailUrl: pagePicture(),
  referer: location.href,
});

function asPage(): Found {
  const known = videoLink(here());
  return {
    kind: "page",
    url: known?.url ?? location.href,
    title: pageTitle(),
    thumbnailUrl: known?.thumbnailUrl ?? (isKnownSite(here()) ? null : pagePicture()),
    referer: pageReferer(),
  };
}

const HEADINGS = "h1, h2, h3, h4, [id='video-title']";

interface Title {
  text: string;
  /** Marked up as a heading. Other text can include view counts and durations. */
  isHeading: boolean;
}

function anchorTitle(anchor: HTMLAnchorElement): Title {
  const heading = anchor.querySelector(HEADINGS) ?? anchor.closest(HEADINGS);
  const marked = anchor.title || heading?.textContent.trim();
  const text = (marked || anchor.textContent).replace(/\s+/g, " ").trim();
  // A thumbnail's only text is often its duration.
  const useful = /^[\d:\s]*$/.test(text) ? "" : text.slice(0, 160);
  return { text: useful, isHeading: useful !== "" && Boolean(marked) };
}

const isBetter = (title: Title, than: Title) =>
  title.isHeading === than.isHeading
    ? title.text.length > than.text.length
    : title.isHeading;

function links(): Found[] {
  const own = videoLink(here())?.url;
  const found = new Map<string, { item: Found; title: Title }>();
  const anchors = [...document.querySelectorAll<HTMLAnchorElement>("a[href]")];
  for (const anchor of anchors.slice(0, MAX_ANCHORS)) {
    const url = URL.parse(anchor.href);
    if (!isWeb(url)) continue;
    const known = videoLink(url);
    const isFile = known === null && isMediaFile(url);
    if (!isFile && !known?.certain) continue;
    const address = known?.url ?? url.href;
    if (address === own) continue;

    const title = anchorTitle(anchor);
    const picture =
      known?.thumbnailUrl ?? secure(anchor.querySelector("img")?.currentSrc);
    const existing = found.get(address);
    if (existing !== undefined) {
      // A thumbnail and a heading often link to the same video.
      if (isBetter(title, existing.title)) existing.title = title;
      existing.item.thumbnailUrl ??= picture;
    } else if (found.size < MAX_LINKS) {
      const item: Found = isFile
        ? asFile(url, "")
        : { kind: "link", url: address, title: "", thumbnailUrl: picture, referer: null };
      found.set(address, { item, title });
    }
  }
  return [...found.values()].map(({ item, title }) => ({
    ...item,
    title: title.text || fileName(item.url),
  }));
}

function fileName(url: string): string {
  const { hostname, pathname } = new URL(url);
  const name = pathname.split("/").findLast((part) => part !== "") ?? hostname;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

export function scan(): Found[] {
  const videos = [...document.querySelectorAll("video")].filter(isWatchable);
  const items: Found[] = [];
  const known = videoLink(here());
  const files = mediaFiles(videos);

  if (known !== null && (known.certain || videos.length > 0)) items.push(asPage());
  for (const video of videos) {
    const near = linkNear(video);
    if (near !== null) items.push(near);
  }
  items.push(...files.map((url) => asFile(url, pageTitle())));
  // A player whose stream can't be seen: the app may still know the site.
  if (items.length === 0 && videos.length > 0 && !isKnownSite(here())) items.push(asPage());
  items.push(...links());
  return items;
}

const firstVideoLink = (root: Element): Found | null => {
  for (const anchor of root.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    const url = URL.parse(anchor.href);
    const known = isWeb(url) ? videoLink(url) : null;
    if (known !== null) {
      return {
        kind: "page",
        url: known.url,
        title: known.url === videoLink(here())?.url ? pageTitle() : anchorTitle(anchor).text || pageTitle(),
        thumbnailUrl: known.thumbnailUrl,
        referer: null,
      };
    }
  }
  return null;
};

/** In a feed, the link of the post a video belongs to. */
function linkNear(video: HTMLVideoElement): Found | null {
  if (!isKnownSite(here())) return null;
  const post = video.closest("article, [role='article']");
  const inPost = post && firstVideoLink(post);
  if (inPost) return inPost;

  const { width, height } = boxOf(video);
  const isVideoPage = videoLink(here()) !== null;
  for (let element = video.parentElement; element !== null; element = element.parentElement) {
    if (element === document.body || element.querySelectorAll("video").length > 1) return null;
    const box = element.getBoundingClientRect();
    // On a video's own page, links further out lead to other videos.
    if (isVideoPage && box.width * box.height > width * height * 1.3) return null;
    const found = firstVideoLink(element);
    if (found) return found;
  }
  return null;
}

/** The best thing to download for one particular video on the page. */
export function linkFor(video: HTMLVideoElement): Found | null {
  const near = linkNear(video);
  if (near !== null) return near;
  if (videoLink(here()) !== null) return asPage();
  // A feed on a known site where the post has no link to go by.
  if (isKnownSite(here())) return null;
  const source = URL.parse(video.currentSrc);
  if (isWeb(source)) return asFile(source, pageTitle());
  const streams = withoutVariants(mediaFiles([video])).filter((url) => /\.(?:m3u8|mpd)$/i.test(url.pathname));
  const [stream] = streams;
  return stream !== undefined && streams.length === 1 ? asFile(stream, pageTitle()) : asPage();
}
