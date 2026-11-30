import { describe, expect, it } from "vitest";
import { drumAuditionTarget, drumHandForPiece, drumStrikeMotion2d, drumStrikeTarget2d, isFreshDrumAudition, musicalBeatPhase, noteAttackEnvelope, retriggersDrumAttack, retriggersNoteAttack, strikeEnvelope } from "./stagePerformance";

describe("musical beat phase", () => {
  it("derives beat and bar accents from transport ticks without a wall clock", () => {
    expect(musicalBeatPhase(0, 480, 4)).toEqual({ beat: 0, beatPhase: 0, barPhase: 0 });
    expect(musicalBeatPhase(240, 480, 4)).toEqual({ beat: 0, beatPhase: 0.5, barPhase: 0.125 });
    expect(musicalBeatPhase(960, 480, 3)).toEqual({ beat: 2, beatPhase: 0, barPhase: 2 / 3 });
  });

  it("normalizes loop wraparound and rejects invalid timing", () => {
    expect(musicalBeatPhase(-240, 480, 4)).toEqual({ beat: 3, beatPhase: 0.5, barPhase: 0.875 });
    expect(musicalBeatPhase(Number.NaN, 480, 4)).toEqual({ beat: 0, beatPhase: 0, barPhase: 0 });
    expect(musicalBeatPhase(480, 0, 0)).toEqual({ beat: 0, beatPhase: 0, barPhase: 0 });
  });
});

describe("note attacks", () => {
  it("attacks only when the active pitch set begins or changes", () => {
    const previous = [60];
    expect(retriggersNoteAttack(null, [60])).toBe(true);
    expect(retriggersNoteAttack(previous, [])).toBe(false);
    expect(retriggersNoteAttack(previous, previous)).toBe(false);
    expect(retriggersNoteAttack(previous, [...previous])).toBe(false);
    expect(retriggersNoteAttack([], [60])).toBe(true);
    expect(retriggersNoteAttack([60], [60, 64])).toBe(true);
    expect(retriggersNoteAttack([60, 64], [64, 60])).toBe(false);
  });

  it("attacks each distinct drum onset once even when the pitch repeats", () => {
    expect(retriggersDrumAttack(null, ["kick-1"])).toBe(true);
    expect(retriggersDrumAttack(["kick-1"], ["kick-1"])).toBe(false);
    expect(retriggersDrumAttack(["kick-1"], ["kick-2"])).toBe(true);
    expect(retriggersDrumAttack(["kick-1"], [])).toBe(false);
    expect(retriggersDrumAttack([], ["kick-1"])).toBe(true);
    expect(retriggersDrumAttack(["kick-2", "kick-1"], ["kick-1", "kick-2", "kick-1"])).toBe(false);
  });

  it("decays an attack without a negative rebound", () => {
    expect(noteAttackEnvelope(1, 0)).toBe(1);
    expect(noteAttackEnvelope(1, 0.1)).toBeCloseTo(0.73, 2);
    expect(noteAttackEnvelope(1, 0.5)).toBe(0);
    expect(noteAttackEnvelope(1, 2)).toBe(0);
  });
});

describe("live drum auditions", () => {
  it("recognizes each new audition even when the pitch and notes stay identical", () => {
    expect(isFreshDrumAudition(null, 1)).toBe(true);
    expect(isFreshDrumAudition(1, 2)).toBe(true);
    expect(isFreshDrumAudition(2, 2)).toBe(false);
    expect(isFreshDrumAudition(2, null)).toBe(false);
    expect(isFreshDrumAudition(null, Number.NaN)).toBe(false);
  });

  it("maps auditions to the physical hand and cymbal instead of alternating", () => {
    expect(drumAuditionTarget("snare")).toEqual({ hand: "left", cymbal: null });
    expect(drumAuditionTarget("hi-hat")).toEqual({ hand: "left", cymbal: "left" });
    expect(drumAuditionTarget("ride")).toEqual({ hand: "right", cymbal: "right" });
    expect(drumAuditionTarget("crash")).toEqual({ hand: "right", cymbal: "right" });
    expect(drumAuditionTarget("kick")).toBeNull();
  });
});

describe("drummer performance", () => {
  it("maps drum pieces to the hand that physically plays them", () => {
    expect(drumHandForPiece("hi-hat")).toBe("left");
    expect(drumHandForPiece("snare")).toBe("left");
    expect(drumHandForPiece("tom")).toBe("right");
    expect(drumHandForPiece("ride")).toBe("right");
    expect(drumHandForPiece("crash")).toBe("right");
    expect(drumHandForPiece("kick")).toBeNull();
  });

  it("returns to a neutral grip between beats and alternates the sticks", () => {
    expect(strikeEnvelope(0.5, 0)).toBe(0);
    expect(strikeEnvelope(0, 0)).toBe(1);
    expect(strikeEnvelope(0, 0.5)).toBe(0.5);
    const left = drumStrikeMotion2d("left", 0.75);
    const right = drumStrikeMotion2d("right", 0.75);
    expect(left.x).toBeCloseTo(-right.x, 8);
    expect(left.y).toBeCloseTo(right.y, 8);
    expect(left.rotation).toBeCloseTo(-right.rotation, 8);
  });

  it("uses only the selected hand for real drum onsets", () => {
    expect(drumStrikeTarget2d(true, true, "right", "right", 0.8, 0)).toBe(0.8);
    expect(drumStrikeTarget2d(true, true, "left", "right", 0.8, 0)).toBe(0);
    expect(drumStrikeTarget2d(false, true, "right", "right", 0.8, 0)).toBe(0);
  });

  it("keeps beat fallback only for live drum auditions", () => {
    expect(drumStrikeTarget2d(true, false, "right", "right", 0, 0)).toBe(1);
    expect(drumStrikeTarget2d(true, false, "left", "right", 0, 0)).toBe(0);
  });

  it("allows a live audition attack while the song transport is stopped", () => {
    expect(drumStrikeTarget2d(false, false, "right", "right", 0.8, 0)).toBe(0.8);
    expect(drumStrikeTarget2d(false, false, "left", "right", 0.8, 0)).toBe(0);
    expect(drumStrikeTarget2d(false, false, "right", "right", 0, 0)).toBe(0);
    expect(drumStrikeTarget2d(false, true, "right", "right", 0.8, 0)).toBe(0);
  });

  it("keeps the seated drummer's strike travel bounded", () => {
    for (const side of ["left", "right"] as const) {
      for (let phase = 0; phase <= 1; phase += 0.05) {
        const motion = drumStrikeMotion2d(side, phase);
        expect(Math.abs(motion.x)).toBeLessThanOrEqual(1.5);
        expect(Math.abs(motion.y)).toBeLessThanOrEqual(3.4);
        expect(Math.abs(motion.rotation)).toBeLessThanOrEqual(0.14);
      }
    }
    expect(drumStrikeMotion2d("left", Number.NaN)).toEqual({ x: 0, y: 0, rotation: 0 });
  });
});
