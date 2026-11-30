// EnsembleTransport —— 多轨统一播放（docs/VIRTUAL_BAND_ARCHITECTURE.md §4.2）。
// 复用 player 的 Tone.Transport 单例（sharedTransport），不新建第二个 Transport。
// tick 权威：秒只在播放边界由 tempoMap 计算；每轨 Gain(volume)+Panner(pan) 路由到
// 现有 sampleBank 真实采样发声；mute/solo/volume/pan 实时生效；stop 以 generation
// 失效清理调度、voices 与 room tails。纯调度计算抽为可测函数。
import * as Tone from "tone";
import { MUSIC_IR_PPQ, type MusicProject, type MusicTrack, type TempoEvent, type TrackKind, type TrackMixer } from "./musicIr";
import { drumGmMidi, type DrumPiece, type DrumTechnique } from "./drumKit";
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
  tick: number;
  durationTicks: number;
  articulation?: string;
  at: number;
  duration: number;
  velocity: number;
  midi?: number;
  piece?: DrumPiece;
  technique?: DrumTechnique;
}

export type TransportStatus = "idle" | "playing" | "paused" | "stopped" | "ended";

export interface LoopRange {
  startTick: number;
  endTick: number;
}

export interface TransportState {
  status: TransportStatus;
  tick: number;
  rate: number;
  loop: LoopRange | null;
  metronome: boolean;
  error: string | null;
}

export type TransportSnapshot =
  | { type: "state"; state: TransportState }
  | { type: "eventstart" | "eventend"; event: ScheduledEvent };

export interface ActiveState {
  notes: number[];
  drums: { piece: DrumPiece; technique: DrumTechnique }[];
  byKind: Partial<Record<TrackKind, number[]>>;
  drumOnsets: string[];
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

/** tickToSeconds 的逆函数：按 tempoMap 分段积分，空表回退 120bpm。 */
export function secondsToTick(seconds: number, tempoMap: TempoEvent[], ppq: number = MUSIC_IR_PPQ): number {
  const target = Math.max(0, seconds);
  const segments = [...tempoMap].sort((a, b) => a.tick - b.tick);
  const usable = segments.length > 0 ? segments : [{ tick: 0, bpm: 120 }];
  let elapsed = 0;
  let prevTick = 0;
  let bpm = usable[0].bpm;
  for (const segment of usable) {
    const start = Math.max(0, segment.tick);
    if (start > prevTick) {
      const segmentEnd = elapsed + ((start - prevTick) / ppq) * (60 / bpm);
      if (target < segmentEnd) break;
      elapsed = segmentEnd;
      prevTick = start;
    }
    bpm = segment.bpm;
  }
  return prevTick + ((target - elapsed) * ppq * bpm) / 60;
}

/** solo 规则：任一轨 solo 时仅 solo 且未 mute 的轨可闻；否则所有未 mute 轨可闻。 */
export function activeTracks(tracks: MusicTrack[]): MusicTrack[] {
  const anySolo = tracks.some((track) => track.mixer.solo);
  return tracks.filter((track) => !track.mixer.mute && (!anySolo || track.mixer.solo));
}

/** 所有轨道的 note/drum 事件 → 秒调度表（跳过 rest）；可闻性只在播放回调判定。 */
export function eventsToSchedule(project: MusicProject): ScheduledEvent[] {
  const schedule: ScheduledEvent[] = [];
  for (const track of project.tracks) {
    for (const event of track.events) {
      if (event.type === "rest") continue;
      const at = tickToSeconds(event.tick, project.tempoMap, project.ppq);
      const end = tickToSeconds(event.tick + event.durationTicks, project.tempoMap, project.ppq);
      schedule.push({
        trackId: track.id,
        eventId: event.id,
        kind: track.kind,
        type: event.type,
        tick: event.tick,
        durationTicks: event.durationTicks,
        ...(event.type === "note" && event.articulation !== undefined ? { articulation: event.articulation } : {}),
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

export interface ScheduledWindowEvent {
  event: ScheduledEvent;
  /** false when the event began before this schedule window and is only continuing. */
  onset: boolean;
  /** Transport-relative seconds. */
  at: number;
  /** Remaining sample duration in wall-clock seconds. */
  duration: number;
  /** Transport-relative event end in wall-clock seconds. */
  endsAt: number;
}

/** 从播放窗口重建事件调度；跨越起点的持续音只保留结束边界，不制造新 onset。 */
export function eventsFromPosition(schedule: ScheduledEvent[], startSec: number, rate: number): ScheduledWindowEvent[] {
  return schedule
    .filter((event) => event.at + event.duration > startSec + EPS)
    .map((event) => {
      const onset = event.at >= startSec - EPS;
      const remaining = event.at < startSec ? event.at + event.duration - startSec : event.duration;
      return {
        event,
        onset,
        at: onset ? Math.max(0, event.at - startSec) / rate : 0,
        duration: remaining * 0.95 / rate,
        endsAt: (event.at + event.duration - startSec) / rate,
      };
    });
}

function activeAt(schedule: ScheduledEvent[], at: number): ActiveState {
  const active = schedule.filter((event) => event.at <= at + EPS && event.at + event.duration > at + EPS);
  const notes = [...new Set(active.filter((event) => event.type === "note").map((event) => event.midi!))];
  const drumMap = new Map<string, { piece: DrumPiece; technique: DrumTechnique }>();
  const byKind: Partial<Record<TrackKind, number[]>> = {};
  const drumOnsets: string[] = [];
  for (const event of active) {
    if (event.type === "drum") {
      drumMap.set(`${event.piece}/${event.technique}`, { piece: event.piece!, technique: event.technique! });
      if (Math.abs(event.at - at) <= EPS) drumOnsets.push(event.eventId);
      const midi = drumGmMidi(event.piece!, event.technique!);
      if (midi !== null) {
        const list = byKind.drums ?? (byKind.drums = []);
        if (!list.includes(midi)) list.push(midi);
      }
    } else {
      const list = byKind[event.kind] ?? (byKind[event.kind] = []);
      if (!list.includes(event.midi!)) list.push(event.midi!);
    }
  }
  return { notes, drums: [...drumMap.values()], byKind, drumOnsets };
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonicalize(item)]));
  }
  return value;
}

const stableEntries = (values: unknown[]) => values.map((value) => JSON.stringify(canonicalize(value))).sort();

/** 实时 mixer/preset 更新所依赖的结构身份；轨道顺序与事件顺序不属于播放权威。 */
function structureKey(project: MusicProject): string {
  return JSON.stringify({
    ppq: project.ppq,
    tempoMap: project.tempoMap.map((entry) => JSON.stringify(canonicalize(entry))),
    tracks: stableEntries(project.tracks.map((track) => ({
      id: track.id,
      kind: track.kind,
      events: stableEntries(track.events),
    }))),
  });
}

/** 事件起止边界上的可闻高亮状态（与发声同一事件 ID 来源，不允许独立循环动画）。 */
export function highlightBounds(schedule: ScheduledEvent[]): { at: number; active: ActiveState }[] {
  const bounds = [...new Set(schedule.flatMap((event) => [event.at, event.at + event.duration]))].sort((a, b) => a - b);
  return bounds.map((at) => ({ at, active: activeAt(schedule, at) }));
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

export interface TransportLike {
  scheduleOnce(callback: () => void, seconds: number): unknown;
  bpm: { value: number };
  start(): unknown;
  pause(): unknown;
  resume?(): unknown;
  stop(): unknown;
  cancel(): unknown;
  seconds: number;
}

export interface MetronomeClick {
  volume: { value: number };
  triggerAttackRelease(note: string, duration: string, time?: number): unknown;
  dispose(): void;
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
  createClick(): MetronomeClick;
  transport: TransportLike;
}

const DRUM_ROUTES: readonly ToneRoute[] = ["kick", "snare", "tom", "hi-hat", "ride", "crash"];

export function routesForKind(kind: TrackKind): readonly ToneRoute[] {
  return kind === "drums" ? DRUM_ROUTES : [kind as ToneRoute];
}

function routeForKind(kind: TrackKind): ToneRoute {
  return kind === "drums" ? "kick" : (kind as ToneRoute);
}

function resumeTransport(transport: TransportLike): void {
  if (typeof transport.resume === "function") transport.resume();
  else transport.start();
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
    createClick: () => new Tone.Synth({ oscillator: { type: "square" }, envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 } }).toDestination(),
    // Tone 15 的 Transport 用 start() 恢复 paused clock；保留单例身份并在 resume 处兼容。
    transport: sharedTransport,
  };
}

export interface EnsemblePlayOptions {
  onActive?: (active: ActiveState) => void;
  onEnd?: () => void;
  onLoop?: () => void;
  startTick?: number;
  rate?: number;
  loop?: LoopRange | null;
  metronome?: boolean;
  beatsPerBar?: number;
}

export function createEnsembleTransport(overrides: Partial<EnsembleTransportDependencies> = {}) {
  const deps = { ...defaultEnsembleDependencies(), ...overrides };
  let run = 0;
  let current: MusicProject | null = null;
  let currentStructure: string | null = null;
  let pendingPlay: { run: number; project: MusicProject; options: EnsemblePlayOptions } | null = null;
  let status: TransportStatus = "idle";
  let positionTick = 0;
  let anchorSeconds = 0;
  let rate = 1;
  let loop: LoopRange | null = null;
  let metronome = false;
  let beatsPerBar = 4;
  let click: MetronomeClick | null = null;
  let playbackError: string | null = null;
  let pendingResumeOnsets = false;
  let options: EnsemblePlayOptions = {};
  const chains = new Map<string, TrackChain>();
  const listeners = new Set<(snapshot: TransportSnapshot) => void>();

  const assertRate = (value: number) => {
    if (!Number.isFinite(value) || value <= 0) throw new RangeError("播放速度必须是大于 0 的有限数");
  };
  const assertTick = (value: number) => {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError("tick 必须是非负安全整数");
  };
  const assertLoop = (value: LoopRange | null) => {
    if (value === null) return;
    assertTick(value.startTick);
    assertTick(value.endTick);
    if (value.endTick <= value.startTick) throw new RangeError("循环终点必须大于循环起点");
  };
  const normalizeTick = (tick: number, range: LoopRange | null) => range && tick >= range.endTick ? range.startTick : tick;
  const naturalDurationTick = (project: MusicProject) => project.tracks.reduce(
    (maximum, track) => track.events.reduce((trackMaximum, event) => Math.max(trackMaximum, event.tick + event.durationTicks), maximum),
    0,
  );
  const currentTick = () => secondsToTick(
    deps.transport.seconds * rate + anchorSeconds,
    current?.tempoMap ?? [],
    current?.ppq ?? MUSIC_IR_PPQ,
  );
  const getState = (): TransportState => ({
    status,
    tick: Math.round(status === "playing" ? currentTick() : positionTick),
    rate,
    loop: loop ? { ...loop } : null,
    metronome,
    error: playbackError,
  });
  const emit = (snapshot: TransportSnapshot) => {
    for (const listener of listeners) listener(snapshot);
  };
  const emitState = () => emit({ type: "state", state: getState() });
  const clearResources = () => {
    run += 1;
    click?.dispose();
    click = null;
    deps.transport.stop();
    deps.transport.cancel();
    deps.stopSamples();
    for (const chain of chains.values()) {
      chain.resetRoom();
      chain.dispose();
    }
    chains.clear();
  };
  const stop = () => {
    pendingPlay = null;
    clearResources();
    current = null;
    currentStructure = null;
    options = {};
    status = "stopped";
    positionTick = 0;
    anchorSeconds = 0;
    pendingResumeOnsets = false;
    deps.transport.seconds = 0;
    emitState();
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
  const isAudible = (trackId: string) => current !== null && activeTracks(current.tracks).some((track) => track.id === trackId);
  const publishActiveAt = (schedule: ScheduledEvent[], at: number, thisRun: number, includeOnsets = true) => {
    if (thisRun !== run || (status !== "playing" && status !== "paused") || !options.onActive || !current) return false;
    const audibleIds = new Set(activeTracks(current.tracks).map((track) => track.id));
    const audible = schedule.filter((event) => audibleIds.has(event.trackId));
    const active = activeAt(audible, at);
    const hasOnsets = active.drumOnsets.length > 0;
    if (!includeOnsets || status !== "playing") active.drumOnsets = [];
    options.onActive(active);
    return hasOnsets;
  };

  const rebuildSchedule = (thisRun: number) => {
    const project = current;
    if (!project) return;
    const schedule = eventsToSchedule(project);
    const startSec = anchorSeconds;
    const valid = () => thisRun === run && status === "playing" && current !== null;
    deps.transport.bpm.value = project.tempoMap[0]?.bpm ?? 120;
    click?.dispose();
    const currentClick = deps.createClick();
    currentClick.volume.value = -14;
    click = currentClick;

    // 循环边界先于同刻的事件起止登记，触发后旧 generation 全部失效。
    if (loop) {
      const endSec = tickToSeconds(loop.endTick, project.tempoMap, project.ppq);
      deps.transport.scheduleOnce(() => {
        if (!valid() || !loop) return;
        const restartTick = loop.startTick;
        options.onLoop?.();
        seekTo(restartTick, "playing", thisRun);
      }, Math.max(0, endSec - startSec) / rate);
    }

    if (metronome) {
      const endTick = loop ? loop.endTick : naturalDurationTick(project);
      const firstClickTick = Math.ceil(positionTick / project.ppq) * project.ppq;
      for (let clickTick = firstClickTick; clickTick < endTick; clickTick += project.ppq) {
        const clickSec = tickToSeconds(clickTick, project.tempoMap, project.ppq);
        const accent = Math.round(clickTick / project.ppq) % beatsPerBar === 0;
        deps.transport.scheduleOnce((time?: number) => {
          if (!valid() || !metronome || click !== currentClick) return;
          currentClick.triggerAttackRelease(accent ? "C6" : "C5", "32n", time);
        }, Math.max(0, clickSec - startSec) / rate);
      }
    }

    for (const { event, onset, at, duration, endsAt } of eventsFromPosition(schedule, startSec, rate)) {
      if (onset) {
        deps.transport.scheduleOnce(() => {
          if (!valid() || !isAudible(event.trackId)) return;
          emit({ type: "eventstart", event });
          // eventstart 同步监听器可 seek、stop 或实时静音；采样前重新确认本次播放仍有效。
          if (!valid() || !isAudible(event.trackId)) return;
          const chain = chains.get(event.trackId);
          if (!chain) return;
          if (event.type === "note") {
            void deps.playSample(event.kind, event.midi!, event.velocity, duration, undefined, chain.input(routeForKind(event.kind)))
              .catch((error) => { if (thisRun === run) recordFailure(error); });
          } else {
            void deps.playDrumSample(event.piece!, event.technique!, event.velocity, duration, undefined, chain.input(getDrumToneRoute(event.piece!, event.technique!)))
              .catch((error) => { if (thisRun === run) recordFailure(error); });
          }
        }, at);
      }
      deps.transport.scheduleOnce(() => {
        if (valid()) emit({ type: "eventend", event });
      }, endsAt);
    }

    if (options.onActive) {
      for (const bound of highlightBounds(schedule)) {
        if (bound.at <= startSec + EPS) continue;
        deps.transport.scheduleOnce(() => {
          if (!valid() || !options.onActive || !current) return;
          publishActiveAt(schedule, bound.at, thisRun);
        }, (bound.at - startSec) / rate);
      }
    }

    // 有循环时由循环边界负责延续；自然结尾包含所有轨道的 rest。
    if (!loop) {
      const totalTick = naturalDurationTick(project);
      const totalSec = tickToSeconds(totalTick, project.tempoMap, project.ppq);
      deps.transport.scheduleOnce(() => {
        if (!valid()) return;
        positionTick = totalTick;
        status = "ended";
        run += 1;
        deps.transport.stop();
        deps.transport.cancel();
        deps.stopSamples();
        emitState();
        options.onEnd?.();
      }, Math.max(0, totalSec - startSec) / rate + 0.1 / rate);
    }
  };

  const seekTo = (tick: number, nextStatus?: TransportStatus, expectedRun?: number, includeOnsets = true) => {
    if (expectedRun !== undefined && (expectedRun !== run || status !== "playing" || current === null)) return;
    if (pendingPlay) {
      positionTick = normalizeTick(tick, loop);
      anchorSeconds = tickToSeconds(positionTick, pendingPlay.project.tempoMap, pendingPlay.project.ppq);
      emitState();
      return;
    }
    if (!current) {
      positionTick = tick;
      emitState();
      return;
    }
    const preservedStatus = status === "playing" || status === "paused" ? status : "paused";
    run += 1;
    const thisRun = run;
    deps.transport.stop();
    deps.transport.cancel();
    deps.stopSamples();
    positionTick = tick;
    anchorSeconds = tickToSeconds(tick, current.tempoMap, current.ppq);
    deps.transport.seconds = 0;
    status = nextStatus ?? preservedStatus;
    rebuildSchedule(thisRun);
    deps.transport.start();
    if (status !== "playing") deps.transport.pause();
    emitState();
    const hasOnsets = current ? publishActiveAt(eventsToSchedule(current), anchorSeconds, thisRun, includeOnsets) : false;
    pendingResumeOnsets = status === "paused" && hasOnsets;
  };

  return {
    async play(project: MusicProject, opts: EnsemblePlayOptions = {}) {
      let nextRate: number;
      let nextLoop: LoopRange | null;
      let nextMetronome: boolean;
      let nextBeatsPerBar: number;
      let nextStartTick: number;
      let nextProject: MusicProject;
      try {
        nextRate = opts.rate ?? 1;
        nextLoop = opts.loop ?? null;
        nextMetronome = opts.metronome ?? false;
        nextBeatsPerBar = opts.beatsPerBar ?? 4;
        nextStartTick = opts.startTick ?? 0;
        assertRate(nextRate);
        assertLoop(nextLoop);
        assertTick(nextStartTick);
        nextProject = structuredClone(project);
      } catch (error) {
        playbackError = error instanceof Error ? error.message : String(error);
        emitState();
        throw error;
      }
      const startTick = normalizeTick(nextStartTick, nextLoop);

      // 新 play 从调用时起接管 generation，并立即停止旧播放/旧加载。
      clearResources();
      const thisRun = run;
      current = null;
      currentStructure = null;
      options = {};
      status = "stopped";
      rate = nextRate;
      loop = nextLoop ? { ...nextLoop } : null;
      metronome = nextMetronome;
      beatsPerBar = nextBeatsPerBar;
      playbackError = null;
      pendingResumeOnsets = false;
      positionTick = startTick;
      anchorSeconds = tickToSeconds(startTick, nextProject.tempoMap, nextProject.ppq);
      deps.transport.seconds = 0;
      const intent: { run: number; project: MusicProject; options: EnsemblePlayOptions } = {
        run: thisRun,
        project: nextProject,
        options: { onActive: opts.onActive, onEnd: opts.onEnd, onLoop: opts.onLoop, metronome: nextMetronome, beatsPerBar: nextBeatsPerBar },
      };
      pendingPlay = intent;
      emitState();

      try {
        await deps.startAudio();
        if (pendingPlay !== intent || intent.run !== run) return;
        current = intent.project;
        currentStructure = structureKey(current);
        options = intent.options;
        for (const kind of [...new Set(current.tracks.map((track) => track.kind))]) {
          await deps.loadInstrument(kind);
          if (pendingPlay !== intent || intent.run !== run) return;
        }
        const schedule = eventsToSchedule(current);
        for (const event of schedule) {
          if (event.type === "note") deps.validateSample(event.kind, event.midi!, event.velocity);
        }
        const audibleIds = new Set(activeTracks(current.tracks).map((track) => track.id));
        for (const track of current.tracks) syncChain(track, audibleIds);
        rebuildSchedule(thisRun);
        deps.transport.start();
        status = "playing";
        pendingPlay = null;
        emitState();
        publishActiveAt(schedule, anchorSeconds, thisRun);
      } catch (error) {
        if (pendingPlay !== intent || intent.run !== run) return;
        recordFailure(error);
        throw error;
      }
    },
    /** 实时应用 mixer/tonePreset/name；结构、事件或时间映射改变时保留旧权威项目。 */
    applyProject(project: MusicProject) {
      const authoritative = current ?? pendingPlay?.project;
      if (!authoritative) return;
      const nextStructure = structureKey(project);
      if (authoritative && nextStructure !== (currentStructure ?? structureKey(authoritative))) {
        throw new Error("applyProject 不支持轨道结构、kind、事件集、tempoMap 或 ppq 改变；请停止后重新播放");
      }
      const nextProject = structuredClone(project);
      current = nextProject;
      currentStructure = nextStructure;
      if (pendingPlay) pendingPlay.project = nextProject;
      if (chains.size === 0) return;
      const audibleIds = new Set(activeTracks(nextProject.tracks).map((track) => track.id));
      for (const track of nextProject.tracks) syncChain(track, audibleIds);
      const at = anchorSeconds + (status === "playing" ? deps.transport.seconds * rate : 0);
      publishActiveAt(eventsToSchedule(nextProject), at, run, false);
    },
    pause() {
      if (status !== "playing") return;
      positionTick = currentTick();
      deps.transport.pause();
      status = "paused";
      emitState();
    },
    resume() {
      if (status !== "paused") return;
      status = "playing";
      resumeTransport(deps.transport);
      emitState();
      if (pendingResumeOnsets && current) {
        publishActiveAt(eventsToSchedule(current), anchorSeconds + deps.transport.seconds * rate, run);
      }
      pendingResumeOnsets = false;
    },
    seek(tick: number) {
      assertTick(tick);
      if (loop && tick >= loop.endTick) seekTo(loop.startTick);
      else seekTo(tick);
    },
    setLoop(range: LoopRange | null) {
      assertLoop(range);
      loop = range ? { ...range } : null;
      if (pendingPlay) {
        positionTick = normalizeTick(positionTick, loop);
        anchorSeconds = tickToSeconds(positionTick, pendingPlay.project.tempoMap, pendingPlay.project.ppq);
        emitState();
        return;
      }
      if (!current || status === "ended") {
        emitState();
        return;
      }
      const tick = getState().tick;
      seekTo(normalizeTick(tick, loop), status === "playing" ? "playing" : "paused");
    },
    setMetronome(enabled: boolean) {
      if (typeof enabled !== "boolean") throw new TypeError("metronome 必须是布尔值");
      metronome = enabled;
      if (pendingPlay) {
        pendingPlay.options.metronome = enabled;
        emitState();
        return;
      }
      if (!current || status === "ended") {
        emitState();
        return;
      }
      seekTo(getState().tick);
    },
    setRate(value: number) {
      assertRate(value);
      const tick = getState().tick;
      const includeOnsets = Math.abs(deps.transport.seconds) > 1e-6;
      rate = value;
      if (pendingPlay || !current || status === "ended") emitState();
      else seekTo(tick, undefined, undefined, includeOnsets);
    },
    subscribe(listener: (snapshot: TransportSnapshot) => void) {
      listeners.add(listener);
      listener({ type: "state", state: getState() });
      return () => { listeners.delete(listener); };
    },
    getState,
    stop,
    isPlaying: () => status === "playing",
    getError: () => playbackError,
    transportSeconds: () => deps.transport.seconds,
  };
}

export type EnsembleTransport = ReturnType<typeof createEnsembleTransport>;

/** 应用级单例：与单乐器播放器共享同一 Tone.Transport。 */
export const ensembleTransport = createEnsembleTransport();

export type { TrackMixer };