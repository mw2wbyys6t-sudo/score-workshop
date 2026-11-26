import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MusicalScore, ScoreElement } from "../types";
import BassTabView from "./BassTabView";

function el(pitches: number[], div: number, rest = false): ScoreElement {
  return { pitches, duration_divisions: div, note_type: "quarter", dots: 0, is_rest: rest, tie_start: false, tie_stop: false, chord: false, tuplet: null };
}

const score: MusicalScore = {
  time_sig: { beats: 4, beat_type: 4 },
  key_fifths: 0,
  divisions: 12,
  meter_source: "test",
  parts: [{ id: "B1", name: "Bass", measures: [{ number: 1, elements: [el([28], 12), el([40], 12), el([45], 12), el([], 12, true)] }] }],
};

describe("BassTabView 四线 TAB 渲染", () => {
  it("渲染四条弦标签 G D A E 与品数（28→0品、40→2品、45→2品）", () => {
    const html = renderToStaticMarkup(<BassTabView score={score} />);
    for (const label of ["G", "D", "A", "E"]) expect(html).toMatch(new RegExp(`<text[^>]*>${label}</text>`));
    expect(html).not.toMatch(/<text[^>]*>e<\/text>/);
    expect(html).toMatch(/<text[^>]*>0<\/text>/);
    expect(html).toMatch(/<text[^>]*>2<\/text>/);
    expect(html).toContain("TAB");
  });

  it("越界音不渲染品数并给出拒绝标记", () => {
    const outOfRange: MusicalScore = { ...score, parts: [{ id: "B1", name: "Bass", measures: [{ number: 1, elements: [el([68, 28], 12)] }] }] };
    const html = renderToStaticMarkup(<BassTabView score={outOfRange} />);
    expect(html).toMatch(/<text[^>]*>0<\/text>/);
    expect(html).not.toMatch(/<text[^>]*>24<\/text>/);
    expect(html).toContain("data-rejected");
  });

  it("选中元素高亮；编辑标记渲染", () => {
    const html = renderToStaticMarkup(<BassTabView score={score} selected={{ p: 0, m: 0, e: 1 }} editedKeys={new Set(["0:0:2"])} />);
    expect(html).toContain("data-selected");
    expect(html).toContain("data-edited");
  });

  it("播放光标按 tick 定位", () => {
    const html = renderToStaticMarkup(<BassTabView score={score} playheadBeats={1} />);
    expect(html).toContain("data-playhead");
  });

  it("空谱返回 null", () => {
    const empty: MusicalScore = { ...score, parts: [] };
    expect(renderToStaticMarkup(<BassTabView score={empty} />)).toBe("");
  });
});