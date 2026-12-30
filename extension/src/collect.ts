import type { Found, Message } from "./types";

/** Frames answer within a few milliseconds; busy pages get a little longer. */
const ANSWER_MS = 250;

const ORDER = { page: 0, file: 1, link: 2 } as const;

/** Asks every frame of a tab for its videos. `null` if no frame answered. */
export async function collect(tabId: number): Promise<Found[] | null> {
  const id = crypto.randomUUID();
  const lists: Found[][] = [];
  const listen = (message: Message, sender: chrome.runtime.MessageSender) => {
    if (message.type !== "found" || message.id !== id) return;
    // The page's own list comes before those of embedded players.
    if (sender.frameId === 0) lists.unshift(message.items);
    else lists.push(message.items);
  };
  chrome.runtime.onMessage.addListener(listen);
  try {
    // Rejects where extensions can't run, and in tabs opened before this was installed.
    await chrome.tabs.sendMessage(tabId, { type: "scan", id } satisfies Message);
    await new Promise((resolve) => setTimeout(resolve, ANSWER_MS));
  } catch {
    return null;
  } finally {
    chrome.runtime.onMessage.removeListener(listen);
  }

  const unique = new Map<string, Found>();
  const all = lists.flat().sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
  for (const item of all) if (!unique.has(item.url)) unique.set(item.url, item);
  return [...unique.values()];
}
