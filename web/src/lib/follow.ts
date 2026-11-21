import type { MusicalScore } from "../types";

export interface Target {
  midi: number;
  measure: number;
  element: number;
}

export interface FollowState {
  index: number;
  hits: number;
  misses: number;
  combo: number;
  bestCombo: number;
  done: boolean;
  last: "hit" | "miss" | null;
  lastHitAt: number;
  prevMidi: number | null;
}

const HIT_COOLDOWN_MS = 200;

/** 跟弹目标 = 每个谱面元素的最高音（旋律线），按谱面顺序。复调跟弹不在 MVP。 */
export function buildTargets(score: MusicalScore): Target[] {
  const out: Target[] = [];
  score.parts[0]?.measures.forEach((m, mi) =>
    m.elements.forEach((e, ei) => {
      if (e.is_rest || e.pitches.length === 0) return;
      out.push({ midi: Math.max(...e.pitches), measure: mi, element: ei });
    }),
  );
  return out;
}

export function initFollow(): FollowState {
  return { index: 0, hits: 0, misses: 0, combo: 0, bestCombo: 0, done: false, last: null, lastHitAt: 0, prevMidi: null };
}

/** 喂入当前检测音高（MIDI 或 null）。命中→推进+连击；错音(新攻击)→miss 不推进。 */
export function feed(state: FollowState, targets: Target[], midi: number | null, nowMs: number): FollowState {
  if (state.done) return state;
  const s = { ...state };
  if (midi == null) {
    s.prevMidi = null;
    return s;
  }
  const target = targets[s.index];
  if (!target) {
    s.done = true;
    return s;
  }
  const isAttack = s.prevMidi !== midi;
  s.prevMidi = midi;
  if (midi === target.midi) {
    if (nowMs - s.lastHitAt < HIT_COOLDOWN_MS) return s;
    s.index += 1;
    s.hits += 1;
    s.combo += 1;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    s.last = "hit";
    s.lastHitAt = nowMs;
    s.done = s.index >= targets.length;
  } else if (isAttack) {
    s.misses += 1;
    s.combo = 0;
    s.last = "miss";
  }
  return s;
}

export function progress(state: FollowState, targets: Target[]): number {
  return targets.length === 0 ? 0 : state.index / targets.length;
}