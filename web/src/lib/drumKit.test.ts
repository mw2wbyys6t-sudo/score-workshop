import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  DRUM_ARTICULATIONS,
  DRUM_PHYSICALS,
  HI_HAT_TECHNIQUES,
  cymbalConeArgs,
  drumHitAmplitude,
  getDrumArticulation,
  getDrumPhysical,
  type DrumHit,
} from "./drumKit";
import { getDrumToneRoute } from "./tonePresets";

const EXPECTED_ARTICULATIONS = [
  ["kick", "center", "pad_kick"],
  ["snare", "center-top", "pad_snare"],
  ["tom", "22-center", "pad_tom_22"],
  ["tom", "18-center", "pad_tom_18"],
  ["tom", "15-center", "pad_tom_15"],
  ["tom", "14-center", "pad_tom_14"],
  ["hi-hat", "closed", "cymbal_hi_hat"],
  ["hi-hat", "loose-closed", "cymbal_hi_hat"],
  ["hi-hat", "open", "cymbal_hi_hat"],
  ["ride", "bow", "cymbal_ride"],
  ["crash", "bow", "cymbal_crash"],
] as const;

describe("drum kit contract", () => {
  it("contains exactly 11 articulations and 9 physical nodes", () => {
    expect(DRUM_ARTICULATIONS).toHaveLength(11);
    expect(DRUM_PHYSICALS).toHaveLength(9);
    expect(DRUM_ARTICULATIONS.map((a) => [a.piece, a.technique, a.physicalId])).toEqual(EXPECTED_ARTICULATIONS);
  });

  it("shares one hi-hat physical node across exactly three techniques", () => {
    expect(HI_HAT_TECHNIQUES).toEqual(["closed", "loose-closed", "open"]);
    const hiHat = DRUM_ARTICULATIONS.filter((a) => a.physicalId === "cymbal_hi_hat");
    expect(hiHat.map((a) => a.technique)).toEqual(HI_HAT_TECHNIQUES);
    for (const physical of DRUM_PHYSICALS.filter((p) => p.id !== "cymbal_hi_hat")) {
      expect(DRUM_ARTICULATIONS.filter((a) => a.physicalId === physical.id)).toHaveLength(1);
    }
  });

  it("maps every articulation to an existing tone route", () => {
    for (const articulation of DRUM_ARTICULATIONS) {
      expect(getDrumToneRoute(articulation.piece, articulation.technique)).toBeTruthy();
    }
  });

  it("returns the exact articulation and physical node", () => {
    expect(getDrumArticulation("hi-hat", "open")).toMatchObject({
      piece: "hi-hat",
      technique: "open",
      physicalId: "cymbal_hi_hat",
    });
    expect(getDrumPhysical("pad_tom_14")).toMatchObject({ id: "pad_tom_14", kind: "drum" });
    expect(getDrumPhysical("cymbal_crash")).toMatchObject({ id: "cymbal_crash", kind: "cymbal" });
  });

  it("rejects unknown articulations and nodes", () => {
    expect(() => getDrumArticulation("kick", "rim")).toThrow("未知鼓件演奏法");
    expect(() => getDrumPhysical("pad_missing")).toThrow("未知鼓件节点");
  });
});

describe("drum hit events", () => {
  it("builds finite cymbal geometry with 64 radial segments", () => {
    const args = cymbalConeArgs(0.54);
    const geometry = new THREE.ConeGeometry(...args);
    geometry.computeBoundingSphere();
    expect(Number.isFinite(geometry.boundingSphere?.radius)).toBe(true);
    expect(geometry.boundingSphere?.radius).toBeGreaterThan(0);
    expect(args[0]).toBeCloseTo(0.108);
    expect(args.slice(1)).toEqual([0.11, 64, 1]);
    geometry.dispose();
  });

  it("adds overlapping retriggers on the same physical node", () => {
    const hits: DrumHit[] = [
      { id: 1, physicalId: "pad_kick", startedAt: 0, duration: 0.35 },
      { id: 2, physicalId: "pad_kick", startedAt: 0.1, duration: 0.35 },
    ];
    expect(drumHitAmplitude(hits, "pad_kick", 0.2)).toBeGreaterThan(drumHitAmplitude(hits.slice(0, 1), "pad_kick", 0.2));
  });

  it("expires each event independently", () => {
    const hits: DrumHit[] = [
      { id: 1, physicalId: "pad_kick", startedAt: 0, duration: 0.35 },
      { id: 2, physicalId: "pad_kick", startedAt: 0.3, duration: 0.35 },
    ];
    expect(drumHitAmplitude(hits, "pad_kick", 0.4)).toBeGreaterThan(0);
    expect(drumHitAmplitude(hits, "pad_kick", 0.7)).toBe(0);
    expect(drumHitAmplitude(hits, "pad_snare", 0.4)).toBe(0);
  });
});
