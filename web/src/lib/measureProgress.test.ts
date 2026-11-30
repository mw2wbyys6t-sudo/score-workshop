import { describe, expect, it } from "vitest";
import { measureLabel, measureProgress } from "./measureProgress";

describe("measureProgress", () => {
  it("derives the current measure from the real playhead and meter", () => {
    expect(measureProgress(0, 4, 12)).toEqual({ current: 1, total: 12 });
    expect(measureProgress(3.99, 4, 12)).toEqual({ current: 1, total: 12 });
    expect(measureProgress(4, 4, 12)).toEqual({ current: 2, total: 12 });
    expect(measureProgress(6, 3, 8)).toEqual({ current: 3, total: 8 });
  });

  it("clamps to the real measure count instead of inventing a longer song", () => {
    expect(measureProgress(47, 4, 12)).toEqual({ current: 12, total: 12 });
    expect(measureProgress(48, 4, 12)).toEqual({ current: 12, total: 12 });
    expect(measureProgress(999, 4, 12)).toEqual({ current: 12, total: 12 });
    expect(measureProgress(-2, 4, 12)).toEqual({ current: 1, total: 12 });
  });

  it("reports no position when the playhead, meter or score is missing", () => {
    expect(measureProgress(null, 4, 12)).toEqual({ current: null, total: 12 });
    expect(measureProgress(5, null, 12)).toEqual({ current: null, total: 12 });
    expect(measureProgress(5, 0, 12)).toEqual({ current: null, total: 12 });
    expect(measureProgress(5, 4, 0)).toEqual({ current: null, total: 0 });
    expect(measureProgress(Number.NaN, 4, 12)).toEqual({ current: null, total: 12 });
    expect(measureProgress(5, 4, Number.NaN)).toEqual({ current: null, total: 0 });
  });
});

describe("measureLabel", () => {
  it("renders a readable counter and never fabricates a total", () => {
    expect(measureLabel({ current: 3, total: 12 })).toBe("3 / 12");
    expect(measureLabel({ current: null, total: 12 })).toBe("— / 12");
    expect(measureLabel({ current: null, total: 0 })).toBe("—");
  });
});