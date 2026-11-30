import type { Instrument } from "./instrument";
import type { StageFocus } from "./ensembleLayout";
import type { StageEnvMode } from "./stageEnv";

export type StageQuality = "high" | "low";

export interface LightingInput {
  mode: StageEnvMode;
  playing: boolean;
  pulse: number;
  energy: number;
  quality: StageQuality;
}

export interface LightingLevels {
  ambient: number;
  key: number;
  fill: number;
  rim: number;
  spot: number;
  led: number;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

/** 舞台灯光只由播放状态、音乐事件强度与显式脉冲驱动，不使用 FFT 猜测乐器。 */
export function lightingLevels(input: LightingInput): LightingLevels {
  const live = input.mode === "live";
  const playing = input.playing ? 1 : 0;
  const pulse = clamp01(input.pulse);
  const energy = clamp01(input.energy);
  const quality = input.quality === "low" ? 0.55 : 1;
  const base = live
    ? { ambient: 0.16, key: 0.55, fill: 0.22, rim: 0.45, spot: 0.2, led: 0.32 }
    : { ambient: 0.62, key: 1.0, fill: 0.48, rim: 0.22, spot: 0, led: 0 };
  return {
    ambient: base.ambient + playing * 0.12 + energy * 0.04,
    key: (base.key + playing * 0.7 + pulse * 0.35) * quality,
    fill: (base.fill + playing * 0.22) * quality,
    rim: (base.rim + playing * 0.3 + pulse * (live ? 0.45 : 0.08)) * quality,
    spot: live ? (base.spot + playing * 0.5 + pulse * 0.7) * quality : 0,
    led: live ? (base.led + playing * 0.4 + energy * 0.18) * quality : 0,
  };
}

/** 合奏时只在恰好一个乐器有可闻事件时给出独奏聚焦；多轨同时演奏保持全景。 */
export function soloFocus(focus: StageFocus, activeKinds: Iterable<Instrument>): Instrument | null {
  if (focus !== "band") return focus;
  const kinds = [...new Set(activeKinds)];
  return kinds.length === 1 ? kinds[0] : null;
}
