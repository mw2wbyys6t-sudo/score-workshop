import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PanelLoading from "./PanelLoading";

describe("PanelLoading 玻璃风格懒加载占位", () => {
  it("渲染中文加载文案与旋转指示器（保留现有 sw-spin 风格）", () => {
    const html = renderToStaticMarkup(<PanelLoading label="正在加载 3D 乐器舞台…" />);
    expect(html).toContain("正在加载 3D 乐器舞台…");
    expect(html).toContain("sw-spin");
    expect(html).toContain('role="status"');
  });

  it("玻璃风格：半透明背景 + backdrop blur", () => {
    const html = renderToStaticMarkup(<PanelLoading label="正在加载乐谱渲染…" />);
    expect(html).toContain("backdrop-filter:blur(14px)");
    expect(html).toContain("rgba(255,255,255,.72)");
  });

  it("minHeight 可配以保持布局稳定", () => {
    const html = renderToStaticMarkup(<PanelLoading label="加载中" minHeight={320} />);
    expect(html).toContain("min-height:320px");
  });
});