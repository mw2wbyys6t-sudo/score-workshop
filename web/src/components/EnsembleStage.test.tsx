import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import EnsembleStage from "./EnsembleStage";
import { WEBGL_UNSUPPORTED_MESSAGE } from "../lib/webgl";

const props = {
  focus: "guitar" as const,
  activeNotes: [],
  onPick: async () => false,
  onDrum: async () => false,
  fingering: [],
  hiHatTechnique: "closed" as const,
};

describe("EnsembleStage WebGL 回退", () => {
  it("WebGL 不可用（node/SSR 无 document）时渲染明确中文 fallback，不白屏不抛异常", () => {
    const html = renderToStaticMarkup(<EnsembleStage {...props} />);
    expect(html).toContain(WEBGL_UNSUPPORTED_MESSAGE);
    expect(html).toContain('role="alert"');
    expect(html).not.toContain("<canvas");
  });
});