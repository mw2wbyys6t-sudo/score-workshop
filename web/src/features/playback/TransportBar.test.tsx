import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ActiveState, TransportState } from "../../lib/ensembleTransport";
import type { PlaybackController } from "./usePlaybackController";
import TransportBar from "./TransportBar";

interface ElementProps {
  children?: ReactNode;
  onClick?: () => void;
  onChange?: (event: { target: { value: string } }) => void;
  disabled?: boolean;
  type?: string;
  min?: number;
  max?: number;
  step?: number;
  value?: number;
  role?: string;
  "aria-live"?: string;
}

function elements(node: ReactNode): ElementProps[] {
  return Children.toArray(node).flatMap((child) => {
    if (!isValidElement<ElementProps>(child)) return [];
    return [child.props, ...elements(child.props.children)];
  });
}

function controller(over: Partial<PlaybackController> = {}): PlaybackController {
  const state: TransportState = { status: "idle", tick: 0, rate: 1, loop: null, metronome: false, error: null };
  return {
    state,
    active: null,
    drumOnsets: [],
    animationRevision: 0,
    consumeAnimationEvents: vi.fn(() => []),
    registerAnimationConsumer: vi.fn(() => () => {}),
    canPlay: true,
    durationTick: 1920,
    play: vi.fn(async () => {}),
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
    seek: vi.fn(),
    setRate: vi.fn(),
    setLoop: vi.fn(),
    setMetronome: vi.fn(),
    applyProject: vi.fn(),
    consumeDrumOnset: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    transportSeconds: vi.fn(() => 0),
    ...over,
  };
}

function render(value: PlaybackController) {
  return renderToStaticMarkup(<TransportBar controller={value} />);
}

function namedButton(node: ReactNode, text: string): ElementProps {
  const direct = elements(node).find((props) =>
    props.onClick && renderToStaticMarkup(<button onClick={props.onClick}>{props.children}</button>).includes(text),
  );
  expect(direct, text).toBeDefined();
  expect(direct!.onClick, text).toBeTypeOf("function");
  return direct!;
}

describe("TransportBar", () => {
  it("exposes the single shared transport region with its contract label", () => {
    const html = render(controller());
    expect(html).toContain('role="region" aria-label="共享播放器"');
    expect(html).not.toContain('aria-label="全局播放器"');
  });

  it("disables empty projects and exposes the real tick range and position", () => {
    const value = controller({ canPlay: false, durationTick: 0, state: { status: "stopped", tick: 0, rate: 1, loop: null, metronome: false, error: null } });
    const html = render(value);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>▶ 播放<\/button>/);
    expect(html).toMatch(/<input[^>]*type="range"[^>]*disabled=""/);
    expect(html).toContain('max="0"');
    expect(html).toContain('value="0"');
    expect(html).toContain("0 / 0");
  });

  it("maps playing, paused and ended states to real handlers", async () => {
    const playing = controller({ state: { status: "playing", tick: 480, rate: 1, loop: null, metronome: false, error: null } });
    const paused = controller({ state: { ...playing.state, status: "paused" } });
    const ended = controller({ state: { ...playing.state, status: "ended", tick: 1920 } });
    expect(render(playing)).toContain("暂停");
    expect(render(paused)).toContain("继续");
    expect(render(ended)).toContain("重播");
    expect(render(playing)).toContain('min="0"');
    expect(render(playing)).toContain('max="1920"');
    expect(render(playing)).toContain('step="1"');
    expect(render(playing)).toContain('value="480"');
    expect(render(playing)).toContain('aria-live="off"');

    namedButton(TransportBar({ controller: playing }), "暂停").onClick!();
    namedButton(TransportBar({ controller: paused }), "继续").onClick!();
    await namedButton(TransportBar({ controller: ended }), "重播").onClick!();
    namedButton(TransportBar({ controller: playing }), "停止").onClick!();
    expect(playing.pause).toHaveBeenCalledOnce();
    expect(paused.resume).toHaveBeenCalledOnce();
    expect(ended.play).toHaveBeenCalledWith(0);
    expect(playing.stop).toHaveBeenCalledOnce();
  });

  it("forwards rate and seek values and announces transport errors", () => {
    const value = controller({ state: { status: "paused", tick: 480, rate: 0.75, loop: null, metronome: false, error: "采样加载失败" } });
    const tree = TransportBar({ controller: value });
    const range = elements(tree).find((props) => props.type === "range");
    const rate = elements(tree).find((props) => !props.type && props.onChange);
    expect(range?.onChange).toBeTypeOf("function");
    expect(rate?.onChange).toBeTypeOf("function");
    range!.onChange!({ target: { value: "960" } });
    rate!.onChange!({ target: { value: "1.25" } });
    expect(value.seek).toHaveBeenCalledWith(960);
    expect(value.setRate).toHaveBeenCalledWith(1.25);
    const html = render(value);
    expect(html).toContain('role="alert"');
    expect(html).toContain("采样加载失败");
  });

  it("does not put creation, persistence, metronome or loop controls in global transport", () => {
    const active: ActiveState = { notes: [60], drums: [], byKind: { guitar: [60] }, drumOnsets: [] };
    const html = render(controller({ active }));
    for (const text of ["节拍器", "循环", "上传", "保存", "录音", "创作", "音色", "音量"]) expect(html).not.toContain(text);
  });
});
