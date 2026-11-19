import { C } from "../theme";

export default function Toolbar() {
  const btn = (label: string, primary = false) => (
    <button
      style={{
        background: primary ? C.primary : C.surface,
        color: primary ? "#fff" : C.ink2,
        border: `1.5px solid ${primary ? C.primary : C.line}`,
        borderRadius: 10,
        padding: "8px 14px",
        fontSize: 12,
        fontWeight: 700,
      }}
    >
      {label}
    </button>
  );
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "12px 18px",
        background: C.surface,
        borderTop: `1.5px solid ${C.line}`,
      }}
    >
      {btn("▶ 播放", true)}
      {btn("● 录音")}
      {btn("上传音频")}
      <div style={{ width: 1.5, height: 22, background: C.line }} />
      <span style={{ fontSize: 12, color: C.ink2 }}>BPM —</span>
      <span style={{ fontSize: 12, color: C.ink2 }}>拍号 —</span>
      <div style={{ marginLeft: "auto", fontSize: 11, color: C.ink3 }}>
        工具条（Task 5 接入上传/播放）
      </div>
    </div>
  );
}