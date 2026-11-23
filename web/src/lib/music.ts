export const FRET_COUNT = 22;
// 标准调弦 E2 A2 D3 G3 B3 E4（索引 0 = 6 弦最粗低音）
export const STRING_MIDI = [40, 45, 50, 55, 59, 64];
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function midiToName(midi: number): string {
  return NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

// 给定 MIDI，返回一个可弹的 (弦,品)；优先低把位（从高弦往低弦找，取最小 fret）。弦号 1..6（1=最细高音E）
export function guitarStringFret(midi: number): { string: number; fret: number } | null {
  for (let s = 5; s >= 0; s--) {
    const fret = midi - STRING_MIDI[s];
    if (fret >= 0 && fret <= FRET_COUNT) return { string: 6 - s, fret };
  }
  return null;
}

// 品距：真实吉他品丝位置（相对琴枕），scale 任意单位。fret 0 = 琴枕。
export function fretPosition(fret: number, scale: number): number {
  return scale - scale / Math.pow(2, fret / 12);
}

// 钢琴 88 键坐标（与 tools/model_piano.py 一致）
export const PIANO_LOW = 21;
export const PIANO_HIGH = 108;
export const PIANO_WW = 0.235;
export const PIANO_WD = 1.5;
export const PIANO_LEN = 52 * PIANO_WW;
export const isBlackKey = (m: number) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
export function pianoKeyX(m: number): number {
  let w = 0;
  for (let k = PIANO_LOW; k < m; k++) if (!isBlackKey(k)) w++;
  return isBlackKey(m) ? w * PIANO_WW : w * PIANO_WW + PIANO_WW / 2;
}