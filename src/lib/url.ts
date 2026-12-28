/** Returns every web link in pasted text, in order. */
export function extractUrls(text: string): string[] {
  return text
    .split(/\s+/)
    .filter((part) => {
      const url = URL.parse(part);
      return url !== null && (url.protocol === "https:" || url.protocol === "http:");
    });
}
