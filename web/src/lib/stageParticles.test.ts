import { describe, expect, it } from "vitest";
import { BAND_MEMBERS } from "./band";
import { createParticlePool, emitBurst, stepParticles } from "./particles";
import {
  accentToLinearRgb,
  particleQuality,
  SPARK_FRONT_BIAS,
  SPARK_POINT_SIZE,
  sparkFade,
  sparkPointPixelSize,
  sparkGroups,
  sparkSites,
  writeSparkBuffers,
} from "./stageParticles";

const guitarist = BAND_MEMBERS.find((m) => m.id === "guitarist")!;
const keyboardist = BAND_MEMBERS.find((m) => m.id === "keyboardist")!;

describe("accentToLinearRgb", () => {
  it("converts sRGB accents into the renderer's linear working space", () => {
    expect(accentToLinearRgb("#000000")).toEqual([0, 0, 0]);
    expect(accentToLinearRgb("#ffffff")).toEqual([1, 1, 1]);
    for (const channel of accentToLinearRgb("#808080")) expect(channel).toBeCloseTo(0.2158, 3);
  });
});

describe("sparkSites", () => {
  it("anchors a spark site at every band character's held instrument", () => {
    const sites = sparkSites("band", "guitar", [], { guitar: [60], drums: [36] });
    expect(Object.keys(sites)).toEqual(BAND_MEMBERS.map((m) => m.id));
    expect(sites.guitarist.origin).toEqual([
      guitarist.stage[0] + guitarist.prop.x,
      guitarist.prop.y,
      guitarist.stage[2] + SPARK_FRONT_BIAS,
    ]);
    expect(sites.guitarist.notes).toEqual([60]);
    expect(sites.guitarist.color).toEqual(accentToLinearRgb(guitarist.accent));
    expect(sites.drummer.notes).toEqual([36]);
  });

  it("keeps only the focused character when a single instrument is on stage", () => {
    const sites = sparkSites("piano", "piano", [60, 64]);
    expect(Object.keys(sites)).toEqual(["keyboardist"]);
    expect(sites.keyboardist.notes).toEqual([60, 64]);
    expect(sites.keyboardist.origin).toEqual([
      keyboardist.stage[0] + keyboardist.prop.x,
      keyboardist.prop.y,
      keyboardist.stage[2] + SPARK_FRONT_BIAS,
    ]);
  });

  it("lets the vocalist carry the whole ensemble but nobody spark on silence", () => {
    const loud = sparkSites("band", "guitar", [], { guitar: [60], bass: [28] });
    expect(loud.vocalist.notes).toEqual([60, 28]);
    const quiet = sparkSites("band", "guitar", []);
    for (const site of Object.values(quiet)) expect(site.notes).toEqual([]);
  });
});

describe("sparkGroups", () => {
  it("projects sites onto the note groups the onset diff consumes", () => {
    const sites = sparkSites("band", "guitar", [], { guitar: [60], drums: [36] });
    expect(sparkGroups(sites)).toEqual({
      vocalist: [60, 36],
      guitarist: [60],
      keyboardist: [],
      bassist: [],
      drummer: [36],
    });
  });
});

describe("particleQuality", () => {
  it("turns particles off entirely when the user asks for reduced motion", () => {
    expect(particleQuality({ reducedMotion: true, cores: 16 })).toBe("off");
    expect(particleQuality({ reducedMotion: true, cores: null })).toBe("off");
  });

  it("drops to a smaller burst on low-core devices and stays full otherwise", () => {
    expect(particleQuality({ reducedMotion: false, cores: 4 })).toBe("low");
    expect(particleQuality({ reducedMotion: false, cores: 2 })).toBe("low");
    expect(particleQuality({ reducedMotion: false, cores: 8 })).toBe("high");
    expect(particleQuality({ reducedMotion: false, cores: null })).toBe("high");
  });
});

describe("sparkPointPixelSize", () => {
  it("keeps sparks visible across the measured desktop stage and nearer mobile views", () => {
    expect(sparkPointPixelSize(SPARK_POINT_SIZE, 397, 24)).toBeGreaterThanOrEqual(2);
    expect(sparkPointPixelSize(SPARK_POINT_SIZE, 397, 12)).toBeGreaterThanOrEqual(4);
  });

  it("clamps the camera denominator instead of producing an unbounded point", () => {
    expect(sparkPointPixelSize(SPARK_POINT_SIZE, 397, 0)).toBe(
      sparkPointPixelSize(SPARK_POINT_SIZE, 397, 0.001),
    );
  });
});

describe("sparkFade", () => {
  it("fades a spark out over its own lifetime and never divides by zero", () => {
    expect(sparkFade(0.9, 0.9)).toBe(1);
    expect(sparkFade(0.45, 0.9)).toBeCloseTo(0.25, 6);
    expect(sparkFade(0, 0.9)).toBe(0);
    expect(sparkFade(1, 0)).toBe(0);
    expect(sparkFade(-1, 0.9)).toBe(0);
  });
});

describe("writeSparkBuffers", () => {
  it("uploads live positions with a fading alpha and hides dead slots", () => {
    const pool = createParticlePool(4);
    emitBurst(pool, { origin: [1, 2, 3], count: 2, seed: 7, color: [0.5, 0.25, 0.125] });
    const positions = new Float32Array(pool.capacity * 3);
    const colors = new Float32Array(pool.capacity * 4);
    const sizes = new Float32Array(pool.capacity);
    expect(writeSparkBuffers(pool, positions, colors, sizes)).toBe(2);
    for (let i = 0; i < pool.capacity; i += 1) {
      const p = pool.particles[i];
      expect(positions[i * 3]).toBe(p.x);
      expect(positions[i * 3 + 1]).toBe(p.y);
      expect(positions[i * 3 + 2]).toBe(p.z);
      expect(colors[i * 4 + 3]).toBeCloseTo(sparkFade(p.life, p.maxLife), 6);
      expect(sizes[i]).toBeCloseTo(p.size, 6);
      if (p.life > 0) {
        expect(colors[i * 4]).toBeCloseTo(p.r, 6);
        expect(colors[i * 4 + 1]).toBeCloseTo(p.g, 6);
        expect(colors[i * 4 + 2]).toBeCloseTo(p.b, 6);
      } else {
        expect(colors[i * 4 + 3]).toBe(0);
      }
    }
  });

  it("clears the alpha once every spark has retired without touching the pool", () => {
    const pool = createParticlePool(3);
    emitBurst(pool, { origin: [0, 1, 0], count: 3, seed: 11, color: [1, 1, 1] });
    const before = JSON.stringify(pool);
    const positions = new Float32Array(pool.capacity * 3);
    const colors = new Float32Array(pool.capacity * 4);
    const sizes = new Float32Array(pool.capacity);
    writeSparkBuffers(pool, positions, colors, sizes);
    expect(JSON.stringify(pool)).toBe(before);
    for (let i = 0; i < 40; i += 1) stepParticles(pool, 0.05);
    expect(writeSparkBuffers(pool, positions, colors, sizes)).toBe(0);
    for (let i = 0; i < pool.capacity; i += 1) expect(colors[i * 4 + 3]).toBe(0);
  });
});