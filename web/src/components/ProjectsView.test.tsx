import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ProjectsView from "./ProjectsView";

const actions = {
  onLoad: vi.fn(),
  onDelete: vi.fn(),
  onBack: vi.fn(),
};

function render(over: Partial<Parameters<typeof ProjectsView>[0]> = {}) {
  return renderToStaticMarkup(
    <ProjectsView projects={[]} loading={false} error={null} {...actions} {...over} />,
  );
}

describe("ProjectsView", () => {
  it("states that projects stay in this browser and do not sync across devices", () => {
    const html = render();
    expect(html).toContain("我的作品");
    expect(html).toContain("仅保存在当前浏览器");
    expect(html).toContain("不会跨设备同步");
  });

  it("lists saved projects with distinct open and delete actions", () => {
    const html = render({
      projects: [{ id: "project-a", title: "茉莉花练习", updatedAt: "2026-11-27T08:00:00.000Z" }],
    });
    expect(html).toContain("茉莉花练习");
    expect(html).toContain('aria-label="打开作品 茉莉花练习"');
    expect(html).toContain('aria-label="删除作品 茉莉花练习"');
  });

  it("announces loading and empty states without fake project rows", () => {
    const loading = render({ loading: true });
    expect(loading).toContain('role="status"');
    expect(loading).toContain("正在读取本地作品");
    expect(loading).not.toContain("project-a");
    const empty = render();
    expect(empty).toContain("还没有保存的作品");
    expect(empty).toContain("在 Header 保存作品");
  });

  it("exposes search, sorting, and the real saved-project count", () => {
    const html = render({
      projects: [
        { id: "project-a", title: "茉莉花练习", updatedAt: "2026-11-27T08:00:00.000Z" },
        { id: "project-b", title: "夜曲", updatedAt: "2026-11-26T08:00:00.000Z" },
      ],
    });
    expect(html).toContain('aria-label="搜索作品"');
    expect(html).toContain('aria-label="作品排序"');
    expect(html).toContain("2 个作品");
  });

  it("surfaces local storage errors and disables deletion only for the active row", () => {
    const html = render({
      projects: [{ id: "project-a", title: "作品 A", updatedAt: "2026-11-27T08:00:00.000Z" }],
      deletingId: "project-a",
      error: "本地读取失败",
    });
    expect(html).toContain('role="alert"');
    expect(html).toContain("本地读取失败");
    expect(html).toMatch(/aria-label="删除作品 作品 A"[^>]*disabled/);
  });

  it("embeds as a section without nested main, h1, back or empty-state creation actions", () => {
    const html = render({ embedded: true });
    expect(html).toContain('<section class="projects-view"');
    expect(html).toContain("<h2");
    expect(html).not.toContain("<main");
    expect(html).not.toContain("<h1");
    expect(html).not.toContain("返回工作台");
    expect(html).not.toContain("去创作第一个作品");
  });

  it("retains standalone main, h1 and back semantics", () => {
    const html = render();
    expect(html).toContain('<main class="projects-view"');
    expect(html).toContain("<h1");
    expect(html).toContain("返回工作台");
  });
});
