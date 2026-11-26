import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PracticePanel from "./PracticePanel";
import { initTrainer, loopCompleted } from "../lib/practiceTrainer";
import type { LoopBounds } from "../lib/practiceLoop";

const bounds: LoopBounds = { fromSec: 2, toSec: 6, fromMeasure: 2, toMeasure: 3 };

const props: ComponentProps<typeof PracticePanel> = {
  measureCount: 4,
  loopRange: { fromMeasure: 2, toMeasure: 3 },
  onLoopRange: vi.fn(),
  loop: true,
  bounds,
  trainer: loopCompleted(initTrainer({ startRate: 0.5, targetRate: 1, step: 0.25 }), true),
  trainerOn: true,
  onTrainerToggle: vi.fn(),
  onTrainerConfig: vi.fn(),
  disabled: false,
};

function render(over: Partial<ComponentProps<typeof PracticePanel>> = {}) {
  return renderToStaticMarkup(<PracticePanel {...props} {...over} />);
}

describe("PracticePanel loop range", () => {
  it("renders as a glass panel with an ink2 micro label", () => {
    const html = render();
    expect(html).toContain("practice-panel");
    expect(html).toContain("panel");
    expect(html).toMatch(/class="micro"[^>]*>练习循环/);
    expect(html).toContain("practice-note");
  });

  it("exposes labelled from/to measure selects with the current range", () => {
    const html = render();
    for (const id of ["practice-loop-from", "practice-loop-to"]) {
      expect(html, id).toContain(`id="${id}"`);
      expect(html, `label ${id}`).toContain(`for="${id}"`);
      expect(html, `aria ${id}`).toMatch(new RegExp(`id="${id}"[^>]*aria-label=`));
    }
    expect(html).toMatch(/id="practice-loop-from"[^>]*>.*<option value="2" selected="">2<\/option>/s);
    expect(html).toMatch(/id="practice-loop-to"[^>]*>.*<option value="3" selected="">3<\/option>/s);
    expect(html).toContain('<option value="4">4</option>');
  });

  it("offers a full-score reset with aria-pressed state", () => {
    expect(render()).toMatch(/aria-label="循环全曲"[^>]*aria-pressed="false"/);
    expect(render({ loopRange: null })).toMatch(/aria-label="循环全曲"[^>]*aria-pressed="true"/);
  });

  it("shows the computed seconds window and loop coordination hint", () => {
    const html = render();
    expect(html).toContain("2.0s");
    expect(html).toContain("6.0s");
    expect(html).toContain("循环开");
    expect(render({ loop: false })).toContain("循环关");
  });

  it("disables range controls without a score", () => {
    const html = render({ disabled: true, measureCount: 0, loopRange: null, bounds: null });
    expect(html).toMatch(/id="practice-loop-from"[^>]*disabled/);
    expect(html).toMatch(/aria-label="循环全曲"[^>]*disabled/);
  });
});

describe("PracticePanel speed trainer", () => {
  it("shows current and target rate with progress", () => {
    const html = render();
    expect(html).toContain("0.75×");
    expect(html).toContain("1×");
    expect(html).toMatch(/role="progressbar"[^>]*aria-valuenow="50"/);
    expect(html).toContain("成功循环 1");
  });

  it("exposes start/target/step selects with accessible labels", () => {
    const html = render();
    for (const id of ["practice-trainer-start", "practice-trainer-target", "practice-trainer-step"]) {
      expect(html, id).toContain(`id="${id}"`);
      expect(html, `label ${id}`).toContain(`for="${id}"`);
    }
    expect(html).toMatch(/id="practice-trainer-start"[^>]*>.*<option value="0.5" selected="">0.5×<\/option>/s);
  });

  it("toggles training with aria-pressed and shows a done badge at target", () => {
    expect(render()).toMatch(/aria-label="停止变速训练"[^>]*aria-pressed="true"/);
    expect(render({ trainerOn: false })).toMatch(/aria-label="开始变速训练"[^>]*aria-pressed="false"/);
    const done = loopCompleted(loopCompleted(loopCompleted(initTrainer({ startRate: 0.5, targetRate: 1, step: 0.25 }), true), true), true);
    expect(render({ trainer: done })).toContain("已达目标速度");
  });

  it("disables trainer controls without a score", () => {
    const html = render({ disabled: true });
    expect(html).toMatch(/aria-label="停止变速训练"[^>]*disabled/);
    expect(html).toMatch(/id="practice-trainer-start"[^>]*disabled/);
  });
});