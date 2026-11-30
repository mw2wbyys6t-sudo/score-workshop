import { describe, expect, it } from "vitest";
import { lightingLevels, soloFocus } from "./stageLighting";

describe("stageLighting", () => {
  it("brightens the live stage when playback starts", () => {
    const idle = lightingLevels({ mode: "live", playing: false, pulse: 0, energy: 0, quality: "high" });
    const playing = lightingLevels({ mode: "live", playing: true, pulse: 0.8, energy: 0.6, quality: "high" });
    expect(playing.key).toBeGreaterThan(idle.key);
    expect(playing.spot).toBeGreaterThan(idle.spot);
    expect(playing.led).toBeGreaterThan(idle.led);
    expect(playing.rim).toBeGreaterThan(idle.rim);
  });

  it("keeps the rehearsal room warm and does not invent live LED/spot lights", () => {
    const rehearsal = lightingLevels({ mode: "rehearsal", playing: true, pulse: 1, energy: 1, quality: "high" });
    expect(rehearsal.spot).toBe(0);
    expect(rehearsal.led).toBe(0);
    expect(rehearsal.ambient).toBeGreaterThan(0.5);
  });

  it("reduces dynamic light cost in low quality", () => {
    const high = lightingLevels({ mode: "live", playing: true, pulse: 1, energy: 1, quality: "high" });
    const low = lightingLevels({ mode: "live", playing: true, pulse: 1, energy: 1, quality: "low" });
    expect(low.key).toBeLessThan(high.key);
    expect(low.spot).toBeLessThan(high.spot);
    expect(low.led).toBeLessThan(high.led);
  });

  it("focuses a solo only when exactly one kind is audible", () => {
    expect(soloFocus("band", ["guitar"])).toBe("guitar");
    expect(soloFocus("band", ["guitar", "drums"])).toBeNull();
    expect(soloFocus("band", [])).toBeNull();
    expect(soloFocus("piano", ["guitar"])).toBe("piano");
  });
});
