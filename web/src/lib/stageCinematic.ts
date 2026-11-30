import type { StageQuality } from "./stageLighting";

const clamp01 = (value: number) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

export interface CinematicDrift {
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
}

/** 电影感运镜：缓慢漂移叠加在聚焦机位上，播放时随演奏能量加大幅度。 */
export function cinematicDrift(time: number, energy: number, playing: boolean): CinematicDrift {
  const t = Number.isFinite(time) ? time : 0;
  const drive = clamp01(energy);
  const amplitude = (playing ? 1 : 0.55) * (1 + drive * 0.8);
  return {
    x: Math.sin(t * 0.11) * 0.5 * amplitude,
    y: Math.sin(t * 0.083 + 1.2) * 0.16 * amplitude,
    z: Math.sin(t * 0.067 + 0.4) * 0.4 * amplitude,
    targetX: Math.sin(t * 0.09 + 0.7) * 0.28 * amplitude,
    targetY: Math.sin(t * 0.12 + 2.1) * 0.05 * amplitude,
  };
}

export interface BeamSweep {
  angle: number;
  tilt: number;
  opacity: number;
}

/** 灯柱扫动：每根灯柱错相位摆动，亮度和能量联动。 */
export function beamSweep(time: number, index: number, energy: number): BeamSweep {
  const t = Number.isFinite(time) ? time : 0;
  const drive = clamp01(energy);
  const pulse = Math.sin(t * 0.7 + index * 2.1) * 0.5 + 0.5;
  return {
    angle: Math.sin(t * 0.24 + index * 1.7) * 0.35,
    tilt: 0.2 + Math.sin(t * 0.19 + index) * 0.1,
    opacity: Math.min(0.32, Math.max(0.05, 0.06 + pulse * 0.07 + drive * 0.12)),
  };
}

/** LED 墙亮度：底色常亮 + 冷色流动 + 能量抬升，低画质只保留慢扫。 */
export function ledWave(time: number, index: number, energy: number, detailed: boolean): number {
  const t = Number.isFinite(time) ? time : 0;
  const drive = clamp01(energy);
  const chase = detailed ? Math.sin(t * 2.2 + index * 0.63) * 0.5 + 0.5 : 0;
  const sweep = Math.sin(t * 0.6 - index * 0.35) * 0.5 + 0.5;
  return Math.min(1, Math.max(0.1, 0.16 + drive * 0.5 + chase * 0.16 + sweep * 0.08));
}

/** 按实测帧间隔自适应帧率：真机播放冲 60fps，慢环境自动降档保护音频时钟。 */
export function pumpFps(averageFrameMs: number, quality: StageQuality, playing: boolean): number {
  const slow = Number.isFinite(averageFrameMs) && averageFrameMs > 26;
  if (quality === "low") return playing && !slow ? 24 : 20;
  if (slow) return 30;
  return playing ? 60 : 24;
}

/** 帧耗超过 30ms 视为渲染吃力，关闭高开销氛围层保住音频与交互。 */
export function isSlowFrame(averageFrameMs: number): boolean {
  return Number.isFinite(averageFrameMs) && averageFrameMs > 30;
}
