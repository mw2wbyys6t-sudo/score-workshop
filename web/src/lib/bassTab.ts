// 贝斯四线 TAB 纯计算：从 MusicalScore 或 Music IR 轨道事件推导每音 string/fret。
// 复用 lib/bass 的指法映射（最高弦优先 = 最低品）；越界音显式拒绝（rejected），不静默丢弃。
import type { MusicalScore } from "../types";
import { bassStringFret } from "./bass";
import { MUSIC_IR_PPQ, type MusicEvent } from "./musicIr";

/** TAB 线自上而下：1 弦 G（最高）→ 4 弦 E（最低），与吉他 TAB 高音在上的惯例一致。 */
export const BASS_TAB_LABELS = ["G", "D", "A", "E"] as const;

export interface BassTabNote {
  midi: number;
  /** 1=G2 弦（顶线）…4=E1 弦（底线） */
  string: number;
  /** 0..24 */
  fret: number;
}

export interface BassTabCell {
  /** 谱面坐标（轨道驱动时为 -1） */
  p: number;
  m: number;
  e: number;
  tick: number;
  durationTicks: number;
  isRest: boolean;
  notes: BassTabNote[];
  /** 超出贝斯音域（MIDI 28..67）被拒绝的音高 */
  rejected: number[];
}

/** 单音 → 弦/品；越界（<28、>67、非整数）返回 null。 */
export function bassTabNote(midi: number): BassTabNote | null {
  const position = bassStringFret(midi);
  if (!position) return null;
  return { midi, string: position.string, fret: position.fret };
}

function mapPitches(pitches: readonly number[]): { notes: BassTabNote[]; rejected: number[] } {
  const notes: BassTabNote[] = [];
  const rejected: number[] = [];
  for (const midi of pitches) {
    const mapped = bassTabNote(midi);
    if (mapped) notes.push(mapped);
    else rejected.push(midi);
  }
  return { notes, rejected };
}

/** MusicalScore 单 Part → TAB 单元序列；tick 以 PPQ480 累计，跨小节不重置。 */
export function bassTabFromScore(score: MusicalScore, partIndex = 0): BassTabCell[] {
  if (score.parts.length === 0) return [];
  const p = Math.min(Math.max(0, partIndex), score.parts.length - 1);
  const divisions = score.divisions > 0 ? score.divisions : 12;
  const cells: BassTabCell[] = [];
  let accDiv = 0;
  score.parts[p].measures.forEach((measure, mi) => {
    measure.elements.forEach((element, ei) => {
      const tick = Math.round((accDiv * MUSIC_IR_PPQ) / divisions);
      const durationTicks = Math.round((element.duration_divisions * MUSIC_IR_PPQ) / divisions);
      const { notes, rejected } = element.is_rest ? { notes: [], rejected: [] } : mapPitches(element.pitches);
      cells.push({ p, m: mi, e: ei, tick, durationTicks, isRest: element.is_rest, notes, rejected });
      accDiv += element.duration_divisions;
    });
  });
  return cells;
}

/** Music IR 轨道事件 → TAB 单元；同 tick 事件合并为和弦单元，rest 保留，drum 忽略。 */
export function bassTabFromEvents(events: readonly MusicEvent[]): BassTabCell[] {
  const sorted = [...events]
    .filter((event) => event.type !== "drum")
    .sort((a, b) => a.tick - b.tick);
  const cells: BassTabCell[] = [];
  for (const event of sorted) {
    const last = cells[cells.length - 1];
    if (last && last.tick === event.tick && last.isRest === (event.type === "rest")) {
      if (event.type === "note") {
        const mapped = bassTabNote(event.midi);
        if (mapped) last.notes.push(mapped);
        else last.rejected.push(event.midi);
      }
      last.durationTicks = Math.max(last.durationTicks, event.durationTicks);
      continue;
    }
    if (event.type === "rest") {
      cells.push({ p: -1, m: -1, e: -1, tick: event.tick, durationTicks: event.durationTicks, isRest: true, notes: [], rejected: [] });
    } else {
      const { notes, rejected } = mapPitches([event.midi]);
      cells.push({ p: -1, m: -1, e: -1, tick: event.tick, durationTicks: event.durationTicks, isRest: false, notes, rejected });
    }
  }
  return cells;
}