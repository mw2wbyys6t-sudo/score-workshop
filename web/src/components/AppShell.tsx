import type { DragEventHandler, ReactNode } from "react";

interface Props {
  header: ReactNode;
  stage: ReactNode;
  score: ReactNode;
  panels: ReactNode;
  waveform: ReactNode;
  transport: ReactNode;
  overlay?: ReactNode;
  gridColumns?: string;
  onDragOver?: DragEventHandler<HTMLDivElement>;
  onDragLeave?: DragEventHandler<HTMLDivElement>;
  onDrop?: DragEventHandler<HTMLDivElement>;
}

export default function AppShell({ header, stage, score, panels, waveform, transport, overlay, gridColumns, onDragOver, onDragLeave, onDrop }: Props) {
  return (
    <div
      className="shell-root"
      style={{ minHeight: "100%", display: "flex", flexDirection: "column", background: "var(--paper)", position: "relative", overflowY: "auto", paddingBottom: 96 }}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header className="shell-header">{header}</header>
      <main className="shell-grid" style={{ flex: "0 0 auto", display: "grid", gridTemplateColumns: gridColumns, gap: "var(--space-4)", padding: "var(--space-4)", height: "clamp(520px, calc(100vh - 300px), 720px)" }}>
        <section className="shell-stage" style={{ minWidth: 0, minHeight: 0 }}>{stage}</section>
        <section className="shell-score" style={{ minWidth: 0, minHeight: 0 }}>{score}</section>
      </main>
      <div className="shell-panels" style={{ padding: "0 var(--space-4) var(--space-2)", display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>{panels}</div>
      <div className="shell-waveform" style={{ padding: "0 var(--space-4) var(--space-4)" }}>{waveform}</div>
      {transport}
      {overlay}
    </div>
  );
}