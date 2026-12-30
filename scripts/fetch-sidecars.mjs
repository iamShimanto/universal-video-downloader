// Downloads the bundled command-line tools into src-tauri/binaries, named the
// way Tauri expects (<name>-<target triple>). Windows and Linux each get
// their own. Every download is checked
// against the SHA-256 digest pinned below.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = fileURLToPath(new URL("../src-tauri/binaries/", import.meta.url));
const GITHUB = "https://github.com";

const WINDOWS = [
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
    url: `${GITHUB}/denoland/deno/releases/download/v2.9.10/deno-x86_64-pc-windows-msvc.zip`,
    sha256: "a450f28de01bcad49005eb4a1963883e871c19a0a1f642292882e5d079f3482d",
    files: { deno: "deno.exe" },
  },
];

const FFMPEG_LINUX = "ffmpeg-n9.1-68-g08fe207199-linux64-gpl-9.1";

const LINUX = [
  {
    url: `${GITHUB}/yt-dlp/yt-dlp/releases/download/2026.12.12/yt-dlp_linux`,
    sha256: "57fb976d662123be366065e364f0f4a8924007c2988c7b1ca3b309201333cc7a",
    files: { "yt-dlp": null },
  },
  {
    url: `${GITHUB}/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-12-28-13-27/${FFMPEG_LINUX}.tar.xz`,
    sha256: "798320a67ae8148d4e77a72fffff4382fd71bc396a40f0407735ff4995157a01",
    files: {
      ffmpeg: `${FFMPEG_LINUX}/bin/ffmpeg`,
      ffprobe: `${FFMPEG_LINUX}/bin/ffprobe`,
    },
  },
  {
    url: `${GITHUB}/denoland/deno/releases/download/v2.9.10/deno-x86_64-unknown-linux-gnu.zip`,
    sha256: "8ce63c0f2940d01c56d01c24669876398f2308ace98791f0648e882e09cb2b63",
    files: { deno: "deno" },
  },
];

const isWindows = process.platform === "win32";

const target = (name) =>
  join(OUT_DIR, isWindows ? `${name}-x86_64-pc-windows-msvc.exe` : `${name}-x86_64-unknown-linux-gnu`);

function extract(archive, folder, members) {
  if (isWindows) {
    // Windows ships bsdtar, which reads zip archives.
    const tar = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
    execFileSync(tar, ["-xf", archive, "-C", folder, ...members]);
  } else if (members.some((member) => member.includes("/"))) {
    execFileSync("tar", ["-xJf", archive, "-C", folder, ...members]);
  } else {
    execFileSync("unzip", ["-q", archive, ...members, "-d", folder]);
  }
}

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
    if (members.length > 0) extract(download, workDir, members);
    for (const [name, member] of Object.entries(files)) {
      copyFileSync(member === null ? download : join(workDir, member), target(name));
      if (!isWindows) chmodSync(target(name), 0o755);
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
  console.log(`Installed: ${names.join(", ")}`);
}

mkdirSync(OUT_DIR, { recursive: true });
await Promise.all((isWindows ? WINDOWS : LINUX).map(install));
