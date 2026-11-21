import type { MusicalScore } from "../types";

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
  return c;
}
export function deleteElement(s: MusicalScore, p: number, m: number, e: number): MusicalScore {
  const c = cloneScore(s);
  c.parts[p].measures[m].elements.splice(e, 1);
  return c;
}
/** 把 (p,m,e) 映射到该 Part 指法数组的扁平元素下标。 */
export function flatElementIndex(s: MusicalScore, p: number, m: number, e: number): number {
  let idx = 0;
  for (let mi = 0; mi < m; mi++) idx += s.parts[p].measures[mi].elements.length;
  return idx + e;
}