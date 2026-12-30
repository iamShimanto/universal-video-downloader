// Builds the app on this computer and packages it for Arch Linux, without
// Docker. The package is written to dist-linux/arch. Tauri can't make Arch
// packages, so it makes a .deb, which makepkg then repackages.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT_DIR = join(ROOT, "dist-linux", "arch");

const { productName, version } = JSON.parse(readFileSync(join(ROOT, "src-tauri", "tauri.conf.json"), "utf8"));
const deb = join(ROOT, "src-tauri", "target", "release", "bundle", "deb", `${productName}_${version}_amd64.deb`);

execFileSync("npx", ["tauri", "build", "--bundles", "deb"], { cwd: ROOT, stdio: "inherit" });

mkdirSync(OUT_DIR, { recursive: true });
const recipe = readFileSync(join(ROOT, "scripts", "linux", "PKGBUILD"), "utf8")
  .replaceAll("\r\n", "\n")
  .replace(/^pkgver=.*$/m, `pkgver=${version}`);
writeFileSync(join(OUT_DIR, "PKGBUILD"), recipe);
copyFileSync(deb, join(OUT_DIR, "uvd.deb"));
try {
  // makepkg compiles nothing here, so it needn't check the dependencies.
  execFileSync("makepkg", ["--force", "--nodeps", "--cleanbuild", "--clean"], {
    cwd: OUT_DIR,
    stdio: "inherit",
    env: { ...process.env, PKGDEST: OUT_DIR },
  });
} finally {
  rmSync(join(OUT_DIR, "uvd.deb"));
}
console.log(`Arch package: ${OUT_DIR}`);
