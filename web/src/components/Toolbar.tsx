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
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 10,
        marginTop: "auto",
        padding: "12px 22px",
        background: "rgba(255,255,255,.85)",
        backdropFilter: "blur(12px)",
        borderTop: `1px solid ${C.line}`,
      }}
    >
      <input
        ref={fileRef}
        type="file"
        accept="audio/*"
        aria-label="选择音频文件"
        aria-describedby="audio-upload-help"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUpload(f);
          e.target.value = "";
        }}
      />
      <button className="btn btn-primary" style={{ borderRadius: 999, padding: "9px 22px" }} onClick={onPlay} disabled={status !== "ready"}>
        {isPlaying ? "⏸ 停止" : "▶ 播放"}
      </button>
      <button className="btn" style={{ borderRadius: 999 }}>● 录音</button>
      <button className="btn" style={{ borderRadius: 999 }} disabled={status === "loading"} onClick={() => fileRef.current?.click()}>
        {status === "loading" ? "解析中…" : "⬆ 上传音频"}
      </button>

      <div style={{ width: 1, height: 24, background: C.line }} />
      <span className="chip">BPM <b style={{ color: C.ink }}>{bpm ? Math.round(bpm) : "—"}</b></span>
      <span className="chip">
        拍号 <b style={{ color: C.ink }}>{beatsPerBar ? `${beatsPerBar}/4` : "—"}</b>
        {onMeterChange && (
          <input
            className="input"
            type="number"
            min={1}
            max={12}
            defaultValue={beatsPerBar ?? 4}
            title="手动覆盖拍号（重跑量化）"
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              if (v >= 1 && v <= 12) onMeterChange(v);
            }}
            style={{ width: 44 }}
          />
        )}
      </span>

      <span
        className="chip"
        style={{
          marginLeft: "auto",
          background: status === "ready" ? C.successSoft : status === "error" ? C.accentSoft : C.primarySoft,
          borderColor: "transparent",
          color: status === "ready" ? C.success : status === "error" ? C.accent : C.primary,
        }}
      >
        {status === "ready" ? "✓ 已解析 · 可播放/校对" : status === "loading" ? "正在解析音频" : status === "error" ? "音频处理失败" : "上传音频开始转谱"}
      </span>

      <p id="audio-upload-help" style={{ flexBasis: "100%", minWidth: 0, fontSize: 11, lineHeight: 1.6, color: C.ink3 }}>
        常见音频：MP3 / WAV / FLAC / M4A，解码能力取决于浏览器和文件编码。QQ 音乐 QMC / MFLAC / MGG 等受保护格式暂不支持；仅修改后缀无效。也可直接拖拽文件到页面。
      </p>
      {status === "error" && (
        <div role="alert" style={{ flexBasis: "100%", minWidth: 0, fontSize: 12, lineHeight: 1.7, color: C.accent, whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: C.accentSoft, borderRadius: 12, padding: "10px 14px" }}>
          {errorMsg}
        </div>
      )}
    </div>
  );
}