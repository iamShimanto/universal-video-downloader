// Builds the browser extension into extension/dist, ready for "Load unpacked".
import { createHash } from "node:crypto";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SOURCE = join(ROOT, "extension");
const OUT_DIR = join(SOURCE, "dist");

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

const manifest = readJson(join(SOURCE, "manifest.json"));
manifest.version = readJson(join(ROOT, "package.json")).version;

// The browser derives the extension's id from this key, and the app only
// accepts that id. A mismatch would show up as "native host forbidden".
const digest = createHash("sha256").update(Buffer.from(manifest.key, "base64")).digest("hex");
const id = [...digest.slice(0, 32)].map((d) => String.fromCharCode(97 + parseInt(d, 16))).join("");
if (!readFileSync(join(ROOT, "src-tauri/src/bridge.rs"), "utf8").includes(`"${id}"`)) {
  throw new Error(`EXTENSION_ID in bridge.rs should be "${id}"`);
}

rmSync(OUT_DIR, { recursive: true, force: true });
for (const name of ["background", "content", "popup"]) {
  await build({
    configFile: false,
    root: SOURCE,
    publicDir: false,
    logLevel: "warn",
    build: {
      outDir: OUT_DIR,
      emptyOutDir: false,
      target: "chrome127",
      // One plain script each: content scripts can't import anything.
      lib: { entry: join(SOURCE, "src", `${name}.ts`), formats: ["iife"], name: "uvd", fileName: () => `${name}.js` },
    },
  });
}
for (const file of ["popup.html", "popup.css", "icons"]) {
  cpSync(join(SOURCE, file), join(OUT_DIR, file), { recursive: true });
}
const font = createRequire(import.meta.url).resolve(
  "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
);
cpSync(font, join(OUT_DIR, "inter.woff2"));
writeFileSync(join(OUT_DIR, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Extension ${manifest.version} built: ${OUT_DIR}`);
