import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PanelLoading from "./PanelLoading";

describe("PanelLoading 印刷风懒加载占位", () => {
  it("渲染中文加载文案与旋转指示器（保留现有 sw-spin 风格）", () => {
    const html = renderToStaticMarkup(<PanelLoading label="正在加载 3D 乐器舞台…" />);
    expect(html).toContain("正在加载 3D 乐器舞台…");
    expect(html).toContain("sw-spin");
    expect(html).toContain('role="status"');
  });

  it("复用统一的面板皮肤而不是在组件内复制颜色和阴影", () => {
    const html = renderToStaticMarkup(<PanelLoading label="正在加载乐谱渲染…" />);
    expect(html).toContain("panel-loading");
    expect(html).not.toContain("background:#");
    expect(html).not.toContain("box-shadow:");
    expect(html).not.toContain("backdrop-filter");
  });

  it("minHeight 可配以保持布局稳定", () => {
    const html = renderToStaticMarkup(<PanelLoading label="加载中" minHeight={320} />);
    expect(html).toContain("min-height:320px");
  });
});