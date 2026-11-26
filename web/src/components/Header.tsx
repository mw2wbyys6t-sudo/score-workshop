import { C, grad } from "../theme";

export type View = "workspace" | "score" | "learn";

interface Props {
  view: View;
  onView: (v: View) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onExport: () => void;
  canUndo: boolean;
  canRedo: boolean;
  saved: boolean;
  canExport: boolean;
  onExportMidi?: () => void;
  canExportMidi?: boolean;
  exportHint?: string;
  demoMode?: boolean;
}

const NAV: { id: View; label: string }[] = [
  { id: "workspace", label: "工作台" },
  { id: "score", label: "乐谱编辑" },
  { id: "learn", label: "学习模式" },
];

export default function Header({ view, onView, onUndo, onRedo, onSave, onExport, canUndo, canRedo, saved, canExport, onExportMidi, canExportMidi, exportHint, demoMode = false }: Props) {
  const icon = (label: string, title: string, onClick: () => void, disabled = false) => (
    <button className="btn btn-ghost" title={title} aria-label={title} onClick={onClick} disabled={disabled} style={{ padding: "6px 10px", fontSize: 15 }}>
      {label}
    </button>
  );
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "10px 22px",
        background: "rgba(255,255,255,.85)",
        backdropFilter: "blur(12px)",
        borderBottom: `1px solid ${C.line}`,
        position: "sticky",
        top: 0,
        zIndex: 30,
        flexWrap: "wrap",
      }}
    >
      {demoMode && (
        <a href="#" aria-label="返回动漫首页" title="返回动漫首页" style={{ color: C.ink2, textDecoration: "none", fontSize: 12, fontWeight: 700, padding: "8px 2px" }}>
          ← 首页
        </a>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 34, height: 34, borderRadius: 11, background: grad.primary, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17, fontWeight: 700, boxShadow: "0 6px 16px -6px rgba(99,102,241,.5)" }}>♪</div>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 7, lineHeight: 1.2 }}>
            <span style={{ fontSize: 16, fontWeight: 800, color: C.ink }}>创乐工坊</span>
            {demoMode && <span className="header-demo-pill" title="上传识别、服务端指法与 MusicXML 导出需本地完整版">线上演示</span>}
          </div>
          <div style={{ fontSize: 11, color: C.ink2 }}>未命名项目 · <span aria-live="polite">{saved ? "已保存" : "未保存"}</span></div>
        </div>
      </div>

      <nav className="seg" style={{ margin: "0 auto" }} aria-label="主导航">
        {NAV.map((n) => (
          <button key={n.id} className={`seg-btn ${view === n.id ? "on-grad" : ""}`} onClick={() => onView(n.id)} aria-current={view === n.id ? "page" : undefined}>
            {n.label}
          </button>
        ))}
      </nav>

      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        {icon("↶", "撤销 (Ctrl+Z)", onUndo, !canUndo)}
        {icon("↷", "重做 (Ctrl+Shift+Z)", onRedo, !canRedo)}
        {icon("⤓", canExport ? "导出 MusicXML" : exportHint ?? "导出 MusicXML", onExport, !canExport)}
        {onExportMidi && icon("♬", "导出 MIDI", onExportMidi, !canExportMidi)}
        <button className="btn" style={{ borderRadius: 10, padding: "6px 14px" }} onClick={onSave} title="保存 (Ctrl+S)">保存</button>
      </div>
    </div>
  );
}