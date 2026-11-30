import { describe, expect, it } from "vitest";
import { STAGE_ENVS, stageEnvConfig } from "./stageEnv";

describe("stageEnv", () => {
  it("exposes a dark LED live stage and a warm rehearsal room", () => {
    const live = stageEnvConfig("live");
    const rehearsal = stageEnvConfig("rehearsal");
    expect(live.label).toBe("Live 舞台");
    expect(live.backdrop.led).toBe(true);
    expect(live.walls).toBeNull();
    expect(live.truss).toBe(true);
    expect(rehearsal.label).toBe("排练室");
    expect(rehearsal.backdrop.led).toBe(false);
    expect(rehearsal.walls?.window).toBe(true);
    expect(rehearsal.walls?.panels).toBeGreaterThan(0);
  });

  it("keeps both presets distinct and fully specified", () => {
    expect(STAGE_ENVS.live.floor.color).not.toBe(STAGE_ENVS.rehearsal.floor.color);
    for (const mode of ["live", "rehearsal"] as const) {
      const env = stageEnvConfig(mode);
      expect(env.floor.rings).toBeGreaterThan(0);
      expect(env.amps).toBeGreaterThanOrEqual(0);
      expect(env.monitors).toBeGreaterThanOrEqual(0);
      expect(env.fog.density).toBeGreaterThan(0);
    }
  });
});
