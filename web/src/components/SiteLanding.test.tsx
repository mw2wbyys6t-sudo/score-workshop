import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SiteLanding from "./SiteLanding";

describe("SiteLanding", () => {
  const html = renderToStaticMarkup(<SiteLanding />);

  it("presents the product and a direct entry to the playable studio", () => {
    expect(html).toContain("<main");
    expect(html).toContain("把声音变成乐谱");
    expect(html).toContain('href="#studio"');
    expect(html).toContain("进入可玩工作台");
  });

  it("states the online demo limits without pretending the backend is available", () => {
    expect(html).toContain("线上演示");
    expect(html).toContain("音频识别");
    expect(html).toContain("本地完整版");
    expect(html).not.toMatch(/准确率\s*\d/);
  });

  it("uses a local hero asset and accessible navigation", () => {
    expect(html).toContain("<nav");
    expect(html).toContain('src="/site/hero-band.svg"');
    expect(html).toContain('alt="');
    expect(html).not.toMatch(/src="https?:\/\//);
  });

  it("introduces the five-member band with local transparent artwork", () => {
    for (const role of ["vocalist", "guitarist", "keyboardist", "bassist", "drummer"]) {
      expect(html).toContain(`src="/characters/${role}.webp"`);
      expect(html).toContain(`class="site-cast-grip" src="/characters/hands/${role}.webp"`);
    }
    expect(html).toContain("主唱");
    expect(html).toContain("吉他手");
    expect(html).toContain("键盘手");
    expect(html).toContain("贝斯手");
    expect(html).toContain("鼓手");
    expect(html).toContain("五位原创角色已在统一舞台就位");
  });
});
