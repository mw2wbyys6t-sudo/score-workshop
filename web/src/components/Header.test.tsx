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

  it("merges the former 3D fingering and learning views into one learning tab", () => {
    const html = render({ view: "learn" });
    expect(html).not.toContain("3D 指法");
    expect(html).toMatch(/<button[^>]*aria-current="page"[^>]*>学习模式<\/button>/);
    expect(html.match(/<button[^>]*class="seg-btn/g)?.length).toBe(3);
  });

  it("disables export when canExport is false and enables it when true", () => {
    expect(render({ canExport: false })).toMatch(/<button[^>]*aria-label="导出 MusicXML"[^>]*disabled/);
    expect(render({ canExport: true })).not.toMatch(/<button[^>]*aria-label="导出 MusicXML"[^>]*disabled/);
  });

  it("gives the save button an accessible name", () => {
    expect(render()).toMatch(/<button[^>]*>保存<\/button>/);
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