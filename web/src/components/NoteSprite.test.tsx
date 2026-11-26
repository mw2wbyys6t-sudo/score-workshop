import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import NoteSprite from "./NoteSprite";

describe("NoteSprite", () => {
  it("renders an accessible inline svg with a title", () => {
    const html = renderToStaticMarkup(<NoteSprite title="正在解析音频" />);
    expect(html).toContain("<svg");
    expect(html).toContain('role="img"');
    expect(html).toContain("<title>正在解析音频</title>");
    expect(html).toContain('aria-label="正在解析音频"');
  });

  it("references no external resources", () => {
    const html = renderToStaticMarkup(<NoteSprite title="装饰音符" />);
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/<image/);
    expect(html).not.toMatch(/xlink:href/);
    expect(html).not.toMatch(/url\(/);
  });
});