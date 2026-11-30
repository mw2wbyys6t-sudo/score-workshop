import { describe, expect, it } from "vitest";
import { advanceLoopFollow } from "./followLoop";
import { initTrainer } from "./practiceTrainer";

const config = { startRate: 0.5, targetRate: 1, step: 0.25 };

describe("advanceLoopFollow", () => {
  it("rearms on every boundary without a trainer and updates the cumulative baseline", () => {
    const trainer = initTrainer(config);
    const r = advanceLoopFollow({
      followOn: true,
      trainerOn: false,
      hits: 3,
      misses: 1,
      baseline: { hits: 2, misses: 1 },
      trainer,
    });
    expect(r.rearm).toBe(true);
    expect(r.success).toBe(true);
    expect(r.baseline).toEqual({ hits: 3, misses: 1 });
    expect(r.trainer).toEqual(trainer);
    expect(r.nextRate).toBeNull();
  });

  it("counts a pass with no new hit as failure, does not advance rate, and moves the baseline", () => {
    const trainer = initTrainer(config);
    const r = advanceLoopFollow({
      followOn: true,
      trainerOn: true,
      hits: 2,
      misses: 0,
      baseline: { hits: 2, misses: 0 },
      trainer,
    });
    expect(r.success).toBe(false);
    expect(r.trainer.failures).toBe(1);
    expect(r.trainer.currentRate).toBe(0.5);
    expect(r.nextRate).toBeNull();
    expect(r.rearm).toBe(true);
    expect(r.baseline).toEqual({ hits: 2, misses: 0 });
  });

  it("advances only when a new hit exists and misses did not increase", () => {
    const trainer = initTrainer(config);
    const r = advanceLoopFollow({
      followOn: true,
      trainerOn: true,
      hits: 3,
      misses: 0,
      baseline: { hits: 2, misses: 0 },
      trainer,
    });
    expect(r.success).toBe(true);
    expect(r.trainer.currentRate).toBe(0.75);
    expect(r.nextRate).toBe(0.75);
    expect(r.baseline).toEqual({ hits: 3, misses: 0 });
  });

  it("counts a new miss as failure even when hits also increased", () => {
    const r = advanceLoopFollow({
      followOn: true,
      trainerOn: true,
      hits: 4,
      misses: 1,
      baseline: { hits: 3, misses: 0 },
      trainer: initTrainer(config),
    });
    expect(r.success).toBe(false);
    expect(r.trainer.failures).toBe(1);
    expect(r.nextRate).toBeNull();
  });

  it("keeps the baseline untouched when follow is off", () => {
    const baseline = { hits: 2, misses: 0 };
    const r = advanceLoopFollow({
      followOn: false,
      trainerOn: true,
      hits: 5,
      misses: 2,
      baseline,
      trainer: initTrainer(config),
    });
    expect(r.rearm).toBe(false);
    expect(r.success).toBe(true);
    expect(r.baseline).toBe(baseline);
    expect(r.trainer.currentRate).toBe(0.75);
    expect(r.nextRate).toBe(0.75);
  });

  it("uses the updated baseline so an empty pass then a hit pass gives failure then success", () => {
    const trainer = initTrainer(config);
    const empty = advanceLoopFollow({ followOn: true, trainerOn: true, hits: 0, misses: 0, baseline: { hits: 0, misses: 0 }, trainer });
    expect(empty.success).toBe(false);
    expect(empty.baseline).toEqual({ hits: 0, misses: 0 });
    const hit = advanceLoopFollow({ followOn: true, trainerOn: true, hits: 1, misses: 0, baseline: empty.baseline, trainer: empty.trainer });
    expect(hit.success).toBe(true);
    expect(hit.trainer.failures).toBe(1);
    expect(hit.trainer.currentRate).toBe(0.75);
  });

  it("uses the updated baseline so a repeated no-new-hit pass fails", () => {
    const first = advanceLoopFollow({ followOn: true, trainerOn: true, hits: 5, misses: 0, baseline: { hits: 0, misses: 0 }, trainer: initTrainer(config) });
    expect(first.success).toBe(true);
    expect(first.baseline).toEqual({ hits: 5, misses: 0 });
    const second = advanceLoopFollow({ followOn: true, trainerOn: true, hits: 5, misses: 0, baseline: first.baseline, trainer: first.trainer });
    expect(second.success).toBe(false);
    expect(second.trainer.failures).toBe(1);
  });
});
