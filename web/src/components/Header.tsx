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
  projectTitle?: string;
  saveError?: string | null;
}

const NAV: { id: View; label: string }[] = [
  { id: "workspace", label: "工作台" },
  { id: "score", label: "乐谱编辑" },
  { id: "learn", label: "学习模式" },
];

export default function Header({ view, onView, onUndo, onRedo, onSave, onExport, canUndo, canRedo, saved, canExport, onExportMidi, canExportMidi, exportHint, demoMode = false, projectTitle, saveError }: Props) {
  const saveFailed = Boolean(saveError?.trim());
  const icon = (label: string, title: string, onClick: () => void, disabled = false) => (
    <button className="btn btn-ghost app-icon-btn" title={title} aria-label={title} onClick={onClick} disabled={disabled}>
      {label}
    </button>
  );
  return (
    <div className="app-header">
      <div className="app-header-start">
        {demoMode && (
          <a className="app-home-link" href="#" aria-label="返回首页" title="返回首页">
            ← 首页
          </a>
        )}
        <div className="app-brand">
          <img
            className="header-brand-mark"
            src="/brand/creator-workshop-headphones-woman-selected-icon-128.png"
            alt=""
            aria-hidden="true"
            width={38}
            height={38}
          />
          <h1 className="app-brand-copy">
            <span className="app-brand-title">
              <strong>创乐工坊</strong>
              {demoMode && <span className="header-demo-pill" title="上传识别、服务端指法与 MusicXML 导出需本地完整版">线上演示</span>}
            </span>
            <span className="app-brand-meta">{projectTitle?.trim() || "未命名项目"} · <span aria-live="polite">{saveFailed ? "保存异常" : saved ? "已保存" : "未保存"}</span></span>
          </h1>
        </div>
      </div>

      <nav className="app-nav" aria-label="主导航">
        {NAV.map((n) => (
          <button
            key={n.id}
            className="app-nav-link"
            onClick={() => onView(n.id)}
            aria-current={view === n.id ? "page" : undefined}
          >
            {n.label}
          </button>
        ))}
      </nav>

      <div className="app-actions">
        {icon("↶", "撤销 (Ctrl+Z)", onUndo, !canUndo)}
        {icon("↷", "重做 (Ctrl+Shift+Z)", onRedo, !canRedo)}
        {icon("⤓", canExport ? "导出 MusicXML" : exportHint ?? "导出 MusicXML", onExport, !canExport)}
        {onExportMidi && icon("♬", "导出 MIDI", onExportMidi, !canExportMidi)}
        <button className="btn btn-primary app-save" onClick={onSave} title="保存 (Ctrl+S)">保存</button>
      </div>

      {saveFailed && (
        <div className="app-save-error" role="alert">
          {saveError}
        </div>
      )}
    </div>
  );
}
