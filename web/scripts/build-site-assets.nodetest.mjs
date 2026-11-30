import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { stageAssetPaths, trimDrumGroups, trimPitchedGroups, verifySiteAssets } from "./build-site-assets.mjs";

const SAMPLE_INTERVALS = { guitar: 2, piano: 4, bass: 1, drums: 0 };
const SAMPLE_BYTES = Buffer.from("isolated site sample fixture");

async function writeManifest(outputRoot, instrument, manifest) {
  const samples = path.join(outputRoot, "samples");
  await mkdir(path.join(samples, instrument), { recursive: true });
  await writeFile(path.join(samples, instrument, "tone.mp3"), SAMPLE_BYTES);
  await writeFile(path.join(samples, `${instrument}.json`), JSON.stringify({
    version: 1,
    instrument,
    license: "CC0-1.0",
    source: { url: "https://example.com/samples", version: "1.0.0" },
    checksums: {
      [`${instrument}/tone.mp3`]: createHash("sha256").update(SAMPLE_BYTES).digest("hex"),
    },
    groups: [{
      key: "40",
      piece: instrument,
      technique: "test",
      layers: [{
        velocityLow: 1,
        velocityHigh: 127,
        low: 40,
        high: 40,
        center: 40,
        variants: [`${instrument}/tone.mp3`],
      }],
    }],
    demoTrim: {
      note: "Qoder Site demo uses a spaced subset of the original real recordings.",
      originalSamples: 1,
      retainedSamples: 1,
      sampleInterval: SAMPLE_INTERVALS[instrument],
      codec: "mp3",
      bitrate: "96k",
    },
    ...manifest,
  }));
}

async function mutateManifest(outputRoot, instrument, mutate) {
  const file = path.join(outputRoot, "samples", `${instrument}.json`);
  const value = JSON.parse(await readFile(file, "utf8"));
  mutate(value);
  await writeFile(file, JSON.stringify(value));
}

async function sampleOutput(t) {
  const outputRoot = await mkdtemp(path.join(os.tmpdir(), "site-assets-test-"));
  t.after(() => rm(outputRoot, { recursive: true, force: true }));
  for (const instrument of Object.keys(SAMPLE_INTERVALS)) await writeManifest(outputRoot, instrument);
  return outputRoot;
}

test("site sample verification rejects a stale guitar manifest with matching files", async (t) => {
  const outputRoot = await sampleOutput(t);
  await writeManifest(outputRoot, "guitar", { demoTrim: {
    note: "Qoder Site demo uses a spaced subset of the original real recordings.",
    originalSamples: 1,
    retainedSamples: 1,
    sampleInterval: 1,
    codec: "mp3",
    bitrate: "96k",
  } });
  await assert.rejects(verifySiteAssets(outputRoot), /stale guitar manifest/);
});

test("site sample verification rejects a missing referenced sample", async (t) => {
  const outputRoot = await sampleOutput(t);
  await unlink(path.join(outputRoot, "samples", "guitar", "tone.mp3"));
  await assert.rejects(verifySiteAssets(outputRoot), /missing sample: guitar\/tone\.mp3/);
});

test("site sample verification rejects a sample checksum mismatch", async (t) => {
  const outputRoot = await sampleOutput(t);
  await writeFile(path.join(outputRoot, "samples", "guitar", "tone.mp3"), "changed");
  await assert.rejects(verifySiteAssets(outputRoot), /checksum mismatch: guitar\/tone\.mp3/);
});

test("site sample verification accepts valid artifacts for all four instruments", async (t) => {
  const outputRoot = await sampleOutput(t);
  await assert.doesNotReject(verifySiteAssets(outputRoot));
});

const invalidManifestCases = [
  ["missing license", (value) => { delete value.license; }, /license/],
  ["missing source", (value) => { delete value.source; }, /source/],
  ["invalid source URL", (value) => { value.source.url = ""; }, /source/],
  ["non-integer MIDI range", (value) => { value.groups[0].layers[0].low = "40"; }, /range/],
  ["out-of-range MIDI center", (value) => { value.groups[0].layers[0].center = 128; }, /range/],
  ["non-integer velocity", (value) => { value.groups[0].layers[0].velocityLow = 1.5; }, /velocity/],
  ["reversed velocity range", (value) => { value.groups[0].layers[0].velocityHigh = 0; }, /velocity/],
  ["parent path traversal", (value) => {
    value.groups[0].layers[0].variants = ["../outside.mp3"];
    value.checksums = { "../outside.mp3": "a".repeat(64) };
  }, /unsafe sample path/],
  ["absolute sample path", (value) => {
    value.groups[0].layers[0].variants = ["/tmp/outside.mp3"];
    value.checksums = { "/tmp/outside.mp3": "a".repeat(64) };
  }, /unsafe sample path/],
  ["non-integer trim counts", (value) => { value.demoTrim.retainedSamples = 1.5; }, /build settings/],
];

for (const [name, mutate, expected] of invalidManifestCases) {
  test(`site sample verification rejects ${name}`, async (t) => {
    const outputRoot = await sampleOutput(t);
    await mutateManifest(outputRoot, "guitar", mutate);
    await assert.rejects(verifySiteAssets(outputRoot), expected);
  });
}

test("site build includes every 2.5D body, hand and instrument layer", () => {
  const files = stageAssetPaths();
  assert.equal(files.filter((file) => /-body\.png$/.test(file)).length, 5);
  assert.ok(files.includes("characters/posed/drummer-seated-body.png"));
  assert.ok(!files.includes("characters/posed/drummer-body.png"));
  assert.equal(files.filter((file) => /-hand-[lr]\.png$/.test(file)).length, 10);
  assert.deepEqual(files.filter((file) => file.startsWith("characters/props/")).sort(), [
    "characters/props/bass-prop.svg",
    "characters/props/drumstick.svg",
    "characters/props/guitar-prop.svg",
    "characters/props/keytar-prop.svg",
    "characters/props/microphone-prop.svg",
  ]);
  assert.equal(new Set(files).size, files.length);
});

function pitchedGroup(center) {
  return {
    key: String(center),
    piece: "guitar",
    technique: "steel-string",
    layers: [{
      velocityLow: 1,
      velocityHigh: 127,
      low: center,
      high: center,
      center,
      variants: [`guitar/${center}/a.flac`, `guitar/${center}/b.flac`],
    }],
  };
}

test("trimPitchedGroups keeps intervals playable and retains one real sample per layer", () => {
  const groups = trimPitchedGroups([pitchedGroup(40), pitchedGroup(41), pitchedGroup(42), pitchedGroup(43)], 2);
  assert.deepEqual(groups.map((group) => group.key), ["40", "42"]);
  assert.deepEqual(groups.map((group) => [group.layers[0].low, group.layers[0].high]), [[40, 40], [41, 43]]);
  assert.deepEqual(groups.flatMap((group) => group.layers.flatMap((layer) => layer.variants)), [
    "guitar/40/a.flac",
    "guitar/42/a.flac",
  ]);
});

test("trimDrumGroups uses a strong velocity layer but lets every trigger velocity resolve", () => {
  const group = {
    key: "kick:center",
    piece: "kick",
    technique: "center",
    layers: [
      { velocityLow: 1, velocityHigh: 40, low: 36, high: 36, center: 36, variants: ["drums/soft.flac", "drums/soft2.flac"] },
      { velocityLow: 41, velocityHigh: 90, low: 36, high: 36, center: 36, variants: ["drums/mid.flac"] },
      { velocityLow: 91, velocityHigh: 127, low: 36, high: 36, center: 36, variants: ["drums/hard.flac"] },
    ],
  };
  const trimmed = trimDrumGroups([group]);
  assert.equal(trimmed.length, 1);
  assert.deepEqual(trimmed[0].layers[0], {
    velocityLow: 1,
    velocityHigh: 127,
    low: 36,
    high: 36,
    center: 36,
    variants: ["drums/hard.flac"],
  });
});
