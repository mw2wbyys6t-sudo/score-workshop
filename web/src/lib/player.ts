import * as Tone from "tone";
import type { MusicalScore } from "../types";

export type Instrument = "guitar" | "piano";

// 钢琴：击弦衰减音色（三角波+快速衰减包络）
let piano: Tone.PolySynth | null = null;
function ensurePiano(): Tone.PolySynth {
  if (!piano) {
    piano = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "triangle" },
      envelope: { attack: 0.002, decay: 1.3, sustain: 0.06, release: 0.5 },
    }).toDestination();
    piano.maxPolyphony = 16;
  }
  return piano;
}

// 吉他：Karplus-Strong 拨弦（PluckSynth 池，支持和弦）
let plucks: Tone.PluckSynth[] = [];
let pluckGain: Tone.Gain | null = null;
let rr = 0;
function ensurePlucks(): Tone.PluckSynth[] {
  if (!plucks.length) {
    pluckGain = new Tone.Gain(0.9).toDestination();
    for (let i = 0; i < 8; i++) {
      const p = new Tone.PluckSynth({ attackNoise: 1.2, dampening: 4200, resonance: 0.985 });
      p.connect(pluckGain);
      plucks.push(p);
    }
  }
  return plucks;
}
function nextPluck(): Tone.PluckSynth {
  const ps = ensurePlucks();
  const p = ps[rr % ps.length];
  rr++;
  return p;
}

let click: Tone.Synth | null = null;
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

function trigger(midi: number, dur: number, instrument: Instrument, time?: number) {
  if (instrument === "guitar") {
    const p = nextPluck();
    const t = time ?? Tone.now();
    p.triggerAttack(midiToNote(midi), t);
    p.triggerRelease(t + dur);
  } else {
    ensurePiano().triggerAttackRelease(midiToNote(midi), dur, time);
  }
}

export async function playNote(midi: number, instrument: Instrument = "piano") {
  await Tone.start();
  trigger(midi, 0.5, instrument);
}

export function setVolume(v: number) {
  const db = Tone.gainToDb(Math.min(1, Math.max(0, v)));
  ensurePiano().volume.value = db;
  if (pluckGain) pluckGain.gain.value = Math.min(1, Math.max(0, v));
}

export interface PlayOpts {
  rate?: number;
  volume?: number;
  startSec?: number;
  metronome?: boolean;
  beatsPerBar?: number;
  instrument?: Instrument;
}

export async function playScore(
  score: MusicalScore,
  bpm: number,
  onNote: (midis: number[]) => void,
  onEnd: () => void,
  opts: PlayOpts = {},
) {
  const { rate = 1, volume = 0.9, startSec = 0, metronome = false, beatsPerBar = 4, instrument = "piano" } = opts;
  await Tone.start();
  stop();
  setVolume(volume);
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
    Tone.Transport.scheduleOnce(() => {
      for (const m of e.pitches) trigger(m, dur * 0.95, instrument);
    }, at);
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
  piano?.releaseAll();
}

export function transportSeconds(): number {
  return Tone.Transport.seconds;
}