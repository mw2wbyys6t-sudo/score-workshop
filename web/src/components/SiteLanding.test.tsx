import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SiteLanding from "./SiteLanding";

describe("SiteLanding", () => {
  const html = renderToStaticMarkup(<SiteLanding />);

  it("foregrounds learning and music creation as the two core entrances", () => {
    expect(html).toContain("<main");
    expect(html).toContain("把声音变成乐谱");
    expect(html).toMatch(/href="#studio\?instrument=guitar&amp;view=learn"[^>]*>[\s\S]*?开始学习/);
    expect(html).toMatch(/href="#studio\?view=workspace"[^>]*>[\s\S]*?进入工作台/);
  });

  it("keeps the hero promise to two balanced lines and grounds it in the online demo", () => {
    expect(html).toMatch(/<h1[^>]*>[\s\S]*?把声音变成乐谱[\s\S]*?<span>把练习变成现场<\/span>[\s\S]*?<\/h1>/);
    expect(html).toContain("从一段声音到一张乐谱，从一首内置曲目到一支乐队同台。");
    expect(html).toContain("分谱、混音与循环练习共享一条时间轴，把卡住的小节练到从容。");
  });

  it("exposes home, learning, creation, band, and local projects in the main navigation", () => {
    const nav = html.match(/<nav[^>]*aria-label="站点导航"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    expect(nav).toBeDefined();
    for (const label of ["首页", "学习模式", "工作台", "虚拟乐队", "我的作品"]) {
      expect(nav).toContain(label);
    }
    expect(nav).toContain('href="#studio?instrument=guitar&amp;view=learn"');
    expect(nav).toContain('href="#studio?view=workspace"');
    expect(nav).toContain('href="#band"');
    expect(nav).toContain('href="#studio?view=projects"');
  });

  it("describes the current layered anime stage without claiming a Canvas or 3D stage", () => {
    expect(html).toContain("全 2.5D 动漫舞台");
    expect(html).not.toContain("一个 Canvas 同台");
    expect(html).not.toContain("3D 同台");
    expect(html).not.toContain("3D 舞台");
  });

  it("uses a restrained print texture instead of ambient particle decoration", () => {
    expect(html).not.toContain("site-ambient-particles");
    expect(html).not.toContain("site-orb");
    expect(html).toContain('class="site-print-grid"');
  });

  it("uses independent music studio positioning instead of AI workstation copy", () => {
    expect(html).toContain("INDEPENDENT MUSIC STUDIO");
    expect(html).not.toContain("AI MUSIC WORKSTATION");
  });

  it("states the online demo limits without pretending the backend is available", () => {
    expect(html).toContain("线上演示");
    expect(html).toContain("音频识别");
    expect(html).toContain("本地完整版");
    expect(html).not.toMatch(/准确率\s*\d/);
  });

  it("shows the latest content update on the availability panel", () => {
    expect(html).toContain("最近更新：2026-12-01");
    expect(html).toContain("5:20AM");
    expect(html).toContain("扩展曲库");
  });

  it("uses the selected headphones woman artwork for both brand marks", () => {
    const marks = html.match(/<img[^>]*class="site-brand-mark"[^>]*>/g) ?? [];
    expect(marks).toHaveLength(2);
    for (const mark of marks) {
      expect(mark).toContain('src="/brand/creator-workshop-headphones-woman-selected-icon-128.png"');
      expect(mark).toContain('alt=""');
      expect(mark).toContain('aria-hidden="true"');
      expect(mark).toContain('width="40"');
      expect(mark).toContain('height="40"');
    }
  });

  it("uses a local hero asset and accessible navigation", () => {
    expect(html).toContain("<nav");
    expect(html).toContain('src="/site/hero-band-live.webp"');
    expect(html).toContain('width="1536"');
    expect(html).toContain('height="1024"');
    expect(html).toContain('alt="录音棚现场概念图，吉他、钢琴、贝斯与架子鼓围绕中央舞台就位"');
    expect(html).not.toMatch(/src="https?:\/\//);
  });

  it("replaces the simple instrument-card illustration with the full live-stage hero", () => {
    expect(html).not.toContain("hero-band.svg");
    expect(html).toContain("录音棚现场概念视觉");
    expect(html).not.toContain("site-hero-float");
    expect(html).not.toContain("现在聚焦");
    expect(html).not.toContain("练习速度");
  });

  it("introduces the five personas with local transparent artwork and clean lineup cards", () => {
    for (const role of ["vocalist", "guitarist", "keyboardist", "bassist", "drummer"]) {
      expect(html).toContain(`src="/characters/${role}.webp"`);
    }
    expect(html).not.toContain('class="site-cast-grip"');
    expect(html).not.toContain('class="site-cast-prop"');
    for (const label of ["主唱", "吉他手", "键盘手", "贝斯手", "鼓手"]) expect(html).toContain(label);
    expect(html).toContain("PERSONA BAND");
    expect(html).toContain("非官方拟人演绎 · 角色演奏动作见动漫舞台");
  });

  it("gives every named persona an instrument explanation and learning action", () => {
    const expectations = [
      ["Claude", "人声", "听 Claude 领唱合奏", "#studio?view=workspace"],
      ["Gemini", "吉他", "跟 Gemini 练吉他", "#studio?instrument=guitar&amp;view=learn"],
      ["DeepSeek", "钢琴", "跟 DeepSeek 练钢琴", "#studio?instrument=piano&amp;view=learn"],
      ["Grok", "贝斯", "跟 Grok 练贝斯", "#studio?instrument=bass&amp;view=learn"],
      ["GPT", "架子鼓", "跟 GPT 练架子鼓", "#studio?instrument=drums&amp;view=learn"],
    ] as const;
    for (const [name, instrument, action, href] of expectations) {
      expect(html).toContain(name);
      expect(html).toContain(instrument);
      expect(html).toContain(action);
      expect(html).toContain(`href="${href}"`);
    }
  });

  it("offers non-official synthetic voice auditions with visible provenance", () => {
    expect(html).toContain('aria-label="角色声线试听"');
    expect(html).toContain("PERSONA VOICE");
    expect(html).toContain("五种性格，五种声线");
    expect(html).toContain("依次试听五人");
    expect(html).toContain("合成声线 · 非官方 · 依据公开声线气质，不代表官方声音");
    expect(html).toContain('aria-label="人格资料依据"');
    expect(html).toContain("https://www.anthropic.com/news/claude-new-constitution");
    expect(html).toContain("https://blog.google/products/gemini/");
    expect(html).toContain("https://www.deepseek.com/en/news/v4-preview/");
    expect(html).toContain("https://x.ai/news/grok");
    expect(html).toContain("help.openai.com");
    expect(html).toContain("无隶属或背书关系");
  });
});
