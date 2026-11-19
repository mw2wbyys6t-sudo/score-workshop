import { describe, it, expect } from "vitest";
import { midiToName, guitarStringFret, fretPosition } from "./music";

describe("midiToName", () => {
  it("names", () => {
    expect(midiToName(60)).toBe("C4");
    expect(midiToName(69)).toBe("A4");
    expect(midiToName(40)).toBe("E2");
    expect(midiToName(61)).toBe("C#4");
  });
});

describe("guitarStringFret", () => {
  it("open strings", () => {
    expect(guitarStringFret(40)).toEqual({ string: 6, fret: 0 });
    expect(guitarStringFret(64)).toEqual({ string: 1, fret: 0 });
  });
  it("fretted", () => {
    expect(guitarStringFret(65)).toEqual({ string: 1, fret: 1 });
  });
  it("out of range", () => {
    expect(guitarStringFret(30)).toBeNull();
    expect(guitarStringFret(100)).toBeNull();
  });
});

describe("fretPosition", () => {
  it("fret 0 at nut", () => {
    expect(fretPosition(0, 100)).toBe(0);
  });
  it("fret 12 at half scale", () => {
    expect(fretPosition(12, 100)).toBeCloseTo(50, 6);
  });
  it("monotonic increasing, spacing shrinks", () => {
    const p = Array.from({ length: 13 }, (_, f) => fretPosition(f, 100));
    for (let i = 1; i < p.length; i++) expect(p[i]).toBeGreaterThan(p[i - 1]);
    const gap1 = p[1] - p[0];
    const gap12 = p[12] - p[11];
    expect(gap12).toBeLessThan(gap1);
  });
});