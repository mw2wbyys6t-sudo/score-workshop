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
  let t = 0;
  for (const m of score.parts[0]?.measures ?? []) {
    for (const el of m.elements) {
      const dur = el.duration_divisions * secPerDiv;
      const at = t;
      const pitches = el.is_rest ? [] : el.pitches;
      Tone.Transport.scheduleOnce(() => {
        if (pitches.length) s.triggerAttackRelease(pitches.map(midiToNote), dur * 0.95);
        onNote(pitches);
      }, at);
      t += dur;
    }
  }
  Tone.Transport.scheduleOnce(() => onEnd(), t + 0.1);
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