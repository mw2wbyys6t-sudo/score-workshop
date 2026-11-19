import { describe, it, expect } from "vitest";
import { midiToJianpu, durationLines } from "./jianpu";

describe("midiToJianpu", () => {
  it("C4 is 1 no dots", () => {
    expect(midiToJianpu(60)).toEqual({ digit: 1, octaveDots: 0, accidental: "" });
  });
  it("C5 high dot", () => expect(midiToJianpu(72).octaveDots).toBe(1));
  it("C3 low dot", () => expect(midiToJianpu(48).octaveDots).toBe(-1));
  it("F#4 is 4 sharp", () => expect(midiToJianpu(66)).toEqual({ digit: 4, octaveDots: 0, accidental: "#" }));
  it("D4 is 2", () => expect(midiToJianpu(62).digit).toBe(2));
});

describe("durationLines", () => {
  it("quarter no lines", () => expect(durationLines(12)).toEqual({ under: 0, dashes: 0, dot: false }));
  it("eighth one under", () => expect(durationLines(6).under).toBe(1));
  it("sixteenth two under", () => expect(durationLines(3).under).toBe(2));
  it("half one dash", () => expect(durationLines(24).dashes).toBe(1));
  it("dotted quarter dot", () => expect(durationLines(18).dot).toBe(true));
});