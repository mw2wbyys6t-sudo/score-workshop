import * as Tone from "tone";
import type { MusicalScore } from "../types";

let synth: Tone.PolySynth | null = null;

function ensureSynth(): Tone.PolySynth {
  if (!synth) {
    synth = new Tone.PolySynth(Tone.Synth).toDestination();
    synth.maxPolyphony = 16;
  }
  return synth;
}

export function midiToNote(midi: number): string {
  return Tone.Frequency(midi, "midi").toNote();
}

// 单音示范（点击 3D 弦/键）
export async function playNote(midi: number) {
  await Tone.start();
  ensureSynth().triggerAttackRelease(midiToNote(midi), "8n");
}

// 播放整谱：Transport 调度，每音同时发声 + onNote 高亮回调
export async function playScore(
  score: MusicalScore,
  bpm: number,
  onNote: (midis: number[]) => void,
  onEnd: () => void
) {
  await Tone.start();
  stop();
  const s = ensureSynth();
  const secPerDiv = 60 / bpm / score.divisions;
  // 各 Part（双手/声部）独立时间轴，合并成事件表
  const events: { at: number; dur: number; pitches: number[] }[] = [];
  for (const part of score.parts) {
    let t = 0;
    for (const m of part.measures) {
      for (const el of m.elements) {
        const dur = el.duration_divisions * secPerDiv;
        if (!el.is_rest && el.pitches.length) events.push({ at: t, dur, pitches: el.pitches });
        t += dur;
      }
    }
  }
  const total = events.reduce((mx, e) => Math.max(mx, e.at + e.dur), 0);
  for (const e of events) {
    Tone.Transport.scheduleOnce(() => s.triggerAttackRelease(e.pitches.map(midiToNote), e.dur * 0.95), e.at);
  }
  // 高亮用合并边界：每个变化点计算当前发声音集合（双手同时高亮）
  const bounds = [...new Set([0, ...events.map((e) => e.at), ...events.map((e) => e.at + e.dur)])].sort((a, b) => a - b);
  for (const b of bounds) {
    const active = [...new Set(events.filter((e) => e.at <= b + 1e-6 && e.at + e.dur > b + 1e-6).flatMap((e) => e.pitches))];
    Tone.Transport.scheduleOnce(() => onNote(active), b);
  }
  Tone.Transport.scheduleOnce(() => onEnd(), total + 0.1);
  Tone.Transport.start();
}

export function stop() {
  Tone.Transport.stop();
  Tone.Transport.cancel();
  synth?.releaseAll();
}

export function transportSeconds(): number {
  return Tone.Transport.seconds;
}