import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import FollowPanel from "../../components/FollowPanel";
import PracticePanel from "../../components/PracticePanel";
import { initFollow } from "../../lib/follow";
import { initTrainer } from "../../lib/practiceTrainer";
import LearningWorkspace from "./LearningWorkspace";

const props = {
  sidebar: <div>TRACKS</div>,
  stage: <div>SIMULATION</div>,
  score: <div>FULL SCORE</div>,
  camera: <div>CAMERA STATUS</div>,
  feedback: <div>FEEDBACK</div>,
  metronome: <div>PRACTICE CONTROLS</div>,
  onMetronome: vi.fn(),
};

function render() {
  return renderToStaticMarkup(<LearningWorkspace {...props} />);
}

describe("LearningWorkspace", () => {
  it("renders the five fixed learning regions exactly once", () => {
    const html = render();
    for (const label of ["曲目与乐器导航", "仿真乐器操作演示", "完整当前乐谱", "PC 摄像头教练", "练习反馈"]) {
      expect(html.split(`aria-label="${label}"`)).toHaveLength(2);
    }
    for (const slot of ["TRACKS", "SIMULATION", "FULL SCORE", "CAMERA STATUS", "FEEDBACK", "PRACTICE CONTROLS"]) expect(html).toContain(slot);
    expect(html).toContain("learning-layout");
  });

  it("renders the camera status from its single source without video or recognition claims", () => {
    const html = render();
    expect(html).toContain("CAMERA STATUS");
    expect(html.match(/CAMERA STATUS/g)).toHaveLength(1);
    expect(html).not.toContain("<video");
    expect(html).not.toContain("getUserMedia");
    expect(html).not.toContain("置信度");
    expect(html).not.toContain("动作判定");
  });

  it("keeps loop and metronome controls in the learning practice area", () => {
    const onLoop = vi.fn();
    const tree = LearningWorkspace({ ...props, loopEnabled: true, onLoop });
    const html = renderToStaticMarkup(tree);
    expect(html).toContain("循环开");
    expect(renderToStaticMarkup(<LearningWorkspace {...props} loopEnabled={false} onLoop={onLoop} />)).toContain("循环关");
    const buttons: ReactNode[] = [];
    const visit = (node: ReactNode) => Children.forEach(node, (child) => {
      if (!isValidElement<{ children?: ReactNode; onClick?: () => void }>(child)) return;
      if (child.props.onClick) buttons.push(child);
      visit(child.props.children);
    });
    visit(tree);
    const button = buttons.find((child) => renderToStaticMarkup(child).includes("⟳ 循环"));
    expect(button).toBeDefined();
    const onClick = (button as { props: { onClick?: () => void } }).props.onClick;
    expect(onClick).toBeTypeOf("function");
    onClick!();
    expect(onLoop).toHaveBeenCalledOnce();
  });

  it("exposes the real metronome state on the ♩ 节拍器 toggle", () => {
    const on = renderToStaticMarkup(
      <LearningWorkspace {...props} metronome={<span className="chip">节拍器 已开启</span>} metronomeEnabled />,
    );
    const off = renderToStaticMarkup(
      <LearningWorkspace {...props} metronome={<span className="chip">节拍器 已关闭</span>} metronomeEnabled={false} />,
    );
    expect(on).toMatch(/<button[^>]*aria-pressed="true"[^>]*>♩ 节拍器<\/button>/);
    expect(off).toMatch(/<button[^>]*aria-pressed="false"[^>]*>♩ 节拍器<\/button>/);
    expect(on).toContain("节拍器 已开启");
    expect(off).toContain("节拍器 已关闭");
  });

  it("composes real follow and practice panels rather than same-named placeholders", () => {
    const html = renderToStaticMarkup(
      <LearningWorkspace
        {...props}
        feedback={<>
          <FollowPanel active={false} onToggle={() => {}} disabled state={initFollow()} targets={[]} current={null} error={null} listening={false} />
          <PracticePanel measureCount={2} loopRange={null} onLoopRange={() => {}} loop={false} bounds={null} trainer={initTrainer()} trainerOn={false} onTrainerToggle={() => {}} onTrainerConfig={() => {}} disabled={false} />
        </>}
      />,
    );
    expect(html).toContain("follow-panel");
    expect(html).toContain("practice-panel");
    expect(html).toContain("开始跟弹");
    expect(html).toContain("循环全曲");
  });
});
