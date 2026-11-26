import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import FollowPanel from "./FollowPanel";
import { buildTargets, feed, initFollow } from "../lib/follow";
import type { BeatInfo, MusicalScore, ScoreElement } from "../types";

function el(pitches: number[], is_rest = false): ScoreElement {
  return { pitches, duration_divisions: 12, note_type: "quarter", dots: 0, is_rest, tie_start: false, tie_stop: false, chord: pitches.length > 1, tuplet: null };
}
function score(): MusicalScore {
  return {
    time_sig: { beats: 4, beat_type: 4 }, key_fifths: 0, divisions: 12, meter_source: "user",
    parts: [{ id: "P1", name: "Guitar", measures: [
      { number: 1, elements: [el([60]), el([62, 67])] },
      { number: 2, elements: [el([64])] },
    ] }],
  };
}
const beat60: BeatInfo = { beats: [], downbeats: [], bpm: 60, beats_per_bar: 4 };

const targets = buildTargets(score(), beat60);
function session() {
  let s = feed(initFollow(), targets, null, 1000);
  s = feed(s, targets, 60, 1000); // hit
  s = feed(s, targets, 65, 1300); // miss
  s = feed(s, targets, 62, 2600); // late + 和弦部分覆盖
  return s;
}

const props: ComponentProps<typeof FollowPanel> = {
  active: true,
  onToggle: vi.fn(),
  disabled: false,
  state: session(),
  targets,
  current: targets[2],
  error: null,
  listening: true,
};

function render(over: Partial<ComponentProps<typeof FollowPanel>> = {}) {
  return renderToStaticMarkup(<FollowPanel {...props} {...over} />);
}

describe("FollowPanel practice feedback", () => {
  it("renders as a glass panel with an ink2 micro label", () => {
    const html = render();
    expect(html).toContain("follow-panel");
    expect(html).toContain("panel");
    expect(html).toMatch(/class="micro"[^>]*>跟弹判定/);
  });

  it("exposes the toggle with aria-pressed and an accessible label", () => {
    expect(render()).toMatch(/aria-label="停止跟弹"[^>]*aria-pressed="true"/);
    expect(render({ active: false })).toMatch(/aria-label="开始跟弹"[^>]*aria-pressed="false"/);
  });

  it("shows hit rate, coverage and streak with icon+text (not color alone)", () => {
    const html = render();
    expect(html).toContain("命中率");
    expect(html).toContain("67%"); // 2 成功 / 3 判定
    expect(html).toContain("覆盖度");
    expect(html).toContain("50%"); // (1 + 0 + 0.5) / 3
    expect(html).toContain("连击");
    expect(html).toMatch(/[⚡★●]/); // 图标 + 文字
  });

  it("labels late/early attempts with text", () => {
    const html = render();
    expect(html).toContain("偏晚 1");
    expect(html).toContain("偏早 0");
    expect(html).toContain("⏱ 偏晚"); // 最近一次判定文字反馈
  });

  it("shows early feedback text when the last attempt was early", () => {
    let s = feed(initFollow(), targets, null, 1000);
    s = feed(s, targets, 60, 1000);
    s = feed(s, targets, 62, 1600);
    const html = render({ state: s, current: targets[2] });
    expect(html).toContain("⏱ 偏早");
    expect(html).toContain("偏早 1");
  });

  it("shows duration compliance counters", () => {
    let s = feed(initFollow(), targets, null, 1000);
    s = feed(s, targets, 60, 1000);
    s = feed(s, targets, null, 1500);
    const html = render({ state: s, current: targets[1] });
    expect(html).toContain("时值达标");
    expect(html).toContain("1/1");
  });

  it("lists every chord tone for a polyphonic target", () => {
    const html = render({ current: targets[1] });
    expect(html).toContain("D4");
    expect(html).toContain("G4");
    expect(html).toContain("任一音");
  });

  it("keeps the single-note target display", () => {
    const html = render();
    expect(html).toContain("E4");
  });
});