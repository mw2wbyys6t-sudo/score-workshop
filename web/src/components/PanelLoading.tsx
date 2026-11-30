interface Props {
  label: string;
  minHeight?: number;
}

/** React.lazy + Suspense 的实色印刷风加载占位，保持布局高度稳定。 */
export default function PanelLoading({ label, minHeight = 280 }: Props) {
  return (
    <div className="card panel-loading" role="status" aria-live="polite" style={{ minHeight }}>
      <div className="sw-spin" />
      <div className="panel-loading-title">{label}</div>
      <div className="panel-loading-note">首次加载稍候，随后即开</div>
    </div>
  );
}
