import { C } from "../theme";

export default function Header() {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "12px 18px",
        background: C.surface,
        borderBottom: `1.5px solid ${C.line}`,
      }}
    >
      <div
        style={{
          width: 30,
          height: 30,
          borderRadius: 9,
          background: C.primary,
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 17,
          fontWeight: 700,
        }}
      >
        ♪
      </div>
      <div style={{ fontSize: 16, fontWeight: 800, color: C.ink, letterSpacing: 0.5 }}>
        谱面工坊
      </div>
      <div style={{ width: 1.5, height: 20, background: C.line }} />
      <div style={{ fontSize: 13, color: C.ink2 }}>声音转乐谱 · 3D 指法教练</div>
      <div style={{ marginLeft: "auto", fontSize: 12, color: C.ink3 }}>
        录音 → 干净新谱 → 指法
      </div>
    </div>
  );
}