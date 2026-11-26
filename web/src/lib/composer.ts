// 规则化音乐创作（Phase 4）。纯函数模块：基于调式/主音/拍号/风格规则与可复现 seed
// 生成旋律 + 简单伴奏，输出合法 MusicalScore（divisions=12）。
// 明确：这是确定性规则生成，不是部署的 AI 模型；无任何网络/外部 API 调用。
import type { MusicalScore, Measure, ScoreElement } from "../types";
import { divToType } from "../score/scoreEdit";
import { computePeaks } from "./waveform";

export type Mode = "major" | "minor" | "pentatonic";
export type Style = "lyrical" | "cheerful" | "march";

export interface ComposeParams {
  mode: Mode;
  tonic: number; // 主音 MIDI（如 60=C4）
  bpm: number;
  beats: number; // 拍号分子
  beatType: number; // 拍号分母（2/4/8）
  measures: number;
  style: Style;
  seed: number;
}

export const DEFAULT_COMPOSE_PARAMS: ComposeParams = {
  mode: "major", tonic: 60, bpm: 96, beats: 4, beatType: 4, measures: 8, style: "lyrical", seed: 1,
};

export const MODE_LABELS: Record<Mode, string> = { major: "大调", minor: "小调", pentatonic: "五声" };
export const STYLE_LABELS: Record<Style, string> = { lyrical: "抒情", cheerful: "欢快", march: "进行曲" };

// 音域边界：旋律舒适歌唱区，伴奏低八度区；整体落在吉他采样 40..84 内以便播放。
export const MELODY_MIN = 55; // G3
export const MELODY_MAX = 81; // A5
export const ACCOMP_MIN = 40; // E2
export const ACCOMP_MAX = 67; // G4

const SCALE: Record<Mode, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10], // 自然小调
  pentatonic: [0, 2, 4, 7, 9], // 宫商角徵羽，无偏音（fa=5 / ti=11）
};

export function scaleIntervals(mode: Mode): number[] {
  return [...SCALE[mode]];
}

const MAJOR_FIFTHS: Record<number, number> = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1 };
const pc = (m: number) => ((m % 12) + 12) % 12;

export function keyFifths(mode: Mode, tonic: number): number {
  const tonicPc = pc(tonic);
  // 小调取关系大调（主音上方小三度）；五声按宫调式（同大调）处理。
  const majorPc = mode === "minor" ? pc(tonicPc + 3) : tonicPc;
  return MAJOR_FIFTHS[majorPc] ?? 0;
}

// divisions=12（四分=12）。每小节总时值 = beats * (48 / beatType)。
export function measureDivisions(beats: number, beatType: number): number {
  return Math.round((beats * 48) / beatType);
}

// ---- 可复现 PRNG（mulberry32）----
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function weightedPick<T>(rng: () => number, items: [T, number][]): T {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let r = rng() * total;
  for (const [v, w] of items) { r -= w; if (r <= 0) return v; }
  return items[items.length - 1][0];
}

// ---- 节奏规则 ----
type Rhythm = { div: number; isRest: boolean };
const PALETTE: Record<Style, [number, number][]> = {
  lyrical: [[24, 3], [18, 2], [12, 3], [36, 1], [9, 1], [6, 1], [3, 1]],
  cheerful: [[6, 4], [3, 3], [12, 2], [9, 1]],
  march: [[12, 3], [6, 2], [18, 2], [24, 1], [3, 1]],
};
const REST_PROB: Record<Style, number> = { lyrical: 0.1, cheerful: 0.08, march: 0.06 };

function genRhythm(measureDiv: number, style: Style, rng: () => number): Rhythm[] {
  const palette = PALETTE[style];
  const out: Rhythm[] = [];
  let rem = measureDiv;
  let first = true;
  while (rem > 0) {
    // 首个单元上限 measureDiv-3，保证每小节至少 2 个单元（便于安插休止与终止音）。
    const cap = first ? measureDiv - 3 : rem;
    let candidates = palette.filter(([d]) => d <= rem && d <= cap);
    if (!candidates.length) candidates = palette.filter(([d]) => d <= rem);
    const div = weightedPick(rng, candidates);
    out.push({ div, isRest: rng() < REST_PROB[style] });
    rem -= div;
    first = false;
  }
  return out;
}

// ---- 旋律音高随机游走 ----
const STEPS: Record<Style, [number, number][]> = {
  lyrical: [[-2, 1], [-1, 3], [0, 1], [1, 3], [2, 1]],
  cheerful: [[-3, 1], [-2, 2], [-1, 3], [0, 1], [1, 3], [2, 2], [3, 1]],
  march: [[-2, 1], [-1, 2], [0, 2], [1, 2], [2, 1]],
};

function nearestNote(targetPc: number, target: number, lo: number, hi: number): number {
  const t = clamp(target, lo, hi);
  let best = lo, bd = Infinity;
  for (let m = lo; m <= hi; m++) {
    if (pc(m) !== targetPc) continue;
    const d = Math.abs(m - t);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}

function walkMelody(n: number, pool: number[], tonicIdx: number, style: Style, rng: () => number): number[] {
  if (n <= 0) return [];
  const out: number[] = [];
  let cur = tonicIdx;
  for (let i = 0; i < n; i++) {
    if (i === 0 || i === n - 1) {
      cur = tonicIdx; // 起于主音、归于主音
    } else {
      let step = weightedPick(rng, STEPS[style]);
      //  mild pull：离主音较远时倾向回归，避免长期贴边
      if (Math.abs(cur - tonicIdx) > 4 && rng() < 0.5) step = cur > tonicIdx ? -Math.abs(step || 1) : Math.abs(step || 1);
      cur = clamp(cur + step, 0, pool.length - 1);
    }
    out.push(pool[cur]);
  }
  return out;
}

// ---- 伴奏和弦 ----
const PROGRESSION: Record<Mode, number[]> = {
  major: [0, 4, 5, 3], // I V vi IV
  minor: [0, 5, 2, 6], // i VI III VII
  pentatonic: [0, 3, 4, 0],
};

function chordPitches(mode: Mode, tonic: number, degree: number): number[] {
  const iv = SCALE[mode];
  const len = iv.length;
  const tonicPc = pc(tonic);
  const pcs = [0, 2, 4].map((k) => pc(tonicPc + iv[(degree + k) % len]));
  const root = nearestNote(pcs[0], tonic - 12, ACCOMP_MIN, ACCOMP_MAX);
  const third = nearestNote(pcs[1], root + 4, ACCOMP_MIN, ACCOMP_MAX);
  const fifth = nearestNote(pcs[2], root + 7, ACCOMP_MIN, ACCOMP_MAX);
  return [...new Set([root, third, fifth])].sort((a, b) => a - b);
}

function makeEl(pitches: number[], div: number, isRest: boolean, velocity: number): ScoreElement {
  const t = divToType(div);
  return {
    pitches: isRest ? [] : pitches,
    duration_divisions: div,
    note_type: t.note_type,
    dots: t.dots,
    is_rest: isRest,
    tie_start: false,
    tie_stop: false,
    chord: false,
    tuplet: null,
    velocity,
  };
}

export function composeScore(params: ComposeParams): MusicalScore {
  const { mode, tonic, beats, beatType, measures, style, seed } = params;
  const rng = mulberry32(seed);
  const measureDiv = measureDivisions(beats, beatType);
  const tonicPc = pc(tonic);
  const scalePcs = new Set(SCALE[mode].map((i) => pc(tonicPc + i)));

  // 旋律音池：音域内所有属于调式音阶的 MIDI
  const pool: number[] = [];
  for (let m = MELODY_MIN; m <= MELODY_MAX; m++) if (scalePcs.has(pc(m))) pool.push(m);
  const target = clamp(tonic, MELODY_MIN, MELODY_MAX);
  const tonicIdx = pool.indexOf(nearestNote(tonicPc, target, MELODY_MIN, MELODY_MAX));

  // 1) 生成各小节节奏
  const rhythms: Rhythm[][] = [];
  for (let mi = 0; mi < measures; mi++) rhythms.push(genRhythm(measureDiv, style, rng));
  // 2) 保证至少一个休止：目标小节末单元置休止；首小节首单元必发声（终止音之前的呼吸）
  rhythms[0][0].isRest = false;
  const restMeasure = measures >= 2 ? 1 : 0;
  rhythms[restMeasure][rhythms[restMeasure].length - 1].isRest = true;

  // 3) 旋律音高游走（仅非休止单元）
  const noteCount = rhythms.reduce((a, r) => a + r.filter((x) => !x.isRest).length, 0);
  const pitches = walkMelody(noteCount, pool, tonicIdx, style, rng);

  // 4) 组装旋律声部
  const melodyMeasures: Measure[] = [];
  let k = 0;
  for (let mi = 0; mi < measures; mi++) {
    const elements = rhythms[mi].map((r) => (r.isRest ? makeEl([], r.div, true, 96) : makeEl([pitches[k++]], r.div, false, 96)));
    melodyMeasures.push({ number: mi + 1, elements });
  }

  // 5) 伴奏声部
  const accompMeasures: Measure[] = [];
  const prog = PROGRESSION[mode];
  for (let mi = 0; mi < measures; mi++) {
    const chord = chordPitches(mode, tonic, prog[mi % prog.length]);
    const elements: ScoreElement[] = [];
    if (style === "lyrical") {
      elements.push(makeEl(chord, measureDiv, false, 72)); // 长音柱式和弦
    } else {
      const pattern = style === "cheerful" ? [0, 1, 2, 1] : [0, 2, 0, 2]; // 分解 / 根-五 oom-pah
      const units = measureDiv / 6;
      for (let u = 0; u < units; u++) {
        const idx = pattern[u % pattern.length] % chord.length;
        elements.push(makeEl([chord[idx]], 6, false, style === "cheerful" ? 70 : 76));
      }
    }
    accompMeasures.push({ number: mi + 1, elements });
  }

  return {
    time_sig: { beats, beat_type: beatType },
    key_fifths: keyFifths(mode, tonic),
    divisions: 12,
    meter_source: "composed",
    parts: [
      { id: "P1", name: "旋律", measures: melodyMeasures },
      { id: "P2", name: "伴奏", measures: accompMeasures },
    ],
  };
}

// 纯数学合成预览音频（正弦 + 包络），供波形/时长；无浏览器 API、无网络。
export function composeAudio(score: MusicalScore, bpm: number): { samples: Float32Array; duration: number; peaks: number[] } {
  const sr = 22050;
  const secPerDiv = 60 / bpm / score.divisions;
  let totalDiv = 0;
  for (const part of score.parts) {
    let sum = 0;
    for (const m of part.measures) for (const e of m.elements) sum += e.duration_divisions;
    totalDiv = Math.max(totalDiv, sum);
  }
  const duration = totalDiv * secPerDiv;
  const n = Math.max(1, Math.ceil(duration * sr));
  const s = new Float32Array(n);
  score.parts.forEach((part, pi) => {
    const amp = pi === 0 ? 0.4 : 0.2;
    let t0 = 0;
    for (const m of part.measures) for (const e of m.elements) {
      const dur = e.duration_divisions * secPerDiv;
      if (!e.is_rest) {
        for (const midi of e.pitches) {
          const f = 440 * Math.pow(2, (midi - 69) / 12);
          const start = Math.floor(t0 * sr);
          const len = Math.floor(dur * sr);
          for (let i = 0; i < len && start + i < n; i++) {
            const t = i / sr;
            const env = Math.min(1, t / 0.02) * Math.min(1, (dur - t) / 0.08);
            s[start + i] += (amp / e.pitches.length) * env * Math.sin(2 * Math.PI * f * t);
          }
        }
      }
      t0 += dur;
    }
  });
  return { samples: s, duration, peaks: computePeaks(s, 240) };
}