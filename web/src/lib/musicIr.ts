// Music IR v1 —— 版本化统一音乐项目（docs/VIRTUAL_BAND_ARCHITECTURE.md §3）。
// tick 是权威音乐时间，PPQ 固定 480；秒只由 EnsembleTransport 在播放边界计算。
// MusicalScore 保留为视图；双向 adapter 必须显式报告信息损失，不得静默丢弃。
import type { BeatInfo, Measure, MusicalScore, ScoreElement, TimeSig } from "../types";
import type { DrumPiece, DrumTechnique } from "./drumKit";
import { INSTRUMENTS, type Instrument } from "./instrument";
import { TONE_PRESETS, type TonePreset } from "./tonePresets";

export const MUSIC_IR_PPQ = 480 as const;

export interface TempoEvent {
  tick: number;
  bpm: number;
}

export interface Marker {
  id: string;
  tick: number;
  label: string;
}

export type TrackKind = Instrument;

export interface TrackMixer {
  volume: number;
  pan: number;
  mute: boolean;
  solo: boolean;
}

export interface TrackSource {
  kind: "audio" | "score" | "generated";
  ref: string;
}

export interface NoteMusicEvent {
  id: string;
  type: "note";
  trackId: string;
  tick: number;
  durationTicks: number;
  midi: number;
  velocity: number;
  articulation?: string;
}

export interface DrumMusicEvent {
  id: string;
  type: "drum";
  trackId: string;
  tick: number;
  durationTicks: number;
  piece: DrumPiece;
  technique: DrumTechnique;
  velocity: number;
}

export interface RestMusicEvent {
  id: string;
  type: "rest";
  trackId: string;
  tick: number;
  durationTicks: number;
}

export type MusicEvent = NoteMusicEvent | DrumMusicEvent | RestMusicEvent;

export interface MusicTrack {
  id: string;
  name: string;
  kind: TrackKind;
  events: MusicEvent[];
  mixer: TrackMixer;
  tonePreset: TonePreset;
  source?: TrackSource;
}

export interface MusicProject {
  schemaVersion: 1;
  id: string;
  title: string;
  ppq: 480;
  tracks: MusicTrack[];
  tempoMap: TempoEvent[];
  markers: Marker[];
  updatedAt: string;
  timeSig?: TimeSig;
  keyFifths?: number;
  meterSource?: string;
  viewDivisions?: number;
  durationSeconds?: number;
  peaks?: number[];
  beatGrid?: { beats: number[]; downbeats: number[] };
}

export interface AdaptationLoss {
  field: string;
  detail: string;
  trackId?: string;
  eventId?: string;
}

export function defaultMixer(): TrackMixer {
  return { volume: 0.9, pan: 0, mute: false, solo: false };
}

export interface ScoreToProjectOptions {
  id?: string;
  title?: string;
  /** 注入时间戳保证纯函数可测；缺省取当前时间。 */
  now?: string;
  source?: TrackSource;
  durationSeconds?: number;
  peaks?: number[];
}

function tieArticulation(element: ScoreElement): string | undefined {
  if (element.tie_start && element.tie_stop) return "tie-both";
  if (element.tie_start) return "tie-start";
  if (element.tie_stop) return "tie-stop";
  return undefined;
}

/** MusicalScore → MusicProject：每个 Part 一条轨道，和弦展开为同 tick 多事件。 */
export function musicalScoreToProject(
  score: MusicalScore,
  beat: BeatInfo | null,
  instrument: TrackKind,
  opts: ScoreToProjectOptions = {},
): { project: MusicProject; loss: AdaptationLoss[] } {
  const loss: AdaptationLoss[] = [];
  const divisions = score.divisions > 0 ? score.divisions : 12;

  const tracks: MusicTrack[] = score.parts.map((part) => {
    const events: MusicEvent[] = [];
    let accDiv = 0;
    for (const measure of part.measures) {
      measure.elements.forEach((element, ei) => {
        const tick = Math.round((accDiv * MUSIC_IR_PPQ) / divisions);
        if ((accDiv * MUSIC_IR_PPQ) % divisions !== 0) {
          loss.push({ field: "tick", trackId: part.id, detail: `小节 ${measure.number} 元素 ${ei} 起点 tick 非整数，已四舍五入。` });
        }
        const durationTicks = Math.round((element.duration_divisions * MUSIC_IR_PPQ) / divisions);
        if ((element.duration_divisions * MUSIC_IR_PPQ) % divisions !== 0) {
          loss.push({ field: "durationTicks", trackId: part.id, detail: `小节 ${measure.number} 元素 ${ei} 时值 tick 非整数，已四舍五入。` });
        }
        const baseId = `${part.id}-m${measure.number}-e${ei}`;
        if (element.tuplet) {
          loss.push({ field: "tuplet", trackId: part.id, eventId: baseId, detail: "连音比例无法在 IR 事件中表示，时值已按 tick 保留。" });
        }
        if (element.chord) {
          loss.push({ field: "chord", trackId: part.id, eventId: baseId, detail: "chord 标记不进入 IR；和弦以同 tick 多事件表达。" });
        }
        if (element.is_rest || element.pitches.length === 0 || instrument === "drums") {
          if (instrument === "drums" && !element.is_rest && element.pitches.length > 0) {
            loss.push({ field: "drum-pitch", trackId: part.id, eventId: baseId, detail: "鼓轨道无法映射音高，转为休止保留节奏。" });
          }
          events.push({ id: baseId, type: "rest", trackId: part.id, tick, durationTicks });
        } else {
          const velocity = "velocity" in element && typeof element.velocity === "number" ? element.velocity : 100;
          const articulation = tieArticulation(element);
          element.pitches.forEach((midi, pi) => {
            events.push({
              id: `${baseId}-n${pi}`,
              type: "note",
              trackId: part.id,
              tick,
              durationTicks,
              midi,
              velocity,
              ...(articulation ? { articulation } : {}),
            });
          });
        }
        accDiv += element.duration_divisions;
      });
    }
    return {
      id: part.id,
      name: part.name,
      kind: instrument,
      events,
      mixer: defaultMixer(),
      tonePreset: "natural" as TonePreset,
      ...(opts.source ? { source: opts.source } : {}),
    };
  });

  const bpm = beat && Number.isFinite(beat.bpm) && beat.bpm > 0 ? beat.bpm : 120;
  const project: MusicProject = {
    schemaVersion: 1,
    id: opts.id ?? "project",
    title: opts.title ?? "未命名项目",
    ppq: MUSIC_IR_PPQ,
    tracks,
    tempoMap: [{ tick: 0, bpm }],
    markers: [],
    updatedAt: opts.now ?? new Date().toISOString(),
    timeSig: { ...score.time_sig },
    keyFifths: score.key_fifths,
    meterSource: score.meter_source,
    viewDivisions: divisions,
    ...(beat ? { beatGrid: { beats: [...beat.beats], downbeats: [...beat.downbeats] } } : {}),
    ...(opts.durationSeconds !== undefined && Number.isFinite(opts.durationSeconds) && opts.durationSeconds >= 0
      ? { durationSeconds: opts.durationSeconds }
      : {}),
    ...(opts.peaks?.every((peak) => Number.isFinite(peak) && peak >= 0 && peak <= 1)
      ? { peaks: [...opts.peaks] }
      : {}),
  };
  return { project, loss };
}

export interface ProjectToScoreOptions {
  timeSig?: TimeSig;
  keyFifths?: number;
  divisions?: number;
  meterSource?: string;
}

const NOTE_VALUES: [string, number][] = [
  ["whole", 1920], ["half", 960], ["quarter", 480], ["eighth", 240], ["16th", 120], ["32nd", 60], ["64th", 30],
];
const DOT_FACTORS = [1, 1.5, 1.75];

function durationToType(ticks: number): { note_type: string; dots: number; exact: boolean } {
  for (const [note_type, value] of NOTE_VALUES) {
    for (let dots = 0; dots < DOT_FACTORS.length; dots += 1) {
      if (Math.abs(value * DOT_FACTORS[dots] - ticks) < 1e-9) return { note_type, dots, exact: true };
    }
  }
  let best = { note_type: "quarter", dots: 0, err: Number.POSITIVE_INFINITY };
  for (const [note_type, value] of NOTE_VALUES) {
    for (let dots = 0; dots < DOT_FACTORS.length; dots += 1) {
      const err = Math.abs(value * DOT_FACTORS[dots] - ticks);
      if (err < best.err) best = { note_type, dots, err };
    }
  }
  return { note_type: best.note_type, dots: best.dots, exact: false };
}

interface ElementContent {
  pitches: number[];
  velocity?: number;
  tieStart: boolean;
  tieStop: boolean;
}

/** MusicProject 单轨 → MusicalScore 视图；同 tick 事件重组为和弦，跨小节拆分为延音线。 */
export function projectToMusicalScore(
  project: MusicProject,
  trackId: string,
  opts: ProjectToScoreOptions = {},
): { score: MusicalScore; loss: AdaptationLoss[] } {
  const track = project.tracks.find((candidate) => candidate.id === trackId);
  if (!track) throw new Error(`未知轨道：${trackId}`);
  const loss: AdaptationLoss[] = [];
  const timeSig = opts.timeSig ?? project.timeSig ?? { beats: 4, beat_type: 4 };
  const divisions = opts.divisions && opts.divisions > 0 ? opts.divisions : project.viewDivisions ?? 12;
  const measureTicks = (timeSig.beats * MUSIC_IR_PPQ * 4) / timeSig.beat_type;

  const sorted = [...track.events].sort((a, b) => a.tick - b.tick);
  const groups: MusicEvent[][] = [];
  for (const event of sorted) {
    const last = groups[groups.length - 1];
    if (last && last[0].tick === event.tick) last.push(event);
    else groups.push([event]);
  }

  const measures: Measure[] = [];
  let elements: ScoreElement[] = [];
  let used = 0;
  let measureNumber = 1;
  const pushMeasure = () => {
    measures.push({ number: measureNumber, elements });
    measureNumber += 1;
    elements = [];
    used = 0;
  };

  const appendDuration = (ticks: number, content: ElementContent) => {
    let remaining = ticks;
    let first = true;
    let split = false;
    while (remaining > 0) {
      if (used >= measureTicks) pushMeasure();
      const take = Math.min(remaining, measureTicks - used);
      const duration_divisions = Math.round((take * divisions) / MUSIC_IR_PPQ);
      if ((take * divisions) % MUSIC_IR_PPQ !== 0) {
        loss.push({ field: "duration_divisions", detail: "tick 时值换算到 divisions 非整数，已四舍五入。" });
      }
      const continues = remaining > take;
      if (continues) split = true;
      const { note_type, dots, exact } = durationToType(take);
      if (!exact) {
        loss.push({ field: "note_type", detail: "时值无法精确对应音符类型，已取最接近值；duration_divisions 仍精确。" });
      }
      elements.push({
        pitches: content.pitches,
        duration_divisions,
        note_type,
        dots,
        is_rest: content.pitches.length === 0,
        tie_start: first ? continues || content.tieStart : true,
        tie_stop: continues || !first ? true : content.tieStop,
        chord: false,
        tuplet: null,
        ...(content.velocity !== undefined && content.velocity !== 100 ? { velocity: content.velocity } : {}),
      });
      used += take;
      remaining -= take;
      first = false;
    }
    if (split) {
      loss.push({ field: "measure-split", detail: "事件跨小节，已拆分为延音线连接的元素。" });
    }
  };

  let position = 0;
  for (const group of groups) {
    const tick = group[0].tick;
    if (tick > position) {
      appendDuration(tick - position, { pitches: [], tieStart: false, tieStop: false });
      loss.push({ field: "gap-rest", detail: "事件之间存在空隙，已插入休止。" });
    } else if (tick < position) {
      loss.push({ field: "tick-overlap", detail: "事件 tick 重叠，视图按顺序排列。" });
    }
    const notes = group.filter((event): event is NoteMusicEvent => event.type === "note");
    const drums = group.filter((event) => event.type === "drum");
    let content: ElementContent;
    if (notes.length > 0) {
      const velocity = notes[0].velocity;
      if (notes.some((note) => note.velocity !== velocity)) {
        loss.push({ field: "velocity", detail: "同 tick 和弦各音力度不一致，视图仅保留首音力度。" });
      }
      const articulation = notes[0].articulation;
      if (notes.some((note) => note.articulation !== articulation)) {
        loss.push({ field: "articulation", detail: "同 tick 和弦各音演奏法不一致，视图仅保留首音演奏法。" });
      }
      content = {
        pitches: notes.map((note) => note.midi),
        velocity,
        tieStart: articulation === "tie-start" || articulation === "tie-both",
        tieStop: articulation === "tie-stop" || articulation === "tie-both",
      };
      for (const drum of drums) {
        loss.push({ field: "drum-piece", trackId, eventId: drum.id, detail: "鼓事件无法映射到 MusicalScore 音高，转为休止。" });
      }
    } else {
      for (const drum of drums) {
        loss.push({ field: "drum-piece", trackId, eventId: drum.id, detail: "鼓事件无法映射到 MusicalScore 音高，转为休止。" });
      }
      content = { pitches: [], tieStart: false, tieStop: false };
    }
    const durationTicks = group[0].durationTicks;
    if (group.some((event) => event.durationTicks !== durationTicks)) {
      loss.push({ field: "durationTicks", detail: "同 tick 事件时值不一致，视图取首事件时值。" });
    }
    appendDuration(durationTicks, content);
    position = tick + durationTicks;
  }
  if (elements.length > 0) pushMeasure();

  const score: MusicalScore = {
    time_sig: timeSig,
    key_fifths: opts.keyFifths ?? project.keyFifths ?? 0,
    divisions,
    meter_source: opts.meterSource ?? project.meterSource ?? "ir",
    parts: [{ id: track.id, name: track.name, measures }],
  };
  return { score, loss };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/** 恢复/保存前校验：版本、轨道引用、事件 ID、tick 范围与 mixer 值。返回错误列表（空=合法）。 */
export function validateMusicProject(value: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(value)) return ["项目必须是对象"];
  if (value.schemaVersion !== 1) errors.push("schemaVersion 必须为 1");
  if (value.ppq !== MUSIC_IR_PPQ) errors.push("ppq 必须为 480");
  if (typeof value.id !== "string" || value.id.length === 0) errors.push("项目 id 缺失");
  if (typeof value.title !== "string") errors.push("title 缺失");
  if (typeof value.updatedAt !== "string" || value.updatedAt.length === 0) errors.push("updatedAt 缺失");
  if (value.timeSig !== undefined && (
    !isRecord(value.timeSig)
    || !isInt(value.timeSig.beats, 1, 16)
    || !isInt(value.timeSig.beat_type, 1, 16)
  )) errors.push("timeSig 非法");
  if (value.keyFifths !== undefined && !isInt(value.keyFifths, -7, 7)) errors.push("keyFifths 非法");
  if (value.meterSource !== undefined && typeof value.meterSource !== "string") errors.push("meterSource 非法");
  if (value.viewDivisions !== undefined && !isInt(value.viewDivisions, 1, Number.MAX_SAFE_INTEGER)) errors.push("viewDivisions 非法");
  if (value.durationSeconds !== undefined && (typeof value.durationSeconds !== "number" || !Number.isFinite(value.durationSeconds) || value.durationSeconds < 0)) {
    errors.push("durationSeconds 非法");
  }
  if (value.peaks !== undefined && (!Array.isArray(value.peaks) || !value.peaks.every((peak) => typeof peak === "number" && Number.isFinite(peak) && peak >= 0 && peak <= 1))) {
    errors.push("peaks 非法");
  }
  if (value.beatGrid !== undefined) {
    if (!isRecord(value.beatGrid) || !Array.isArray(value.beatGrid.beats) || !Array.isArray(value.beatGrid.downbeats)) {
      errors.push("beatGrid 非法");
    } else {
      for (const key of ["beats", "downbeats"] as const) {
        const times = value.beatGrid[key] as unknown[];
        let previous = -1;
        let valid = true;
        for (const time of times) {
          if (typeof time !== "number" || !Number.isFinite(time) || time < 0 || time < previous) {
            valid = false;
            break;
          }
          previous = time;
        }
        if (!valid) errors.push(`beatGrid.${key} 非法`);
      }
    }
  }
  if (!Array.isArray(value.tracks)) {
    errors.push("tracks 缺失");
  } else {
    const trackIds = new Set<string>();
    for (const track of value.tracks) {
      if (!isRecord(track)) {
        errors.push("轨道必须是对象");
        continue;
      }
      if (typeof track.id !== "string" || track.id.length === 0) errors.push("轨道 id 缺失");
      else if (trackIds.has(track.id)) errors.push(`轨道 id 重复：${track.id}`);
      else trackIds.add(track.id);
      if (typeof track.name !== "string") errors.push(`轨道 name 缺失：${String(track.id)}`);
      if (!(INSTRUMENTS as readonly string[]).includes(track.kind as string)) errors.push(`未知轨道类型：${String(track.kind)}`);
      if (!(TONE_PRESETS as readonly string[]).includes(track.tonePreset as string)) errors.push(`未知音色预设：${String(track.tonePreset)}`);
      if (!isRecord(track.mixer)) {
        errors.push(`mixer 缺失：${String(track.id)}`);
      } else {
        const mixer = track.mixer;
        if (typeof mixer.volume !== "number" || !Number.isFinite(mixer.volume) || mixer.volume < 0 || mixer.volume > 1) errors.push("mixer.volume 必须在 0 到 1 之间");
        if (typeof mixer.pan !== "number" || !Number.isFinite(mixer.pan) || mixer.pan < -1 || mixer.pan > 1) errors.push("mixer.pan 必须在 -1 到 1 之间");
        if (typeof mixer.mute !== "boolean") errors.push("mixer.mute 必须是布尔值");
        if (typeof mixer.solo !== "boolean") errors.push("mixer.solo 必须是布尔值");
      }
      if (!Array.isArray(track.events)) {
        errors.push(`events 缺失：${String(track.id)}`);
        continue;
      }
      const eventIds = new Set<string>();
      for (const event of track.events) {
        if (!isRecord(event)) {
          errors.push("事件必须是对象");
          continue;
        }
        if (typeof event.id !== "string" || event.id.length === 0) errors.push("事件 id 缺失");
        else if (eventIds.has(event.id)) errors.push(`事件 id 重复：${event.id}`);
        else eventIds.add(event.id);
        if (event.trackId !== track.id) errors.push(`事件 trackId 与轨道不一致：${String(event.id)}`);
        if (!isInt(event.tick, 0, Number.MAX_SAFE_INTEGER)) errors.push(`事件 tick 非法：${String(event.id)}`);
        if (!isInt(event.durationTicks, 1, Number.MAX_SAFE_INTEGER)) errors.push(`事件 durationTicks 非法：${String(event.id)}`);
        if (event.type === "note") {
          if (!isInt(event.midi, 0, 127)) errors.push(`事件 midi 非法：${String(event.id)}`);
          if (!isInt(event.velocity, 1, 127)) errors.push(`事件 velocity 非法：${String(event.id)}`);
        } else if (event.type === "drum") {
          if (!isInt(event.velocity, 1, 127)) errors.push(`事件 velocity 非法：${String(event.id)}`);
          if (typeof event.piece !== "string" || event.piece.length === 0) errors.push(`鼓件缺失：${String(event.id)}`);
          if (typeof event.technique !== "string" || event.technique.length === 0) errors.push(`演奏法缺失：${String(event.id)}`);
        } else if (event.type !== "rest") {
          errors.push(`未知事件类型：${String(event.type)}`);
        }
      }
    }
  }
  if (!Array.isArray(value.tempoMap) || value.tempoMap.length === 0) {
    errors.push("tempoMap 不能为空");
  } else {
    let prev = -1;
    for (const entry of value.tempoMap) {
      if (!isRecord(entry) || !isInt(entry.tick, 0, Number.MAX_SAFE_INTEGER) || typeof entry.bpm !== "number" || !Number.isFinite(entry.bpm) || !(entry.bpm > 0)) {
        errors.push("tempoMap 条目非法");
      } else {
        if (entry.tick < prev) errors.push("tempoMap 必须按 tick 升序");
        prev = entry.tick;
      }
    }
  }
  if (!Array.isArray(value.markers)) {
    errors.push("markers 缺失");
  } else {
    for (const marker of value.markers) {
      if (!isRecord(marker) || typeof marker.id !== "string" || !isInt(marker.tick, 0, Number.MAX_SAFE_INTEGER) || typeof marker.label !== "string") {
        errors.push("marker 条目非法");
      }
    }
  }
  return errors;
}