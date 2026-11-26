// Standard MIDI File (format 1) 纯函数导出 —— 手写字节，无第三方依赖。
// tick 权威 = Music IR PPQ480 → SMF division；鼓轨走 GM channel 10（0 基索引 9）。
import type { BeatInfo, MusicalScore, TimeSig } from "../types";
import { drumArticulationFromGm, drumGmMidi } from "./drumKit";
import type { Instrument } from "./instrument";
import { MUSIC_IR_PPQ, musicalScoreToProject, type MusicEvent, type MusicProject, type MusicTrack } from "./musicIr";

export const MIDI_PPQ = MUSIC_IR_PPQ;
/** GM 打击乐通道（1 基 channel 10）。 */
export const MIDI_DRUM_CHANNEL = 9;

const GM_PROGRAMS: Record<Exclude<Instrument, "drums">, number> = {
  piano: 0, // Acoustic Grand
  guitar: 24, // Acoustic Guitar (nylon)
  bass: 33, // Electric Bass (finger)
};
const PITCHED_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];

function u16(value: number): number[] {
  return [(value >> 8) & 0xff, value & 0xff];
}
function u32(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}
/** MIDI 可变长度数量（VLQ）。 */
function vlq(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const out = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return out;
}
function meta(type: number, payload: number[]): number[] {
  return [0xff, type, ...vlq(payload.length), ...payload];
}
function textMeta(type: number, text: string): number[] {
  return meta(type, [...new TextEncoder().encode(text)]);
}
function chunk(id: string, payload: number[]): number[] {
  return [...[...id].map((ch) => ch.charCodeAt(0)), ...u32(payload.length), ...payload];
}
function tempoPayload(bpm: number): number[] {
  const micros = Math.max(1, Math.round(60_000_000 / bpm));
  return [(micros >> 16) & 0xff, (micros >> 8) & 0xff, micros & 0xff];
}

interface RawEvent {
  tick: number;
  /** 同 tick 排序：meta(0) < program(1) < note off(2) < note on(3)。 */
  order: number;
  bytes: number[];
}

function trackChunk(events: RawEvent[], endTick: number): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const out: number[] = [];
  let prev = 0;
  for (const event of sorted) {
    out.push(...vlq(event.tick - prev), ...event.bytes);
    prev = event.tick;
  }
  out.push(...vlq(Math.max(0, endTick - prev)), 0xff, 0x2f, 0x00);
  return chunk("MTrk", out);
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(value)));

export interface MidiExportOptions {
  timeSig?: TimeSig;
}

/** MusicProject → SMF format 1：指挥轨（曲名/拍号/tempoMap）+ 每轨一个 MTrk。 */
export function projectToMidi(project: MusicProject, opts: MidiExportOptions = {}): Uint8Array {
  const timeSig = opts.timeSig ?? { beats: 4, beat_type: 4 };
  const denomExponent = Number.isInteger(Math.log2(timeSig.beat_type)) ? Math.log2(timeSig.beat_type) : 2;

  let endTick = 0;
  const noteTracks = project.tracks.map((track, index) => {
    const isDrum = track.kind === "drums";
    const channel = isDrum ? MIDI_DRUM_CHANNEL : PITCHED_CHANNELS[index % PITCHED_CHANNELS.length];
    const events: RawEvent[] = [{ tick: 0, order: 0, bytes: textMeta(0x03, track.name) }];
    if (!isDrum) events.push({ tick: 0, order: 1, bytes: [0xc0 | channel, GM_PROGRAMS[track.kind as Exclude<Instrument, "drums">] ?? 0] });
    let trackEnd = 0;
    for (const event of track.events) {
      if (event.type === "rest") continue;
      let midi: number | null;
      if (event.type === "note") midi = event.midi;
      else midi = drumGmMidi(event.piece, event.technique);
      if (midi == null) continue;
      const pitch = clamp(midi, 0, 127);
      const velocity = clamp(event.velocity, 1, 127);
      const duration = Math.max(1, Math.round(event.durationTicks));
      const tick = Math.max(0, Math.round(event.tick));
      events.push({ tick, order: 3, bytes: [0x90 | channel, pitch, velocity] });
      events.push({ tick: tick + duration, order: 2, bytes: [0x80 | channel, pitch, 0] });
      trackEnd = Math.max(trackEnd, tick + duration);
    }
    endTick = Math.max(endTick, trackEnd);
    return { events, trackEnd };
  });

  const tempos = [...project.tempoMap].sort((a, b) => a.tick - b.tick);
  const conductor: RawEvent[] = [
    { tick: 0, order: 0, bytes: textMeta(0x03, project.title) },
    { tick: 0, order: 1, bytes: meta(0x58, [timeSig.beats, denomExponent, 24, 8]) },
  ];
  for (const entry of tempos) {
    const tick = Math.max(0, Math.round(entry.tick));
    conductor.push({ tick, order: 2, bytes: meta(0x51, tempoPayload(entry.bpm)) });
    endTick = Math.max(endTick, tick);
  }

  const header = chunk("MThd", [...u16(1), ...u16(project.tracks.length + 1), ...u16(project.ppq)]);
  const bytes = [...header, ...trackChunk(conductor, endTick)];
  for (const { events, trackEnd } of noteTracks) bytes.push(...trackChunk(events, trackEnd));
  return Uint8Array.from(bytes);
}

/** MusicalScore + BeatInfo → SMF；鼓谱面按 GM 打击乐音高还原为鼓事件。 */
export function scoreToMidi(score: MusicalScore, beat: BeatInfo | null, instrument: Instrument, opts: MidiExportOptions = {}): Uint8Array {
  const bpm = beat && beat.bpm > 0 ? beat.bpm : 120;
  if (instrument !== "drums") {
    const { project } = musicalScoreToProject(score, beat, instrument);
    return projectToMidi(project, { timeSig: score.time_sig, ...opts });
  }
  const divisions = score.divisions > 0 ? score.divisions : 12;
  const tracks: MusicTrack[] = score.parts.map((part) => {
    const events: MusicEvent[] = [];
    let accDiv = 0;
    part.measures.forEach((measure, mi) => {
      measure.elements.forEach((element, ei) => {
        const tick = Math.round((accDiv * MUSIC_IR_PPQ) / divisions);
        const durationTicks = Math.round((element.duration_divisions * MUSIC_IR_PPQ) / divisions);
        const baseId = `${part.id}-m${mi}-e${ei}`;
        const velocity = "velocity" in element && typeof element.velocity === "number" ? element.velocity : 100;
        let mapped = 0;
        if (!element.is_rest) {
          element.pitches.forEach((midi, pi) => {
            const articulation = drumArticulationFromGm(midi);
            if (!articulation) return;
            mapped += 1;
            events.push({ id: `${baseId}-n${pi}`, type: "drum", trackId: part.id, tick, durationTicks, piece: articulation.piece, technique: articulation.technique, velocity });
          });
        }
        if (mapped === 0) events.push({ id: baseId, type: "rest", trackId: part.id, tick, durationTicks });
        accDiv += element.duration_divisions;
      });
    });
    return { id: part.id, name: part.name, kind: "drums", events, mixer: { volume: 0.9, pan: 0, mute: false, solo: false }, tonePreset: "natural" };
  });
  const project: MusicProject = {
    schemaVersion: 1,
    id: "midi-export",
    title: score.parts[0]?.name ?? "乐谱项目",
    ppq: MUSIC_IR_PPQ,
    tracks,
    tempoMap: [{ tick: 0, bpm }],
    markers: [],
    updatedAt: new Date().toISOString(),
  };
  return projectToMidi(project, { timeSig: score.time_sig, ...opts });
}