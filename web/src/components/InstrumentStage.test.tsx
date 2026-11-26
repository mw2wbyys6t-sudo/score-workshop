import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import InstrumentStage from "./InstrumentStage";
import { WEBGL_UNSUPPORTED_MESSAGE } from "../lib/webgl";

const props = {
  instrument: "guitar" as const,
  onInstrumentChange: () => {},
  activeNotes: [],
  onPick: async () => false,
  onDrum: async () => false,
  fingering: [],
};

describe("InstrumentStage WebGL 回退", () => {
  it("WebGL 不可用时舞台区域显示中文 fallback，乐器切换等 UI 仍可用", () => {
    const html = renderToStaticMarkup(<InstrumentStage {...props} />);
    expect(html).toContain(WEBGL_UNSUPPORTED_MESSAGE);
    expect(html).toContain('role="alert"');
    expect(html).toContain("虚拟乐队舞台");
    expect(html).toContain("乐队视角");
    expect(html).toContain("全乐队");
  });

  it("贝斯试听条在 WebGL 不可用时仍渲染（可继续采样试听）", () => {
    const html = renderToStaticMarkup(<InstrumentStage {...props} instrument="bass" />);
    expect(html).toContain(WEBGL_UNSUPPORTED_MESSAGE);
    expect(html).toContain("贝斯采样试听");
  });
});