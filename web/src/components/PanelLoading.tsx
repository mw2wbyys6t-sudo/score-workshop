import { C } from "../theme";

interface Props {
  label: string;
  minHeight?: number;
}

/**
 * React.lazy + Suspense 的玻璃风格加载占位（Phase 8）：
 * 与现有 sw-spin/玻璃卡片一致，保持布局高度稳定，避免懒加载 chunk 到达前白屏。
 */
export default function PanelLoading({ label, minHeight = 280 }: Props) {
  return (
    <div
      className="card"
      role="status"
      aria-live="polite"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        padding: 14,
        minHeight,
        background: C.glass,
        backdropFilter: "blur(14px)",
      }}
    >
      <div className="sw-spin" />
      <div style={{ fontSize: 13, fontWeight: 700, color: C.ink }}>{label}</div>
      <div style={{ fontSize: 11, color: C.ink2 }}>首次加载稍候，随后即开</div>
    </div>
  );
}