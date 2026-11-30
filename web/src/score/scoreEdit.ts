import type { MusicalScore, ScoreElement } from "../types";

export const DURATIONS = [3, 6, 9, 12, 18, 24, 36, 48];

export interface Sel {
  p: number;
  m: number;
  e: number;
}

export function cloneScore(s: MusicalScore): MusicalScore {
  return JSON.parse(JSON.stringify(s));
}
export function editKey(p: number, m: number, e: number): string {
  return `${p}:${m}:${e}`;
}
export function divToType(div: number): { note_type: string; dots: number } {
  switch (div) {
    case 3:
      return { note_type: "16th", dots: 0 };
    case 6:
      return { note_type: "8th", dots: 0 };
    case 9:
      return { note_type: "8th", dots: 1 };
    case 12:
      return { note_type: "quarter", dots: 0 };
    case 18:
      return { note_type: "quarter", dots: 1 };
    case 24:
      return { note_type: "half", dots: 0 };
    case 36:
      return { note_type: "half", dots: 1 };
    default:
      return { note_type: "whole", dots: 0 };
  }
}
function el(s: MusicalScore, p: number, m: number, e: number) {
  return s.parts[p].measures[m].elements[e];
}
export function shiftPitch(s: MusicalScore, p: number, m: number, e: number, delta: number): MusicalScore {
  const c = cloneScore(s);
  const t = el(c, p, m, e);
  t.pitches = t.pitches.map((x) => Math.min(108, Math.max(21, x + delta)));
  return c;
}
export function cycleDuration(s: MusicalScore, p: number, m: number, e: number): MusicalScore {
  const c = cloneScore(s);
  const t = el(c, p, m, e);
  const i = DURATIONS.indexOf(t.duration_divisions);
  const next = DURATIONS[(i + 1) % DURATIONS.length];
  t.duration_divisions = next;
  const ty = divToType(next);
  t.note_type = ty.note_type;
  t.dots = ty.dots;
  assertMeasureCapacity(c, p, m);
  return c;
}
export function deleteElement(s: MusicalScore, p: number, m: number, e: number): MusicalScore {
  const c = cloneScore(s);
  c.parts[p].measures[m].elements.splice(e, 1);
  return c;
}
export function createElement(
  s: MusicalScore,
  options: { midi?: number; isRest?: boolean; durationDivisions?: number } = {},
): ScoreElement {
  const isRest = options.isRest ?? false;
  const midi = options.midi ?? 60;
  const duration = options.durationDivisions ?? s.divisions;
  if (!Number.isInteger(midi) || midi < 21 || midi > 108) throw new Error("pitch 必须是 21–108 的整数");
  const ty = divToType(duration);
  return {
    pitches: isRest ? [] : [midi],
    duration_divisions: duration,
    note_type: ty.note_type,
    dots: ty.dots,
    is_rest: isRest,
    tie_start: false,
    tie_stop: false,
    chord: false,
    tuplet: null,
  };
}
export function insertElement(s: MusicalScore, p: number, m: number, e: number, element: ScoreElement): MusicalScore {
  const c = cloneScore(s);
  c.parts[p].measures[m].elements.splice(e, 0, JSON.parse(JSON.stringify(element)) as ScoreElement);
  assertMeasureCapacity(c, p, m);
  return c;
}
export function setPitch(s: MusicalScore, p: number, m: number, e: number, midi: number): MusicalScore {
  if (!Number.isInteger(midi) || midi < 21 || midi > 108) throw new Error("pitch 必须是 21–108 的整数");
  const c = cloneScore(s);
  const target = c.parts[p].measures[m].elements[e];
  target.pitches = [midi];
  target.is_rest = false;
  target.chord = false;
  return c;
}
export function setTimeSignature(s: MusicalScore, beats: number, beatType: number): MusicalScore {
  if (!Number.isInteger(beats) || beats < 1 || beats > 16 || ![1, 2, 4, 8, 16].includes(beatType)) {
    throw new Error("time signature 必须是 1–16 的整数拍，拍型只能为 1、2、4、8 或 16");
  }
  const capacity = Math.max(1, Math.round(s.divisions * beats * 4 / beatType));
  for (let p = 0; p < s.parts.length; p++) {
    for (let m = 0; m < s.parts[p].measures.length; m++) {
      const used = s.parts[p].measures[m].elements.reduce((sum, element) => sum + element.duration_divisions, 0);
      if (used > capacity) throw new Error(`第 ${p + 1} 声部第 ${m + 1} 小节的内容超过新拍号容量`);
    }
  }
  const c = cloneScore(s);
  c.time_sig = { beats, beat_type: beatType };
  c.meter_source = "user";
  return c;
}
export function setKeySignature(s: MusicalScore, fifths: number): MusicalScore {
  if (!Number.isInteger(fifths) || fifths < -7 || fifths > 7) throw new Error("key signature 必须是 -7–7 的整数");
  const c = cloneScore(s);
  c.key_fifths = fifths;
  return c;
}
function assertMeasureCapacity(s: MusicalScore, p: number, m: number): void {
  const measure = s.parts[p].measures[m];
  const used = measure.elements.reduce((sum, element) => sum + element.duration_divisions, 0);
  const capacity = Math.max(1, Math.round(s.divisions * s.time_sig.beats * 4 / s.time_sig.beat_type));
  if (used > capacity) throw new Error(`第 ${p + 1} 声部第 ${m + 1} 小节的内容超过拍号容量`);
}
function fullRestDuration(s: MusicalScore): number {
  return Math.max(1, Math.round(s.divisions * s.time_sig.beats * 4 / s.time_sig.beat_type));
}
export function addMeasure(s: MusicalScore, p: number, afterMeasure = s.parts[p].measures.length - 1): MusicalScore {
  const c = cloneScore(s);
  const measures = c.parts[p].measures;
  const duration = fullRestDuration(c);
  const ty = divToType(duration);
  measures.splice(afterMeasure + 1, 0, {
    number: afterMeasure + 2,
    elements: [{ pitches: [], duration_divisions: duration, note_type: ty.note_type, dots: ty.dots, is_rest: true, tie_start: false, tie_stop: false, chord: false, tuplet: null }],
  });
  measures.forEach((measure, index) => { measure.number = index + 1; });
  return c;
}
export function deleteMeasure(s: MusicalScore, p: number, m: number): MusicalScore {
  if (s.parts[p].measures.length <= 1) throw new Error("Cannot delete the last measure");
  const c = cloneScore(s);
  c.parts[p].measures.splice(m, 1);
  c.parts[p].measures.forEach((measure, index) => { measure.number = index + 1; });
  return c;
}
export function insertionPosition(s: MusicalScore, selection: Sel | null): Sel {
  if (!selection) return { p: 0, m: 0, e: s.parts[0]?.measures[0]?.elements.length ?? 0 };
  return { ...selection, e: selection.e + 1 };
}

export function selectionAfterElementDeletion(s: MusicalScore, p: number, m: number, e: number): Sel | null {
  const count = s.parts[p].measures[m].elements.length;
  return count <= 1 ? null : { p, m, e: Math.min(e, count - 2) };
}

export function selectionAfterMeasureDeletion(s: MusicalScore, p: number, m: number): Sel {
  return { p, m: Math.min(m, s.parts[p].measures.length - 1), e: 0 };
}

export type EditedKeyRemap =
  | { kind: "insert-element" | "delete-element"; p: number; m: number; e: number }
  | { kind: "insert-measure" | "delete-measure"; p: number; m: number };

export function remapEditedKeys(keys: Set<string>, change: EditedKeyRemap): Set<string> {
  const next = new Set<string>();
  for (const key of keys) {
    const match = /^(\d+):(\d+):(\d+)$/.exec(key);
    if (!match) { next.add(key); continue; }
    let [, p, m, e] = match.map(Number);
    if (p === change.p) {
      if (change.kind.endsWith("measure")) {
        if (change.kind === "insert-measure" && m >= change.m) m += 1;
        if (change.kind === "delete-measure") {
          if (m === change.m) continue;
          if (m > change.m) m -= 1;
        }
      } else if (m === change.m) {
        if (change.kind === "insert-element" && e >= change.e) e += 1;
        if (change.kind === "delete-element") {
          if (e === change.e) continue;
          if (e > change.e) e -= 1;
        }
      }
    }
    next.add(editKey(p, m, e));
  }
  return next;
}

export function clampSelection(s: MusicalScore, selection: Sel | null): Sel | null {
  if (!selection || selection.p < 0 || selection.p >= s.parts.length) return null;
  const measures = s.parts[selection.p].measures;
  if (selection.m < 0 || selection.m >= measures.length) return null;
  const count = measures[selection.m].elements.length;
  if (!count) return null;
  return { p: selection.p, m: selection.m, e: Math.max(0, Math.min(selection.e, count - 1)) };
}

/** 把 (p,m,e) 映射到该 Part 指法数组的扁平元素下标。 */
export function flatElementIndex(s: MusicalScore, p: number, m: number, e: number): number {
  let idx = 0;
  for (let mi = 0; mi < m; mi++) idx += s.parts[p].measures[mi].elements.length;
  return idx + e;
}

export interface EditSnapshot {
  score: MusicalScore;
  editedKeys: Set<string>;
  selection: Sel | null;
}

export interface EditHistoryTransition {
  history: EditSnapshot[];
  future: EditSnapshot[];
  state: EditSnapshot;
}

function cloneEditSnapshot(snapshot: EditSnapshot): EditSnapshot {
  return {
    score: cloneScore(snapshot.score),
    editedKeys: new Set(snapshot.editedKeys),
    selection: snapshot.selection ? { ...snapshot.selection } : null,
  };
}

export function captureEditSnapshot(score: MusicalScore, editedKeys: Set<string>, selection: Sel | null): EditSnapshot {
  return cloneEditSnapshot({ score, editedKeys, selection });
}

export function undoEditSnapshot(history: EditSnapshot[], future: EditSnapshot[], current: EditSnapshot): EditHistoryTransition | null {
  const previous = history[history.length - 1];
  if (!previous) return null;
  return { history: history.slice(0, -1), future: [cloneEditSnapshot(current), ...future], state: cloneEditSnapshot(previous) };
}

export function redoEditSnapshot(history: EditSnapshot[], future: EditSnapshot[], current: EditSnapshot): EditHistoryTransition | null {
  const next = future[0];
  if (!next) return null;
  return { history: [...history, cloneEditSnapshot(current)], future: future.slice(1), state: cloneEditSnapshot(next) };
}