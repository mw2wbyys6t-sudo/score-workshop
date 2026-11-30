import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Header from "./Header";

const props: ComponentProps<typeof Header> = {
  view: "workspace",
  onView: vi.fn(),
  onUndo: vi.fn(),
  onRedo: vi.fn(),
  onSave: vi.fn(),
  onExport: vi.fn(),
  canUndo: false,
  canRedo: false,
  saved: false,
  canExport: false,
};

function render(over: Partial<ComponentProps<typeof Header>> = {}) {
  return renderToStaticMarkup(<Header {...props} {...over} />);
}

describe("Header navigation and project state", () => {
  it("marks the active view with aria-current=page", () => {
    const html = render({ view: "score" });
    expect(html).toMatch(/<button[^>]*aria-current="page"[^>]*>乐谱编辑<\/button>/);
  });

  it("uses the selected headphones woman artwork as the workbench brand mark", () => {
    const html = render();
    expect(html).toContain('class="header-brand-mark"');
    expect(html).toContain('src="/brand/creator-workshop-headphones-woman-selected-icon-128.png"');
    expect(html).not.toContain("grad.primary");
  });

  it("exposes the workshop identity as the page heading", () => {
    const html = render();
    expect(html).toMatch(/<h1[^>]*>[\s\S]*?创乐工坊[\s\S]*?<\/h1>/);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
  });

  it("has exactly three top-level destinations and keeps projects inside workspace", () => {
    const html = render({ view: "workspace" });
    const nav = html.match(/<nav[^>]*aria-label="主导航"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    expect(nav.match(/class="app-nav-link/g)).toHaveLength(3);
    expect(nav).not.toContain("我的作品");
    for (const label of ["工作台", "乐谱编辑", "学习模式"]) expect(nav).toContain(label);
  });

  it("uses the same brand, tab navigation and action hierarchy as the landing header", () => {
    const html = render({ view: "workspace" });
    expect(html).toContain('class="app-header"');
    expect(html).toContain('class="app-header-start"');
    expect(html).toContain('class="app-nav"');
    expect(html).toContain('class="app-actions"');
    expect(html).toMatch(/class="app-nav-link"[^>]*aria-current="page"/);
    expect(html).toMatch(/<button[^>]*class="btn btn-primary app-save"[^>]*>保存<\/button>/);
  });

  it("disables export when canExport is false and enables it when true", () => {
    expect(render({ canExport: false })).toMatch(/<button[^>]*aria-label="导出 MusicXML"[^>]*disabled/);
    expect(render({ canExport: true })).not.toMatch(/<button[^>]*aria-label="导出 MusicXML"[^>]*disabled/);
  });

  it("gives the save button an accessible name", () => {
    expect(render()).toMatch(/<button[^>]*>保存<\/button>/);
  });

  it("shows the current project title when provided", () => {
    expect(render({ projectTitle: "茉莉花练习" })).toContain("茉莉花练习");
  });

  it("shows 未保存 / 已保存 according to the saved state", () => {
    expect(render({ saved: false })).toContain("未保存");
    expect(render({ saved: true })).toContain("已保存");
  });

  it("announces save-state changes through a polite live region", () => {
    expect(render()).toMatch(/aria-live="polite"/);
  });

  it("renders an enabled MIDI export button when handler provided and canExportMidi", () => {
    const html = render({ onExportMidi: vi.fn(), canExportMidi: true });
    expect(html).toContain('aria-label="导出 MIDI"');
    expect(html).not.toMatch(/<button[^>]*aria-label="导出 MIDI"[^>]*disabled/);
  });

  it("disables MIDI export when canExportMidi is false", () => {
    const html = render({ onExportMidi: vi.fn(), canExportMidi: false });
    expect(html).toMatch(/<button[^>]*aria-label="导出 MIDI"[^>]*disabled/);
  });

  it("omits the MIDI button entirely without a handler (backward compatible)", () => {
    expect(render()).not.toContain("导出 MIDI");
  });
});

const REMOTE_SAVE_ERROR = "已保存到本地 IndexedDB；服务器同步失败：Task3 controlled remote sync failure";
const LOCAL_SAVE_ERROR = "本地保存失败：Task3 controlled local persistence failure";

function alertText(html: string) {
  return html.match(/<(\w+)[^>]*role="alert"[^>]*>([\s\S]*?)<\/\1>/)?.[2] ?? "";
}

describe("Header save failure visibility", () => {
  it("renders the repository save error inside role=alert", () => {
    expect(alertText(render({ saveError: REMOTE_SAVE_ERROR }))).toContain(REMOTE_SAVE_ERROR);
    expect(alertText(render({ saveError: LOCAL_SAVE_ERROR }))).toContain(LOCAL_SAVE_ERROR);
  });

  it("says 保存异常 instead of 已保存 when remote sync fails after local persistence", () => {
    const html = render({ saved: true, saveError: REMOTE_SAVE_ERROR });
    expect(html).toMatch(/<span aria-live="polite">保存异常<\/span>/);
    expect(html).not.toContain("· 已保存");
  });

  it("says 保存异常 for a local save failure", () => {
    const html = render({ saved: false, saveError: LOCAL_SAVE_ERROR });
    expect(html).toMatch(/<span aria-live="polite">保存异常<\/span>/);
    expect(html).not.toMatch(/<span aria-live="polite">未保存<\/span>/);
  });

  it("keeps saved/unsaved copy and renders no alert without an error", () => {
    expect(render({ saved: true })).toMatch(/<span aria-live="polite">已保存<\/span>/);
    expect(render({ saved: false })).toMatch(/<span aria-live="polite">未保存<\/span>/);
    const cases: Partial<ComponentProps<typeof Header>>[] = [{}, { saveError: null }, { saveError: "" }];
    for (const over of cases) {
      expect(render(over)).not.toContain('role="alert"');
      expect(render(over)).not.toContain("保存异常");
    }
  });
});
