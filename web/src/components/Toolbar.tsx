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
  onStop: () => void;
  onDemo: () => void;
  onMeterChange?: (beatsPerBar: number) => void;
  rate: number;
  onRate: (r: number) => void;
  volume: number;
  onVolume: (v: number) => void;
  metronome: boolean;
  onMetronome: () => void;
  loop: boolean;
  onLoop: () => void;
}

const RATES = [0.5, 0.75, 1, 1.25, 1.5];

export default function Toolbar(p: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const ready = p.status === "ready";
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 10,
        padding: "10px 22px",
        background: "rgba(255,255,255,.9)",
        backdropFilter: "blur(12px)",
        borderTop: `1px solid ${C.line}`,
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 20,
      }}
    >
      <input
        ref={fileRef}
        type="file"
        accept="audio/*"
        aria-label="选择音频文件"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) p.onUpload(f);
          e.target.value = "";
        }}
      />
      <button className="btn btn-primary" style={{ borderRadius: 999, padding: "9px 22px" }} onClick={p.onPlay} disabled={!ready} title="播放/暂停 (Space)">
        {p.isPlaying ? "⏸ 暂停" : "▶ 播放"}
      </button>
      <button className="btn" style={{ borderRadius: 999 }} onClick={p.onStop} disabled={!ready} title="停止">■</button>
      <button className="btn" style={{ borderRadius: 999 }} onClick={() => fileRef.current?.click()} disabled={p.status === "loading"} title="上传音频">
        {p.status === "loading" ? "解析中…" : "⬆ 上传"}
      </button>
      <button className="btn" style={{ borderRadius: 999, color: C.primary, borderColor: C.primary }} onClick={p.onDemo} title="加载内置示例《茉莉花》">
        ♪ 茉莉花
      </button>

      <div style={{ width: 1, height: 24, background: C.line }} />
      <label className="chip" title="播放速度">
        速度
        <select className="input" value={p.rate} onChange={(e) => p.onRate(parseFloat(e.target.value))} style={{ width: 64 }}>
          {RATES.map((r) => (
            <option key={r} value={r}>{r}×</option>
          ))}
        </select>
      </label>
      <label className="chip" title="音量">
        音量
        <input type="range" min={0} max={1} step={0.05} value={p.volume} onChange={(e) => p.onVolume(parseFloat(e.target.value))} style={{ width: 80, accentColor: C.primary }} />
      </label>
      <button className={`btn ${p.metronome ? "btn-primary" : ""}`} style={{ borderRadius: 999 }} onClick={p.onMetronome} title="节拍器">
        ♩ 节拍器
      </button>
      <button className={`btn ${p.loop ? "btn-primary" : ""}`} style={{ borderRadius: 999 }} onClick={p.onLoop} title="循环播放">
        ⟳ 循环
      </button>

      <div style={{ width: 1, height: 24, background: C.line }} />
      <span className="chip">BPM <b style={{ color: C.ink }}>{p.bpm ? Math.round(p.bpm) : "—"}</b></span>
      <span className="chip">
        拍号 <b style={{ color: C.ink }}>{p.beatsPerBar ? `${p.beatsPerBar}/4` : "—"}</b>
        {p.onMeterChange && (
          <input className="input" type="number" min={1} max={12} defaultValue={p.beatsPerBar ?? 4} title="手动覆盖拍号（重跑量化）"
            onChange={(e) => { const v = parseInt(e.target.value, 10); if (v >= 1 && v <= 12) p.onMeterChange!(v); }} style={{ width: 44 }} />
        )}
      </span>

      <span className="chip" style={{ marginLeft: "auto", background: ready ? C.successSoft : p.status === "error" ? C.accentSoft : C.primarySoft, borderColor: "transparent", color: ready ? C.success : p.status === "error" ? C.accent : C.primary }}>
        {ready ? "✓ 已解析" : p.status === "loading" ? "解析中" : p.status === "error" ? "处理失败" : "待上传"}
      </span>

      {p.status === "error" && (
        <div role="alert" style={{ flexBasis: "100%", fontSize: 12, lineHeight: 1.7, color: C.accent, whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: C.accentSoft, borderRadius: 12, padding: "10px 14px" }}>
          {p.errorMsg}
        </div>
      )}
    </div>
  );
}