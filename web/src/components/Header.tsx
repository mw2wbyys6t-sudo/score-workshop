import { C } from "../theme";
import type { Mode } from "../App";

interface Props {
  mode: Mode;
  onModeChange: (m: Mode) => void;
}

export default function Header({ mode, onModeChange }: Props) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "12px 20px",
        background: C.surface,
        borderBottom: `1.5px solid ${C.line}`,
        boxShadow: "0 3px 0 rgba(43,45,66,.04)",
      }}
    >
      <div
        style={{
          width: 34,
          height: 34,
          borderRadius: 11,
          background: `linear-gradient(135deg, ${C.primary}, ${C.violet})`,
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 18,
          fontWeight: 700,
          boxShadow: "0 3px 0 rgba(43,45,66,.12)",
        }}
      >
        ♪
      </div>
      <div>
        <div style={{ fontSize: 17, fontWeight: 800, color: C.ink, letterSpacing: 0.5, lineHeight: 1.2 }}>
          谱面工坊
        </div>
        <div style={{ fontSize: 11, color: C.ink3 }}>声音转乐谱 · 3D 指法教练</div>
      </div>
      <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ display: "flex", background: C.paper, border: `1.5px solid ${C.line}`, borderRadius: 999, padding: 3 }}>
          {(["learn", "transcribe"] as Mode[]).map((m) => (
            <button
              key={m}
              onClick={() => onModeChange(m)}
              style={{
                background: mode === m ? C.primary : "transparent",
                color: mode === m ? "#fff" : C.ink2,
                border: "none",
                borderRadius: 999,
                padding: "4px 12px",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {m === "learn" ? "我在学" : "我在扒谱"}
            </button>
          ))}
        </div>
        {["录音", "干净新谱", "指法"].map((s, i) => (
          <span key={s} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {i > 0 && <span style={{ color: C.ink3, fontSize: 11 }}>→</span>}
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: i === 1 ? C.primary : C.ink2,
                background: i === 1 ? C.primarySoft : C.paper,
                border: `1.5px solid ${i === 1 ? C.primary : C.line}`,
                borderRadius: 999,
                padding: "3px 10px",
              }}
            >
              {s}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}