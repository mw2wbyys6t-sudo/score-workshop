import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_ROOT = path.join(WEB_ROOT, "public");
const OUTPUT_ROOT = path.join(WEB_ROOT, "qoder-site-public");
const REPORT_PATH = "F:/tmp/chuangyue-qoder-site-assets.json";
const PITCHED_INTERVALS = { guitar: 2, piano: 4, bass: 1 };
const MP3_BITRATE = "96k";
const MAX_TOTAL_BYTES = 80 * 1024 * 1024;

function centerOf(group) {
  return group.layers[0].center;
}

export function trimPitchedGroups(groups, interval) {
  if (!Number.isInteger(interval) || interval < 1) throw new Error("interval must be a positive integer");
  const sorted = [...groups].sort((a, b) => centerOf(a) - centerOf(b));
  const chosen = sorted.filter((_, index) => index % interval === 0);
  const minKey = Math.min(...sorted.flatMap((group) => group.layers.map((layer) => layer.low)));
  const maxKey = Math.max(...sorted.flatMap((group) => group.layers.map((layer) => layer.high)));
  return chosen.map((group, index) => {
    const center = centerOf(group);
    const prev = index > 0 ? centerOf(chosen[index - 1]) : null;
    const next = index < chosen.length - 1 ? centerOf(chosen[index + 1]) : null;
    const low = prev === null ? minKey : Math.ceil((prev + center) / 2);
    const high = next === null ? maxKey : Math.ceil((center + next) / 2) - 1;
    return {
      ...group,
      layers: group.layers.map((layer) => ({ ...layer, low, high, variants: [layer.variants[0]] })),
    };
  });
}

export function trimDrumGroups(groups) {
  return groups.map((group) => {
    const sourceLayer = group.layers.find((layer) => 100 >= layer.velocityLow && 100 <= layer.velocityHigh)
      ?? group.layers[Math.floor(group.layers.length / 2)];
    return {
      ...group,
      layers: [{
        velocityLow: 1,
        velocityHigh: 127,
        low: sourceLayer.low,
        high: sourceLayer.high,
        center: sourceLayer.center,
        variants: [sourceLayer.variants[0]],
      }],
    };
  });
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function compressedPath(relative) {
  return relative.replace(/\.flac$/i, ".mp3");
}

function rewriteSamplePaths(groups) {
  return groups.map((group) => ({
    ...group,
    layers: group.layers.map((layer) => ({ ...layer, variants: layer.variants.map(compressedPath) })),
  }));
}

function validateManifestShape(manifest) {
  const variants = [];
  for (const group of manifest.groups) {
    if (!group.key || !group.piece || !group.technique || !group.layers.length) throw new Error(`invalid group ${group.key}`);
    for (const layer of group.layers) {
      if (layer.low > layer.high || layer.center < layer.low || layer.center > layer.high) throw new Error(`invalid range ${group.key}`);
      for (const variant of layer.variants) {
        if (!/\.(flac|mp3|ogg|m4a)$/i.test(variant)) throw new Error(`invalid sample extension ${variant}`);
        variants.push(variant);
      }
    }
  }
  const unique = [...new Set(variants)];
  if (unique.length !== Object.keys(manifest.checksums).length) throw new Error("checksum count mismatch");
  for (const variant of unique) if (!manifest.checksums[variant]) throw new Error(`missing checksum ${variant}`);
}

async function fileSize(file) {
  return (await stat(file)).size;
}

async function buildInstrument(instrument) {
  const manifestPath = path.join(SOURCE_ROOT, "samples", `${instrument}.json`);
  const source = JSON.parse(await readFile(manifestPath, "utf8"));
  const trimmed = instrument === "drums"
    ? trimDrumGroups(source.groups)
    : trimPitchedGroups(source.groups, PITCHED_INTERVALS[instrument]);
  const groups = rewriteSamplePaths(trimmed);
  const variants = [...new Set(groups.flatMap((group) => group.layers.flatMap((layer) => layer.variants)))];
  const checksums = {};
  let sourceBytes = 0;
  let outputBytes = 0;

  for (const [index, variant] of variants.entries()) {
    const sourcePath = path.join(SOURCE_ROOT, "samples", variant.replace(/\.mp3$/i, ".flac"));
    const outputRelative = variant;
    const outputPath = path.join(OUTPUT_ROOT, "samples", outputRelative);
    await mkdir(path.dirname(outputPath), { recursive: true });
    execFileSync("ffmpeg", [
      "-hide_banner",
      "-loglevel", "error",
      "-y",
      "-i", sourcePath,
      "-vn",
      "-map_metadata", "-1",
      "-codec:a", "libmp3lame",
      "-b:a", MP3_BITRATE,
      outputPath,
    ], { stdio: "pipe" });
    const bytes = await readFile(outputPath);
    checksums[outputRelative] = sha256(bytes);
    sourceBytes += await fileSize(sourcePath);
    outputBytes += bytes.length;
    if ((index + 1) % 25 === 0 || index + 1 === variants.length) {
      process.stdout.write(`${instrument}: ${index + 1}/${variants.length}\n`);
    }
  }

  const manifest = {
    version: 1,
    instrument,
    license: source.license,
    source: source.source,
    checksums,
    groups,
    demoTrim: {
      note: "Qoder Site demo uses a spaced subset of the original real recordings.",
      originalSamples: Object.keys(source.checksums).length,
      retainedSamples: variants.length,
      sampleInterval: instrument === "drums" ? 0 : PITCHED_INTERVALS[instrument],
      codec: "mp3",
      bitrate: MP3_BITRATE,
    },
  };
  validateManifestShape(manifest);
  await writeFile(path.join(OUTPUT_ROOT, "samples", `${instrument}.json`), JSON.stringify(manifest), "utf8");
  return {
    instrument,
    originalSamples: Object.keys(source.checksums).length,
    retainedSamples: variants.length,
    groups: groups.length,
    interval: instrument === "drums" ? 0 : PITCHED_INTERVALS[instrument],
    sourceBytes,
    outputBytes,
  };
}

export async function copySiteStaticFiles() {
  await mkdir(path.join(OUTPUT_ROOT, "models"), { recursive: true });
  await mkdir(path.join(OUTPUT_ROOT, "site"), { recursive: true });
  await mkdir(path.join(OUTPUT_ROOT, "characters"), { recursive: true });
  const modelNames = ["guitar.glb", "piano.glb", "bass.glb", "drum_kit.glb"];
  for (const name of modelNames) {
    await copyFile(path.join(SOURCE_ROOT, "models", name), path.join(OUTPUT_ROOT, "models", name));
  }
  await copyFile(path.join(SOURCE_ROOT, "favicon.svg"), path.join(OUTPUT_ROOT, "favicon.svg"));
  await copyFile(path.join(SOURCE_ROOT, "site", "hero-band.svg"), path.join(OUTPUT_ROOT, "site", "hero-band.svg"));
  const { readdir } = await import("node:fs/promises");
  await mkdir(path.join(OUTPUT_ROOT, "characters", "props"), { recursive: true });
  await mkdir(path.join(OUTPUT_ROOT, "characters", "hands"), { recursive: true });
  for (const entry of await readdir(path.join(SOURCE_ROOT, "characters"), { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".webp")) {
      await copyFile(path.join(SOURCE_ROOT, "characters", entry.name), path.join(OUTPUT_ROOT, "characters", entry.name));
    }
  }
  for (const entry of await readdir(path.join(SOURCE_ROOT, "characters", "props"), { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".svg")) {
      await copyFile(path.join(SOURCE_ROOT, "characters", "props", entry.name), path.join(OUTPUT_ROOT, "characters", "props", entry.name));
    }
  }
  for (const entry of await readdir(path.join(SOURCE_ROOT, "characters", "hands"), { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".webp")) {
      await copyFile(path.join(SOURCE_ROOT, "characters", "hands", entry.name), path.join(OUTPUT_ROOT, "characters", "hands", entry.name));
    }
  }
  await copyFile(path.join(SOURCE_ROOT, "samples", "LICENSE.txt"), path.join(OUTPUT_ROOT, "samples", "LICENSE.txt"));
}

async function verifyAllFiles(manifests) {
  for (const { instrument, manifest } of manifests) {
    for (const [variant, expected] of Object.entries(manifest.checksums)) {
      const file = path.join(OUTPUT_ROOT, "samples", variant);
      const actual = sha256(await readFile(file));
      if (actual !== expected) throw new Error(`checksum mismatch: ${instrument}/${variant}`);
    }
  }
}

export async function buildSiteAssets() {
  await rm(OUTPUT_ROOT, { recursive: true, force: true });
  await mkdir(OUTPUT_ROOT, { recursive: true });
  const instruments = ["guitar", "piano", "bass", "drums"];
  const summaries = [];
  const manifests = [];
  for (const instrument of instruments) {
    const summary = await buildInstrument(instrument);
    summaries.push(summary);
    manifests.push({
      instrument,
      manifest: JSON.parse(await readFile(path.join(OUTPUT_ROOT, "samples", `${instrument}.json`), "utf8")),
    });
  }
  await copySiteStaticFiles();
  await verifyAllFiles(manifests);

  const files = [];
  async function walk(dir) {
    const { readdir } = await import("node:fs/promises");
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else files.push({ path: path.relative(OUTPUT_ROOT, full).replaceAll("\\", "/"), bytes: await fileSize(full) });
    }
  }
  await walk(OUTPUT_ROOT);
  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
  const report = {
    generatedAt: new Date().toISOString(),
    note: "Measured output of the Qoder Site demo asset build. Original full sample bank is not part of this output.",
    instruments: summaries,
    retainedSamples: summaries.reduce((sum, item) => sum + item.retainedSamples, 0),
    totalBytes,
    totalMiB: Number((totalBytes / 1048576).toFixed(2)),
    largestFiles: files.sort((a, b) => b.bytes - a.bytes).slice(0, 12),
  };
  await writeFile(REPORT_PATH, JSON.stringify(report, null, 2));
  if (totalBytes > MAX_TOTAL_BYTES) throw new Error(`site asset budget exceeded: ${report.totalMiB} MiB`);
  console.log(JSON.stringify(report, null, 2));
  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  buildSiteAssets().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
