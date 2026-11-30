import { useRef } from "react";
import type { Status } from "../App";
import { MAX_RECORD_SECONDS, formatSeconds, type RecorderState } from "../lib/recorder";

interface Props {
  status: Status;
  errorMsg: string;
  onUpload: (file: File) => void;
  onDemo: () => void;
  recordState?: RecorderState;
  recordSeconds?: number;
  recordError?: string | null;
  onRecordToggle?: () => void;
  onCompose?: () => void;
  composeOpen?: boolean;
  audioUploadEnabled?: boolean;
  microphoneEnabled?: boolean;
  demoMode?: boolean;
  librarySongs?: { id: string; title: string }[];
  onLibrarySong?: (id: string) => void;
  localSongs?: { id: string; title: string; description: string }[];
  onLocalSong?: (id: string) => void;
}

export default function Toolbar(p: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const ready = p.status === "ready";
  const recState = p.recordState ?? "idle";
  const recording = recState === "recording";
  const recBusy = recState === "requesting" || recState === "stopping";
  const audioUploadEnabled = p.audioUploadEnabled ?? true;
  const microphoneEnabled = p.microphoneEnabled ?? true;
  const statusTone = ready ? "is-ready" : p.status === "error" ? "is-error" : p.status === "loading" ? "is-loading" : "is-idle";
  return (
    <div className="workspace-toolbar">
      <input ref={fileRef} id="audio-file" name="audio-file" type="file" accept="audio/*" aria-label="选择音频文件" style={{ display: "none" }} onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) p.onUpload(f);
        e.target.value = "";
      }} />
      <button className="btn" type="button" onClick={() => fileRef.current?.click()} disabled={p.status === "loading" || !audioUploadEnabled} title={audioUploadEnabled ? "上传音频转谱（请只使用你有权处理的音频）" : "线上演示不包含音频上传识别，请使用本地完整版"}>
        {p.status === "loading" ? "解析中…" : "⬆ 上传"}
      </button>
      {p.onRecordToggle && (
        <button className={`btn btn-record ${recording ? "btn-primary" : ""}`} type="button" onClick={p.onRecordToggle} disabled={p.status === "loading" || recBusy || !microphoneEnabled} aria-pressed={recording} title={microphoneEnabled ? (recording ? "停止录音并转谱（最长 30 秒）" : "麦克风录音（最长 30 秒）") : "线上演示不包含麦克风转谱，请使用本地完整版"}>
          {recState === "requesting" ? "请求权限…" : recState === "stopping" ? "保存中…" : recording ? "■ 停止录音" : "● 录音"}
        </button>
      )}
      {recording && <span className="chip record-chip" role="status"><span className="record-dot" aria-hidden="true" />录音中 <b>{formatSeconds(p.recordSeconds ?? 0)}</b> / {formatSeconds(MAX_RECORD_SECONDS)}</span>}
      <button className="btn toolbar-demo-btn" type="button" onClick={p.onDemo} title="加载内置示例《茉莉花》">♪ 茉莉花</button>
      {p.librarySongs && p.librarySongs.length > 0 && p.onLibrarySong && (
        <select
          className="btn"
          aria-label="公版曲库"
          title="内置公版曲目；热门歌曲请导入你有权使用的音频"
          defaultValue=""
          onChange={(event) => {
            const id = event.target.value;
            event.target.value = "";
            if (id) p.onLibrarySong?.(id);
          }}
        >
          <option value="">♪ 公版曲库</option>
          {p.librarySongs.map((song) => <option key={song.id} value={song.id}>{song.title}</option>)}
        </select>
      )}
      {p.localSongs && p.localSongs.length > 0 && p.onLocalSong && (
        <select
          className="btn"
          aria-label="扩展曲库"
          title="用户提供音频的转谱；原始录音不随应用打包"
          defaultValue=""
          disabled={p.status === "loading"}
          onChange={(event) => {
            const id = event.target.value;
            event.target.value = "";
            if (id) p.onLocalSong?.(id);
          }}
        >
          <option value="">♪ 扩展曲库</option>
          {p.localSongs.map((song) => <option key={song.id} value={song.id} title={song.description}>{song.title}</option>)}
        </select>
      )}
      {audioUploadEnabled && <span className="micro toolbar-upload-hint">热门歌曲请用「上传」导入你有权使用的音频</span>}
      {p.onCompose && <button className={`btn compose-toggle ${p.composeOpen ? "btn-primary" : ""}`} type="button" onClick={p.onCompose} aria-pressed={p.composeOpen ?? false} title="规则化创作（规则生成 · 非 AI 模型）">✦ 创作</button>}
      <span className={`chip status-chip ${statusTone}`}>
        {ready ? "✓ 已解析" : p.status === "loading" ? "⏳ 解析中" : p.status === "error" ? "! 处理失败" : p.demoMode ? "♪ 演示曲" : "⬆ 待上传"}
      </span>
      {p.errorMsg && <div className="inline-error" role="alert">{p.errorMsg}</div>}
      {p.recordError && <div className="inline-error" role="alert">{p.recordError}</div>}
    </div>
  );
}
