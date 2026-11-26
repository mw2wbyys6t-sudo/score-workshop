import { describe, expect, it } from "vitest";
import {
  BASS_FRET_COUNT,
  BASS_SCALE,
  BASS_STRING_MIDI,
  bassFretAtX,
  bassFretPosition,
  bassMidiAt,
  bassStringAtZ,
  bassStringDisplacement,
  bassStringFret,
  bassStringZ,
  canPlayBassMidi,
  bassUnsupportedMessage,
  type StringHit,
} from "./bass";

describe("bass fretboard", () => {
  it("uses four standard-tuning open strings", () => {
    expect(BASS_STRING_MIDI).toEqual([28, 33, 38, 43]);
    expect([0, 1, 2, 3].map((s) => bassMidiAt(s, 0))).toEqual([28, 33, 38, 43]);
  });

  it("has 24 monotonic frets and the correct half-scale octave", () => {
    expect(BASS_FRET_COUNT).toBe(24);
    expect(bassFretPosition(0)).toBe(0);
    expect(bassFretPosition(12)).toBeCloseTo(BASS_SCALE / 2, 8);
    for (let fret = 1; fret <= 24; fret++) {
      expect(bassFretPosition(fret)).toBeGreaterThan(bassFretPosition(fret - 1));
    }
  });

  it("maps every physically playable MIDI 28–67 to a string and fret", () => {
    for (let midi = 28; midi <= 67; midi++) {
      const position = bassStringFret(midi);
      expect(position, `MIDI ${midi}`).not.toBeNull();
      expect(position!.string).toBeGreaterThanOrEqual(1);
      expect(position!.string).toBeLessThanOrEqual(4);
      expect(position!.fret).toBeGreaterThanOrEqual(0);
      expect(position!.fret).toBeLessThanOrEqual(24);
      expect(bassMidiAt(4 - position!.string, position!.fret)).toBe(midi);
    }
  });

  it("prefers the highest string and therefore the lowest fret", () => {
    expect(bassStringFret(40)).toEqual({ string: 2, fret: 2 });
    expect(bassStringFret(45)).toEqual({ string: 1, fret: 2 });
  });

  it("rejects non-integers and out-of-range notes", () => {
    for (const midi of [27, 68, 28.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(bassStringFret(midi)).toBeNull();
    }
  });

  it("uses nut-only open-string picking and left-closed fret cells", () => {
    expect(bassFretAtX(-0.001)).toBeNull();
    expect(bassFretAtX(0)).toBe(0);
    expect(bassFretAtX(0.001)).toBe(1);
    expect(bassFretAtX(bassFretPosition(1))).toBe(2);
    expect(bassFretAtX(bassFretPosition(24))).toBeNull();
  });

  it("maps string Z coordinates symmetrically and rejects gaps", () => {
    const positions = [0, 1, 2, 3].map(bassStringZ);
    expect(positions[0]).toBeCloseTo(-0.9, 8);
    expect(positions[1]).toBeCloseTo(-0.3, 8);
    expect(positions[2]).toBeCloseTo(0.3, 8);
    expect(positions[3]).toBeCloseTo(0.9, 8);
    expect(bassStringAtZ(-0.9)).toBe(0);
    expect(bassStringAtZ(-0.6)).toBe(0);
    expect(bassStringAtZ(0.3)).toBe(2);
    expect(bassStringAtZ(1.4)).toBeNull();
  });

  it("allows only sampled 3D notes MIDI 33–67", () => {
    for (let midi = 28; midi <= 32; midi++) expect(canPlayBassMidi(midi)).toBe(false);
    for (let midi = 33; midi <= 67; midi++) expect(canPlayBassMidi(midi)).toBe(true);
    for (const midi of [28.5, 32.5, 68, Number.NaN]) expect(canPlayBassMidi(midi)).toBe(false);
    expect(bassUnsupportedMessage()).toContain("MIDI 33");
  });
});

describe("bass vibration events", () => {
  it("adds overlapping hits without overwriting them", () => {
    const hits: StringHit[] = [
      { id: 1, stringIndex: 0, startedAt: 0 },
      { id: 2, stringIndex: 0, startedAt: 0.1 },
    ];
    const one = bassStringDisplacement(hits.slice(0, 1), 0, 0.2);
    const two = bassStringDisplacement(hits, 0, 0.2);
    expect(Math.abs(two)).toBeGreaterThan(Math.abs(one));
  });

  it("returns to zero after all hits expire", () => {
    const hits: StringHit[] = [{ id: 1, stringIndex: 0, startedAt: 0 }];
    expect(bassStringDisplacement(hits, 0, 1)).toBe(0);
    expect(bassStringDisplacement(hits, 1, 0.2)).toBe(0);
  });
});
