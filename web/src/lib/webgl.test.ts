import { afterEach, describe, expect, it, vi } from "vitest";
import { isWebGLAvailable, WEBGL_UNSUPPORTED_MESSAGE, WEBGL_CONTEXT_LOST_MESSAGE } from "./webgl";

afterEach(() => vi.unstubAllGlobals());

function stubCanvas(getContext: (type: string) => unknown) {
  vi.stubGlobal("document", { createElement: () => ({ getContext }) });
}

describe("isWebGLAvailable 纯 guard", () => {
  it("无 document（SSR/node）返回 false，不抛异常", () => {
    expect(isWebGLAvailable()).toBe(false);
  });

  it("webgl2 可用返回 true", () => {
    stubCanvas((type) => (type === "webgl2" ? {} : null));
    expect(isWebGLAvailable()).toBe(true);
  });

  it("仅 webgl 可用返回 true", () => {
    stubCanvas((type) => (type === "webgl" ? {} : null));
    expect(isWebGLAvailable()).toBe(true);
  });

  it("所有上下文类型都不可用返回 false", () => {
    stubCanvas(() => null);
    expect(isWebGLAvailable()).toBe(false);
  });

  it("getContext 抛异常时返回 false（驱动禁用/隐私模式）", () => {
    stubCanvas(() => { throw new Error("blocked"); });
    expect(isWebGLAvailable()).toBe(false);
  });

  it("createElement 抛异常时返回 false", () => {
    vi.stubGlobal("document", { createElement: () => { throw new Error("no dom"); } });
    expect(isWebGLAvailable()).toBe(false);
  });
});

describe("WebGL 中文提示文案", () => {
  it("不可用与上下文丢失文案明确且不同", () => {
    expect(WEBGL_UNSUPPORTED_MESSAGE).toMatch(/WebGL/);
    expect(WEBGL_CONTEXT_LOST_MESSAGE).toMatch(/WebGL/);
    expect(WEBGL_UNSUPPORTED_MESSAGE).not.toBe(WEBGL_CONTEXT_LOST_MESSAGE);
    expect(WEBGL_UNSUPPORTED_MESSAGE.length).toBeGreaterThan(10);
    expect(WEBGL_CONTEXT_LOST_MESSAGE.length).toBeGreaterThan(10);
  });
});