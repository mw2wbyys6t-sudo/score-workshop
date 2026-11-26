import * as Tone from "tone";
import type { MusicalScore } from "../types";
import type { Instrument } from "./instrument";
import { loadInstrument, playSample, setSampleTonePreset, setSampleVolume, stopSamples, validateSample } from "./sampleBank";
import type { TonePreset } from "./tonePresets";
export type { Instrument } from "./instrument";

interface Transport {
  scheduleOnce(callback: () => void, seconds: number): unknown;
  bpm: { value: number };
  start(): unknown;
  stop(): unknown;
  cancel(): unknown;
  seconds: number;
}

interface Click {
  volume: { value: number };
  triggerAttackRelease(note: string, duration: string, time?: number): unknown;
}

export interface PlaybackDependencies {
  startAudio(): Promise<void>;
  loadInstrument(instrument: Instrument): Promise<void>;
  validateSample(instrument: Instrument, midi: number, velocity: number): void;
  playSample(instrument: Instrument, midi: number, velocity: number, duration: number, time?: number): Promise<void>;
  setSampleVolume(value: number): void;
  setSampleTonePreset(preset: TonePreset): void;
  stopSamples(): void;
  transport: Transport;
  createClick(): Click;
  gainToDb(value: number): number;
}

const dependencies: PlaybackDependencies = {
  startAudio: () => Tone.start(),
  loadInstrument,
  validateSample,
  playSample,
  setSampleVolume,
  setSampleTonePreset,
  stopSamples,
  transport: Tone.Transport,
  createClick: () => new Tone.Synth({ oscillator: { type: "square" }, envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 } }).toDestination(),
  gainToDb: Tone.gainToDb,
};

export function midiToNote(midi: number): string {
  return Tone.Frequency(midi, "midi").toNote();
}

export interface PlayOpts {
  rate?: number;
  volume?: number;
  startSec?: number;
  /** 练习区间终点（秒，与 startSec 同一时间基）；≤ startSec 或缺省=播到自然结尾。 */
  endSec?: number;
  metronome?: boolean;
  beatsPerBar?: number;
  instrument?: Instrument;
}

export function createPlayback(overrides: Partial<PlaybackDependencies> = {}) {
  const deps = { ...dependencies, ...overrides };
  let click: Click | null = null;
  let playbackError: string | null = null;
  let run = 0;

  const recordFailure = (error: unknown) => {
    playbackError = error instanceof Error ? error.message : String(error);
    stop();
  };
  const fail = (error: unknown) => {
    recordFailure(error);
    throw error;
  };
  const stop = () => {
    run += 1;
    deps.transport.stop();
    deps.transport.cancel();
    deps.stopSamples();
  };
  const ensureClick = () => {
    if (!click) {
      click = deps.createClick();
      click.volume.value = -14;
    }
    return click;
  };

  return {
    async preloadInstrument(instrument: Instrument) {
      try {
        await deps.startAudio();
        await deps.loadInstrument(instrument);
        playbackError = null;
      } catch (error) {
        fail(error);
      }
    },
    async playNote(midi: number, instrument: Instrument = "piano") {
      try {
        await deps.startAudio();
        await deps.loadInstrument(instrument);
        await deps.playSample(instrument, midi, 100, 0.5);
        playbackError = null;
      } catch (error) {
        fail(error);
      }
    },
    setVolume(value: number) {
      const bounded = Math.min(1, Math.max(0, value));
      deps.setSampleVolume(bounded);
      if (click) click.volume.value = deps.gainToDb(bounded);
    },
    setTonePreset(preset: TonePreset) {
      deps.setSampleTonePreset(preset);
    },
    async playScore(
      score: MusicalScore,
      bpm: number,
      onNote: (midis: number[]) => void,
      onEnd: () => void,
      opts: PlayOpts = {},
    ) {
      const { rate = 1, volume = 0.9, startSec = 0, endSec, metronome = false, beatsPerBar = 4, instrument = "piano" } = opts;
      let thisRun = run;
      try {
        if (instrument === "drums") throw new Error("第一阶段架子鼓使用舞台上的真实采样试听；旋律播放与鼓事件模型将在后续阶段提供。");
        await deps.startAudio();
        if (thisRun !== run) return;
        stop();
        thisRun = run;
        deps.setSampleVolume(volume);
        await deps.loadInstrument(instrument);
        if (thisRun !== run) return;
        deps.transport.bpm.value = bpm;
        const secPerDiv = 60 / (bpm * rate) / score.divisions;
        const events: { at: number; dur: number; pitches: number[]; velocity: number }[] = [];
        for (const part of score.parts) {
          let time = 0;
          for (const measure of part.measures) {
            for (const element of measure.elements) {
              const duration = element.duration_divisions * secPerDiv;
              if (!element.is_rest && element.pitches.length) {
                const velocity = "velocity" in element && typeof element.velocity === "number" ? element.velocity : 100;
                for (const midi of element.pitches) deps.validateSample(instrument, midi, velocity);
                events.push({ at: time, dur: duration, pitches: element.pitches, velocity });
              }
              time += duration;
            }
          }
        }
        const total = events.reduce((maximum, event) => Math.max(maximum, event.at + event.dur), 0);
        const end = endSec != null && endSec > startSec ? Math.min(endSec, total) : total;
        for (const event of events) {
          if (event.at + event.dur <= startSec || event.at >= end) continue;
          const at = Math.max(0, event.at - startSec);
          const duration = Math.min(event.at + event.dur, end) - Math.max(event.at, startSec);
          deps.transport.scheduleOnce(() => {
            if (thisRun !== run) return;
            for (const midi of event.pitches) {
              void deps.playSample(instrument, midi, event.velocity, duration * 0.95).catch(recordFailure);
            }
          }, at);
        }
        const bounds = [...new Set([startSec, ...events.map((event) => event.at), ...events.map((event) => event.at + event.dur)])]
          .filter((bound) => bound >= startSec && bound <= end)
          .sort((a, b) => a - b);
        for (const bound of bounds) {
          const active = [...new Set(events.filter((event) => event.at <= bound + 1e-6 && event.at + event.dur > bound + 1e-6).flatMap((event) => event.pitches))];
          deps.transport.scheduleOnce(() => { if (thisRun === run) onNote(active); }, bound - startSec);
        }
        if (metronome) {
          const metro = ensureClick();
          const interval = 60 / (bpm * rate);
          const first = Math.ceil(startSec / interval) * interval;
          for (let time = first, index = Math.round(first / interval); time < end; time += interval, index += 1) {
            const accent = index % beatsPerBar === 0;
            deps.transport.scheduleOnce(() => {
              if (thisRun === run) metro.triggerAttackRelease(accent ? "C6" : "C5", "32n");
            }, time - startSec);
          }
        }
        deps.transport.scheduleOnce(() => { if (thisRun === run) onEnd(); }, Math.max(0, end - startSec) + 0.1);
        deps.transport.start();
        playbackError = null;
      } catch (error) {
        if (thisRun !== run) return;
        fail(error);
      }
    },
    stop,
    transportSeconds: () => deps.transport.seconds,
    getPlaybackError: () => playbackError,
  };
}

const playback = createPlayback();

/** 共享 Tone.Transport 单例：EnsembleTransport 复用同一时钟，不新建第二个 Transport。 */
export const sharedTransport = Tone.Transport;

export async function preloadInstrument(instrument: Instrument): Promise<void> {
  await playback.preloadInstrument(instrument);
}
export async function playNote(midi: number, instrument: Instrument = "piano") {
  await playback.playNote(midi, instrument);
}
export function setVolume(value: number) {
  playback.setVolume(value);
}
export function setTonePreset(preset: TonePreset) {
  playback.setTonePreset(preset);
}
export async function playScore(
  score: MusicalScore,
  bpm: number,
  onNote: (midis: number[]) => void,
  onEnd: () => void,
  opts: PlayOpts = {},
) {
  await playback.playScore(score, bpm, onNote, onEnd, opts);
}
export function stop() {
  playback.stop();
}
export function transportSeconds(): number {
  return playback.transportSeconds();
}
export function getPlaybackError(): string | null {
  return playback.getPlaybackError();
}
