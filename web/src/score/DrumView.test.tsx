import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MusicEvent } from "../lib/musicIr";
import DrumView from "./DrumView";

const events: MusicEvent[] = [
  { id: "k1", type: "drum", trackId: "D1", tick: 0, durationTicks: 240, piece: "kick", technique: "center", velocity: 110 },
  { id: "s1", type: "drum", trackId: "D1", tick: 480, durationTicks: 240, piece: "snare", technique: "center-top", velocity: 100 },
  { id: "hc1", type: "drum", trackId: "D1", tick: 0, durationTicks: 120, piece: "hi-hat", technique: "closed", velocity: 90 },
  { id: "ho1", type: "drum", trackId: "D1", tick: 240, durationTicks: 120, piece: "hi-hat", technique: "open", velocity: 95 },
];

describe("DrumView 鼓谱渲染", () => {
  it("按片名行渲染打击点（data-articulation 标记）", () => {
    const html = renderToStaticMarkup(<DrumView events={events} />);
    expect(html).toContain("底鼓");
    expect(html).toContain("军鼓");
    expect(html).toContain("闭镲");
    expect(html).toContain("开镲");
    expect(html).toContain('data-articulation="kick-center"');
    expect(html).toContain('data-articulation="snare-center-top"');
  });

  it("hi-hat 演奏法视觉区分：闭镲 ×，开镲 ×+圈", () => {
    const html = renderToStaticMarkup(<DrumView events={events} />);
    expect(html).toContain('data-articulation="hi-hat-closed"');
    expect(html).toContain('data-articulation="hi-hat-open"');
    expect(html).toContain('data-hihat="closed"');
    expect(html).toContain('data-hihat="open"');
    // 开镲附加圈标记
    expect(html).toMatch(/data-hihat="open"[^>]*>.*?<circle/s);
  });

  it("播放光标渲染", () => {
    const html = renderToStaticMarkup(<DrumView events={events} playheadBeats={1} />);
    expect(html).toContain("data-playhead");
  });

  it("无事件时显示空态提示但仍渲染片名行", () => {
    const html = renderToStaticMarkup(<DrumView events={[]} />);
    expect(html).toContain("暂无鼓事件");
    expect(html).toContain("底鼓");
  });
});