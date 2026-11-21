import { describe, it, expect } from "vitest";
import { MOCK_SCORE } from "./mock";
import { cloneScore, shiftPitch, cycleDuration, deleteElement, divToType } from "./scoreEdit";

describe("scoreEdit", () => {
  it("clone is deep", () => {
    const c = cloneScore(MOCK_SCORE);
    c.parts[0].measures[0].elements[0].pitches[0] = 99;
    expect(MOCK_SCORE.parts[0].measures[0].elements[0].pitches[0]).toBe(60);
  });
  it("shiftPitch +1 and clamps", () => {
    const up = shiftPitch(MOCK_SCORE, 0, 0, 0, 1);
    expect(up.parts[0].measures[0].elements[0].pitches[0]).toBe(61);
    const top = shiftPitch(MOCK_SCORE, 0, 2, 0, 100);
    expect(top.parts[0].measures[2].elements[0].pitches.every((p) => p <= 108)).toBe(true);
    const low = shiftPitch(MOCK_SCORE, 0, 0, 0, -100);
    expect(low.parts[0].measures[0].elements[0].pitches.every((p) => p >= 21)).toBe(true);
  });
  it("cycleDuration wraps and sets dots", () => {
    const c = cycleDuration(MOCK_SCORE, 0, 0, 0); // 12 -> 18
    expect(c.parts[0].measures[0].elements[0].duration_divisions).toBe(18);
    expect(c.parts[0].measures[0].elements[0].dots).toBe(1);
    expect(c.parts[0].measures[0].elements[0].note_type).toBe("quarter");
  });
  it("deleteElement removes without mutating original", () => {
    const d = deleteElement(MOCK_SCORE, 0, 0, 0);
    expect(d.parts[0].measures[0].elements.length).toBe(3);
    expect(MOCK_SCORE.parts[0].measures[0].elements.length).toBe(4);
  });
  it("divToType", () => {
    expect(divToType(12)).toEqual({ note_type: "quarter", dots: 0 });
    expect(divToType(48)).toEqual({ note_type: "whole", dots: 0 });
    expect(divToType(6)).toEqual({ note_type: "8th", dots: 0 });
  });
});