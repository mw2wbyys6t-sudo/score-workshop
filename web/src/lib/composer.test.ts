import { describe, expect, it, vi } from "vitest";
import {
  composeScore,
  scaleIntervals,
  keyFifths,
  measureDivisions,
  MELODY_MIN,
  MELODY_MAX,
  ACCOMP_MIN,
  ACCOMP_MAX,
  MODE_LABELS,
  STYLE_LABELS,
  DEFAULT_COMPOSE_PARAMS,
  type ComposeParams,
  type Mode,
  type Style,
} from "./composer";
import { divToType } from "../score/scoreEdit";
import type { MusicalScore, ScoreElement } from "../types";
import composerSource from "./composer.ts?raw";

const pc = (m: number) => ((m % 12) + 12) % 12;

function params(over: Partial<ComposeParams> = {}): ComposeParams {
  return { ...DEFAULT_COMPOSE_PARAMS, ...over };
}

function allElements(s: MusicalScore, part = 0): ScoreElement[] {
  return s.parts[part].measures.flatMap((m) => m.elements);
}
function pitched(s: MusicalScore, part = 0): number[] {
  return allElements(s, part).filter((e) => !e.is_rest).flatMap((e) => e.pitches);
}
function measureSum(s: MusicalScore, part: number, mi: number): number {
  return s.parts[part].measures[mi].elements.reduce((a, e) => a + e.duration_divisions, 0);
}

const MODES: Mode[] = ["major", "minor", "pentatonic"];
const STYLES: Style[] = ["lyrical", "cheerful", "march"];

describe("composer scale theory", () => {
  it("exposes correct mode interval sets", () => {
    expect(scaleIntervals("major")).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect(scaleIntervals("minor")).toEqual([0, 2, 3, 5, 7, 8, 10]);
    expect(scaleIntervals("pentatonic")).toEqual([0, 2, 4, 7, 9]);
  });

  it("pentatonic omits the two avoid-notes (fa=5, ti=11)", () => {
    const iv = scaleIntervals("pentatonic");
    expect(iv).not.toContain(5);
    expect(iv).not.toContain(11);
  });

  it("computes key fifths for major and relative minor", () => {
    expect(keyFifths("major", 60)).toBe(0); // C major
    expect(keyFifths("major", 67)).toBe(1); // G major
    expect(keyFifths("major", 65)).toBe(-1); // F major
    expect(keyFifths("minor", 69)).toBe(0); // A minor -> C major
    expect(keyFifths("minor", 64)).toBe(1); // E minor -> G major
    expect(keyFifths("pentatonic", 60)).toBe(0); // C gong
  });

  it("measure divisions match time signature at divisions=12", () => {
    expect(measureDivisions(4, 4)).toBe(48);
    expect(measureDivisions(3, 4)).toBe(36);
    expect(measureDivisions(2, 4)).toBe(24);
    expect(measureDivisions(6, 8)).toBe(36);
    expect(measureDivisions(2, 2)).toBe(48);
  });

  it("labels modes and styles in Chinese", () => {
    expect(MODE_LABELS.major).toBe("大调");
    expect(MODE_LABELS.minor).toBe("小调");
    expect(MODE_LABELS.pentatonic).toBe("五声");
    expect(STYLE_LABELS.lyrical).toBe("抒情");
    expect(STYLE_LABELS.cheerful).toBe("欢快");
    expect(STYLE_LABELS.march).toBe("进行曲");
  });
});

describe("composer reproducibility", () => {
  it("same seed + params yields identical score", () => {
    const p = params({ seed: 42, measures: 8 });
    expect(JSON.stringify(composeScore(p))).toBe(JSON.stringify(composeScore(p)));
  });

  it("different seed yields different melody", () => {
    const a = composeScore(params({ seed: 1, measures: 8 }));
    const b = composeScore(params({ seed: 2, measures: 8 }));
    expect(JSON.stringify(a.parts[0])).not.toBe(JSON.stringify(b.parts[0]));
  });

  it("is deterministic across every mode/style combination", () => {
    for (const mode of MODES) for (const style of STYLES) {
      const p = params({ mode, style, seed: 7, measures: 6 });
      expect(JSON.stringify(composeScore(p))).toBe(JSON.stringify(composeScore(p)));
    }
  });

  it("does not mutate the input params", () => {
    const p = params({ seed: 5 });
    const snapshot = JSON.stringify(p);
    composeScore(p);
    expect(JSON.stringify(p)).toBe(snapshot);
  });
});

describe("composer metric integrity", () => {
  const meters: [number, number][] = [[4, 4], [3, 4], [2, 4], [6, 8], [2, 2]];
  it("every measure sums to the time signature for all meters/modes/styles", () => {
    for (const [beats, beatType] of meters)
      for (const mode of MODES)
        for (const style of STYLES) {
          const s = composeScore(params({ beats, beatType, mode, style, measures: 5, seed: 11 }));
          const want = measureDivisions(beats, beatType);
          expect(s.divisions).toBe(12);
          expect(s.time_sig).toEqual({ beats, beat_type: beatType });
          for (let part = 0; part < s.parts.length; part++) {
            expect(s.parts[part].measures.length).toBe(5);
            for (let mi = 0; mi < 5; mi++) {
              expect(measureSum(s, part, mi), `${mode}/${style} ${beats}/${beatType} part${part} m${mi}`).toBe(want);
            }
          }
        }
  });

  it("numbers measures sequentially from 1", () => {
    const s = composeScore(params({ measures: 6 }));
    expect(s.parts[0].measures.map((m) => m.number)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("produces a melody and an accompaniment part", () => {
    const s = composeScore(params());
    expect(s.parts.length).toBe(2);
    expect(s.parts[0].name).toContain("旋律");
    expect(s.parts[1].name).toContain("伴奏");
    expect(s.meter_source).toBeTruthy();
  });

  it("note_type and dots agree with duration_divisions", () => {
    for (const style of STYLES) {
      const s = composeScore(params({ style, measures: 6, seed: 3 }));
      for (const e of allElements(s, 0)) {
        const t = divToType(e.duration_divisions);
        expect(e.note_type, `dur ${e.duration_divisions}`).toBe(t.note_type);
        expect(e.dots).toBe(t.dots);
      }
    }
  });

  it("uses legal durations and integer velocities in 1..127", () => {
    const s = composeScore(params({ measures: 8 }));
    for (const part of [0, 1])
      for (const e of allElements(s, part)) {
        expect(e.duration_divisions).toBeGreaterThan(0);
        expect(e.duration_divisions % 3).toBe(0);
        if (e.velocity !== undefined) {
          expect(Number.isInteger(e.velocity)).toBe(true);
          expect(e.velocity).toBeGreaterThanOrEqual(1);
          expect(e.velocity).toBeLessThanOrEqual(127);
        }
        if (e.is_rest) expect(e.pitches.length).toBe(0);
        else expect(e.pitches.length).toBeGreaterThan(0);
      }
  });
});

describe("composer range boundaries", () => {
  it("keeps melody within [MELODY_MIN, MELODY_MAX] for any tonic", () => {
    for (const tonic of [48, 55, 60, 64, 69, 76, 84])
      for (const mode of MODES) {
        const s = composeScore(params({ tonic, mode, measures: 6, seed: 9 }));
        for (const m of pitched(s, 0)) {
          expect(m).toBeGreaterThanOrEqual(MELODY_MIN);
          expect(m).toBeLessThanOrEqual(MELODY_MAX);
        }
      }
  });

  it("keeps accompaniment within [ACCOMP_MIN, ACCOMP_MAX]", () => {
    for (const tonic of [48, 60, 69, 84])
      for (const style of STYLES) {
        const s = composeScore(params({ tonic, style, measures: 6, seed: 9 }));
        for (const m of pitched(s, 1)) {
          expect(m).toBeGreaterThanOrEqual(ACCOMP_MIN);
          expect(m).toBeLessThanOrEqual(ACCOMP_MAX);
        }
      }
  });

  it("stays inside the guitar sample range 40..84 so it can play", () => {
    const s = composeScore(params({ measures: 8 }));
    for (const part of [0, 1]) for (const m of pitched(s, part)) {
      expect(m).toBeGreaterThanOrEqual(40);
      expect(m).toBeLessThanOrEqual(84);
    }
  });
});

describe("composer modal rules", () => {
  it("pentatonic melody contains no avoid-notes for any tonic", () => {
    for (const tonic of [60, 62, 65, 67, 69]) {
      const s = composeScore(params({ mode: "pentatonic", tonic, measures: 8, seed: 13 }));
      const allowed = new Set(scaleIntervals("pentatonic").map((i) => pc(tonic + i)));
      for (const m of pitched(s, 0)) expect(allowed.has(pc(m)), `midi ${m} tonic ${tonic}`).toBe(true);
      for (const m of pitched(s, 1)) expect(allowed.has(pc(m))).toBe(true);
    }
  });

  it("minor melody uses the natural minor scale and starts/ends on the tonic", () => {
    const tonic = 69; // A3
    const s = composeScore(params({ mode: "minor", tonic, measures: 8, seed: 21 }));
    const allowed = new Set(scaleIntervals("minor").map((i) => pc(tonic + i)));
    const notes = pitched(s, 0);
    for (const m of notes) expect(allowed.has(pc(m))).toBe(true);
    expect(pc(notes[0])).toBe(pc(tonic));
    expect(pc(notes[notes.length - 1])).toBe(pc(tonic));
    expect(s.key_fifths).toBe(keyFifths("minor", tonic));
  });

  it("major melody stays in scale and resolves to the tonic", () => {
    const tonic = 60;
    const s = composeScore(params({ mode: "major", tonic, measures: 8, seed: 21 }));
    const allowed = new Set(scaleIntervals("major").map((i) => pc(tonic + i)));
    const notes = pitched(s, 0);
    for (const m of notes) expect(allowed.has(pc(m))).toBe(true);
    expect(pc(notes[0])).toBe(pc(tonic));
    expect(pc(notes[notes.length - 1])).toBe(pc(tonic));
  });

  it("accompaniment chord tones are drawn from the mode scale", () => {
    for (const mode of MODES) {
      const tonic = 60;
      const s = composeScore(params({ mode, tonic, measures: 6, seed: 4 }));
      const allowed = new Set(scaleIntervals(mode).map((i) => pc(tonic + i)));
      for (const m of pitched(s, 1)) expect(allowed.has(pc(m))).toBe(true);
    }
  });
});

describe("composer musicality", () => {
  it("includes at least one rest in the melody", () => {
    for (const style of STYLES) {
      const s = composeScore(params({ style, measures: 8, seed: 17 }));
      expect(allElements(s, 0).some((e) => e.is_rest)).toBe(true);
    }
  });

  it("guarantees a rest even for a single measure", () => {
    const s = composeScore(params({ measures: 1, seed: 1 }));
    expect(allElements(s, 0).some((e) => e.is_rest)).toBe(true);
  });

  it("varies rhythm by style (cheerful is denser than lyrical)", () => {
    const lyrical = allElements(composeScore(params({ style: "lyrical", measures: 8, seed: 8 })), 0).length;
    const cheerful = allElements(composeScore(params({ style: "cheerful", measures: 8, seed: 8 })), 0).length;
    expect(cheerful).toBeGreaterThan(lyrical);
  });
});

describe("composer is pure / offline", () => {
  it("source contains no network or side-effect API calls", () => {
    expect(composerSource).not.toMatch(/fetch\s*\(/);
    expect(composerSource).not.toContain("XMLHttpRequest");
    expect(composerSource).not.toContain("WebSocket");
    expect(composerSource).not.toContain("EventSource");
    expect(composerSource).not.toContain("sendBeacon");
    expect(composerSource).not.toMatch(/from\s+["'][^"']*\/api["']/);
    expect(composerSource).not.toMatch(/from\s+["'][^"']*\/player["']/);
    expect(composerSource).not.toMatch(/import\s+["']tone["']/);
  });

  it("never calls fetch at runtime", () => {
    const spy = vi.fn(() => { throw new Error("network disabled"); });
    vi.stubGlobal("fetch", spy);
    try {
      const s = composeScore(params({ measures: 8 }));
      expect(s.parts.length).toBe(2);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});