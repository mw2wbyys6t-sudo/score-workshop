import { describe, expect, it } from "vitest";
import type { BeatInfo, MusicalScore, ScoreElement } from "../types";
import { defaultMixer, type MusicEvent, type MusicProject, type MusicTrack } from "./musicIr";
import { MIDI_DRUM_CHANNEL, MIDI_PPQ, projectToMidi, scoreToMidi } from "./midi";

// ---- 极简 SMF 解析器（测试专用，手写字节断言） ----
function u16(b: Uint8Array, i: number): number { return (b[i] << 8) | b[i + 1]; }
function u32(b: Uint8Array, i: number): number { return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0; }
function readVlq(b: Uint8Array, i: number): { value: number; next: number } {
  let value = 0;
  let pos = i;
  for (;;) {
    const byte = b[pos++];
    value = (value << 7) | (byte & 0x7f);
    if (!(byte & 0x80)) break;
  }
  return { value, next: pos };
}
interface ParsedEvent { delta: number; tick: number; status: number; data: number[]; meta?: { type: number; payload: number[] } }
interface ParsedTrack { events: ParsedEvent[]; byteLength: number }
function parseTrack(b: Uint8Array, start: number): { track: ParsedTrack; next: number } {
  expect(String.fromCharCode(...b.slice(start, start + 4))).toBe("MTrk");
  const len = u32(b, start + 4);
  let i = start + 8;
  const end = i + len;
  let tick = 0;
  let running = 0;
  const events: ParsedEvent[] = [];
  while (i < end) {
    const { value: delta, next } = readVlq(b, i);
    i = next;
    tick += delta;
    let status = b[i];
    if (status < 0x80) status = running;
    else { i += 1; if (status < 0xf0) running = status; }
    if (status === 0xff) {
      const type = b[i++];
      const { value: l, next: n2 } = readVlq(b, i);
      i = n2;
      const payload = [...b.slice(i, i + l)];
      i += l;
      events.push({ delta, tick, status, data: [type], meta: { type, payload } });
    } else {
      const kind = status & 0xf0;
      const n = kind === 0xc0 || kind === 0xd0 ? 1 : 2;
      const data = [...b.slice(i, i + n)];
      i += n;
      events.push({ delta, tick, status, data });
    }
  }
  expect(i).toBe(end);
  return { track: { events, byteLength: len }, next: end };
}
function parseSmf(b: Uint8Array) {
  expect(String.fromCharCode(...b.slice(0, 4))).toBe("MThd");
  expect(u32(b, 4)).toBe(6);
  const format = u16(b, 8);
  const ntrks = u16(b, 10);
  const division = u16(b, 12);
  const tracks: ParsedTrack[] = [];
  let pos = 14;
  for (let t = 0; t < ntrks; t += 1) {
    const { track, next } = parseTrack(b, pos);
    tracks.push(track);
    pos = next;
  }
  expect(pos).toBe(b.length);
  return { format, ntrks, division, tracks };
}

// ---- 项目构造 ----
const note = (id: string, tick: number, midi: number, durationTicks = 480, velocity = 100): MusicEvent =>
  ({ id, type: "note", trackId: "T1", tick, durationTicks, midi, velocity });
const drumEv = (id: string, tick: number, piece: "kick" | "snare" | "hi-hat" | "ride" | "crash" | "tom", technique: string, durationTicks = 240): MusicEvent =>
  ({ id, type: "drum", trackId: "D1", tick, durationTicks, piece, technique, velocity: 100 }) as MusicEvent;

function track(id: string, kind: MusicTrack["kind"], events: MusicEvent[], name = id): MusicTrack {
  return { id, name, kind, events, mixer: defaultMixer(), tonePreset: "natural" };
}
function project(tracks: MusicTrack[], tempoMap = [{ tick: 0, bpm: 120 }]): MusicProject {
  return { schemaVersion: 1, id: "p1", title: "测试项目", ppq: 480, tracks, tempoMap, markers: [], updatedAt: "2026-01-01T00:00:00Z" };
}
const channelMsgs = (t: ParsedTrack) => t.events.filter((e) => e.status >= 0x80 && e.status < 0xf0);
const noteOns = (t: ParsedTrack) => channelMsgs(t).filter((e) => (e.status & 0xf0) === 0x90 && e.data[1] > 0);
const noteOffs = (t: ParsedTrack) => channelMsgs(t).filter((e) => (e.status & 0xf0) === 0x80 || ((e.status & 0xf0) === 0x90 && e.data[1] === 0));

describe("projectToMidi SMF 头与结构", () => {
  it("MThd/format=1/轨道数=指挥轨+每轨一轨/division=480", () => {
    const bytes = projectToMidi(project([track("T1", "piano", [note("n1", 0, 60)]), track("D1", "drums", [drumEv("d1", 0, "kick", "center")])]));
    const smf = parseSmf(bytes);
    expect(smf.format).toBe(1);
    expect(smf.ntrks).toBe(3);
    expect(smf.division).toBe(480);
    expect(MIDI_PPQ).toBe(480);
  });

  it("空项目仍输出合法 SMF（仅指挥轨）", () => {
    const smf = parseSmf(projectToMidi(project([])));
    expect(smf.ntrks).toBe(1);
    expect(smf.tracks[0].events.some((e) => e.meta?.type === 0x2f)).toBe(true);
  });

  it("指挥轨含曲名/拍号/ tempo meta（120bpm → 500000µs）", () => {
    const smf = parseSmf(projectToMidi(project([track("T1", "piano", [])])));
    const conductor = smf.tracks[0];
    const name = conductor.events.find((e) => e.meta?.type === 0x03)!;
    expect(new TextDecoder().decode(Uint8Array.from(name.meta!.payload))).toBe("测试项目");
    const ts = conductor.events.find((e) => e.meta?.type === 0x58)!;
    expect(ts.meta!.payload).toEqual([4, 2, 24, 8]);
    const tempo = conductor.events.find((e) => e.meta?.type === 0x51)!;
    expect(tempo.tick).toBe(0);
    expect(tempo.meta!.payload).toEqual([0x07, 0xa1, 0x20]);
  });

  it("tempoMap 多段 → 多个 tempo meta，delta tick 正确", () => {
    const smf = parseSmf(projectToMidi(project([track("T1", "piano", [note("n", 0, 60, 1920)])], [{ tick: 0, bpm: 120 }, { tick: 960, bpm: 60 }])));
    const tempos = smf.tracks[0].events.filter((e) => e.meta?.type === 0x51);
    expect(tempos.map((t) => t.tick)).toEqual([0, 960]);
    expect(tempos[1].delta).toBe(960);
    expect(tempos[1].meta!.payload).toEqual([0x0f, 0x42, 0x40]); // 1_000_000
  });
});

describe("projectToMidi 音符事件", () => {
  it("单音：note on delta0，note off delta=480，配对且通道/力度正确", () => {
    const smf = parseSmf(projectToMidi(project([track("T1", "piano", [note("n1", 0, 60, 480, 100)])])));
    const t = smf.tracks[1];
    const on = noteOns(t);
    const off = noteOffs(t);
    expect(on).toHaveLength(1);
    expect(off).toHaveLength(1);
    expect(on[0]).toMatchObject({ tick: 0, delta: 0, status: 0x90, data: [60, 100] });
    expect(off[0]).toMatchObject({ tick: 480, delta: 480, status: 0x80, data: [60, 0] });
    expect(t.events[t.events.length - 1].meta?.type).toBe(0x2f);
  });

  it("顺序两音 delta 精确；同 tick 先 off 后 on", () => {
    const smf = parseSmf(projectToMidi(project([track("T1", "piano", [note("a", 0, 60, 480), note("b", 480, 64, 240)])])));
    const msgs = channelMsgs(smf.tracks[1]).filter((e) => (e.status & 0xf0) === 0x90 || (e.status & 0xf0) === 0x80);
    expect(msgs.map((m) => [m.tick, m.delta, m.status & 0xf0, m.data[0]])).toEqual([
      [0, 0, 0x90, 60],
      [480, 480, 0x80, 60],
      [480, 0, 0x90, 64],
      [720, 240, 0x80, 64],
    ]);
  });

  it("和弦同 tick 多 on/off 全部配对", () => {
    const smf = parseSmf(projectToMidi(project([track("T1", "guitar", [note("a", 0, 60), note("b", 0, 64), note("c", 0, 67)])])));
    const t = smf.tracks[1];
    expect(noteOns(t).map((e) => e.data[0])).toEqual([60, 64, 67]);
    expect(noteOffs(t).map((e) => e.data[0]).sort()).toEqual([60, 64, 67]);
    expect(noteOffs(t).every((e) => e.tick === 480)).toBe(true);
  });

  it("大 delta 使用多字节 VLQ（16384 → 81 80 00）", () => {
    const bytes = projectToMidi(project([track("T1", "piano", [note("far", 16384, 60)])]));
    const smf = parseSmf(bytes);
    const on = noteOns(smf.tracks[1])[0];
    expect(on.tick).toBe(16384);
    const idx = bytes.findIndex((b, i) => b === 0x81 && bytes[i + 1] === 0x80 && bytes[i + 2] === 0x00 && bytes[i + 3] === 0x90);
    expect(idx).toBeGreaterThan(0);
  });

  it("力度钳制 1..127；轨道名 UTF-8；钢琴 program=0、吉他=24、贝斯=33", () => {
    const smf = parseSmf(projectToMidi(project([
      track("T1", "piano", [note("n", 0, 60, 480, 300)], "钢琴"),
      track("T2", "guitar", [note("n", 0, 60, 480, 0)]),
      track("T3", "bass", [note("n", 0, 28)]),
    ])));
    expect(noteOns(smf.tracks[1])[0].data[1]).toBe(127);
    expect(noteOns(smf.tracks[2])[0].data[1]).toBe(1);
    const name = smf.tracks[1].events.find((e) => e.meta?.type === 0x03)!;
    expect(new TextDecoder().decode(Uint8Array.from(name.meta!.payload))).toBe("钢琴");
    const programs = [1, 2, 3].map((i) => smf.tracks[i].events.find((e) => (e.status & 0xf0) === 0xc0));
    expect(programs.map((p) => p!.data[0])).toEqual([0, 24, 33]);
  });
});

describe("projectToMidi 鼓 channel 10", () => {
  it("鼓轨全部事件走 channel 9（0x99/0x89），GM 映射正确", () => {
    const events = [
      drumEv("k", 0, "kick", "center"),
      drumEv("s", 480, "snare", "center-top"),
      drumEv("hc", 240, "hi-hat", "closed"),
      drumEv("hl", 720, "hi-hat", "loose-closed"),
      drumEv("ho", 960, "hi-hat", "open"),
      drumEv("r", 1200, "ride", "bow"),
      drumEv("c", 1440, "crash", "bow"),
    ];
    const smf = parseSmf(projectToMidi(project([track("D1", "drums", events)])));
    const t = smf.tracks[1];
    expect(MIDI_DRUM_CHANNEL).toBe(9);
    const ons = noteOns(t);
    expect(ons.every((e) => e.status === 0x99)).toBe(true);
    expect(ons.map((e) => e.data[0])).toEqual([36, 42, 38, 44, 46, 51, 49]);
    expect(noteOffs(t).every((e) => e.status === 0x89)).toBe(true);
    expect(noteOffs(t)).toHaveLength(ons.length);
    // 鼓轨不写 program change
    expect(channelMsgs(t).some((e) => (e.status & 0xf0) === 0xc0)).toBe(false);
  });

  it("未知演奏法跳过；rest 不发声", () => {
    const events = [drumEv("bad", 0, "hi-hat", "bow"), { id: "r", type: "rest", trackId: "D1", tick: 0, durationTicks: 480 } as MusicEvent, drumEv("k", 480, "kick", "center")];
    const smf = parseSmf(projectToMidi(project([track("D1", "drums", events)])));
    expect(noteOns(smf.tracks[1]).map((e) => e.data[0])).toEqual([36]);
  });
});

describe("scoreToMidi 谱面入口", () => {
  function el(pitches: number[], div: number, rest = false): ScoreElement {
    return { pitches, duration_divisions: div, note_type: "quarter", dots: 0, is_rest: rest, tie_start: false, tie_stop: false, chord: false, tuplet: null };
  }
  const score: MusicalScore = {
    time_sig: { beats: 3, beat_type: 4 },
    key_fifths: 0,
    divisions: 12,
    meter_source: "test",
    parts: [{ id: "P1", name: "Piano", measures: [{ number: 1, elements: [el([60], 12), el([64], 24)] }] }],
  };
  const beat: BeatInfo = { beats: [], downbeats: [], bpm: 90, beats_per_bar: 3 };

  it("divisions→tick 换算与 bpm→tempo；拍号 meta 来自谱面", () => {
    const smf = parseSmf(scoreToMidi(score, beat, "piano"));
    const tempo = smf.tracks[0].events.find((e) => e.meta?.type === 0x51)!;
    expect(tempo.meta!.payload).toEqual([0x0a, 0x2c, 0x2b]); // round(60e6/90)=666667
    const ts = smf.tracks[0].events.find((e) => e.meta?.type === 0x58)!;
    expect(ts.meta!.payload[0]).toBe(3);
    const ons = noteOns(smf.tracks[1]);
    expect(ons.map((e) => [e.tick, e.data[0]])).toEqual([[0, 60], [480, 64]]);
    expect(noteOffs(smf.tracks[1]).map((e) => e.tick)).toEqual([480, 1440]);
  });

  it("drums 谱面 GM 音高 → channel 10 鼓事件", () => {
    const drumScore: MusicalScore = { ...score, parts: [{ id: "D1", name: "Drums", measures: [{ number: 1, elements: [el([36, 42], 12), el([46], 12)] }] }] };
    const smf = parseSmf(scoreToMidi(drumScore, beat, "drums"));
    const ons = noteOns(smf.tracks[1]);
    expect(ons.every((e) => e.status === 0x99)).toBe(true);
    expect(ons.map((e) => [e.tick, e.data[0]])).toEqual([[0, 36], [0, 42], [480, 46]]);
  });

  it("无 beat 回退 120bpm", () => {
    const smf = parseSmf(scoreToMidi(score, null, "piano"));
    const tempo = smf.tracks[0].events.find((e) => e.meta?.type === 0x51)!;
    expect(tempo.meta!.payload).toEqual([0x07, 0xa1, 0x20]);
  });
});