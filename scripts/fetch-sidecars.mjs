// Downloads the bundled command-line tools into src-tauri/binaries, named the
// way Tauri expects (<name>-<target triple>.exe). Every download is checked
// against the SHA-256 digest pinned below.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TRIPLE = "x86_64-pc-windows-msvc";
const OUT_DIR = fileURLToPath(new URL("../src-tauri/binaries/", import.meta.url));
const GITHUB = "https://github.com";

const DOWNLOADS = [
  {
    url: `${GITHUB}/yt-dlp/yt-dlp/releases/download/2026.12.12/yt-dlp.exe`,
    sha256: "4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6",
    files: { "yt-dlp": null },
  },
  {
    url: `${GITHUB}/GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-essentials_build.zip`,
    sha256: "b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd",
    files: {
      ffmpeg: "ffmpeg-9.1-essentials_build/bin/ffmpeg.exe",
      ffprobe: "ffmpeg-9.1-essentials_build/bin/ffprobe.exe",
    },
  },
  {
    // JavaScript runtime yt-dlp needs to solve YouTube's challenges.
    url: `${GITHUB}/quickjs-ng/quickjs/releases/download/v0.19.0/qjs-windows-x86_64.exe`,
    sha256: "b1315b129faab4fd7fa466946289f33446917476e86cbb5ad523124318e6628c",
    files: { qjs: null },
  },
];

const target = (name) => join(OUT_DIR, `${name}-${TRIPLE}.exe`);

async function install({ url, sha256, files }) {
  const names = Object.keys(files);
  if (names.every((name) => existsSync(target(name)))) {
    console.log(`Already present: ${names.join(", ")}`);
    return;
  }

  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  const actual = createHash("sha256").update(data).digest("hex");
  if (actual !== sha256) throw new Error(`Checksum mismatch for ${url}: got ${actual}`);

  const workDir = mkdtempSync(join(tmpdir(), "uvd-sidecar-"));
  try {
    const download = join(workDir, "download");
    writeFileSync(download, data);
    const members = Object.values(files).filter((member) => member !== null);
    if (members.length > 0) {
      // Windows ships bsdtar, which reads zip archives.
      const tar = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
      execFileSync(tar, ["-xf", download, "-C", workDir, ...members]);
    }
    for (const [name, member] of Object.entries(files)) {
      copyFileSync(member === null ? download : join(workDir, member), target(name));
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
  console.log(`Installed: ${names.join(", ")}`);
}

mkdirSync(OUT_DIR, { recursive: true });
await Promise.all(DOWNLOADS.map(install));
