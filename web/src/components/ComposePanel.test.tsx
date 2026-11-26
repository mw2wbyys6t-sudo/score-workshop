import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ComposePanel from "./ComposePanel";
import { DEFAULT_COMPOSE_PARAMS } from "../lib/composer";

const props: ComponentProps<typeof ComposePanel> = {
  params: DEFAULT_COMPOSE_PARAMS,
  onChange: vi.fn(),
  onGenerate: vi.fn(),
  onClose: vi.fn(),
};

function render(over: Partial<ComponentProps<typeof ComposePanel>> = {}) {
  return renderToStaticMarkup(<ComposePanel {...props} {...over} />);
}

describe("ComposePanel disclosure", () => {
  it("labels the feature as rule-based, not an AI model", () => {
    const html = render();
    expect(html).toContain("规则生成 · 非 AI 模型");
    // required micro copy uses the ink2 guard class
    expect(html).toMatch(/class="micro"[^>]*>规则生成 · 非 AI 模型/);
    expect(html).toContain("compose-note");
  });

  it("renders as a glass panel", () => {
    const html = render();
    expect(html).toContain("compose-panel");
    expect(html).toContain("panel");
  });
});

describe("ComposePanel controls", () => {
  it("exposes labelled, named controls for every parameter", () => {
    const html = render();
    for (const id of ["compose-mode", "compose-tonic", "compose-style", "compose-meter", "compose-bpm", "compose-measures", "compose-seed"]) {
      expect(html, id).toContain(`id="${id}"`);
      expect(html, `label ${id}`).toContain(`for="${id}"`);
      expect(html, `name ${id}`).toContain(`name="${id}"`);
    }
  });

  it("offers the three modes and three styles with the default selected", () => {
    const html = render();
    expect(html).toContain('<option value="major" selected="">大调</option>');
    expect(html).toContain('<option value="minor">小调</option>');
    expect(html).toContain('<option value="pentatonic">五声</option>');
    expect(html).toContain('<option value="lyrical" selected="">抒情</option>');
    expect(html).toContain('<option value="cheerful">欢快</option>');
    expect(html).toContain('<option value="march">进行曲</option>');
  });

  it("reflects the current params in meter, bpm, measures and seed", () => {
    const html = render({ params: { ...DEFAULT_COMPOSE_PARAMS, beats: 6, beatType: 8, bpm: 90, measures: 12, seed: 99 } });
    expect(html).toContain('<option value="6/8" selected="">6/8</option>');
    expect(html).toMatch(/id="compose-bpm"[^>]*value="90"/);
    expect(html).toMatch(/id="compose-measures"[^>]*value="12"/);
    expect(html).toMatch(/id="compose-seed"[^>]*value="99"/);
  });

  it("has a primary generate button and a close control", () => {
    const html = render();
    expect(html).toMatch(/<button[^>]*btn-primary[^>]*>生成乐谱/);
    expect(html).toContain('aria-label="关闭创作面板"');
  });
});