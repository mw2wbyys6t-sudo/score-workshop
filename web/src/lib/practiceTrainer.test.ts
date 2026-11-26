import { describe, expect, it } from "vitest";
import { initTrainer, loopCompleted, trainerProgress } from "./practiceTrainer";

describe("initTrainer", () => {
  it("starts at the start rate with zero counters", () => {
    const t = initTrainer({ startRate: 0.5, targetRate: 1, step: 0.25 });
    expect(t.currentRate).toBe(0.5);
    expect(t.startRate).toBe(0.5);
    expect(t.targetRate).toBe(1);
    expect(t.step).toBe(0.25);
    expect(t.successes).toBe(0);
    expect(t.failures).toBe(0);
    expect(t.done).toBe(false);
    expect(trainerProgress(t)).toBe(0);
  });

  it("sanitizes invalid config values", () => {
    const t = initTrainer({ startRate: -1, targetRate: 0.2, step: 0 });
    expect(t.startRate).toBeGreaterThanOrEqual(0.25);
    expect(t.targetRate).toBeGreaterThanOrEqual(t.startRate);
    expect(t.step).toBeGreaterThan(0);
    const nan = initTrainer({ startRate: Number.NaN, targetRate: Number.POSITIVE_INFINITY, step: Number.NaN });
    expect(Number.isFinite(nan.currentRate)).toBe(true);
    expect(Number.isFinite(nan.targetRate)).toBe(true);
    expect(Number.isFinite(nan.step)).toBe(true);
  });

  it("clamps rates and step into the supported band", () => {
    const t = initTrainer({ startRate: 0.1, targetRate: 4, step: 2 });
    expect(t.startRate).toBe(0.25);
    expect(t.targetRate).toBe(2);
    expect(t.step).toBeLessThanOrEqual(0.5);
  });
});

describe("loopCompleted", () => {
  it("advances one step per successful loop and caps at target", () => {
    let t = initTrainer({ startRate: 0.5, targetRate: 1, step: 0.25 });
    t = loopCompleted(t, true);
    expect(t.currentRate).toBe(0.75);
    expect(t.successes).toBe(1);
    expect(t.done).toBe(false);
    expect(trainerProgress(t)).toBeCloseTo(0.5, 6);
    t = loopCompleted(t, true);
    expect(t.currentRate).toBe(1);
    expect(t.done).toBe(false); // 到达目标后还需在目标速度成功一遍
    t = loopCompleted(t, true);
    expect(t.done).toBe(true);
    expect(t.successes).toBe(3);
    expect(trainerProgress(t)).toBe(1);
  });

  it("failed loops keep the current rate and count failures", () => {
    let t = initTrainer({ startRate: 0.5, targetRate: 1, step: 0.25 });
    t = loopCompleted(t, false);
    expect(t.currentRate).toBe(0.5);
    expect(t.failures).toBe(1);
    expect(t.successes).toBe(0);
    expect(t.done).toBe(false);
  });

  it("is immutable once done", () => {
    let t = initTrainer({ startRate: 1, targetRate: 1, step: 0.25 });
    t = loopCompleted(t, true);
    expect(t.done).toBe(true);
    const after = loopCompleted(t, true);
    expect(after).toBe(t);
    expect(loopCompleted(t, false)).toBe(t);
  });

  it("does not overshoot the target with a coarse step", () => {
    let t = initTrainer({ startRate: 0.5, targetRate: 0.8, step: 0.5 });
    t = loopCompleted(t, true);
    expect(t.currentRate).toBe(0.8);
  });

  it("handles start equal to target", () => {
    let t = initTrainer({ startRate: 1, targetRate: 1, step: 0.25 });
    expect(trainerProgress(t)).toBe(0);
    t = loopCompleted(t, true);
    expect(t.done).toBe(true);
    expect(trainerProgress(t)).toBe(1);
  });
});