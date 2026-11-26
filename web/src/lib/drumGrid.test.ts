import { describe, expect, it } from "vitest";
import type { MusicalScore, ScoreElement } from "../types";
import { DRUM_ARTICULATIONS, type DrumPiece, type DrumTechnique } from "./drumKit";
import type { MusicEvent } from "./musicIr";
import {
  DRUM_GRID_TICKS_PER_COLUMN,
  drumGridFromEvents,
  drumGridFromScore,
} from "./drumGrid";
import { DRUM_GM_MIDI, drumArticulationFromGm, drumGmMidi } from "./drumKit";

const drum = (id: string, tick: number, piece: DrumPiece, technique: DrumTechnique, durationTicks = 240, velocity = 100): MusicEvent =>
  ({ id, type: "drum", trackId: "D1", tick, durationTicks, piece, technique, velocity });

function el(pitches: number[], div: number, rest = false): ScoreElement {
  return { pitches, duration_divisions: div, note_type: "quarter", dots: 0, is_rest: rest, tie_start: false, tie_stop: false, chord: false, tuplet: null };
}

describe("GM 鼓映射（channel 10）", () => {
  it("11 个演奏法各有 GM 打击乐音符号", () => {
    expect(Object.keys(DRUM_GM_MIDI)).toHaveLength(DRUM_ARTICULATIONS.length);
    expect(drumGmMidi("kick", "center")).toBe(36);
    expect(drumGmMidi("snare", "center-top")).toBe(38);
    expect(drumGmMidi("hi-hat", "closed")).toBe(42);
    expect(drumGmMidi("hi-hat", "loose-closed")).toBe(44);
    expect(drumGmMidi("hi-hat", "open")).toBe(46);
    expect(drumGmMidi("ride", "bow")).toBe(51);
    expect(drumGmMidi("crash", "bow")).toBe(49);
  });

  it("GM 符号反查回演奏法；未知返回 null", () => {
    for (const art of DRUM_ARTICULATIONS) {
      expect(drumArticulationFromGm(DRUM_GM_MIDI[art.id])?.id).toBe(art.id);
    }
    expect(drumGmMidi("hi-hat", "bow")).toBeNull();
    expect(drumArticulationFromGm(60)).toBeNull();
  });
});

describe("drumGridFromEvents 事件驱动布局", () => {
  it("行 = DRUM_ARTICULATIONS 片名行（11 行，含 hi-hat 三种演奏法）", () => {
    const layout = drumGridFromEvents([]);
    expect(layout.rows).toHaveLength(DRUM_ARTICULATIONS.length);
    expect(layout.rows.map((r) => r.label)).toEqual(DRUM_ARTICULATIONS.map((a) => a.label));
    expect(layout.rows.map((r) => r.id)).toEqual(DRUM_ARTICULATIONS.map((a) => a.id));
    expect(layout.hits).toEqual([]);
    expect(layout.columns).toBe(0);
  });

  it("默认 120 tick/列（16 分音符）；kick@0 → 行0列0，snare@480 → 行1列4", () => {
    expect(DRUM_GRID_TICKS_PER_COLUMN).toBe(120);
    const layout = drumGridFromEvents([drum("k", 0, "kick", "center"), drum("s", 480, "snare", "center-top")]);
    const kick = layout.hits.find((h) => h.eventId === "k")!;
    const snare = layout.hits.find((h) => h.eventId === "s")!;
    expect(kick).toMatchObject({ row: 0, column: 0, tick: 0, articulationId: "kick-center" });
    expect(snare).toMatchObject({ row: 1, column: 4, tick: 480 });
  });

  it("hi-hat 闭/松闭/开同 tick 落在不同行", () => {
    const layout = drumGridFromEvents([
      drum("hc", 240, "hi-hat", "closed"),
      drum("hl", 240, "hi-hat", "loose-closed"),
      drum("ho", 240, "hi-hat", "open"),
    ]);
    const rows = layout.hits.map((h) => h.row);
    expect(new Set(rows).size).toBe(3);
    expect(layout.hits.every((h) => h.column === 2)).toBe(true);
    expect(layout.rows[rows[0]].id).toBe("hi-hat-closed");
    expect(layout.rows[rows[2]].id).toBe("hi-hat-open");
  });

  it("列向下取整；totalTicks 覆盖最后打击结束", () => {
    const layout = drumGridFromEvents([drum("a", 130, "kick", "center", 240), drum("b", 960, "ride", "bow", 240)]);
    expect(layout.hits.find((h) => h.eventId === "a")!.column).toBe(1);
    expect(layout.totalTicks).toBe(1200);
    expect(layout.columns).toBe(10);
  });

  it("自定义 ticksPerColumn；未知演奏法/休止/note 事件跳过", () => {
    const layout = drumGridFromEvents(
      [drum("a", 0, "kick", "center"), drum("bad", 0, "hi-hat", "bow"), { id: "r", type: "rest", trackId: "D1", tick: 0, durationTicks: 480 }, { id: "n", type: "note", trackId: "D1", tick: 0, durationTicks: 480, midi: 60, velocity: 100 }],
      { ticksPerColumn: 480 },
    );
    expect(layout.ticksPerColumn).toBe(480);
    expect(layout.hits).toHaveLength(1);
    expect(layout.columns).toBe(1);
  });
});

describe("drumGridFromScore 谱面驱动布局", () => {
  const score: MusicalScore = {
    time_sig: { beats: 4, beat_type: 4 },
    key_fifths: 0,
    divisions: 12,
    meter_source: "test",
    parts: [{ id: "D1", name: "Drums", measures: [{ number: 1, elements: [el([36, 42], 12), el([46], 12), el([], 12, true), el([60], 12)] }] }],
  };

  it("GM 音高映射到片名行；非鼓音高与休止忽略", () => {
    const layout = drumGridFromScore(score);
    expect(layout.hits.map((h) => h.articulationId)).toEqual(["kick-center", "hi-hat-closed", "hi-hat-open"]);
    expect(layout.hits.map((h) => h.tick)).toEqual([0, 0, 480]);
    expect(layout.hits[0].durationTicks).toBe(480);
    expect(layout.totalTicks).toBe(960);
  });

  it("空谱 → 无打击点", () => {
    const empty: MusicalScore = { ...score, parts: [] };
    expect(drumGridFromScore(empty).hits).toEqual([]);
    expect(drumGridFromScore({ ...score, parts: [{ id: "D", name: "Drums", measures: [] }] }).hits).toEqual([]);
  });
});