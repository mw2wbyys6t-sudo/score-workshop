// 麦克风录音控制器：状态机 + 错误映射 + 30s 上限。
// 浏览器原生 getUserMedia/MediaRecorder，无第三方依赖；env 注入便于单测。
// 产物 File 交给现有 decodeToMonoWav → computePeaks → fetchScore 转谱链路。

export const MAX_RECORD_SECONDS = 30;

export type RecorderState = "idle" | "requesting" | "recording" | "stopping";

export type RecorderErrorKind = "unsupported" | "denied" | "no-device" | "busy" | "unknown";

export interface RecorderError {
  kind: RecorderErrorKind;
  message: string;
}

/** MediaRecorder 的最小结构接口（真实 MediaRecorder 结构兼容）。 */
export interface MediaRecorderLike {
  readonly state: "inactive" | "recording" | "paused";
  readonly mimeType: string;
  start(timeslice?: number): void;
  stop(): void;
  ondataavailable: ((ev: BlobEvent) => void) | null;
  onstop: ((ev: Event) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
}

export interface RecorderEnv {
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  createRecorder?: (stream: MediaStream, mimeType: string | undefined) => MediaRecorderLike;
  isTypeSupported?: (mimeType: string) => boolean;
}

export interface RecorderEvents {
  onState?: (state: RecorderState) => void;
  onTick?: (seconds: number) => void;
  onError?: (error: RecorderError) => void;
  onFile?: (file: File) => void;
}

export interface MicRecorder {
  getState(): RecorderState;
  start(): Promise<void>;
  stop(): void;
  dispose(): void;
}

export const RECORDER_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
] as const;

export function pickRecorderMime(isSupported: (mime: string) => boolean): string | undefined {
  for (const mime of RECORDER_MIME_CANDIDATES) if (isSupported(mime)) return mime;
  return undefined;
}

/** DOMException.name → 明确中文错误（权限拒绝/不支持/无设备/被占用）。 */
export function mapRecorderError(e: unknown): RecorderError {
  const name = typeof e === "object" && e !== null && "name" in e ? String((e as { name: unknown }).name) : "";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return { kind: "denied", message: "麦克风权限被拒绝。请在浏览器地址栏的站点设置中允许使用麦克风，然后重试。" };
    case "NotFoundError":
    case "DevicesNotFoundError":
      return { kind: "no-device", message: "未找到可用的麦克风。请连接麦克风设备后重试。" };
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return { kind: "no-device", message: "没有满足录音要求的麦克风设备。请检查设备连接后重试。" };
    case "NotReadableError":
    case "TrackStartError":
      return { kind: "busy", message: "麦克风无法读取，可能被其他应用占用。请关闭占用麦克风的应用后重试。" };
    case "AbortError":
      return { kind: "unknown", message: "录音被系统中断，请重试。" };
    default:
      return { kind: "unknown", message: `录音失败：${e instanceof Error ? e.message : String(e)}` };
  }
}

const UNSUPPORTED: RecorderError = {
  kind: "unsupported",
  message: "当前环境不支持录音：请使用支持 MediaRecorder 的浏览器，并通过 HTTPS 或 localhost 安全上下文访问。",
};

export function formatSeconds(total: number): string {
  const s = Math.max(0, Math.floor(total));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function recordingFileName(mimeType: string | undefined, date = new Date()): string {
  const ext = mimeType?.includes("mp4") ? "m4a" : mimeType?.includes("ogg") ? "ogg" : "webm";
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `recording-${stamp}.${ext}`;
}

function resolveGetUserMedia(env: RecorderEnv): ((c: MediaStreamConstraints) => Promise<MediaStream>) | null {
  if (env.getUserMedia) return env.getUserMedia;
  if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
    return navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  }
  return null;
}

function resolveCreateRecorder(env: RecorderEnv): RecorderEnv["createRecorder"] | null {
  if (env.createRecorder) return env.createRecorder;
  if (typeof MediaRecorder !== "undefined") {
    return (stream, mime) => new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  }
  return null;
}

export function createMicRecorder(events: RecorderEvents, env: RecorderEnv = {}): MicRecorder {
  let state: RecorderState = "idle";
  let stream: MediaStream | null = null;
  let recorder: MediaRecorderLike | null = null;
  let chunks: Blob[] = [];
  let activeMime: string | undefined;
  let startedAt = 0;
  let tickTimer: ReturnType<typeof setInterval> | null = null;
  let capTimer: ReturnType<typeof setTimeout> | null = null;
  let session = 0;
  let disposed = false;

  const setState = (next: RecorderState) => {
    if (state === next) return;
    state = next;
    events.onState?.(next);
  };
  const clearTimers = () => {
    if (tickTimer !== null) { clearInterval(tickTimer); tickTimer = null; }
    if (capTimer !== null) { clearTimeout(capTimer); capTimer = null; }
  };
  const releaseTracks = () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  };
  const detachRecorder = () => {
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
    }
    recorder = null;
    chunks = [];
  };
  const fail = (error: RecorderError) => {
    clearTimers();
    detachRecorder();
    releaseTracks();
    setState("idle");
    events.onError?.(error);
  };

  async function start(): Promise<void> {
    if (disposed || state !== "idle") return;
    const gum = resolveGetUserMedia(env);
    const create = resolveCreateRecorder(env);
    if (!gum || !create) {
      events.onError?.(UNSUPPORTED);
      return;
    }
    const mine = ++session;
    setState("requesting");
    let acquired: MediaStream;
    try {
      acquired = await gum({ audio: true });
    } catch (e) {
      if (mine === session) {
        setState("idle");
        events.onError?.(mapRecorderError(e));
      }
      return;
    }
    // 等待权限期间被取消/卸载：立即释放迟到的麦克风
    if (disposed || mine !== session) {
      acquired.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = acquired;
    const isSupported =
      env.isTypeSupported ??
      (typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function"
        ? MediaRecorder.isTypeSupported.bind(MediaRecorder)
        : () => false);
    const mime = pickRecorderMime(isSupported);
    let rec: MediaRecorderLike;
    try {
      rec = create(acquired, mime);
    } catch (e) {
      fail(mapRecorderError(e));
      return;
    }
    recorder = rec;
    activeMime = mime;
    chunks = [];
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    rec.onerror = (ev) => {
      fail(mapRecorderError(ev.error ?? ev));
    };
    rec.onstop = () => {
      clearTimers();
      const type = rec.mimeType || activeMime || "audio/webm";
      const blob = new Blob(chunks, { type });
      chunks = [];
      recorder = null;
      releaseTracks();
      setState("idle");
      if (blob.size > 0) events.onFile?.(new File([blob], recordingFileName(type), { type }));
      else events.onError?.({ kind: "unknown", message: "录音为空：未采集到音频数据。请检查麦克风是否静音或被占用后重试。" });
    };
    try {
      rec.start(250);
    } catch (e) {
      fail(mapRecorderError(e));
      return;
    }
    startedAt = Date.now();
    setState("recording");
    events.onTick?.(0);
    tickTimer = setInterval(() => {
      events.onTick?.(Math.min(MAX_RECORD_SECONDS, Math.floor((Date.now() - startedAt) / 1000)));
    }, 250);
    capTimer = setTimeout(() => stop(), MAX_RECORD_SECONDS * 1000);
  }

  function stop(): void {
    if (disposed) return;
    if (state === "requesting") {
      // 取消尚未授权的请求：session 递增使迟到的 stream 被释放
      session += 1;
      setState("idle");
      return;
    }
    if (state !== "recording" || !recorder) return;
    clearTimers();
    setState("stopping");
    try {
      recorder.stop();
    } catch (e) {
      fail(mapRecorderError(e));
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    session += 1;
    clearTimers();
    const rec = recorder;
    detachRecorder();
    try {
      if (rec && rec.state === "recording") rec.stop();
    } catch {
      // 释放优先，忽略停止异常
    }
    releaseTracks();
    state = "idle";
  }

  return { getState: () => state, start, stop, dispose };
}