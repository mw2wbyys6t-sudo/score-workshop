import { describe, expect, it } from "vitest";
import {
  MAX_PARTICLE_STEP,
  aliveCount,
  changedNoteGroups,
  createParticlePool,
  emitBurst,
  noteSignature,
  particleBudget,
  stepParticles,
} from "./particles";

const burst = {
  origin: [1, 2, 3] as [number, number, number],
  count: 6,
  seed: 7,
  color: [1, 0.4, 0.2] as [number, number, number],
};

describe("particleBudget", () => {
  it("scales the burst size down on low quality and disables it entirely when off", () => {
    expect(particleBudget("high")).toBeGreaterThan(particleBudget("low"));
    expect(particleBudget("low")).toBeGreaterThan(0);
    expect(particleBudget("off")).toBe(0);
  });
});

describe("createParticlePool", () => {
  it("allocates a fixed-capacity pool of dead slots so no frame ever allocates", () => {
    const pool = createParticlePool(32);
    expect(pool.capacity).toBe(32);
    expect(pool.particles).toHaveLength(32);
    expect(aliveCount(pool)).toBe(0);
    expect(pool.particles.every((p) => p.life === 0)).toBe(true);
  });

  it("accepts a zero capacity for the disabled tier", () => {
    const pool = createParticlePool(0);
    expect(pool.particles).toHaveLength(0);
    expect(emitBurst(pool, burst)).toBe(0);
  });
});

describe("emitBurst", () => {
  it("spawns particles exactly at the event origin with a bounded velocity", () => {
    const pool = createParticlePool(32);
    expect(emitBurst(pool, burst)).toBe(6);
    const alive = pool.particles.filter((p) => p.life > 0);
    expect(alive).toHaveLength(6);
    for (const p of alive) {
      expect([p.x, p.y, p.z]).toEqual([1, 2, 3]);
      expect(p.life).toBe(p.maxLife);
      expect(p.maxLife).toBeGreaterThan(0);
      expect(p.size).toBeGreaterThan(0);
      expect(Math.hypot(p.vx, p.vy, p.vz)).toBeLessThanOrEqual(1.6 + 1e-9);
      expect([p.r, p.g, p.b]).toEqual([1, 0.4, 0.2]);
    }
  });

  it("is deterministic for a given seed and differs across seeds", () => {
    const a = createParticlePool(32);
    const b = createParticlePool(32);
    const c = createParticlePool(32);
    emitBurst(a, burst);
    emitBurst(b, burst);
    emitBurst(c, { ...burst, seed: 8 });
    expect(a.particles).toEqual(b.particles);
    expect(a.particles).not.toEqual(c.particles);
  });

  it("never exceeds capacity and reuses slots as a ring", () => {
    const pool = createParticlePool(4);
    emitBurst(pool, { ...burst, count: 3 });
    emitBurst(pool, { ...burst, count: 3, seed: 9 });
    expect(pool.particles).toHaveLength(4);
    expect(aliveCount(pool)).toBeLessThanOrEqual(4);
  });

  it("writes nothing for a non-positive count", () => {
    const pool = createParticlePool(8);
    expect(emitBurst(pool, { ...burst, count: 0 })).toBe(0);
    expect(emitBurst(pool, { ...burst, count: -3 })).toBe(0);
    expect(aliveCount(pool)).toBe(0);
  });
});

describe("stepParticles", () => {
  it("ages every live particle by dt and leaves dead slots at zero", () => {
    const pool = createParticlePool(8);
    emitBurst(pool, { ...burst, count: 4 });
    const before = pool.particles.filter((p) => p.life > 0).map((p) => p.life);
    stepParticles(pool, 0.05);
    const after = pool.particles.filter((p) => p.life > 0).map((p) => p.life);
    expect(after).toHaveLength(4);
    after.forEach((life, i) => expect(life).toBeCloseTo(before[i] - 0.05, 10));
    expect(pool.particles.filter((p) => p.life === 0)).toHaveLength(4);
  });

  it("clamps a long frame so a backgrounded tab cannot teleport particles", () => {
    const pool = createParticlePool(8);
    emitBurst(pool, { ...burst, count: 2 });
    const before = pool.particles.find((p) => p.life > 0)!.life;
    stepParticles(pool, 5);
    const after = pool.particles.find((p) => p.life > 0)!.life;
    expect(before - after).toBeCloseTo(MAX_PARTICLE_STEP, 10);
    expect(MAX_PARTICLE_STEP).toBeGreaterThanOrEqual(0.1);
  });

  it("ignores non-positive dt", () => {
    const pool = createParticlePool(8);
    emitBurst(pool, burst);
    const snapshot = pool.particles.map((p) => ({ ...p }));
    stepParticles(pool, 0);
    stepParticles(pool, -1);
    expect(pool.particles).toEqual(snapshot);
  });

  it("pulls particles down with gravity and eventually retires all of them", () => {
    const pool = createParticlePool(16);
    emitBurst(pool, { ...burst, count: 8 });
    const vyBefore = pool.particles.filter((p) => p.life > 0).map((p) => p.vy);
    stepParticles(pool, 0.05);
    pool.particles.filter((p) => p.life > 0).forEach((p, i) => expect(p.vy).toBeLessThan(vyBefore[i]));
    for (let i = 0; i < 60; i += 1) stepParticles(pool, 0.05);
    expect(aliveCount(pool)).toBe(0);
    expect(pool.particles.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))).toBe(true);
  });
});

describe("noteSignature", () => {
  it("is order independent, deduplicated and empty for silence", () => {
    expect(noteSignature([])).toBe("");
    expect(noteSignature([60, 62])).toBe(noteSignature([62, 60]));
    expect(noteSignature([60, 60, 62])).toBe(noteSignature([60, 62]));
    expect(noteSignature([60])).not.toBe(noteSignature([62]));
  });
});

describe("changedNoteGroups", () => {
  it("reports only groups that newly sound, so sustained notes do not re-spark", () => {
    expect(changedNoteGroups(null, { guitar: [60] })).toEqual(["guitar"]);
    expect(changedNoteGroups({ guitar: [60] }, { guitar: [60] })).toEqual([]);
    expect(changedNoteGroups({ guitar: [60] }, { guitar: [62] })).toEqual(["guitar"]);
    expect(changedNoteGroups({ guitar: [60] }, { guitar: [] })).toEqual([]);
    expect(changedNoteGroups({ guitar: [60] }, {})).toEqual([]);
    expect(changedNoteGroups({ guitar: [60] }, { guitar: [62, 60] })).toEqual(["guitar"]);
  });

  it("keeps the incoming group order and ignores undefined entries", () => {
    expect(changedNoteGroups({}, { drums: [36], guitar: [60], piano: undefined })).toEqual(["drums", "guitar"]);
    expect(changedNoteGroups(undefined, undefined)).toEqual([]);
  });
});