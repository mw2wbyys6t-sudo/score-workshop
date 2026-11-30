import type { ReactNode } from "react";

interface Props {
  toolbar: ReactNode;
  summary: ReactNode;
  projects: ReactNode;
  projectsOpen: boolean;
  onToggleProjects(): void;
  onOpenMixer(): void;
}

export default function WorkspaceHome({ toolbar, summary, projects, projectsOpen, onToggleProjects, onOpenMixer }: Props) {
  return (
    <div className="workspace-home">
      <section aria-label="工作台快速操作">{toolbar}</section>
      <section aria-label="项目概览">{summary}</section>
      <section aria-label="混音入口" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div><span className="micro">多轨混音</span><p style={{ margin: "4px 0", color: "var(--ink2)" }}>在乐谱编辑器中调整每轨音量、声像、静音、独奏与音色。</p></div>
        <button className="btn btn-primary" type="button" onClick={onOpenMixer} style={{ marginLeft: "auto" }}>进入混音</button>
        <button className="btn" type="button" onClick={onToggleProjects} aria-expanded={projectsOpen}>{projectsOpen ? "收起作品库" : "打开作品库"}</button>
      </section>
      {projectsOpen && <section aria-label="工作台作品库">{projects}</section>}
    </div>
  );
}
