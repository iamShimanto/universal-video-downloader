/** Recognizes links to single videos on the big video sites. */

interface VideoLink {
  /** The link without tracking or playlist extras. */
  url: string;
  thumbnailUrl: string | null;
  /** False where the same kind of link is often a post without a video. */
  certain: boolean;
}

interface Site {
  hosts: readonly string[];
  match: (url: URL) => VideoLink | null;
}

const link = (url: string, certain = true): VideoLink => ({ url, thumbnailUrl: null, certain });

/** Keeps the address up to the part `pattern` matches. */
const byPath =
  (pattern: RegExp, certain = true) =>
  (url: URL) => {
    const path = pattern.exec(url.pathname)?.[0];
    return path === undefined ? null : link(url.origin + path, certain);
  };

function youtube(url: URL): VideoLink | null {
  const id =
    url.hostname === "youtu.be"
      ? url.pathname.slice(1)
      : url.pathname === "/watch"
        ? url.searchParams.get("v")
        : /^\/(?:shorts|live|embed)\/([^/]+)/.exec(url.pathname)?.[1];
  if (!id || !/^[\w-]{11}$/.test(id) || id === "videoseries") return null;
  return {
    url: `https://www.youtube.com/watch?v=${id}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    certain: true,
  };
}

function facebook(url: URL): VideoLink | null {
  const id = url.searchParams.get("v");
  if (/^\/watch\/?$/.test(url.pathname)) {
    return id && /^\d+$/.test(id) ? link(`https://www.facebook.com/watch/?v=${id}`) : null;
  }
  return byPath(/^\/(?:reel\/\d+|share\/[vr]\/[\w-]+|[^/]+\/videos\/(?:[^/]+\/)?\d+)/)(url);
}

const SITES: readonly Site[] = [
  { hosts: ["youtube.com", "youtu.be", "youtube-nocookie.com"], match: youtube },
  { hosts: ["facebook.com"], match: facebook },
  { hosts: ["fb.watch"], match: byPath(/^\/[\w-]{5,}/) },
  { hosts: ["vm.tiktok.com", "vt.tiktok.com"], match: byPath(/^\/\w+/) },
  { hosts: ["tiktok.com"], match: byPath(/^\/@[^/]*\/video\/\d+/) },
  {
    hosts: ["instagram.com"],
    match: (url) =>
      byPath(/^\/(?:[^/]+\/)?(?:reel|reels|tv)\/[\w-]{6,}/)(url) ??
      byPath(/^\/(?:[^/]+\/)?p\/[\w-]{6,}/, false)(url),
  },
  { hosts: ["x.com", "twitter.com"], match: byPath(/^\/\w+\/status\/\d+/, false) },
  { hosts: ["player.vimeo.com"], match: (url) => (/^\/video\/\d+/.test(url.pathname) ? link(url.href) : null) },
  { hosts: ["vimeo.com"], match: byPath(/^\/(?:channels\/\w+\/)?\d{5,}(?:\/[0-9a-f]{8,})?/) },
  { hosts: ["dailymotion.com"], match: byPath(/^\/(?:embed\/)?video\/\w+/) },
  { hosts: ["clips.twitch.tv"], match: byPath(/^\/[\w-]{8,}/) },
  { hosts: ["twitch.tv"], match: byPath(/^\/(?:videos\/\d+|\w+\/clip\/[\w-]+)/) },
  { hosts: ["reddit.com"], match: byPath(/^\/r\/\w+\/comments\/\w+/, false) },
  { hosts: ["bilibili.com"], match: byPath(/^\/video\/(?:BV|av)\w+/) },
];

function siteOf(url: URL): Site | undefined {
  return SITES.find(({ hosts }) =>
    hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`)),
  );
}

/** Whether the app knows this site, so its raw media files aren't worth listing. */
export const isKnownSite = (url: URL) => siteOf(url) !== undefined;

export const videoLink = (url: URL): VideoLink | null => siteOf(url)?.match(url) ?? null;

const MEDIA_FILE = /\.(?:mp4|m4v|webm|mov|mkv|m3u8|mpd)$/i;

export const isMediaFile = (url: URL) =>
  (url.protocol === "https:" || url.protocol === "http:") && MEDIA_FILE.test(url.pathname);

/** "(3) Some video - YouTube" becomes "Some video". */
export const cleanTitle = (title: string) =>
  title
    .replace(/^\(\d+\+?\)\s*/, "")
    .replace(/\s+[-|•·/]\s+(?:YouTube(?: Music)?|Facebook|TikTok|Instagram|X|Vimeo|Dailymotion|Twitch|Reddit)$/, "")
    .trim();
