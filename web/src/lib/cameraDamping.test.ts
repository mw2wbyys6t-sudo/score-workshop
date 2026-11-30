import { describe, expect, it } from "vitest";
import { dampValue, poseSettled } from "./cameraDamping";

describe("cameraDamping", () => {
  it("moves toward the target without overshooting", () => {
    let value = 0;
    for (let i = 0; i < 120; i += 1) value = dampValue(value, 10, 6, 1 / 60);
    expect(value).toBeGreaterThan(9.9);
    expect(value).toBeLessThanOrEqual(10);
  });

  it("keeps the current value when dt is zero", () => {
    expect(dampValue(3, 10, 6, 0)).toBe(3);
  });

  it("never propagates invalid damping inputs", () => {
    expect(dampValue(3, 10, Number.NaN, 1 / 60)).toBe(10);
    expect(dampValue(3, 10, 6, Number.NaN)).toBe(3);
    expect(dampValue(3, 10, 6, Number.POSITIVE_INFINITY)).toBe(3);
    expect(dampValue(3, Number.NaN, 6, 1 / 60)).toBe(3);
    expect(dampValue(Number.NaN, Number.POSITIVE_INFINITY, 6, 1 / 60)).toBe(0);
    expect(dampValue(Number.NaN, 10, 6, 1 / 60)).toBe(10);
  });

  it("stays finite when opposite extreme values would overflow a difference", () => {
    const value = dampValue(Number.MAX_VALUE, -Number.MAX_VALUE, Number.MAX_VALUE, 0.1);
    expect(Number.isFinite(value)).toBe(true);
    expect(value).toBeGreaterThanOrEqual(-Number.MAX_VALUE);
    expect(value).toBeLessThanOrEqual(Number.MAX_VALUE);
  });

  it("reports settled only inside the epsilon band", () => {
    expect(poseSettled([1, 2, 3], [1.005, 2, 3], 0.01)).toBe(true);
    expect(poseSettled([1, 2, 3], [1.02, 2, 3], 0.01)).toBe(false);
    expect(poseSettled([1, 2], [1, 2, 3], 0.01)).toBe(false);
  });
});
