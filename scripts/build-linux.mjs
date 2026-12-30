// Builds the Linux packages in a container, from Windows or Linux. Needs Docker.
// The finished .deb and .AppImage are written to dist-linux.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT_DIR = join(ROOT, "dist-linux");
const IMAGE = "uvd-linux-build";

const docker = (...args) => execFileSync("docker", args, { stdio: "inherit" });

// The project is copied, so the container never touches the Windows build or
// its node_modules. The volumes make later builds quick.
const STEPS = `
set -e
rsync -a --delete --exclude=/node_modules --exclude=/dist --exclude=/dist-linux --exclude=/extension/dist \
  --exclude=/src-tauri/target --exclude=/src-tauri/gen --exclude=/src-tauri/binaries --exclude=/.git /src/ /work/
npm ci --no-audit --no-fund
npm run sidecars
npx tauri build
rm -f /out/*.deb /out/*.AppImage
cp src-tauri/target/release/bundle/*/*.deb src-tauri/target/release/bundle/*/*.AppImage /out/
`;

mkdirSync(OUT_DIR, { recursive: true });
docker("build", "-t", IMAGE, join(ROOT, "scripts", "linux"));
docker(
  "run",
  "--rm",
  "-v", `${ROOT}:/src:ro`,
  "-v", `${OUT_DIR}:/out`,
  "-v", "uvd-linux-work:/work",
  "-v", "uvd-linux-cargo:/opt/cargo/registry",
  // Stripping would cut off the Python program inside yt-dlp.
  "-e", "NO_STRIP=true",
  // Set this to 1 or 2 if Docker has little memory.
  "-e", "CARGO_BUILD_JOBS",
  IMAGE,
  "bash", "-c", STEPS,
);
console.log(`Linux packages: ${OUT_DIR}`);
