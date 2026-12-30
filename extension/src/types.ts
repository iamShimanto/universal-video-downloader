export type Quality = "best" | "1080" | "720" | "480" | "mp3";

/** What the desktop app receives. Leave `quality` null to only show the video there. */
export interface Link {
  url: string;
  quality: Quality | null;
  /** Only for bare media files: the app looks up everything else itself. */
  title: string | null;
  thumbnailUrl: string | null;
  /** The page a file or embedded player belongs to. Some servers insist on it. */
  referer: string | null;
}

/** Something downloadable on a page, most relevant kind first. */
export interface Found {
  kind: "page" | "file" | "link";
  url: string;
  title: string;
  thumbnailUrl: string | null;
  referer: string | null;
}

export type SendResult =
  | { status: "sent" }
  | { status: "duplicate" }
  | { status: "launched" }
  | { status: "failed"; error: string }
  /** The browser can't find the app's helper. */
  | { status: "missing" };

export type Message =
  /** A frame's list of videos is different now. */
  | { type: "changed" }
  /** Asks every frame of a tab for its list. */
  | { type: "scan"; id: string }
  | { type: "found"; id: string; items: Found[] }
  /** Asks one frame what was under the last right-click. */
  | { type: "right-clicked" }
  | { type: "send"; link: Link };

export const linkTo = (found: Found, quality: Quality | null): Link => ({
  url: found.url,
  quality,
  title: found.kind === "file" ? found.title : null,
  thumbnailUrl: found.kind === "file" ? found.thumbnailUrl : null,
  referer: found.referer,
});
