import { describe, expect, it } from "vitest";
import { beamSweep, cinematicDrift, isSlowFrame, ledWave, pumpFps } from "./stageCinematic";

describe("cinematicDrift", () => {
  it("moves the camera more while playing than idle", () => {
    const idle = cinematicDrift(5, 0, false);
    const playing = cinematicDrift(5, 0, true);
    expect(Math.abs(playing.x)).toBeGreaterThan(Math.abs(idle.x));
    expect(Math.abs(playing.z)).toBeGreaterThan(Math.abs(idle.z));
  });

  it("scales drift with performance energy", () => {
    const calm = cinematicDrift(7, 0, true);
    const energetic = cinematicDrift(7, 1, true);
    expect(Math.abs(energetic.targetX)).toBeGreaterThan(Math.abs(calm.targetX));
    expect(energetic.targetY).not.toBe(calm.targetY);
  });

  it("stays finite for non-finite input", () => {
    const drift = cinematicDrift(Number.NaN, Number.NaN, true);
    expect(Number.isFinite(drift.x)).toBe(true);
    expect(Number.isFinite(drift.targetY)).toBe(true);
  });
});

describe("beamSweep", () => {
  it("sweeps angle within a bounded range", () => {
    for (let index = 0; index < 4; index += 1) {
      const beam = beamSweep(3.7, index, 0.5);
      expect(Math.abs(beam.angle)).toBeLessThanOrEqual(0.35);
      expect(beam.opacity).toBeGreaterThanOrEqual(0.05);
      expect(beam.opacity).toBeLessThanOrEqual(0.32);
    }
  });

  it("brightens with energy at the same instant", () => {
    const calm = beamSweep(4.2, 1, 0);
    const energetic = beamSweep(4.2, 1, 1);
    expect(energetic.opacity).toBeGreaterThan(calm.opacity);
  });
});

describe("ledWave", () => {
  it("keeps opacity inside the fixture range", () => {
    for (let index = 0; index < 14; index += 1) {
      const value = ledWave(2.4, index, 0.7, true);
      expect(value).toBeGreaterThanOrEqual(0.1);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it("raises the base level with energy", () => {
    const calm = ledWave(1.1, 3, 0, true);
    const energetic = ledWave(1.1, 3, 1, true);
    expect(energetic).toBeGreaterThan(calm);
  });
});

describe("pumpFps", () => {
  it("targets 60fps for playing on fast high-quality frames", () => {
    expect(pumpFps(16, "high", true)).toBe(60);
  });

  it("keeps idle motion gentle on fast frames", () => {
    expect(pumpFps(16, "high", false)).toBe(24);
  });

  it("drops to 30fps when frames run slow", () => {
    expect(pumpFps(42, "high", true)).toBe(30);
  });

  it("caps low quality at 24fps and 20fps when slow", () => {
    expect(pumpFps(16, "low", true)).toBe(24);
    expect(pumpFps(42, "low", true)).toBe(20);
  });
});

describe("isSlowFrame", () => {
  it("flags frames above 30ms and ignores invalid input", () => {
    expect(isSlowFrame(16)).toBe(false);
    expect(isSlowFrame(42)).toBe(true);
    expect(isSlowFrame(Number.NaN)).toBe(false);
  });
});
