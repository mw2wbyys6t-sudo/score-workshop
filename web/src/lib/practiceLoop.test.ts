import { describe, expect, it } from "vitest";
import { loopBounds } from "./practiceLoop";
import type { BeatInfo, MusicalScore, ScoreElement } from "../types";

function el(pitches: number[], duration = 12, is_rest = false): ScoreElement {
  return { pitches, duration_divisions: duration, note_type: "quarter", dots: 0, is_rest, tie_start: false, tie_stop: false, chord: pitches.length > 1, tuplet: null };
}
/** 4 小节，每小节 4 个四分音符（48 divisions）；divisions=12。 */
function score(): MusicalScore {
  const measure = (n: number) => ({ number: n, elements: [el([60]), el([62]), el([64]), el([65])] });
  return {
    time_sig: { beats: 4, beat_type: 4 }, key_fifths: 0, divisions: 12, meter_source: "user",
    parts: [{ id: "P1", name: "Guitar", measures: [measure(1), measure(2), measure(3), measure(4)] }],
  };
}
const beat120: BeatInfo = { beats: [], downbeats: [], bpm: 120, beats_per_bar: 4 };

describe("loopBounds", () => {
  it("converts a measure range to seconds (bpm 120 → 每小节 2s)", () => {
    const b = loopBounds(score(), { fromMeasure: 2, toMeasure: 3 }, beat120)!;
    expect(b.fromSec).toBeCloseTo(2, 6);
    expect(b.toSec).toBeCloseTo(6, 6);
    expect(b.fromMeasure).toBe(2);
    expect(b.toMeasure).toBe(3);
  });

  it("full range spans the whole score", () => {
    const b = loopBounds(score(), { fromMeasure: 1, toMeasure: 4 }, beat120)!;
    expect(b.fromSec).toBe(0);
    expect(b.toSec).toBeCloseTo(8, 6);
  });

  it("clamps out-of-range measures into the score", () => {
    const b = loopBounds(score(), { fromMeasure: 0, toMeasure: 99 }, beat120)!;
    expect(b.fromMeasure).toBe(1);
    expect(b.toMeasure).toBe(4);
    expect(b.fromSec).toBe(0);
    expect(b.toSec).toBeCloseTo(8, 6);
  });

  it("normalizes a reversed range", () => {
    const b = loopBounds(score(), { fromMeasure: 3, toMeasure: 2 }, beat120)!;
    expect(b.fromMeasure).toBe(2);
    expect(b.toMeasure).toBe(3);
    expect(b.fromSec).toBeCloseTo(2, 6);
    expect(b.toSec).toBeCloseTo(6, 6);
  });

  it("returns null without a range or without measures", () => {
    expect(loopBounds(score(), null, beat120)).toBeNull();
    const empty: MusicalScore = { ...score(), parts: [{ id: "P1", name: "Guitar", measures: [] }] };
    expect(loopBounds(empty, { fromMeasure: 1, toMeasure: 1 }, beat120)).toBeNull();
  });

  it("falls back to 120 bpm without a usable beat", () => {
    const b = loopBounds(score(), { fromMeasure: 2, toMeasure: 2 }, null)!;
    expect(b.fromSec).toBeCloseTo(2, 6);
    expect(b.toSec).toBeCloseTo(4, 6);
  });

  it("counts rests into measure time and uses only the first part", () => {
    const sc = score();
    sc.parts[0].measures[0].elements = [el([], 24, true), el([60], 24)];
    sc.parts.push({ id: "P2", name: "Bass", measures: [{ number: 1, elements: [el([36], 96)] }] });
    const b = loopBounds(sc, { fromMeasure: 1, toMeasure: 1 }, beat120)!;
    expect(b.fromSec).toBe(0);
    expect(b.toSec).toBeCloseTo(2, 6);
  });
});