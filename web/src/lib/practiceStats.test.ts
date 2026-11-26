import { describe, expect, it } from "vitest";
import { summarize, type JudgmentEvent } from "./practiceStats";

const hit: JudgmentEvent = { result: "hit", coverage: 1 };
const miss: JudgmentEvent = { result: "miss", coverage: 0 };
const late: JudgmentEvent = { result: "late", coverage: 1 };
const early: JudgmentEvent = { result: "early", coverage: 0.5 };

describe("practiceStats.summarize", () => {
  it("returns zeros for an empty session", () => {
    const s = summarize([]);
    expect(s.total).toBe(0);
    expect(s.hits).toBe(0);
    expect(s.misses).toBe(0);
    expect(s.hitRate).toBe(0);
    expect(s.streak).toBe(0);
    expect(s.bestStreak).toBe(0);
    expect(s.coverage).toBe(0);
  });

  it("counts late/early as tolerant successes in hit rate and streak", () => {
    const s = summarize([late, early, hit]);
    expect(s.total).toBe(3);
    expect(s.hits).toBe(1);
    expect(s.late).toBe(1);
    expect(s.early).toBe(1);
    expect(s.hitRate).toBe(1);
    expect(s.streak).toBe(3);
    expect(s.bestStreak).toBe(3);
  });

  it("misses reset the current streak but keep the best streak", () => {
    const s = summarize([hit, hit, miss, hit]);
    expect(s.hitRate).toBe(0.75);
    expect(s.streak).toBe(1);
    expect(s.bestStreak).toBe(2);
    expect(s.misses).toBe(1);
  });

  it("averages per-event coverage and ignores events without coverage", () => {
    expect(summarize([hit, { result: "hit", coverage: 0.5 }]).coverage).toBe(0.75);
    expect(summarize([hit, { result: "late" }]).coverage).toBe(1);
    expect(summarize([{ result: "hit" }]).coverage).toBe(0);
  });

  it("does not mutate the input events", () => {
    const events = [hit, miss];
    summarize(events);
    expect(events).toEqual([hit, miss]);
  });
});