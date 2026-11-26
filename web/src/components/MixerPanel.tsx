import { C } from "../theme";
import { INSTRUMENT_NAMES } from "../lib/instrument";
import { TONE_PRESETS, TONE_PRESET_LABELS, type TonePreset } from "../lib/tonePresets";
import type { MusicProject, TrackMixer } from "../lib/musicIr";

export type MixerSaveState = "idle" | "saving" | "saved" | "error";

interface Props {
  project: MusicProject | null;
  isPlaying: boolean;
  onPlay: () => void;
  onStop: () => void;
  onMixerChange: (trackId: string, patch: Partial<TrackMixer>) => void;
  onPresetChange: (trackId: string, preset: TonePreset) => void;
  onSave: () => void;
  onLoad: () => void;
  saveState: MixerSaveState;
  saveError?: string | null;
  onClose?: () => void;
}

/** 每轨混音台（玻璃卡）：volume/pan/mute/solo/preset，≥44px 触控、aria 完整、微标签 ink2。 */
export default function MixerPanel({ project, isPlaying, onPlay, onStop, onMixerChange, onPresetChange, onSave, onLoad, saveState, saveError, onClose }: Props) {
  const tracks = project?.tracks ?? [];
  const hasTracks = tracks.length > 0;
  return (
    <div className="panel mixer-panel" style={{ display: "flex", flexDirection: "column", gap: 10, flexBasis: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span className="micro">多轨混音 · Music IR v1</span>
        <button
          className="btn btn-primary"
          aria-label={isPlaying ? "停止合奏" : "合奏播放"}
          disabled={!hasTracks}
          onClick={isPlaying ? onStop : onPlay}
          style={{ marginLeft: "auto" }}
        >
          {isPlaying ? "停止" : "合奏播放"}
        </button>
        <button className="btn" aria-label="保存项目" disabled={!project || saveState === "saving"} onClick={onSave}>
          {saveState === "saving" ? "保存中…" : "保存项目"}
        </button>
        <button className="btn" aria-label="恢复项目" disabled={!project} onClick={onLoad}>恢复项目</button>
        {saveState === "saved" && <span className="chip" role="status" style={{ color: C.successText, background: C.successSoft }}>已保存</span>}
        {onClose && (
          <button className="btn btn-ghost" aria-label="关闭混音面板" title="关闭" onClick={onClose} style={{ padding: "6px 12px" }}>✕</button>
        )}
      </div>
      <p className="mixer-note" style={{ margin: 0 }}>
        tick 权威 · PPQ 480 · 与单乐器播放器共享同一 Transport 统一调度真实采样；mute/solo/volume/pan 实时生效。
      </p>
      {saveState === "error" && saveError && (
        <div role="alert" style={{ fontSize: 12, color: C.accentText, whiteSpace: "pre-wrap" }}>{saveError}</div>
      )}
      {!hasTracks ? (
        <div className="mixer-note">加载乐谱后自动生成轨道。</div>
      ) : (
        <div className="mixer-tracks" style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {tracks.map((track) => (
            <div key={track.id} className="mixer-track glass-card" aria-label={`轨道 ${track.name}`} style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8, flex: "1 1 220px", minWidth: 220 }}>
              <span className="micro">{INSTRUMENT_NAMES[track.kind]} · {track.name}</span>
              <label className="chip" htmlFor={`mixer-volume-${track.id}`}>音量
                <input
                  id={`mixer-volume-${track.id}`}
                  name={`mixer-volume-${track.id}`}
                  className="input mixer-range"
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={track.mixer.volume}
                  aria-label={`${track.name} 音量`}
                  onChange={(e) => onMixerChange(track.id, { volume: Number(e.target.value) })}
                  style={{ flex: 1, minWidth: 80 }}
                />
              </label>
              <label className="chip" htmlFor={`mixer-pan-${track.id}`}>声像
                <input
                  id={`mixer-pan-${track.id}`}
                  name={`mixer-pan-${track.id}`}
                  className="input mixer-range"
                  type="range"
                  min={-1}
                  max={1}
                  step={0.01}
                  value={track.mixer.pan}
                  aria-label={`${track.name} 声像`}
                  onChange={(e) => onMixerChange(track.id, { pan: Number(e.target.value) })}
                  style={{ flex: 1, minWidth: 80 }}
                />
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  className={`btn ${track.mixer.mute ? "on-grad" : ""}`}
                  aria-label={`${track.name} 静音`}
                  aria-pressed={track.mixer.mute}
                  onClick={() => onMixerChange(track.id, { mute: !track.mixer.mute })}
                  style={{ flex: 1, justifyContent: "center" }}
                >
                  静音
                </button>
                <button
                  className={`btn ${track.mixer.solo ? "on-grad" : ""}`}
                  aria-label={`${track.name} 独奏`}
                  aria-pressed={track.mixer.solo}
                  onClick={() => onMixerChange(track.id, { solo: !track.mixer.solo })}
                  style={{ flex: 1, justifyContent: "center" }}
                >
                  独奏
                </button>
              </div>
              <label className="chip" htmlFor={`mixer-preset-${track.id}`}>音色
                <select
                  id={`mixer-preset-${track.id}`}
                  name={`mixer-preset-${track.id}`}
                  className="input"
                  value={track.tonePreset}
                  aria-label={`${track.name} 音色预设`}
                  onChange={(e) => onPresetChange(track.id, e.target.value as TonePreset)}
                >
                  {TONE_PRESETS.map((preset) => (
                    <option key={preset} value={preset}>{TONE_PRESET_LABELS[preset]}</option>
                  ))}
                </select>
              </label>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}