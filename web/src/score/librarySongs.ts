import type { MusicalScore, ScoreElement } from "../types";
import { divToType } from "./scoreEdit";
import { computePeaks } from "../lib/waveform";

export interface LibrarySong {
  id: string;
  title: string;
  bpm: number;
  beats: number;
  beatType: number;
  melody: [number, number][];
}

const DIV = 12;
const BEAT_DIV = 12;

function element(midi: number, beats: number, flags: { tieStart?: boolean; tieStop?: boolean } = {}): ScoreElement {
  const div = Math.max(1, Math.round(beats * BEAT_DIV));
  const { note_type, dots } = divToType(div);
  return {
    pitches: [midi],
    duration_divisions: div,
    note_type,
    dots,
    is_rest: false,
    tie_start: flags.tieStart ?? false,
    tie_stop: flags.tieStop ?? false,
    chord: false,
    tuplet: null,
  };
}

function rest(beats: number): ScoreElement {
  const div = Math.max(1, Math.round(beats * BEAT_DIV));
  const { note_type, dots } = divToType(div);
  return { pitches: [], duration_divisions: div, note_type, dots, is_rest: true, tie_start: false, tie_stop: false, chord: false, tuplet: null };
}

export const LIBRARY_SONGS: LibrarySong[] = [
  {
    id: "twinkle",
    title: "小星星",
    bpm: 100,
    beats: 4,
    beatType: 4,
    melody: [
      [60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2],
      [65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2],
      [67, 1], [67, 1], [65, 1], [65, 1], [64, 1], [64, 1], [62, 2],
      [67, 1], [67, 1], [65, 1], [65, 1], [64, 1], [64, 1], [62, 2],
      [60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2],
      [65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2],
    ],
  },
  {
    id: "ode",
    title: "欢乐颂",
    bpm: 96,
    beats: 4,
    beatType: 4,
    melody: [
      [64, 1], [64, 1], [65, 1], [67, 1],
      [67, 1], [65, 1], [64, 1], [62, 1],
      [60, 1], [60, 1], [62, 1], [64, 1],
      [64, 1.5], [62, 0.5], [62, 2],
      [64, 1], [64, 1], [65, 1], [67, 1],
      [67, 1], [65, 1], [64, 1], [62, 1],
      [60, 1], [60, 1], [62, 1], [64, 1],
      [62, 1.5], [60, 0.5], [60, 2],
    ],
  },
];

function measuresFor(song: LibrarySong): MusicalScore["parts"][number]["measures"] {
  const capacity = song.beats * (4 / song.beatType);
  const measures: MusicalScore["parts"][number]["measures"] = [];
  let current: ScoreElement[] = [];
  let fill = 0;
  let number = 1;
  const close = () => {
    if (fill < capacity - 1e-6) current.push(rest(capacity - fill));
    measures.push({ number: number++, elements: current });
    current = [];
    fill = 0;
  };
  for (const [midi, beats] of song.melody) {
    let remaining = beats;
    let first = true;
    while (remaining > 1e-6) {
      const space = capacity - fill;
      const take = Math.min(space, remaining);
      const splitTail = remaining - take > 1e-6;
      current.push(element(midi, take, { tieStart: splitTail, tieStop: !first }));
      fill += take;
      remaining -= take;
      first = false;
      if (fill >= capacity - 1e-6) close();
    }
  }
  if (current.length) close();
  return measures;
}

export function libraryScore(song: LibrarySong): MusicalScore {
  return {
    time_sig: { beats: song.beats, beat_type: song.beatType },
    key_fifths: 0,
    divisions: DIV,
    meter_source: "user",
    parts: [{ id: "P1", name: song.title, measures: measuresFor(song) }],
  };
}

export function libraryAudio(song: LibrarySong): { samples: Float32Array; duration: number; peaks: number[] } {
  const sampleRate = 22050;
  const secondsPerBeat = 60 / song.bpm;
  const total = song.melody.reduce((sum, [, beats]) => sum + beats, 0) * secondsPerBeat;
  const length = Math.ceil(total * sampleRate);
  const samples = new Float32Array(length);
  let cursor = 0;
  for (const [midi, beats] of song.melody) {
    const duration = beats * secondsPerBeat;
    const frequency = 440 * Math.pow(2, (midi - 69) / 12);
    const start = Math.floor(cursor * sampleRate);
    const frames = Math.floor(duration * sampleRate);
    for (let index = 0; index < frames && start + index < length; index += 1) {
      const t = index / sampleRate;
      const envelope = Math.min(1, t / 0.02) * Math.min(1, (duration - t) / 0.08);
      samples[start + index] += 0.45 * envelope * Math.sin(2 * Math.PI * frequency * t);
    }
    cursor += duration;
  }
  return { samples, duration: total, peaks: computePeaks(samples, 240) };
}

export function librarySong(id: string): LibrarySong | undefined {
  return LIBRARY_SONGS.find((song) => song.id === id);
}
