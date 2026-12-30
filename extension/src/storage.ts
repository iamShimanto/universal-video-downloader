import type { Quality } from "./types";

interface Stored {
  quality: Quality;
  /** Sites where the user closed the button on videos. */
  hiddenSites: string[];
}

const DEFAULTS: Stored = { quality: "best", hiddenSites: [] };

export const load = () => chrome.storage.local.get<Stored>(DEFAULTS);

export const saveQuality = (quality: Quality) => chrome.storage.local.set({ quality });

export async function setSiteHidden(site: string, hidden: boolean) {
  const { hiddenSites } = await load();
  const others = hiddenSites.filter((other) => other !== site);
  await chrome.storage.local.set({ hiddenSites: hidden ? [...others, site] : others });
}
