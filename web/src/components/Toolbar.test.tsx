import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Toolbar from "./Toolbar";
import type { TonePreset } from "../lib/tonePresets";

const props: ComponentProps<typeof Toolbar> = {
  status: "ready",
  errorMsg: "",
  bpm: 120,
  beatsPerBar: 4,
  isPlaying: false,
  onUpload: vi.fn(),
  onPlay: vi.fn(),
  onStop: vi.fn(),
  onDemo: vi.fn(),
  rate: 1,
  onRate: vi.fn(),
  volume: 0.9,
  onVolume: vi.fn(),
  tonePreset: "natural",
  onTonePreset: vi.fn(),
  metronome: false,
  onMetronome: vi.fn(),
  loop: false,
  onLoop: vi.fn(),
};

function render(preset: TonePreset) {
  return renderToStaticMarkup(<Toolbar {...props} tonePreset={preset} />);
}

function toneOptions(html: string) {
  const selector = html.match(/<select id="tone-preset"[^>]*>([\s\S]*?)<\/select>/)?.[1];
  expect(selector).toBeDefined();
  return [...selector!.matchAll(/<option value="([^"]+)"(?: selected="")?>([^<]+)<\/option>/g)]
    .map(([, value, label]) => [value, label]);
}

describe("toolbar tone preset", () => {
  it.each([
    ["raw", "原声"], ["natural", "自然"], ["room", "房间"],
  ] as const)("renders stable accessible %s option", (value, label) => {
    const html = render(value);
    expect(html).toMatch(/<label[^>]*for="tone-preset"[^>]*>音色<select/);
    expect(html).toContain('id="tone-preset"');
    expect(html).toContain('name="tone-preset"');
    expect(html).toContain(`<option value="${value}" selected="">${label}</option>`);
    expect(toneOptions(html)).toEqual([["raw", "原声"], ["natural", "自然"], ["room", "房间"]]);
  });

  it("defaults the app-facing natural option and keeps volume separate", () => {
    const html = render("natural");
    expect(html).toContain('<option value="natural" selected="">自然</option>');
    expect(html).toContain('id="playback-volume"');
    expect(html).toContain('value="0.9"');
  });
});

function renderWith(over: Partial<ComponentProps<typeof Toolbar>>) {
  return renderToStaticMarkup(<Toolbar {...props} {...over} />);
}

describe("toolbar status chip", () => {
  it("shows ready with high-contrast success text", () => {
    const html = renderWith({ status: "ready" });
    expect(html).toContain("✓ 已解析");
    expect(html).toMatch(/color:#047857/i);
  });

  it("shows error with an icon and high-contrast accent text", () => {
    const html = renderWith({ status: "error", errorMsg: "boom" });
    expect(html).toContain("! 处理失败");
    expect(html).toMatch(/color:#be123c/i);
  });

  it("shows idle and loading with icon + text, not color alone", () => {
    expect(renderWith({ status: "idle" })).toContain("⬆ 待上传");
    expect(renderWith({ status: "loading" })).toContain("⏳ 解析中");
  });
});

describe("toolbar microphone recording", () => {
  const toggle = vi.fn();

  it("renders an accessible record toggle only when a handler is provided", () => {
    expect(renderWith({})).not.toContain("btn-record");
    const html = renderWith({ onRecordToggle: toggle });
    expect(html).toContain("btn-record");
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("● 录音");
    expect(html).toContain('title="麦克风录音（最长 30 秒）"');
  });

  it("recording state presses the button, shows stop label and a live status chip", () => {
    const html = renderWith({ onRecordToggle: toggle, recordState: "recording", recordSeconds: 7 });
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("■ 停止录音");
    expect(html).toContain('role="status"');
    expect(html).toContain("录音中");
    expect(html).toContain("0:07");
    expect(html).toContain("0:30");
    expect(html).toContain("record-dot");
  });

  it("disables the toggle while requesting permission, saving, or parsing", () => {
    for (const over of [
      { recordState: "requesting" as const },
      { recordState: "stopping" as const },
      { status: "loading" as const },
    ]) {
      expect(renderWith({ onRecordToggle: toggle, ...over })).toMatch(/<button[^>]*btn-record[^>]*disabled=""/);
    }
    expect(renderWith({ onRecordToggle: toggle, recordState: "requesting" })).toContain("请求权限…");
    expect(renderWith({ onRecordToggle: toggle, recordState: "stopping" })).toContain("保存中…");
  });

  it("disables unavailable server audio input in the online demo and explains why", () => {
    const html = renderWith({
      onRecordToggle: toggle,
      audioUploadEnabled: false,
      microphoneEnabled: false,
      demoMode: true,
      status: "idle",
    });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>⬆ 上传<\/button>/);
    expect(html).toContain('title="线上演示不包含音频上传识别，请使用本地完整版"');
    expect(html).toMatch(/<button[^>]*btn-record[^>]*disabled=""[^>]*title="线上演示不包含麦克风转谱，请使用本地完整版"/);
    expect(html).toContain("♪ 演示曲");
  });

  it("renders record errors as a high-contrast alert", () => {
    const html = renderWith({ onRecordToggle: toggle, recordError: "麦克风权限被拒绝。请允许后重试。" });
    expect(html).toContain('role="alert"');
    expect(html).toContain("麦克风权限被拒绝");
    expect(html).toMatch(/color:#be123c/i);
  });

  it("keeps the record alert separate from the upload error alert", () => {
    const html = renderWith({ errorMsg: "boom", recordError: "录音失败" });
    expect(html.match(/role="alert"/g)).toHaveLength(2);
  });
});

describe("toolbar compose entry", () => {
  it("renders a compose toggle only when a handler is provided", () => {
    expect(renderWith({})).not.toContain("compose-toggle");
    const html = renderWith({ onCompose: vi.fn() });
    expect(html).toContain("compose-toggle");
    expect(html).toContain("创作");
    expect(html).toContain('aria-pressed="false"');
  });

  it("presses the toggle when the compose panel is open", () => {
    const html = renderWith({ onCompose: vi.fn(), composeOpen: true });
    expect(html).toContain('aria-pressed="true"');
  });
});
