import type { ReactNode } from "react";

interface Props {
  sidebar: ReactNode;
  stage: ReactNode;
  score: ReactNode;
  camera: ReactNode;
  feedback: ReactNode;
  metronome: ReactNode;
  metronomeEnabled?: boolean;
  onMetronome?: () => void;
  loopEnabled?: boolean;
  onLoop?: () => void;
}

export default function LearningWorkspace({ sidebar, stage, score, camera, feedback, metronome, metronomeEnabled, onMetronome, loopEnabled, onLoop }: Props) {
  return (
    <main className="learning-layout">
      <section className="learning-sidebar" aria-label="曲目与乐器导航">{sidebar}</section>
      <section className="learning-stage" aria-label="仿真乐器操作演示">{stage}</section>
      <section className="learning-score" aria-label="完整当前乐谱">{score}</section>
      <section className="learning-camera" aria-label="PC 摄像头教练">
        {camera}
      </section>
      <section className="learning-feedback" aria-label="练习反馈">
        {feedback}
        <div className="learning-practice-controls" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {metronome}
          {onLoop && <><span className="chip">{loopEnabled ? "循环开" : "循环关"}</span><button className="btn" type="button" onClick={onLoop} aria-pressed={loopEnabled}>⟳ 循环</button></>}
          {onMetronome && <button className="btn" type="button" onClick={onMetronome} aria-pressed={metronomeEnabled}>♩ 节拍器</button>}
        </div>
      </section>
    </main>
  );
}
