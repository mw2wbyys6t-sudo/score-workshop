import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import WebGLFallback from "./WebGLFallback";
import { WEBGL_UNSUPPORTED_MESSAGE, WEBGL_CONTEXT_LOST_MESSAGE } from "../lib/webgl";

describe("WebGLFallback 中文回退面板", () => {
  it("渲染明确中文提示且带 role=alert（不白屏）", () => {
    const html = renderToStaticMarkup(<WebGLFallback message={WEBGL_UNSUPPORTED_MESSAGE} />);
    expect(html).toContain(WEBGL_UNSUPPORTED_MESSAGE);
    expect(html).toContain('role="alert"');
  });

  it("上下文丢失文案可渲染", () => {
    const html = renderToStaticMarkup(<WebGLFallback message={WEBGL_CONTEXT_LOST_MESSAGE} />);
    expect(html).toContain(WEBGL_CONTEXT_LOST_MESSAGE);
  });

  it("提供 onRetry 时渲染重试按钮", () => {
    const html = renderToStaticMarkup(<WebGLFallback message={WEBGL_CONTEXT_LOST_MESSAGE} onRetry={vi.fn()} />);
    expect(html).toContain("<button");
    expect(html).toContain("重试");
  });

  it("无 onRetry 时不渲染重试按钮", () => {
    const html = renderToStaticMarkup(<WebGLFallback message={WEBGL_UNSUPPORTED_MESSAGE} />);
    expect(html).not.toContain("<button");
  });
});