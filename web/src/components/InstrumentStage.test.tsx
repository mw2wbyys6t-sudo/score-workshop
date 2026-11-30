import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import InstrumentStage from "./InstrumentStage";

const props = {
  instrument: "guitar" as const,
  onInstrumentChange: () => {},
  activeNotes: [],
  onPick: async () => false,
  onDrum: async () => false,
  fingering: [],
};

describe("InstrumentStage 2.5D 舞台", () => {
  it("renders the layered 2.5D stage without depending on WebGL", () => {
    const html = renderToStaticMarkup(<InstrumentStage {...props} />);
    expect(html).toContain("anime-stage");
    expect(html).toContain("2.5D 动漫乐队舞台");
    expect(html).toContain("虚拟乐队舞台");
    expect(html).toContain("乐队视角");
    expect(html).toContain("全乐队");
  });

  it("honors an instrument deep link as the initial stage focus", () => {
    const html = renderToStaticMarkup(<InstrumentStage {...props} instrument="piano" initialFocus="piano" />);
    expect(html).toMatch(/aria-label="乐队视角"[\s\S]*?<button[^>]*aria-pressed="false"[^>]*>全乐队<\/button>/);
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>钢琴<\/button>/);
  });

  it("describes existing bass TAB and drum notation instead of promising them later", () => {
    const html = renderToStaticMarkup(<InstrumentStage {...props} instrument="bass" />);
    expect(html).toContain("贝斯 TAB");
    expect(html).not.toContain("将在后续阶段提供");
  });

  it("keeps the bass audition strip next to the stage", () => {
    const html = renderToStaticMarkup(<InstrumentStage {...props} instrument="bass" />);
    expect(html).toContain("贝斯采样试听");
    expect(html).toContain("anime-stage");
  });

  it("labels the five brand personas in the band view", () => {
    const html = renderToStaticMarkup(<InstrumentStage {...props} />);
    expect(html).toContain('aria-label="舞台人格阵容"');
    for (const name of ["Gemini", "DeepSeek", "Claude", "GPT", "Grok"]) expect(html).toContain(name);
  });
});
