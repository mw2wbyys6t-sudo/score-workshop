import { C } from "../theme";

export default function Waveform() {
  return (
    <div className="card" style={{ padding: "10px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: C.ink3, letterSpacing: 1 }}>
          波形 / 小节
        </span>
        <span style={{ marginLeft: "auto", fontSize: 11, color: C.ink2 }}>
          上传音频后显示波形与播放头
        </span>
      </div>
      <div
        style={{
          height: 56,
          borderRadius: 8,
          background: C.paper,
          border: `1.5px solid ${C.line}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: C.ink3,
          fontSize: 12,
        }}
      >
        波形（Task 5）
      </div>
    </div>
  );
}