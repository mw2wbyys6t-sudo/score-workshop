import { C, grad } from "../theme";
import type { Mode } from "../App";

interface Props {
  mode: Mode;
  onModeChange: (m: Mode) => void;
}

export default function Header({ mode, onModeChange }: Props) {
  return (
    <header
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "12px 22px",
        background: "rgba(255,255,255,.8)",
        backdropFilter: "blur(12px)",
        borderBottom: `1px solid ${C.line}`,
        position: "sticky",
        top: 0,
        zIndex: 20,
      }}
    >
      <div
        style={{
          width: 36,
          height: 36,
          borderRadius: 12,
          background: grad.primary,
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 18,
          fontWeight: 700,
          boxShadow: "0 6px 16px -6px rgba(99,102,241,.5)",
        }}
      >
        ♪
      </div>
      <div>
        <div style={{ fontSize: 17, fontWeight: 800, color: C.ink, letterSpacing: 0.2, lineHeight: 1.2 }}>
          创乐工坊
        </div>
        <div style={{ fontSize: 11, color: C.ink3, letterSpacing: 0.02 }}>声音转乐谱 · 3D 指法教练</div>
      </div>

      <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 12 }}>
        <div className="seg" role="tablist" aria-label="使用模式">
          {(["learn", "transcribe"] as Mode[]).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              className={`seg-btn ${mode === m ? "on-grad" : ""}`}
              onClick={() => onModeChange(m)}
            >
              {m === "learn" ? "我在学" : "我在扒谱"}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {["录音", "干净新谱", "指法"].map((s, i) => (
            <span key={s} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {i > 0 && <span style={{ color: C.ink3, fontSize: 11 }}>→</span>}
              <span
                className="chip"
                style={i === 1 ? { background: C.primarySoft, borderColor: "transparent", color: C.primary } : undefined}
              >
                {s}
              </span>
            </span>
          ))}
        </div>
      </div>
    </header>
  );
}