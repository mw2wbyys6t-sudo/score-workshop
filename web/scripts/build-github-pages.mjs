import { execFileSync } from "node:child_process";
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_DIR = path.join(WEB_ROOT, "qoder-site-dist");
const OUTPUT_DIR = path.join(WEB_ROOT, "github-pages-dist");
const REPORT_PATH = path.join(WEB_ROOT, "github-pages-dist.json");

const baseArg = process.argv.find((arg) => arg.startsWith("--base="));
const base = baseArg ? baseArg.slice("--base=".length) : "/score-workshop/";
if (!base.startsWith("/") || !base.endsWith("/")) throw new Error("base must start and end with /");

const rootPrefixes = [
  "/assets/",
  "/brand/",
  "/characters/",
  "/local-library/",
  "/models/",
  "/samples/",
  "/site/",
  "/favicon.svg",
  "/beat.wav",
  "/chords.wav",
  "/piano_hands.wav",
];
const textExtensions = new Set([".html", ".js", ".css", ".json", ".svg", ".webmanifest"]);
const escapedPrefixes = rootPrefixes.map((prefix) => prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
const quotedRoot = new RegExp(`(["'\`])(${escapedPrefixes})`, "g");
// Vite 的 modulepreload helper 用 "/" + 相对依赖名生成 URL；必须在子路径部署时改为站点 base。
const preloadRoot = /return(["'`])\/\1\+e/g;

try {
  await stat(path.join(SOURCE_DIR, "index.html"));
} catch {
  execFileSync(process.execPath, [path.join(WEB_ROOT, "scripts", "build-qoder-site.mjs")], {
    cwd: WEB_ROOT,
    stdio: "inherit",
  });
}

await rm(OUTPUT_DIR, { recursive: true, force: true });
await mkdir(OUTPUT_DIR, { recursive: true });
await cp(SOURCE_DIR, OUTPUT_DIR, { recursive: true });

const files = [];
async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(full);
    else files.push(full);
  }
}
await walk(OUTPUT_DIR);

let rewrittenFiles = 0;
for (const file of files) {
  if (!textExtensions.has(path.extname(file).toLowerCase())) continue;
  const before = await readFile(file, "utf8");
  const after = before
    .replace(quotedRoot, (_match, quote, prefix) => `${quote}${base}${prefix.slice(1)}`)
    .replace(preloadRoot, (_match, quote) => `return${quote}${base}${quote}+e`);
  if (after !== before) {
    await writeFile(file, after);
    rewrittenFiles += 1;
  }
}

const html = await readFile(path.join(OUTPUT_DIR, "index.html"), "utf8");
if (!html.includes(`src="${base}assets/`)) throw new Error("pages index did not receive the deployment base path");
if (/src="\/(?:assets|brand|site)\//.test(html)) throw new Error("pages index still contains root-relative asset paths");

const remainingRootRefs = [];
for (const file of files) {
  if (!textExtensions.has(path.extname(file).toLowerCase())) continue;
  const text = await readFile(file, "utf8");
  if (new RegExp(`["'\`](?:${escapedPrefixes})`).test(text) || /return(["'`])\/\1\+e/.test(text)) {
    remainingRootRefs.push(path.relative(OUTPUT_DIR, file).replaceAll("\\", "/"));
  }
}
if (remainingRootRefs.length > 0) throw new Error(`unrewritten root asset refs: ${remainingRootRefs.join(", ")}`);

const totalBytes = (await Promise.all(files.map((file) => stat(file)))).reduce((sum, entry) => sum + entry.size, 0);
const report = {
  generatedAt: new Date().toISOString(),
  base,
  outputDirectory: OUTPUT_DIR,
  fileCount: files.length,
  totalBytes,
  rewrittenFiles,
};
await writeFile(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
