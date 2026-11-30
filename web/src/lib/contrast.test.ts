import { describe, expect, it } from "vitest";
import { contrastRatio, meetsTextAA, relativeLuminance } from "./contrast";

describe("relativeLuminance", () => {
  it("returns 1 for white and 0 for black", () => {
    expect(relativeLuminance("#FFFFFF")).toBeCloseTo(1, 5);
    expect(relativeLuminance("#000000")).toBeCloseTo(0, 5);
  });

  it("accepts lowercase hex", () => {
    expect(relativeLuminance("#ffffff")).toBeCloseTo(relativeLuminance("#FFFFFF"), 10);
  });
});

describe("contrastRatio", () => {
  it("is 21 for black on white and symmetric", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
  });

  it("passes AA for white on action red #D93423", () => {
    expect(contrastRatio("#FFFFFF", "#D93423")).toBeGreaterThanOrEqual(4.5);
  });

  it("passes AA for ink on signal cyan #25E6D2", () => {
    expect(contrastRatio("#10151A", "#25E6D2")).toBeGreaterThanOrEqual(4.5);
  });

  it("passes AA for ink on signal pink #F24AA6", () => {
    expect(contrastRatio("#10151A", "#F24AA6")).toBeGreaterThanOrEqual(4.5);
  });

  it("fails normal-text AA for white on decorative red #E33B27", () => {
    expect(contrastRatio("#FFFFFF", "#E33B27")).toBeLessThan(4.5);
  });

  it("fails normal-text AA for ink3 #9AA0B4 on white", () => {
    expect(contrastRatio("#9AA0B4", "#FFFFFF")).toBeLessThan(4.5);
  });

  it("passes AA for successText #047857 on successSoft #E7F8F2", () => {
    expect(contrastRatio("#047857", "#E7F8F2")).toBeGreaterThanOrEqual(4.5);
  });

  it("passes AA for accentText #A32017 on accentSoft #FCE8E2", () => {
    expect(contrastRatio("#A32017", "#FCE8E2")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("meetsTextAA", () => {
  it("requires 4.5 for normal text and 3 for large text", () => {
    expect(meetsTextAA("#FFFFFF", "#D93423")).toBe(true);
    expect(meetsTextAA("#FFFFFF", "#E33B27")).toBe(false);
    expect(meetsTextAA("#FFFFFF", "#E33B27", true)).toBe(true);
  });
});