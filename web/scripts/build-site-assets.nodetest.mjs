import assert from "node:assert/strict";
import test from "node:test";
import { trimDrumGroups, trimPitchedGroups } from "./build-site-assets.mjs";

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
