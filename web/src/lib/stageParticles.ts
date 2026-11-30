import { BAND_MEMBERS, bandMemberNotes, bandMemberVisible } from "./band";
import type { StageFocus } from "./ensembleLayout";
import type { Instrument } from "./instrument";
import type { NoteGroups, ParticlePool, ParticleQuality } from "./particles";

export interface SparkSite {
  notes: readonly number[];
  origin: [number, number, number];
  color: [number, number, number];
}

export type SparkSites = Readonly<Record<string, SparkSite>>;

/** 角色立绘与道具共面，火花需略向观众席前移，否则会被立绘深度裁掉。 */
export const SPARK_FRONT_BIAS = 0.35;
export const SPARK_POINT_SIZE = 0.32;
export const SPARK_RENDER_ORDER = 4;

export function sparkPointPixelSize(
  worldSize: number,
  drawingBufferHeight: number,
  viewDistance: number,
): number {
  return worldSize * drawingBufferHeight * 0.5 / Math.max(0.001, viewDistance);
}

export interface MotionEnvironment {
  reducedMotion: boolean;
  cores: number | null;
}

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

/** 顶点色走渲染器的线性工作空间，直接把 sRGB 十六进制塞进去会偏亮。 */
export function accentToLinearRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [
    srgbToLinear(((value >> 16) & 255) / 255),
    srgbToLinear(((value >> 8) & 255) / 255),
    srgbToLinear((value & 255) / 255),
  ];
}

/**
 * 火花锚在演出角色手中的道具上：全景与单乐器聚焦都用同一套角色路由，
 * 因此火花与角色脉冲永远由同一批真实音符触发。道具横向偏移是 Billboard
 * 面向相机下的近似值。
 */
export function sparkSites(
  focus: StageFocus,
  audioInstrument: Instrument,
  activeNotes: readonly number[],
  ensembleNotes?: Partial<Record<Instrument, number[]>>,
): SparkSites {
  const sites: Record<string, SparkSite> = {};
  for (const member of BAND_MEMBERS) {
    if (!bandMemberVisible(focus, member.role)) continue;
    sites[member.id] = {
      notes: bandMemberNotes(member.role, { instrument: audioInstrument, activeNotes, ensembleNotes }),
      origin: [member.stage[0] + member.prop.x, member.prop.y, member.stage[2] + SPARK_FRONT_BIAS],
      color: accentToLinearRgb(member.accent),
    };
  }
  return sites;
}

export function sparkGroups(sites: SparkSites): NoteGroups {
  const groups: Record<string, readonly number[]> = {};
  for (const key of Object.keys(sites)) groups[key] = sites[key].notes;
  return groups;
}

export function particleQuality(env: MotionEnvironment): ParticleQuality {
  if (env.reducedMotion) return "off";
  if (env.cores != null && env.cores <= 4) return "low";
  return "high";
}

export function readMotionEnvironment(): MotionEnvironment {
  const reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  const cores = typeof navigator !== "undefined" && typeof navigator.hardwareConcurrency === "number"
    ? navigator.hardwareConcurrency
    : null;
  return { reducedMotion, cores };
}

/** 平方淡出：起爆瞬间最亮，尾段迅速收干净，避免浅色舞台上留下灰点。 */
export function sparkFade(life: number, maxLife: number): number {
  if (!(maxLife > 0) || !(life > 0)) return 0;
  const t = Math.min(1, life / maxLife);
  return t * t;
}

/** 每帧把粒子池写进定长缓冲：颜色 alpha 逐粒子淡出，尺寸按寿命保持，死槽 alpha 归零。 */
export function writeSparkBuffers(
  pool: ParticlePool,
  positions: Float32Array,
  colors: Float32Array,
  sizes: Float32Array,
): number {
  let alive = 0;
  for (let i = 0; i < pool.capacity; i += 1) {
    const p = pool.particles[i];
    positions[i * 3] = p.x;
    positions[i * 3 + 1] = p.y;
    positions[i * 3 + 2] = p.z;
    colors[i * 4] = p.r;
    colors[i * 4 + 1] = p.g;
    colors[i * 4 + 2] = p.b;
    const alpha = sparkFade(p.life, p.maxLife);
    colors[i * 4 + 3] = alpha;
    sizes[i] = p.size;
    if (alpha > 0) alive += 1;
  }
  return alive;
}