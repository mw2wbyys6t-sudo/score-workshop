import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AppShell from "./AppShell";

const slots: ComponentProps<typeof AppShell> = {
  view: "workspace",
  header: <div>H</div>,
  stage: <div>STAGE</div>,
  score: <div>SCORE</div>,
  panels: <div>MIXER</div>,
  editorPanels: <div>EDITOR</div>,
  learnPanels: <div>FEEDBACK</div>,
  waveform: <div>WAVE</div>,
  transport: <div>T</div>,
  summary: <div>SUMMARY</div>,
  overlay: null,
};

function render(over: Partial<ComponentProps<typeof AppShell>> = {}) {
  return renderToStaticMarkup(<AppShell {...slots} {...over} />);
}

describe("AppShell", () => {
  it("renders landmark regions and all workspace slots", () => {
    const html = render();
    expect(html).toContain("<header");
    expect(html).toContain("<main");
    for (const slot of ["H", "STAGE", "SCORE", "MIXER", "WAVE", "T", "SUMMARY"]) {
      expect(html).toContain(`>${slot}</div>`);
    }
  });

  it("makes the workspace a creation and performance hub", () => {
    const html = render();
    expect(html).toContain("创作与演奏");
    expect(html).toContain(">STAGE</div>");
    expect(html).toContain(">MIXER</div>");
    expect(html).not.toContain(">EDITOR</div>");
    expect(html).not.toContain(">FEEDBACK</div>");
    expect(html).not.toContain("PC 摄像头教练");
  });

  it("makes the score view editor-first without learning or mixer panels", () => {
    const html = render({ view: "score" });
    expect(html).toContain('class="micro">乐谱编辑</span>');
    expect(html).toContain(">SCORE</div>");
    expect(html).toContain(">EDITOR</div>");
    expect(html).not.toContain(">STAGE</div>");
    expect(html).not.toContain(">MIXER</div>");
    expect(html).not.toContain(">FEEDBACK</div>");
    expect(html).not.toContain(">WAVE</div>");
    expect(html).not.toContain("PC 摄像头教练");
  });

  it("renders the five learning regions and only one shared transport", () => {
    const html = render({ view: "learn", learningSidebar: <div>TRACKS</div>, cameraCoach: <div>CAMERA</div> });
    for (const label of ["曲目与乐器导航", "仿真乐器操作演示", "完整当前乐谱", "PC 摄像头教练", "练习反馈"]) {
      expect(html.split(`aria-label="${label}"`)).toHaveLength(2);
    }
    expect(html).toContain('class="micro">学习模式</span>');
    expect(html).toContain(">TRACKS</div>");
    expect(html).toContain(">CAMERA</div>");
    expect(html).toContain(">STAGE</div>");
    expect(html).toContain(">SCORE</div>");
    expect(html).toContain(">FEEDBACK</div>");
    expect(html.match(/>T<\/div>/g)).toHaveLength(1);
    expect(html).not.toContain(">EDITOR</div>");
    expect(html).not.toContain(">MIXER</div>");
  });

  it("threads the real metronome boolean into the learning toggle", () => {
    const on = render({
      view: "learn",
      learningMetronome: <span className="chip">节拍器 已开启</span>,
      onLearningMetronome: () => {},
      learningMetronomeEnabled: true,
    });
    const off = render({
      view: "learn",
      learningMetronome: <span className="chip">节拍器 已关闭</span>,
      onLearningMetronome: () => {},
      learningMetronomeEnabled: false,
    });
    expect(on).toMatch(/<button[^>]*aria-pressed="true"[^>]*>♩ 节拍器<\/button>/);
    expect(off).toMatch(/<button[^>]*aria-pressed="false"[^>]*>♩ 节拍器<\/button>/);
    expect(on).toContain("节拍器 已开启");
    expect(off).toContain("节拍器 已关闭");
  });

  it("uses responsive workspace and learning layout classes", () => {
    expect(render()).toContain("shell-grid");
    expect(render({ view: "learn" })).toContain("learning-layout");
  });
});