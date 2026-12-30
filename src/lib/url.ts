/** Sites people mostly copy video links from. Any other link can still be pasted. */
const VIDEO_HOSTS = [
  "youtube.com",
  "youtu.be",
  "facebook.com",
  "fb.watch",
  "tiktok.com",
  "instagram.com",
  "x.com",
  "twitter.com",
  "vimeo.com",
  "dailymotion.com",
  "twitch.tv",
  "reddit.com",
  "bilibili.com",
];

/** Returns every web link in pasted text, in order and without repeats. */
export function extractUrls(text: string): string[] {
  const links = text.split(/\s+/).filter((part) => {
    const url = URL.parse(part);
    return url !== null && (url.protocol === "https:" || url.protocol === "http:");
  });
  return [...new Set(links)];
}

/** Whether a link is worth suggesting: a page on a known video site, not its front page. */
export function looksLikeVideo(link: string): boolean {
  const url = URL.parse(link);
  if (url === null || url.pathname === "/") return false;
  return VIDEO_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
}

/** The playlist named inside a YouTube video link, if it can be opened by itself. */
export function playlistInVideoLink(link: string): string | null {
  const url = URL.parse(link);
  const list = url?.searchParams.get("list");
  if (!url || !list || url.pathname === "/playlist") return null;
  if (!/(^|\.)(youtube\.com|youtu\.be)$/.test(url.hostname)) return null;
  // Lists starting with "RD" are mixes made up on the fly; WL and LL are private.
  if (/^(RD|WL$|LL$)/.test(list)) return null;
  return `https://www.youtube.com/playlist?list=${encodeURIComponent(list)}`;
}
