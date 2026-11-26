import { describe, expect, it } from "vitest";
import { SampleRangeError, pickSample, validateManifest, validateVelocity, type InstrumentManifest } from "./sampleSelection";

const bass: InstrumentManifest = {
  version: 1,
  instrument: "bass",
  license: "CC0-1.0",
  source: { url: "https://example.test/bass", version: "1" },
  checksums: { "bass.flac": "a".repeat(64) },
  groups: [{
    key: "33",
    piece: "bass",
    technique: "sustain",
    layers: [
      { velocityLow: 1, velocityHigh: 60, low: 33, high: 38, center: 37, variants: ["bass.flac", "bass.flac", "bass.flac", "bass.flac"] },
      { velocityLow: 61, velocityHigh: 95, low: 33, high: 38, center: 37, variants: ["bass.flac"] },
      { velocityLow: 96, velocityHigh: 120, low: 33, high: 38, center: 37, variants: ["bass.flac"] },
      { velocityLow: 121, velocityHigh: 127, low: 33, high: 38, center: 37, variants: ["bass.flac"] },
    ],
  }],
};

function uniqueBass(): InstrumentManifest {
  const value = structuredClone(bass);
  value.checksums = {};
  value.groups[0].layers[0].variants.forEach((_, i) => {
    const name = `bass-${i}.flac`;
    value.groups[0].layers[0].variants[i] = name;
    value.checksums[name] = "b".repeat(64);
  });
  return value;
}

describe("sample selection", () => {
  it.each([[1, 0], [60, 0], [61, 1], [95, 1], [96, 2], [120, 2], [121, 3], [127, 3]])("selects velocity %i layer %i", (velocity, index) => {
    expect(pickSample(bass.groups, 37, velocity, new Map()).layer).toBe(bass.groups[0].layers[index]);
  });

  it("cycles all four variants and only advances that pitch/layer cursor", () => {
    const value = uniqueBass();
    const cursors = new Map<string, number>();
    expect([0, 1, 2, 3, 4].map(() => pickSample(value.groups, 37, 1, cursors).variant)).toEqual(value.groups[0].layers[0].variants.map((v) => v).concat(value.groups[0].layers[0].variants[0]));
    expect(pickSample(value.groups, 37, 90, cursors).index).toBe(0);
    expect(pickSample(value.groups, 38, 1, cursors).index).toBe(1);
    const other = structuredClone(value.groups[0]);
    other.key = "other";
    expect(pickSample([...value.groups, other], 37, 1, cursors, "other").index).toBe(0);
  });

  it("cycles actual guitar strings within the same note and velocity", () => {
    const value = uniqueBass();
    value.groups[0].layers = [
      { ...value.groups[0].layers[0], low: 40, high: 40, center: 40, string: "A", variants: ["a.flac", "a2.flac"] },
      { ...value.groups[0].layers[0], low: 40, high: 40, center: 40, string: "E", variants: ["e.flac", "e2.flac"] },
    ];
    value.checksums = Object.fromEntries(["a.flac", "a2.flac", "e.flac", "e2.flac"].map((v) => [v, "c".repeat(64)]));
    const cursors = new Map<string, number>();
    const picks = [0, 1, 2, 3].map(() => pickSample(value.groups, 40, 1, cursors));
    expect(picks.map((p) => p.variant)).toEqual(["a.flac", "a2.flac", "e.flac", "e2.flac"]);
    expect(picks.map((p) => p.layer.string)).toEqual(["A", "A", "E", "E"]);
  });

  it("rejects unsupported native bass notes rather than inventing samples", () => {
    expect(() => pickSample(bass.groups, 28, 100, new Map())).toThrow(SampleRangeError);
    expect(() => pickSample(bass.groups, 32, 100, new Map())).toThrow(SampleRangeError);
    expect(pickSample(bass.groups, 33, 100, new Map()).playbackRate).toBeCloseTo(2 ** (-4 / 12));
  });

  it("selects drum articulation by key, not melodic fingering", () => {
    const value = structuredClone(bass);
    value.instrument = "drums";
    value.groups[0].key = "kick:closed";
    value.groups[0].piece = "kick";
    value.groups[0].technique = "closed";
    expect(pickSample(value.groups, 36, 100, new Map(), "kick:closed").group.piece).toBe("kick");
    expect(() => pickSample(value.groups, 36, 100, new Map(), "snare:center")).toThrow(SampleRangeError);
  });

  it.each([0, 128, -1, 60.5, Number.NaN, Number.POSITIVE_INFINITY])("rejects invalid velocity %s", (velocity) => {
    expect(() => validateVelocity(velocity)).toThrow();
  });

  it("rejects incomplete, unsafe and mismatched manifests", () => {
    expect(() => validateManifest({})).toThrow();
    const badRange = uniqueBass();
    badRange.groups[0].layers[0].center = 20;
    expect(() => validateManifest(badRange)).toThrow(/center/);
    const badUrl = uniqueBass();
    badUrl.groups[0].layers[0].variants[0] = "../bass.flac";
    expect(() => validateManifest(badUrl)).toThrow(/relative/);
    const missingChecksum = uniqueBass();
    delete missingChecksum.checksums[missingChecksum.groups[0].layers[0].variants[0]];
    expect(() => validateManifest(missingChecksum)).toThrow(/checksum/);
    const wrongInstrument = uniqueBass();
    wrongInstrument.instrument = "piano";
    expect(() => validateManifest(wrongInstrument)).toThrow();
  });

  it("accepts a complete manifest", () => {
    expect(validateManifest(bass)).toEqual(bass);
  });

  it("accepts browser-decodable compressed samples but rejects unknown extensions", () => {
    const compressed = uniqueBass();
    for (const group of compressed.groups) {
      for (const layer of group.layers) layer.variants = layer.variants.map((variant) => variant.replace(/\.flac$/, ".mp3"));
    }
    const variants = [...new Set(compressed.groups.flatMap((group) => group.layers.flatMap((layer) => layer.variants)))];
    compressed.checksums = Object.fromEntries(variants.map((variant) => [variant, "d".repeat(64)]));
    expect(() => validateManifest(compressed)).not.toThrow();

    const unknown = uniqueBass();
    for (const group of unknown.groups) {
      for (const layer of group.layers) layer.variants = layer.variants.map((variant) => variant.replace(/\.flac$/, ".wav"));
    }
    const names = [...new Set(unknown.groups.flatMap((group) => group.layers.flatMap((layer) => layer.variants)))];
    unknown.checksums = Object.fromEntries(names.map((variant) => [variant, "e".repeat(64)]));
    expect(() => validateManifest(unknown)).toThrow(/sample must be/);
  });
});
