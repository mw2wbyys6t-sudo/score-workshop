import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Sparkle, SoundRings, StageBeams } from "./AccentMotifs";

describe("AccentMotifs", () => {
  it.each([[Sparkle], [SoundRings], [StageBeams]])("renders accessible inline svg without external refs", (M) => {
    const html = renderToStaticMarkup(<M title="装饰" />);
    expect(html).toContain("<svg");
    expect(html).toContain('role="img"');
    expect(html).toContain("<title>装饰</title>");
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/url\(/);
  });
});