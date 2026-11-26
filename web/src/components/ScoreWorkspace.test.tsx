import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MusicalScore, ScoreElement } from "../types";
import ScoreWorkspace from "./ScoreWorkspace";

function el(pitches: number[], div: number, rest = false): ScoreElement {
  return { pitches, duration_divisions: div, note_type: "quarter", dots: 0, is_rest: rest, tie_start: false, tie_stop: false, chord: false, tuplet: null };
}

const bassScore: MusicalScore = {
  time_sig: { beats: 4, beat_type: 4 },
  key_fifths: 0,
  divisions: 12,
  meter_source: "test",
  parts: [{ id: "B1", name: "Bass", measures: [{ number: 1, elements: [el([28], 12), el([40], 12), el([45], 12), el([], 12, true)] }] }],
};

describe("ScoreWorkspace 乐器适配视图", () => {
  it("默认乐器显示六线谱 tab", () => {
    const html = renderToStaticMarkup(<ScoreWorkspace score={bassScore} />);
    expect(html).toContain("六线谱");
  });

  it("instrument=bass 时 tab 标签为四线谱", () => {
    const html = renderToStaticMarkup(<ScoreWorkspace score={bassScore} instrument="bass" />);
    expect(html).toContain("四线谱");
    expect(html).not.toContain("六线谱");
  });

  it("instrument=guitar 仍显示六线谱 tab", () => {
    const html = renderToStaticMarkup(<ScoreWorkspace score={bassScore} instrument="guitar" />);
    expect(html).toContain("六线谱");
  });

  it("instrument=drums 时显示鼓谱 tab 并默认渲染鼓事件网格", () => {
    const drumEvents = [
      { id: "k1", type: "drum" as const, trackId: "D1", tick: 0, durationTicks: 240, piece: "kick" as const, technique: "center" as const, velocity: 100 },
    ];
    const html = renderToStaticMarkup(<ScoreWorkspace score={bassScore} instrument="drums" drumEvents={drumEvents} />);
    expect(html).toContain("鼓谱");
    expect(html).toContain('data-articulation="kick-center"');
  });
});