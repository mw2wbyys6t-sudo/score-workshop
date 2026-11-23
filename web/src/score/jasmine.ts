import type { MusicalScore, ScoreElement } from "../types";
import { computePeaks } from "../lib/waveform";

// 《茉莉花》（江苏民歌，五声旋律，1=C 2/4）内置示例。
// [midi, beats]；1=C4=60。八分=0.5 四分=1 二分=2。
const M: [number, number][] = [
  [64, .5], [64, .5], [67, .5], [69, .5],
  [72, .5], [72, .5], [69, .5], [67, .5],
  [67, .5], [69, .5], [67, .5], [64, .5],
  [62, .5], [64, .5], [60, 1],
  [64, .5], [64, .5], [67, .5], [69, .5],
  [72, .5], [72, .5], [69, .5], [67, .5],
  [67, .5], [69, .5], [67, .5], [64, .5],
  [62, .5], [64, .5], [60, 1],
  [72, .5], [72, .5], [72, .5], [69, .5],
  [72, .5], [74, .5], [74, .5], [72, .5],
  [69, .5], [67, .5], [69, .5], [72, .5],
  [69, .5], [67, .5], [64, .5], [67, .5],
  [62, .5], [64, .5], [67, .5], [64, .5],
  [62, .5], [60, .5], [57, .5], [60, .5],
  [62, .5], [64, .5], [60, .5], [62, .5],
  [60, 2],
];

export const JASMINE_BPM = 72;
const DIV = 12;

function el(midi: number, beats: number): ScoreElement {
  const div = Math.round(beats * DIV);
  const note_type = div >= 24 ? "half" : div >= 12 ? "quarter" : "eighth";
  return { pitches: [midi], duration_divisions: div, note_type, dots: 0, is_rest: false, tie_start: false, tie_stop: false, chord: false, tuplet: null };
}

export function jasmineScore(): MusicalScore {
  const measures: { number: number; elements: ScoreElement[] }[] = [];
  let cur: ScoreElement[] = [];
  let acc = 0;
  let no = 1;
  for (const [m, b] of M) {
    cur.push(el(m, b));
    acc += b;
    if (acc >= 2 - 1e-6) { measures.push({ number: no++, elements: cur }); cur = []; acc = 0; }
  }
  if (cur.length) measures.push({ number: no, elements: cur });
  return {
    time_sig: { beats: 2, beat_type: 4 },
    key_fifths: 0,
    divisions: DIV,
    meter_source: "user",
    parts: [{ id: "P1", name: "茉莉花", measures }],
  };
}

// 合成旋律音频（供波形/时长），正弦+包络
export function jasmineAudio(): { samples: Float32Array; duration: number; peaks: number[] } {
  const sr = 22050;
  const spb = 60 / JASMINE_BPM;
  const total = M.reduce((a, [, b]) => a + b, 0) * spb;
  const n = Math.ceil(total * sr);
  const s = new Float32Array(n);
  let t0 = 0;
  for (const [m, b] of M) {
    const dur = b * spb;
    const f = 440 * Math.pow(2, (m - 69) / 12);
    const start = Math.floor(t0 * sr);
    const len = Math.floor(dur * sr);
    for (let i = 0; i < len && start + i < n; i++) {
      const t = i / sr;
      const env = Math.min(1, t / 0.02) * Math.min(1, (dur - t) / 0.08);
      s[start + i] += 0.5 * env * Math.sin(2 * Math.PI * f * t);
    }
    t0 += dur;
  }
  return { samples: s, duration: total, peaks: computePeaks(s, 240) };
}