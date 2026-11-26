import { describe, expect, it } from "vitest";
import type { MusicalScore, ScoreElement } from "../types";
import type { MusicEvent } from "./musicIr";
import {
  BASS_TAB_LABELS,
  bassTabFromEvents,
  bassTabFromScore,
  bassTabNote,
} from "./bassTab";

function el(pitches: number[], div: number, rest = false): ScoreElement {
  return {
    pitches,
    duration_divisions: div,
    note_type: "quarter",
    dots: 0,
    is_rest: rest,
    tie_start: false,
    tie_stop: false,
    chord: false,
    tuplet: null,
  };
}

function scoreWith(elements: ScoreElement[], divisions = 12): MusicalScore {
  return {
    time_sig: { beats: 4, beat_type: 4 },
    key_fifths: 0,
    divisions,
    meter_source: "test",
    parts: [{ id: "B1", name: "Bass", measures: [{ number: 1, elements }] }],
  };
}

describe("bassTabNote 弦/品映射", () => {
  it("四根空弦 E1/A1/D2/G2 → 4/3/2/1 弦 0 品", () => {
    expect(bassTabNote(28)).toEqual({ midi: 28, string: 4, fret: 0 });
    expect(bassTabNote(33)).toEqual({ midi: 33, string: 3, fret: 0 });
    expect(bassTabNote(38)).toEqual({ midi: 38, string: 2, fret: 0 });
    expect(bassTabNote(43)).toEqual({ midi: 43, string: 1, fret: 0 });
  });

  it("按最高弦优先（最低品）映射按弦音", () => {
    expect(bassTabNote(40)).toEqual({ midi: 40, string: 2, fret: 2 });
    expect(bassTabNote(45)).toEqual({ midi: 45, string: 1, fret: 2 });
    expect(bassTabNote(55)).toEqual({ midi: 55, string: 1, fret: 12 });
    expect(bassTabNote(67)).toEqual({ midi: 67, string: 1, fret: 24 });
  });

  it("越界/非整数拒绝：27、68、40.5、NaN → null", () => {
    for (const midi of [27, 68, 40.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(bassTabNote(midi)).toBeNull();
    }
  });

  it("TAB 弦标签自上而下为 G D A E", () => {
    expect(BASS_TAB_LABELS).toEqual(["G", "D", "A", "E"]);
  });
});

describe("bassTabFromScore 谱面驱动", () => {
  it("divisions=12 四分音符 → 480 tick，逐元素累加", () => {
    const cells = bassTabFromScore(scoreWith([el([28], 12), el([33], 12), el([38], 24)]));
    expect(cells.map((c) => c.tick)).toEqual([0, 480, 960]);
    expect(cells.map((c) => c.durationTicks)).toEqual([480, 480, 960]);
    expect(cells[0].notes).toEqual([{ midi: 28, string: 4, fret: 0 }]);
    expect(cells[0]).toMatchObject({ p: 0, m: 0, e: 0, isRest: false });
    expect(cells[2].e).toBe(2);
  });

  it("和弦元素逐音映射；越界音进入 rejected 不渲染", () => {
    const cells = bassTabFromScore(scoreWith([el([28, 33, 68, 27], 12)]));
    expect(cells[0].notes).toEqual([
      { midi: 28, string: 4, fret: 0 },
      { midi: 33, string: 3, fret: 0 },
    ]);
    expect(cells[0].rejected).toEqual([68, 27]);
  });

  it("休止保留为 isRest 单元，无品数", () => {
    const cells = bassTabFromScore(scoreWith([el([], 12, true), el([43], 12)]));
    expect(cells[0].isRest).toBe(true);
    expect(cells[0].notes).toEqual([]);
    expect(cells[1].isRest).toBe(false);
  });

  it("空谱：无 part / 无小节 / 无元素 → []", () => {
    const empty: MusicalScore = { time_sig: { beats: 4, beat_type: 4 }, key_fifths: 0, divisions: 12, meter_source: "t", parts: [] };
    expect(bassTabFromScore(empty)).toEqual([]);
    expect(bassTabFromScore(scoreWith([]))).toEqual([]);
    const noMeasure: MusicalScore = { ...empty, parts: [{ id: "B", name: "Bass", measures: [] }] };
    expect(bassTabFromScore(noMeasure)).toEqual([]);
  });

  it("多小节累计 tick 不重置；partIndex 越界钳制", () => {
    const score = scoreWith([el([28], 12)]);
    score.parts[0].measures.push({ number: 2, elements: [el([33], 12)] });
    const cells = bassTabFromScore(score);
    expect(cells.map((c) => c.tick)).toEqual([0, 480]);
    expect(cells[1]).toMatchObject({ m: 1, e: 0 });
    expect(bassTabFromScore(score, 99)).toEqual(cells);
  });
});

describe("bassTabFromEvents 轨道驱动", () => {
  const note = (id: string, tick: number, midi: number, durationTicks = 480): MusicEvent =>
    ({ id, type: "note", trackId: "B1", tick, durationTicks, midi, velocity: 100 });

  it("note 事件按 tick 排序映射，同 tick 合并为和弦单元", () => {
    const cells = bassTabFromEvents([note("n2", 480, 33), note("n1", 0, 28), note("n3", 0, 33)]);
    expect(cells.map((c) => c.tick)).toEqual([0, 480]);
    expect(cells[0].notes.map((n) => n.midi)).toEqual([28, 33]);
    expect(cells[1].notes.map((n) => n.midi)).toEqual([33]);
  });

  it("rest 事件 → isRest；越界 midi 拒绝；drum 事件忽略", () => {
    const events: MusicEvent[] = [
      { id: "r1", type: "rest", trackId: "B1", tick: 0, durationTicks: 480 },
      note("n1", 480, 68),
      { id: "d1", type: "drum", trackId: "B1", tick: 960, durationTicks: 240, piece: "kick", technique: "center", velocity: 100 },
    ];
    const cells = bassTabFromEvents(events);
    expect(cells[0].isRest).toBe(true);
    expect(cells[1].rejected).toEqual([68]);
    expect(cells[1].notes).toEqual([]);
    expect(cells).toHaveLength(2);
  });

  it("空事件列表 → []", () => {
    expect(bassTabFromEvents([])).toEqual([]);
  });
});