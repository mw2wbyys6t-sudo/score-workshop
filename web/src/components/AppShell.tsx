import type { DragEventHandler, ReactNode } from "react";
import LearningWorkspace from "../features/learning/LearningWorkspace";

type StudioView = "workspace" | "score" | "learn";

interface Props {
  header: ReactNode;
  stage: ReactNode;
  score: ReactNode;
  panels: ReactNode;
  waveform: ReactNode;
  transport: ReactNode;
  overlay?: ReactNode;
  gridColumns?: string;
  view?: StudioView;
  summary?: ReactNode;
  editorPanels?: ReactNode;
  learnPanels?: ReactNode;
  learningSidebar?: ReactNode;
  cameraCoach?: ReactNode;
  learningMetronome?: ReactNode;
  onLearningMetronome?: () => void;
  learningMetronomeEnabled?: boolean;
  learningLoop?: boolean;
  onLearningLoop?: () => void;
  onDragOver?: DragEventHandler<HTMLDivElement>;
  onDragLeave?: DragEventHandler<HTMLDivElement>;
  onDrop?: DragEventHandler<HTMLDivElement>;
}

const VIEW_COPY: Record<StudioView, { title: string; description: string }> = {
  workspace: {
    title: "创作与演奏",
    description: "从示范曲、音频或规则创作开始，在舞台上演奏并完成多轨混音。",
  },
  score: {
    title: "乐谱编辑",
    description: "专注音符、节奏、指法与声部修改，编辑结果可直接导出。",
  },
  learn: {
    title: "学习模式",
    description: "跟随播放与跟弹判定，使用循环区间和渐进变速进行针对性练习。",
  },
};

export default function AppShell({
  header,
  stage,
  score,
  panels,
  waveform,
  transport,
  overlay,
  gridColumns,
  view = "workspace",
  summary,
  editorPanels,
  learnPanels,
  learningSidebar,
  cameraCoach,
  learningMetronome,
  onLearningMetronome,
  learningMetronomeEnabled,
  learningLoop,
  onLearningLoop,
  onDragOver,
  onDragLeave,
  onDrop,
}: Props) {
  const copy = VIEW_COPY[view];
  const showWaveform = view === "workspace";
  return (
    <div
      className={`shell-root shell-view-${view}`}
      style={{ minHeight: "100%", display: "flex", flexDirection: "column", background: "var(--paper)", position: "relative", overflowY: "auto" }}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header className="shell-header">{header}</header>
      <section className="view-intro" aria-labelledby="view-title">
        <div>
          <span className="micro">{view === "workspace" ? "工作台" : view === "score" ? "乐谱编辑" : "学习模式"}</span>
          <h2 id="view-title">{copy.title}</h2>
          <p>{copy.description}</p>
        </div>
        {summary && <div className="view-summary">{summary}</div>}
      </section>
      {view === "learn" ? (
        <LearningWorkspace
          sidebar={learningSidebar}
          stage={stage}
          score={score}
          camera={cameraCoach}
          feedback={learnPanels}
          metronome={learningMetronome}
          metronomeEnabled={learningMetronomeEnabled}
          onMetronome={onLearningMetronome}
          loopEnabled={learningLoop}
          onLoop={onLearningLoop}
        />
      ) : view === "score" ? (
        <main className="editor-layout">
          <section className="editor-score" style={{ minWidth: 0, minHeight: 0 }}>{score}</section>
          <aside className="editor-sidebar" aria-label="乐谱编辑工具">{editorPanels}</aside>
        </main>
      ) : (
        <>
          <main
            className="shell-grid"
            style={{ flex: "0 0 auto", display: "grid", gridTemplateColumns: gridColumns, gap: "var(--space-4)", padding: "var(--space-4)", height: "clamp(520px, calc(100vh - 300px), 720px)" }}
          >
            <section className="shell-stage" style={{ minWidth: 0, minHeight: 0 }}>{stage}</section>
            <section className="shell-score" style={{ minWidth: 0, minHeight: 0 }}>{score}</section>
          </main>
          <div className="shell-panels" style={{ padding: "0 var(--space-4) var(--space-2)", display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
            {panels}
          </div>
        </>
      )}
      {showWaveform && <div className="shell-waveform" style={{ padding: "0 var(--space-4) var(--space-4)" }}>{waveform}</div>}
      {transport}
      {overlay}
    </div>
  );
}