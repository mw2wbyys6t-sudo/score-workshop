import { describe, expect, it } from "vitest";
import { buildTargets, feed, initFollow, progress } from "./follow";
import type { MusicalScore, ScoreElement } from "../types";

function el(pitches: number[], is_rest = false): ScoreElement {
  return { pitches, duration_divisions: 12, note_type: "quarter", dots: 0, is_rest, tie_start: false, tie_stop: false, chord: pitches.length > 1, tuplet: null };
}
function score(): MusicalScore {
  return {
    time_sig: { beats: 4, beat_type: 4 }, key_fifths: 0, divisions: 12, meter_source: "user",
    parts: [{ id: "P1", name: "Guitar", measures: [
      { number: 1, elements: [el([60]), el([62, 67]), el([], true)] },
      { number: 2, elements: [el([64])] },
    ] }],
  };
}

describe("follow", () => {
  it("targets = top note per non-rest element in order", () => {
    const t = buildTargets(score());
    expect(t.map((x) => x.midi)).toEqual([60, 67, 64]);
  });
  it("hit advances + combo; wrong attack misses without advancing", () => {
    const t = buildTargets(score());
    let s = initFollow();
    s = feed(s, t, 60, 1000);
    expect(s.index).toBe(1); expect(s.hits).toBe(1); expect(s.combo).toBe(1);
    s = feed(s, t, 65, 1300); // wrong attack
    expect(s.misses).toBe(1); expect(s.combo).toBe(0); expect(s.index).toBe(1);
    s = feed(s, t, 67, 1600); // hit
    expect(s.index).toBe(2); expect(s.hits).toBe(2);
    s = feed(s, t, 64, 1900);
    expect(s.done).toBe(true);
    expect(progress(s, t)).toBe(1);
  });
  it("silence does not change state", () => {
    const t = buildTargets(score());
    let s = feed(initFollow(), t, 60, 1000);
    const before = s;
    s = feed(s, t, null, 1200);
    expect(s.index).toBe(before.index); expect(s.hits).toBe(before.hits);
  });
  it("cooldown prevents double-count of sustained note", () => {
    const t = buildTargets(score());
    let s = feed(initFollow(), t, 60, 1000);
    s = feed(s, t, 60, 1100); // same midi within cooldown, index already advanced to 1 (target 67) -> not a hit
    expect(s.hits).toBe(1);
  });
});