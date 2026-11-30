// Phase 7：练习循环区间（纯计算）。小节范围（1 起、含端点）→ 播放秒区间。
// 与 player.playScore 的 startSec/endSec 协同；rate 缩放由调用方在播放边界换算。
import type { BeatInfo, MusicalScore } from "../types";
import { secondsToTick, type LoopRange as TransportLoopRange } from "./ensembleTransport";
import type { MusicProject } from "./musicIr";

export interface LoopRange {
  fromMeasure: number;
  toMeasure: number;
}

export interface LoopBounds {
  fromSec: number;
  toSec: number;
  fromMeasure: number;
  toMeasure: number;
}

function clampInt(value: number, lo: number, hi: number): number {
  const v = Math.round(value);
  if (!Number.isFinite(v)) return lo;
  return Math.min(hi, Math.max(lo, v));
}

/**
 * 计算旋律线（parts[0]）小节范围的秒区间。
 * range 为空或无声部/小节 → null（全曲）。越界小节收敛到 [1, N]，反序自动交换。
 * bpm 取 beat.bpm（>0），缺省 120，与 player 默认一致。
 */
export function loopBounds(score: MusicalScore, range: LoopRange | null | undefined, beat: BeatInfo | null | undefined): LoopBounds | null {
  const measures = score.parts[0]?.measures ?? [];
  const count = measures.length;
  if (!range || count === 0) return null;
  const fromMeasure = clampInt(range.fromMeasure, 1, count);
  const toMeasure = clampInt(range.toMeasure, 1, count);
  const lo = Math.min(fromMeasure, toMeasure);
  const hi = Math.max(fromMeasure, toMeasure);
  const bpm = beat && beat.bpm > 0 ? beat.bpm : 120;
  const divisions = score.divisions > 0 ? score.divisions : 12;
  const secPerDiv = 60 / bpm / divisions;
  let fromSec = 0;
  let toSec = 0;
  measures.forEach((measure, index) => {
    const duration = measure.elements.reduce((sum, element) => sum + element.duration_divisions, 0) * secPerDiv;
    if (index < lo - 1) fromSec += duration;
    if (index < hi) toSec += duration;
  });
  return { fromSec, toSec, fromMeasure: lo, toMeasure: hi };
}

export function resolveLoopTicks(
  score: MusicalScore | null,
  range: LoopRange | null,
  beat: BeatInfo | null,
  project: MusicProject | null,
): TransportLoopRange | null {
  if (!score || !project) return null;
  const durationTick = project.tracks.reduce(
    (maximum, track) => track.events.reduce((trackMaximum, event) => Math.max(trackMaximum, event.tick + event.durationTicks), maximum),
    0,
  );
  if (durationTick <= 0) return null;
  const bounds = loopBounds(score, range, beat);
  if (range && !bounds) return null;
  const startTick = bounds ? Math.round(secondsToTick(bounds.fromSec, project.tempoMap, project.ppq)) : 0;
  const endTick = bounds ? Math.round(secondsToTick(bounds.toSec, project.tempoMap, project.ppq)) : durationTick;
  const start = Math.min(durationTick, Math.max(0, startTick));
  const end = Math.min(durationTick, Math.max(0, endTick));
  return end > start ? { startTick: start, endTick: end } : null;
}