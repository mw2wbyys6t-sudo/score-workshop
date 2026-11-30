import { execFileSync } from "node:child_process";
import { access, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copySiteStaticFiles, stageAssetPaths, verifySiteAssets } from "./build-site-assets.mjs";

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_DIR = path.join(WEB_ROOT, "qoder-site-public");
const OUTPUT_DIR = path.join(WEB_ROOT, "qoder-site-dist");
const REPORT_PATH = "F:/tmp/chuangyue-qoder-site-build.json";

async function exists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

if (!(await exists(path.join(PUBLIC_DIR, "samples", "guitar.json")))) {
  execFileSync(process.execPath, [path.join(WEB_ROOT, "scripts", "build-site-assets.mjs")], {
    cwd: WEB_ROOT,
    stdio: "inherit",
  });
} else {
  await verifySiteAssets();
}
await copySiteStaticFiles();

execFileSync(process.execPath, [path.join(WEB_ROOT, "node_modules", "vite", "bin", "vite.js"), "build", "--config", "vite.site.config.ts"], {
  cwd: WEB_ROOT,
  env: { ...process.env, VITE_QODER_SITE_DEMO: "1" },
  stdio: "inherit",
});

const required = [
  "index.html",
  "favicon.svg",
  "brand/creator-workshop-headphones-woman-selected-icon-128.png",
  "brand/creator-workshop-headphones-woman-selected-icon-192.png",
  "site/hero-band-live.webp",
  "site/band-show-poster.png",
  "site/band-show-loop.webm",
  "site/band-show-loop.mp4",
  ...stageAssetPaths(),
  "samples/guitar.json",
  "samples/piano.json",
  "samples/bass.json",
  "samples/drums.json",
  "local-library/index.json",
  "local-library/five-twenty-am.json",
];
for (const relative of required) {
  if (!(await exists(path.join(OUTPUT_DIR, relative)))) throw new Error(`site build missing ${relative}`);
}
await verifySiteAssets(OUTPUT_DIR);

const files = [];
async function walk(dir) {
  const { readdir } = await import("node:fs/promises");
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else files.push({ path: path.relative(OUTPUT_DIR, full).replaceAll("\\", "/"), bytes: (await stat(full)).size });
  }
}
await walk(OUTPUT_DIR);
const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
const index = await readFile(path.join(OUTPUT_DIR, "index.html"), "utf8");
const report = {
  generatedAt: new Date().toISOString(),
  outputDirectory: OUTPUT_DIR,
  totalBytes,
  totalMiB: Number((totalBytes / 1048576).toFixed(2)),
  fileCount: files.length,
  indexReferencesDemoEntry: index.includes("/assets/index-"),
  largestFiles: files.sort((a, b) => b.bytes - a.bytes).slice(0, 15),
};
await writeFile(REPORT_PATH, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
