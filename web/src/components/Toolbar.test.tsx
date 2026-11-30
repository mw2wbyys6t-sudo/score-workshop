import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Toolbar from "./Toolbar";
import type { TonePreset } from "../lib/tonePresets";

const props: ComponentProps<typeof Toolbar> = {
  status: "ready",
  errorMsg: "",
  onUpload: vi.fn(),
  onDemo: vi.fn(),
  onRecordToggle: vi.fn(),
  onCompose: vi.fn(),
};

function renderWith(over: Partial<ComponentProps<typeof Toolbar>> = {}) {
  return renderToStaticMarkup(<Toolbar {...props} {...over} />);
}

describe("workspace quick actions", () => {
  it("keeps upload, recording, demo, rule composition, status and errors", () => {
    const html = renderWith({ errorMsg: "解析失败", recordError: "录音失败" });
    expect(html).toContain("选择音频文件");
    expect(html).toContain("● 录音");
    expect(html).toContain("茉莉花");
    expect(html).toContain("创作");
    expect(html).toContain("✓ 已解析");
    expect(html.match(/role="alert"/g)).toHaveLength(2);
  });

  it("does not render transport, mixer, metronome, loop or meter controls", () => {
    const html = renderWith();
    for (const text of ["播放", "暂停", "停止", "速度", "音量", "音色", "节拍器", "循环", "拍号", "小节"]) expect(html).not.toContain(text);
    expect(html).not.toContain("transport-dock");
    expect(html).not.toContain("position:fixed");
    expect(html).toContain("workspace-toolbar");
    expect(html).not.toMatch(/class="workspace-toolbar"[^>]*style="[^"]*background/);
  });

  it("preserves recording states and unavailable demo explanations", () => {
    expect(renderWith({ recordState: "recording", recordSeconds: 7 })).toContain("0:07");
    expect(renderWith({ recordState: "requesting" })).toContain("请求权限");
    const html = renderWith({ audioUploadEnabled: false, microphoneEnabled: false, demoMode: true });
    expect(html).toContain("线上演示不包含音频上传识别");
    expect(html).toContain("线上演示不包含麦克风转谱");
  });

  it("keeps compose toggle state and loading/error status visible", () => {
    expect(renderWith({ composeOpen: true })).toContain('aria-pressed="true"');
    expect(renderWith({ status: "loading" })).toContain("解析中");
    expect(renderWith({ status: "error" })).toContain("处理失败");
  });

  it("shows the extended song library only when a local song is provided", () => {
    expect(renderWith()).not.toContain("扩展曲库");
    const html = renderWith({
      localSongs: [{ id: "five-twenty-am", title: "5:20AM", description: "用户提供音频的本机转谱" }],
      onLocalSong: vi.fn(),
    });
    expect(html).toContain('aria-label="扩展曲库"');
    expect(html).toContain(">5:20AM</option>");
    expect(html).toContain("用户提供音频的本机转谱");
  });
});
