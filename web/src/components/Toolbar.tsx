import { useRef } from "react";
import { C } from "../theme";
import type { Status } from "../App";
import { TONE_PRESETS, TONE_PRESET_LABELS, type TonePreset } from "../lib/tonePresets";
import { MAX_RECORD_SECONDS, formatSeconds, type RecorderState } from "../lib/recorder";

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
  tonePreset: TonePreset;
  onTonePreset: (preset: TonePreset) => void;
  metronome: boolean;
  onMetronome: () => void;
  loop: boolean;
  onLoop: () => void;
  playbackDisabled?: boolean;
  recordState?: RecorderState;
  recordSeconds?: number;
  recordError?: string | null;
  onRecordToggle?: () => void;
  onCompose?: () => void;
  composeOpen?: boolean;
  audioUploadEnabled?: boolean;
  microphoneEnabled?: boolean;
  demoMode?: boolean;
}

const RATES = [0.5, 0.75, 1, 1.25, 1.5];

export default function Toolbar(p: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const ready = p.status === "ready";
  const recState = p.recordState ?? "idle";
  const recording = recState === "recording";
  const recBusy = recState === "requesting" || recState === "stopping";
  const audioUploadEnabled = p.audioUploadEnabled ?? true;
  const microphoneEnabled = p.microphoneEnabled ?? true;
  return (
    <div
      className="transport-toolbar transport-dock"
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
        id="audio-file"
        name="audio-file"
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
      <button className="btn btn-primary" style={{ borderRadius: 999, padding: "9px 22px" }} onClick={p.onPlay} disabled={!ready || p.playbackDisabled} title="播放/暂停 (Space)">
        {p.isPlaying ? "⏸ 暂停" : "▶ 播放"}
      </button>
      <button className="btn" style={{ borderRadius: 999 }} onClick={p.onStop} disabled={!ready} title="停止">■</button>
      <button
        className="btn"
        style={{ borderRadius: 999 }}
        onClick={() => fileRef.current?.click()}
        disabled={p.status === "loading" || !audioUploadEnabled}
        title={audioUploadEnabled ? "上传音频" : "线上演示不包含音频上传识别，请使用本地完整版"}
      >
        {p.status === "loading" ? "解析中…" : "⬆ 上传"}
      </button>
      {p.onRecordToggle && (
        <button
          className={`btn btn-record ${recording ? "btn-primary" : ""}`}
          style={{ borderRadius: 999 }}
          onClick={p.onRecordToggle}
          disabled={p.status === "loading" || recBusy || !microphoneEnabled}
          aria-pressed={recording}
          title={microphoneEnabled ? (recording ? "停止录音并转谱（最长 30 秒）" : "麦克风录音（最长 30 秒）") : "线上演示不包含麦克风转谱，请使用本地完整版"}
        >
          {recState === "requesting" ? "请求权限…" : recState === "stopping" ? "保存中…" : recording ? "■ 停止录音" : "● 录音"}
        </button>
      )}
      {recording && (
        <span className="chip record-chip" role="status">
          <span className="record-dot" aria-hidden="true" />
          录音中 <b style={{ color: C.ink }}>{formatSeconds(p.recordSeconds ?? 0)}</b> / {formatSeconds(MAX_RECORD_SECONDS)}
        </span>
      )}
      <button className="btn" style={{ borderRadius: 999, color: C.primary, borderColor: C.primary }} onClick={p.onDemo} title="加载内置示例《茉莉花》">
        ♪ 茉莉花
      </button>
      {p.onCompose && (
        <button
          className={`btn compose-toggle ${p.composeOpen ? "btn-primary" : ""}`}
          style={{ borderRadius: 999 }}
          onClick={p.onCompose}
          aria-pressed={p.composeOpen ?? false}
          title="规则化创作（规则生成 · 非 AI 模型）"
        >
          ✦ 创作
        </button>
      )}

      <div style={{ width: 1, height: 24, background: C.line }} />
      <label className="chip" htmlFor="playback-rate" title="播放速度">
        速度
        <select id="playback-rate" name="playback-rate" className="input" value={p.rate} onChange={(e) => p.onRate(parseFloat(e.target.value))} style={{ width: 64 }}>
          {RATES.map((r) => (
            <option key={r} value={r}>{r}×</option>
          ))}
        </select>
      </label>
      <label className="chip" htmlFor="playback-volume" title="音量">
        音量
        <input id="playback-volume" name="playback-volume" type="range" min={0} max={1} step={0.05} value={p.volume} onChange={(e) => p.onVolume(parseFloat(e.target.value))} style={{ width: 80, accentColor: C.primary }} />
      </label>
      <label className="chip" htmlFor="tone-preset" title="音色">
        音色
        <select
          id="tone-preset"
          name="tone-preset"
          className="input"
          value={p.tonePreset}
          onChange={(event) => p.onTonePreset(event.target.value as TonePreset)}
          style={{ width: 76 }}
        >
          {TONE_PRESETS.map((preset) => (
            <option key={preset} value={preset}>{TONE_PRESET_LABELS[preset]}</option>
          ))}
        </select>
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
          <input id="beats-per-bar" name="beats-per-bar" className="input" type="number" min={1} max={12} defaultValue={p.beatsPerBar ?? 4} aria-label="手动覆盖拍号（重跑量化）" title="手动覆盖拍号（重跑量化）"
            onChange={(e) => { const v = parseInt(e.target.value, 10); if (v >= 1 && v <= 12) p.onMeterChange!(v); }} style={{ width: 44 }} />
        )}
      </span>

      <span className="chip" style={{ marginLeft: "auto", background: ready ? C.successSoft : p.status === "error" ? C.accentSoft : C.primarySoft, borderColor: "transparent", color: ready ? C.successText : p.status === "error" ? C.accentText : C.primary }}>
        {ready ? "✓ 已解析" : p.status === "loading" ? "⏳ 解析中" : p.status === "error" ? "! 处理失败" : p.demoMode ? "♪ 演示曲" : "⬆ 待上传"}
      </span>

      {p.errorMsg && (
        <div role="alert" style={{ flexBasis: "100%", fontSize: 12, lineHeight: 1.7, color: C.accentText, whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: C.accentSoft, borderRadius: 12, padding: "10px 14px" }}>
          {p.errorMsg}
        </div>
      )}
      {p.recordError && (
        <div role="alert" style={{ flexBasis: "100%", fontSize: 12, lineHeight: 1.7, color: C.accentText, whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: C.accentSoft, borderRadius: 12, padding: "10px 14px" }}>
          {p.recordError}
        </div>
      )}
    </div>
  );
}