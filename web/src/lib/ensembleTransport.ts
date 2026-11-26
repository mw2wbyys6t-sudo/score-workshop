// EnsembleTransport —— 多轨统一播放（docs/VIRTUAL_BAND_ARCHITECTURE.md §4.2）。
// 复用 player 的 Tone.Transport 单例（sharedTransport），不新建第二个 Transport。
// tick 权威：秒只在播放边界由 tempoMap 计算；每轨 Gain(volume)+Panner(pan) 路由到
// 现有 sampleBank 真实采样发声；mute/solo/volume/pan 实时生效；stop 以 generation
// 失效清理调度、voices 与 room tails。纯调度计算抽为可测函数。
import * as Tone from "tone";
import { MUSIC_IR_PPQ, type MusicProject, type MusicTrack, type TempoEvent, type TrackKind, type TrackMixer } from "./musicIr";
import type { DrumPiece, DrumTechnique } from "./drumKit";
import { getDrumToneRoute, type TonePreset, type ToneRoute } from "./tonePresets";
import { getSampleAudioContext } from "./audioContext";
import { createSampleToneGraph, type SampleMaster } from "./sampleToneGraph";
import {
  getSampleMaster,
  loadInstrument,
  playDrumSample,
  playSample,
  stopSamples,
  validateSample,
} from "./sampleBank";
import type { PitchedInstrument } from "./instrument";
import { sharedTransport } from "./player";

export interface ScheduledEvent {
  trackId: string;
  eventId: string;
  kind: TrackKind;
  type: "note" | "drum";
  at: number;
  duration: number;
  velocity: number;
  midi?: number;
  piece?: DrumPiece;
  technique?: DrumTechnique;
}

export interface ActiveState {
  notes: number[];
  drums: { piece: DrumPiece; technique: DrumTechnique }[];
  byKind: Partial<Record<TrackKind, number[]>>;
}

/** tick → 秒：按 tempoMap 分段积分；空表回退 120bpm；首段之前的 tick 用首段 bpm。 */
export function tickToSeconds(tick: number, tempoMap: TempoEvent[], ppq: number = MUSIC_IR_PPQ): number {
  const target = Math.max(0, tick);
  const segments = [...tempoMap].sort((a, b) => a.tick - b.tick);
  const usable = segments.length > 0 ? segments : [{ tick: 0, bpm: 120 }];
  let seconds = 0;
  let prevTick = 0;
  let bpm = usable[0].bpm;
  for (const segment of usable) {
    const start = Math.max(0, segment.tick);
    if (start >= target) break;
    if (start > prevTick) {
      seconds += ((start - prevTick) / ppq) * (60 / bpm);
      prevTick = start;
    }
    bpm = segment.bpm;
  }
  seconds += ((target - prevTick) / ppq) * (60 / bpm);
  return seconds;
}

/** solo 规则：任一轨 solo 时仅 solo 且未 mute 的轨可闻；否则所有未 mute 轨可闻。 */
export function activeTracks(tracks: MusicTrack[]): MusicTrack[] {
  const anySolo = tracks.some((track) => track.mixer.solo);
  return tracks.filter((track) => !track.mixer.mute && (!anySolo || track.mixer.solo));
}

/** 所有可闻轨的 note/drum 事件 → 秒调度表（跳过 rest），按时间/轨道/事件稳定排序。 */
export function eventsToSchedule(project: MusicProject): ScheduledEvent[] {
  const audible = new Set(activeTracks(project.tracks).map((track) => track.id));
  const schedule: ScheduledEvent[] = [];
  for (const track of project.tracks) {
    if (!audible.has(track.id)) continue;
    for (const event of track.events) {
      if (event.type === "rest") continue;
      const at = tickToSeconds(event.tick, project.tempoMap, project.ppq);
      const end = tickToSeconds(event.tick + event.durationTicks, project.tempoMap, project.ppq);
      schedule.push({
        trackId: track.id,
        eventId: event.id,
        kind: track.kind,
        type: event.type,
        at,
        duration: end - at,
        velocity: event.velocity,
        ...(event.type === "note" ? { midi: event.midi } : { piece: event.piece, technique: event.technique }),
      });
    }
  }
  schedule.sort((a, b) => a.at - b.at || a.trackId.localeCompare(b.trackId) || a.eventId.localeCompare(b.eventId));
  return schedule;
}

const EPS = 1e-6;

/** 事件起止边界上的可闻高亮状态（与发声同一事件 ID 来源，不允许独立循环动画）。 */
export function highlightBounds(schedule: ScheduledEvent[]): { at: number; active: ActiveState }[] {
  const bounds = [...new Set(schedule.flatMap((event) => [event.at, event.at + event.duration]))].sort((a, b) => a - b);
  return bounds.map((at) => {
    const active = schedule.filter((event) => event.at <= at + EPS && event.at + event.duration > at + EPS);
    const notes = [...new Set(active.filter((event) => event.type === "note").map((event) => event.midi!))];
    const drumMap = new Map<string, { piece: DrumPiece; technique: DrumTechnique }>();
    const byKind: Partial<Record<TrackKind, number[]>> = {};
    for (const event of active) {
      if (event.type === "drum") {
        drumMap.set(`${event.piece}/${event.technique}`, { piece: event.piece!, technique: event.technique! });
      } else {
        const list = byKind[event.kind] ?? (byKind[event.kind] = []);
        if (!list.includes(event.midi!)) list.push(event.midi!);
      }
    }
    return { at, active: { notes, drums: [...drumMap.values()], byKind } };
  });
}

export interface TrackChain {
  input(route: ToneRoute): unknown;
  setVolume(value: number): void;
  setPan(value: number): void;
  setPreset(preset: TonePreset): void;
  setAudible(audible: boolean): void;
  resetRoom(): void;
  dispose(): void;
}

interface TransportLike {
  scheduleOnce(callback: () => void, seconds: number): unknown;
  bpm: { value: number };
  start(): unknown;
  stop(): unknown;
  cancel(): unknown;
  seconds: number;
}

export interface EnsembleTransportDependencies {
  startAudio(): Promise<void>;
  loadInstrument(kind: TrackKind): Promise<void>;
  validateSample(kind: TrackKind, midi: number, velocity: number): void;
  playSample(kind: TrackKind, midi: number, velocity: number, duration: number, time?: number, output?: unknown): Promise<void>;
  playDrumSample(piece: string, technique: string, velocity: number, duration: number, time?: number, output?: unknown): Promise<void>;
  stopSamples(): void;
  getMaster(): unknown;
  createTrackChain(master: unknown, kind: TrackKind): TrackChain;
  transport: TransportLike;
}

const DRUM_ROUTES: readonly ToneRoute[] = ["kick", "snare", "tom", "hi-hat", "ride", "crash"];

export function routesForKind(kind: TrackKind): readonly ToneRoute[] {
  return kind === "drums" ? DRUM_ROUTES : [kind as ToneRoute];
}

function routeForKind(kind: TrackKind): ToneRoute {
  return kind === "drums" ? "kick" : (kind as ToneRoute);
}

/** 每轨链路：voice → 轨音色图 → Gain(volume) → Panner(pan) → 银行共享安全 master。 */
export function createDefaultTrackChain(master: SampleMaster, kind: TrackKind): TrackChain {
  const context = getSampleAudioContext();
  let volume = 0.9;
  let audible = true;
  const bus = new Tone.Gain({ context, gain: volume });
  const panner = new Tone.Panner({ context, pan: 0 });
  bus.connect(panner);
  panner.connect(master);
  const graph = createSampleToneGraph(bus, routesForKind(kind));
  const applyGain = () => bus.gain.rampTo(audible ? volume : 0, 0.02, context.currentTime);
  return {
    input: (route) => graph.input(route),
    setVolume(value) {
      volume = Math.min(1, Math.max(0, value));
      applyGain();
    },
    setPan(value) {
      panner.pan.rampTo(Math.min(1, Math.max(-1, value)), 0.02, context.currentTime);
    },
    setPreset(preset) {
      graph.setPreset(preset);
    },
    setAudible(value) {
      audible = value;
      applyGain();
    },
    resetRoom() {
      graph.resetRoom();
    },
    dispose() {
      graph.dispose();
      bus.disconnect();
      bus.dispose();
      panner.disconnect();
      panner.dispose();
    },
  };
}

export function defaultEnsembleDependencies(): EnsembleTransportDependencies {
  return {
    startAudio: () => Tone.start(),
    loadInstrument,
    validateSample,
    playSample: (kind, midi, velocity, duration, time, output) =>
      playSample(kind as PitchedInstrument, midi, velocity, duration, time, output as Tone.ToneAudioNode | undefined),
    playDrumSample: (piece, technique, velocity, duration, time, output) =>
      playDrumSample(piece, technique, velocity, duration, time, output as Tone.ToneAudioNode | undefined),
    stopSamples,
    getMaster: () => getSampleMaster(),
    createTrackChain: (master, kind) => createDefaultTrackChain(master as SampleMaster, kind),
    transport: sharedTransport,
  };
}

export interface EnsemblePlayOptions {
  onActive?: (active: ActiveState) => void;
  onEnd?: () => void;
  startTick?: number;
}

export function createEnsembleTransport(overrides: Partial<EnsembleTransportDependencies> = {}) {
  const deps = { ...defaultEnsembleDependencies(), ...overrides };
  let run = 0;
  let current: MusicProject | null = null;
  let playing = false;
  let playbackError: string | null = null;
  const chains = new Map<string, TrackChain>();

  const stop = () => {
    run += 1;
    playing = false;
    deps.transport.stop();
    deps.transport.cancel();
    deps.stopSamples();
    for (const chain of chains.values()) {
      chain.resetRoom();
      chain.dispose();
    }
    chains.clear();
  };
  const recordFailure = (error: unknown) => {
    playbackError = error instanceof Error ? error.message : String(error);
    stop();
  };
  const syncChain = (track: MusicTrack, audibleIds: Set<string>) => {
    let chain = chains.get(track.id);
    if (!chain) {
      chain = deps.createTrackChain(deps.getMaster(), track.kind);
      chains.set(track.id, chain);
    }
    chain.setVolume(track.mixer.volume);
    chain.setPan(track.mixer.pan);
    chain.setPreset(track.tonePreset);
    chain.setAudible(audibleIds.has(track.id));
  };

  return {
    async play(project: MusicProject, opts: EnsemblePlayOptions = {}) {
      let thisRun = run;
      try {
        await deps.startAudio();
        if (thisRun !== run) return;
        stop();
        thisRun = run;
        current = project;
        const active = activeTracks(project.tracks);
        for (const kind of [...new Set(active.map((track) => track.kind))]) {
          await deps.loadInstrument(kind);
          if (thisRun !== run) return;
        }
        const schedule = eventsToSchedule(project);
        for (const event of schedule) {
          if (event.type === "note") deps.validateSample(event.kind, event.midi!, event.velocity);
        }
        const audibleIds = new Set(active.map((track) => track.id));
        for (const track of project.tracks) syncChain(track, audibleIds);
        deps.transport.bpm.value = project.tempoMap[0]?.bpm ?? 120;
        const startSec = opts.startTick ? tickToSeconds(opts.startTick, project.tempoMap, project.ppq) : 0;
        for (const event of schedule) {
          if (event.at + event.duration <= startSec) continue;
          const at = Math.max(0, event.at - startSec);
          const duration = (event.at < startSec ? event.at + event.duration - startSec : event.duration) * 0.95;
          deps.transport.scheduleOnce(() => {
            if (thisRun !== run || !current) return;
            // 触发时按最新 mixer 状态判定可闻：mute/solo 实时生效。
            if (!activeTracks(current.tracks).some((track) => track.id === event.trackId)) return;
            const chain = chains.get(event.trackId);
            if (!chain) return;
            if (event.type === "note") {
              void deps.playSample(event.kind, event.midi!, event.velocity, duration, undefined, chain.input(routeForKind(event.kind))).catch(recordFailure);
            } else {
              void deps.playDrumSample(event.piece!, event.technique!, event.velocity, duration, undefined, chain.input(getDrumToneRoute(event.piece!, event.technique!))).catch(recordFailure);
            }
          }, at);
        }
        if (opts.onActive) {
          for (const bound of highlightBounds(schedule)) {
            if (bound.at < startSec) continue;
            deps.transport.scheduleOnce(() => {
              if (thisRun === run) opts.onActive!(bound.active);
            }, bound.at - startSec);
          }
        }
        const total = schedule.reduce((maximum, event) => Math.max(maximum, event.at + event.duration), 0);
        deps.transport.scheduleOnce(() => {
          if (thisRun === run) {
            playing = false;
            opts.onEnd?.();
          }
        }, Math.max(0, total - startSec) + 0.1);
        deps.transport.start();
        playing = true;
        playbackError = null;
      } catch (error) {
        if (thisRun !== run) return;
        recordFailure(error);
        throw error;
      }
    },
    /** 实时应用项目状态（mixer/preset）；调度事件集不变，可闻性在触发时判定。 */
    applyProject(project: MusicProject) {
      current = project;
      if (!playing) return;
      const audibleIds = new Set(activeTracks(project.tracks).map((track) => track.id));
      for (const track of project.tracks) syncChain(track, audibleIds);
    },
    stop,
    isPlaying: () => playing,
    getError: () => playbackError,
    transportSeconds: () => deps.transport.seconds,
  };
}

export type EnsembleTransport = ReturnType<typeof createEnsembleTransport>;

/** 应用级单例：与单乐器播放器共享同一 Tone.Transport。 */
export const ensembleTransport = createEnsembleTransport();

export type { TrackMixer };