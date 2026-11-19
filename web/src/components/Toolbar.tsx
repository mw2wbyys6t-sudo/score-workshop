import { useRef } from "react";
import { C } from "../theme";
import type { Status } from "../App";

interface Props {
  status: Status;
  errorMsg: string;
  bpm: number | null;
  beatsPerBar: number | null;
  isPlaying: boolean;
  onUpload: (file: File) => void;
  onPlay: () => void;
  onMeterChange?: (beatsPerBar: number) => void;
}

export default function Toolbar({ status, errorMsg, bpm, beatsPerBar, isPlaying, onUpload, onPlay, onMeterChange }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const btn = (label: string, primary = false, onClick?: () => void, disabled = false) => (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        background: primary ? C.primary : C.surface,
        color: disabled ? C.ink3 : primary ? "#fff" : C.ink2,
        border: `1.5px solid ${primary ? C.primary : C.line}`,
        borderRadius: 10,
        padding: "8px 14px",
        fontSize: 12,
        fontWeight: 700,
        opacity: disabled ? 0.6 : 1,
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
      <input
        ref={fileRef}
        type="file"
        accept="audio/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUpload(f);
          e.target.value = "";
        }}
      />
      {btn(isPlaying ? "⏸ 停止" : "▶ 播放", true, onPlay, status !== "ready")}
      {btn("● 录音")}
      {btn(status === "loading" ? "解析中…" : "上传音频", false, () => fileRef.current?.click(), status === "loading")}
      <div style={{ width: 1.5, height: 22, background: C.line }} />
      <span style={{ fontSize: 12, color: C.ink2 }}>
        BPM <b style={{ color: C.ink }}>{bpm ? Math.round(bpm) : "—"}</b>
      </span>
      <span style={{ fontSize: 12, color: C.ink2 }}>
        拍号{" "}
        <b style={{ color: C.ink }}>{beatsPerBar ? `${beatsPerBar}/4` : "—"}</b>
        {onMeterChange && (
          <input
            type="number"
            min={1}
            max={12}
            defaultValue={beatsPerBar ?? 4}
            title="手动覆盖拍号（重跑量化）"
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              if (v >= 1 && v <= 12) onMeterChange(v);
            }}
            style={{
              width: 44,
              marginLeft: 6,
              border: `1.5px solid ${C.line}`,
              borderRadius: 6,
              padding: "2px 4px",
              fontSize: 12,
              color: C.ink,
            }}
          />
        )}
      </span>
      {status === "error" && (
        <span style={{ fontSize: 12, color: C.accent, marginLeft: 8 }}>{errorMsg}</span>
      )}
      <div style={{ marginLeft: "auto", fontSize: 11, color: C.ink3 }}>
        {status === "ready" ? "已解析 · 可播放/校对" : "上传音频开始转谱"}
      </div>
    </div>
  );
}