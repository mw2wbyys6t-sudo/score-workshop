import { C } from "../theme";

interface Props {
  message: string;
  onRetry?: () => void;
}

/**
 * WebGL 不可用/上下文丢失时的 DOM 回退面板（Phase 8）：
 * 纯 DOM + 玻璃风格，不依赖 three/WebGL，确保不白屏；提供重试入口。
 */
export default function WebGLFallback({ message, onRetry }: Props) {
  return (
    <div
      role="alert"
      style={{
        height: "100%",
        minHeight: 280,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
        padding: 24,
        textAlign: "center",
        background: C.glass,
        backdropFilter: "blur(14px)",
        borderRadius: 16,
        border: `1px solid ${C.line}`,
      }}
    >
      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" aria-hidden style={{ opacity: 0.7 }}>
        <path d="M9 18V5l10-2v13" stroke={C.primary} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="6.5" cy="18" r="2.5" stroke={C.primary} strokeWidth="1.6" />
        <circle cx="16.5" cy="16" r="2.5" stroke={C.primary} strokeWidth="1.6" />
      </svg>
      <div style={{ fontSize: 14, fontWeight: 700, color: C.ink }}>3D 舞台暂不可用</div>
      <div style={{ fontSize: 12, color: C.ink2, maxWidth: 420, lineHeight: 1.7 }}>{message}</div>
      {onRetry && (
        <button className="btn on-grad" style={{ borderRadius: 12, padding: "6px 18px" }} onClick={onRetry}>
          重试
        </button>
      )}
    </div>
  );
}