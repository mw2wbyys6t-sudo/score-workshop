import type { BeatInfo, MusicalScore } from "../types";
import type { JudgmentEvent, JudgmentResult } from "./practiceStats";

export interface Target {
  /** 最高音（旋律线），向后兼容单音判定。 */
  midi: number;
  measure: number;
  element: number;
  /** 元素全部音高（和弦含所有音；单音为 [midi]）。 */
  pitches?: number[];
  /** 期望 onset（秒，自谱首；含播放 rate 缩放）。缺省=不参与节奏判定。 */
  startSec?: number;
  /** 期望时值（秒）。缺省=不参与时值判定。 */
  durationSec?: number;
}

export interface FollowState {
  index: number;
  hits: number;
  misses: number;
  combo: number;
  bestCombo: number;
  done: boolean;
  last: JudgmentResult | null;
  lastHitAt: number;
  prevMidi: number | null;
  /** 偏晚/偏早命中计数（容忍模式下仍推进）。 */
  late: number;
  early: number;
  /** 节奏时钟起点（首次 feed 的 nowMs）；null=尚未开始。 */
  originMs: number | null;
  /** 当前检测音的 onset 时间。 */
  onsetMs: number | null;
  /** 当前目标已见到的和弦音（去重）。 */
  seen: number[];
  /** 判定事件日志（覆盖度/统计输入），上限 512 条。 */
  history: JudgmentEvent[];
  /** 时值达标/不达标结算计数。 */
  durationOk: number;
  durationOff: number;
  lastHitOnsetMs: number | null;
  lastHitExpectedMs: number | null;
}

export interface FollowTolerance {
  /** onset 容忍窗口（毫秒，含边界），默认 250。 */
  onsetWindowMs?: number;
  /** 时值比例容忍：实际持音 ∈ 期望×[1-r, 1+r]，默认 0.5。 */
  durationRatio?: number;
  /** true=窗口外 onset 记 miss 不推进；false（默认）=记 late/early 仍推进。 */
  strictRhythm?: boolean;
}

const HIT_COOLDOWN_MS = 200;
const HISTORY_LIMIT = 512;
export const DEFAULT_ONSET_WINDOW_MS = 250;
export const DEFAULT_DURATION_RATIO = 0.5;

/** onset 偏差分类：|delta| ≤ window → hit；delta < -window → early；delta > window → late。 */
export function classifyOnset(deltaMs: number, windowMs: number): JudgmentResult {
  if (deltaMs < -windowMs) return "early";
  if (deltaMs > windowMs) return "late";
  return "hit";
}

/** 持音时长是否落在期望时值的比例容忍带内（含边界）；期望 ≤ 0 视为不约束。 */
export function durationWithinTolerance(heldMs: number, expectedMs: number, ratio: number): boolean {
  if (expectedMs <= 0) return true;
  return heldMs >= expectedMs * (1 - ratio) && heldMs <= expectedMs * (1 + ratio);
}

/**
 * 跟弹目标 = 每个谱面元素（旋律线 parts[0]），按谱面顺序。
 * midi 仍为最高音保持向后兼容；pitches 暴露和弦全部音供复音容忍。
 * 提供 beat（bpm>0）时附带 startSec/durationSec（按 rate 缩放）供节奏/时值判定。
 */
export function buildTargets(score: MusicalScore, beat?: BeatInfo | null, rate = 1): Target[] {
  const out: Target[] = [];
  const bpm = beat && beat.bpm > 0 ? beat.bpm : null;
  const divisions = score.divisions > 0 ? score.divisions : 12;
  const secPerDiv = bpm != null ? 60 / (bpm * (rate > 0 ? rate : 1)) / divisions : null;
  let accDiv = 0;
  score.parts[0]?.measures.forEach((m, mi) =>
    m.elements.forEach((e, ei) => {
      const startDiv = accDiv;
      accDiv += e.duration_divisions;
      if (e.is_rest || e.pitches.length === 0) return;
      out.push({
        midi: Math.max(...e.pitches),
        measure: mi,
        element: ei,
        pitches: [...e.pitches],
        ...(secPerDiv != null
          ? { startSec: startDiv * secPerDiv, durationSec: e.duration_divisions * secPerDiv }
          : {}),
      });
    }),
  );
  return out;
}

export function initFollow(): FollowState {
  return {
    index: 0, hits: 0, misses: 0, combo: 0, bestCombo: 0, done: false, last: null, lastHitAt: 0, prevMidi: null,
    late: 0, early: 0, originMs: null, onsetMs: null, seen: [], history: [],
    durationOk: 0, durationOff: 0, lastHitOnsetMs: null, lastHitExpectedMs: null,
  };
}

/** 循环边界重开：保留累计统计，只清空单遍进度；未结算的持音不计入时值。 */
export function rearmFollow(state: FollowState): FollowState {
  return {
    ...state,
    index: 0,
    combo: 0,
    done: false,
    last: null,
    lastHitAt: 0,
    prevMidi: null,
    originMs: null,
    onsetMs: null,
    seen: [],
    history: [...state.history],
    lastHitOnsetMs: null,
    lastHitExpectedMs: null,
  };
}

function pushHistory(s: FollowState, event: JudgmentEvent) {
  s.history.push(event);
  if (s.history.length > HISTORY_LIMIT) s.history = s.history.slice(-HISTORY_LIMIT);
}

/** 结算上一个命中音的持音时值（音符释放或新攻击时调用）。 */
function closeNote(s: FollowState, nowMs: number, ratio: number) {
  if (s.lastHitOnsetMs != null && s.lastHitExpectedMs != null && s.lastHitExpectedMs > 0) {
    const held = nowMs - s.lastHitOnsetMs;
    if (durationWithinTolerance(held, s.lastHitExpectedMs, ratio)) s.durationOk += 1;
    else s.durationOff += 1;
  }
  s.lastHitOnsetMs = null;
  s.lastHitExpectedMs = null;
}

/**
 * 喂入当前检测音高（MIDI 或 null）。
 * 音高命中（和弦目标允许任一和弦音）→推进+连击+覆盖度；错音(新攻击)→miss 不推进。
 * 目标携带 startSec 时按 onset 窗口分类 hit/late/early（默认容忍模式仍推进，strictRhythm 记 miss）；
 * 目标携带 durationSec 时在音符释放/下一攻击结算时值达标。无 timing 的目标保持纯音高行为。
 */
export function feed(state: FollowState, targets: Target[], midi: number | null, nowMs: number, opts: FollowTolerance = {}): FollowState {
  if (state.done) return state;
  const s: FollowState = { ...state, seen: [...state.seen], history: [...state.history] };
  if (s.originMs == null) s.originMs = nowMs;
  const windowMs = opts.onsetWindowMs ?? DEFAULT_ONSET_WINDOW_MS;
  const ratio = opts.durationRatio ?? DEFAULT_DURATION_RATIO;

  if (midi == null) {
    if (s.prevMidi != null) closeNote(s, nowMs, ratio);
    s.prevMidi = null;
    s.onsetMs = null;
    return s;
  }
  const target = targets[s.index];
  if (!target) {
    s.done = true;
    return s;
  }
  const isAttack = s.prevMidi !== midi;
  if (isAttack) {
    if (s.prevMidi != null) closeNote(s, nowMs, ratio);
    s.onsetMs = nowMs;
  }
  s.prevMidi = midi;

  const pitches = target.pitches ?? [target.midi];
  const matched = pitches.includes(midi);
  if (matched && !s.seen.includes(midi)) s.seen.push(midi);
  if (matched) {
    if (nowMs - s.lastHitAt < HIT_COOLDOWN_MS) return s;
    let result: JudgmentResult = "hit";
    if (target.startSec != null && s.originMs != null) {
      const expected = s.originMs + target.startSec * 1000;
      result = classifyOnset((s.onsetMs ?? nowMs) - expected, windowMs);
    }
    if (result !== "hit" && opts.strictRhythm) {
      if (isAttack) {
        s.misses += 1;
        s.combo = 0;
        s.last = result;
        if (result === "late") s.late += 1;
        else s.early += 1;
        pushHistory(s, { result, coverage: 0 });
      }
      return s;
    }
    const coverage = s.seen.length / pitches.length;
    s.index += 1;
    s.hits += 1;
    s.combo += 1;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    s.last = result;
    if (result === "late") s.late += 1;
    else if (result === "early") s.early += 1;
    s.lastHitAt = nowMs;
    s.lastHitOnsetMs = s.onsetMs ?? nowMs;
    s.lastHitExpectedMs = target.durationSec != null ? target.durationSec * 1000 : null;
    pushHistory(s, { result, coverage });
    s.seen = [];
    s.done = s.index >= targets.length;
  } else if (isAttack) {
    s.misses += 1;
    s.combo = 0;
    s.last = "miss";
    pushHistory(s, { result: "miss", coverage: 0 });
  }
  return s;
}

export function progress(state: FollowState, targets: Target[]): number {
  return targets.length === 0 ? 0 : state.index / targets.length;
}