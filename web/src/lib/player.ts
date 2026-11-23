import * as Tone from "tone";
import type { MusicalScore } from "../types";

let synth: Tone.PolySynth | null = null;
let click: Tone.Synth | null = null;

function ensureSynth(): Tone.PolySynth {
  if (!synth) {
    synth = new Tone.PolySynth(Tone.Synth).toDestination();
    synth.maxPolyphony = 16;
  }
  return synth;
}
function ensureClick(): Tone.Synth {
  if (!click) {
    click = new Tone.Synth({ oscillator: { type: "square" }, envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 } }).toDestination();
    click.volume.value = -14;
  }
  return click;
}

export function midiToNote(midi: number): string {
  return Tone.Frequency(midi, "midi").toNote();
}

export async function playNote(midi: number) {
  await Tone.start();
  ensureSynth().triggerAttackRelease(midiToNote(midi), "8n");
}

export function setVolume(v: number) {
  ensureSynth().volume.value = Tone.gainToDb(Math.min(1, Math.max(0, v)));
}

export interface PlayOpts {
  rate?: number;
  volume?: number;
  startSec?: number;
  metronome?: boolean;
  beatsPerBar?: number;
}

// 播放整谱：单一 Transport 时间源，合并全 Part 事件 + 高亮边界 + 节拍器。
export async function playScore(
  score: MusicalScore,
  bpm: number,
  onNote: (midis: number[]) => void,
  onEnd: () => void,
  opts: PlayOpts = {},
) {
  const { rate = 1, volume = 0.9, startSec = 0, metronome = false, beatsPerBar = 4 } = opts;
  await Tone.start();
  stop();
  const s = ensureSynth();
  s.volume.value = Tone.gainToDb(Math.min(1, Math.max(0, volume)));
  const secPerDiv = 60 / (bpm * rate) / score.divisions;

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
    if (e.at + e.dur <= startSec) continue;
    const at = Math.max(0, e.at - startSec);
    const dur = e.at < startSec ? e.at + e.dur - startSec : e.dur;
    Tone.Transport.scheduleOnce(() => s.triggerAttackRelease(e.pitches.map(midiToNote), dur * 0.95), at);
  }
  const bounds = [...new Set([startSec, ...events.map((e) => e.at), ...events.map((e) => e.at + e.dur)])]
    .filter((b) => b >= startSec)
    .sort((a, b) => a - b);
  for (const b of bounds) {
    const active = [...new Set(events.filter((e) => e.at <= b + 1e-6 && e.at + e.dur > b + 1e-6).flatMap((e) => e.pitches))];
    Tone.Transport.scheduleOnce(() => onNote(active), b - startSec);
  }

  if (metronome) {
    const c = ensureClick();
    const interval = 60 / (bpm * rate);
    const first = Math.ceil(startSec / interval) * interval;
    for (let t = first, i = Math.round(first / interval); t < total; t += interval, i++) {
      const accent = i % beatsPerBar === 0;
      Tone.Transport.scheduleOnce(() => c.triggerAttackRelease(accent ? "C6" : "C5", "32n"), t - startSec);
    }
  }

  Tone.Transport.scheduleOnce(() => onEnd(), Math.max(0, total - startSec) + 0.1);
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