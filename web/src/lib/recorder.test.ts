import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_RECORD_SECONDS,
  createMicRecorder,
  formatSeconds,
  mapRecorderError,
  pickRecorderMime,
  recordingFileName,
  type MediaRecorderLike,
  type RecorderEnv,
  type RecorderError,
  type RecorderState,
} from "./recorder";

function makeStream() {
  const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];
  const stream = { getTracks: () => tracks } as unknown as MediaStream;
  return { stream, tracks };
}

class FakeMediaRecorder implements MediaRecorderLike {
  state: "inactive" | "recording" | "paused" = "inactive";
  mimeType: string;
  ondataavailable: ((ev: BlobEvent) => void) | null = null;
  onstop: ((ev: Event) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  started: number[] = [];
  stopCalls = 0;
  constructor(_stream: MediaStream, options?: { mimeType?: string }) {
    this.mimeType = options?.mimeType ?? "audio/webm";
  }
  start(timeslice?: number) {
    if (this.state !== "inactive") throw new Error("InvalidStateError");
    this.state = "recording";
    this.started.push(timeslice ?? -1);
  }
  stop() {
    this.stopCalls += 1;
    this.state = "inactive";
    this.onstop?.(new Event("stop"));
  }
  emit(data: Blob) {
    this.ondataavailable?.({ data } as BlobEvent);
  }
}

function harness(opts: { gum?: (c: MediaStreamConstraints) => Promise<MediaStream>; supported?: (m: string) => boolean } = {}) {
  const { stream, tracks } = makeStream();
  const recorders: FakeMediaRecorder[] = [];
  const states: RecorderState[] = [];
  const errors: RecorderError[] = [];
  const files: File[] = [];
  const ticks: number[] = [];
  const gum = vi.fn(opts.gum ?? (async () => stream));
  const env: RecorderEnv = {
    getUserMedia: gum,
    isTypeSupported: opts.supported ?? ((m) => m === "audio/webm;codecs=opus"),
    createRecorder: (s, mime) => {
      const r = new FakeMediaRecorder(s, mime ? { mimeType: mime } : undefined);
      recorders.push(r);
      return r;
    },
  };
  const rec = createMicRecorder(
    {
      onState: (s) => states.push(s),
      onError: (e) => errors.push(e),
      onFile: (f) => files.push(f),
      onTick: (s) => ticks.push(s),
    },
    env,
  );
  return { rec, stream, tracks, recorders, states, errors, files, ticks, gum };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("mapRecorderError", () => {
  it.each([
    ["NotAllowedError", "denied"],
    ["PermissionDeniedError", "denied"],
    ["SecurityError", "denied"],
    ["NotFoundError", "no-device"],
    ["DevicesNotFoundError", "no-device"],
    ["OverconstrainedError", "no-device"],
    ["NotReadableError", "busy"],
    ["TrackStartError", "busy"],
  ] as const)("maps %s to %s with a Chinese microphone message", (name, kind) => {
    const err = mapRecorderError(Object.assign(new Error("x"), { name }));
    expect(err.kind).toBe(kind);
    expect(err.message).toContain("麦克风");
  });

  it("maps DOMException instances by name", () => {
    expect(mapRecorderError(new DOMException("denied", "NotAllowedError")).kind).toBe("denied");
  });

  it("maps AbortError to a retryable interruption message", () => {
    const err = mapRecorderError(Object.assign(new Error("x"), { name: "AbortError" }));
    expect(err.kind).toBe("unknown");
    expect(err.message).toContain("中断");
  });

  it("keeps unknown error details visible", () => {
    const err = mapRecorderError(new Error("boom"));
    expect(err.kind).toBe("unknown");
    expect(err.message).toContain("boom");
  });
});

describe("recorder helpers", () => {
  it("picks the first supported mime candidate in order", () => {
    expect(pickRecorderMime((m) => m === "audio/mp4")).toBe("audio/mp4");
    expect(pickRecorderMime((m) => m === "audio/webm;codecs=opus")).toBe("audio/webm;codecs=opus");
    expect(pickRecorderMime(() => false)).toBeUndefined();
  });

  it("formats seconds as m:ss", () => {
    expect(formatSeconds(0)).toBe("0:00");
    expect(formatSeconds(7)).toBe("0:07");
    expect(formatSeconds(30)).toBe("0:30");
    expect(formatSeconds(65)).toBe("1:05");
  });

  it("names recordings with timestamp and container extension", () => {
    const d = new Date(2026, 0, 2, 3, 4, 5);
    expect(recordingFileName("audio/webm;codecs=opus", d)).toBe("recording-20260102-030405.webm");
    expect(recordingFileName("audio/mp4", d)).toBe("recording-20260102-030405.m4a");
    expect(recordingFileName("audio/ogg;codecs=opus", d)).toBe("recording-20260102-030405.ogg");
    expect(recordingFileName(undefined, d)).toBe("recording-20260102-030405.webm");
  });
});

describe("createMicRecorder state machine", () => {
  it("starts: idle → requesting → recording, requests audio and starts MediaRecorder", async () => {
    const h = harness();
    expect(h.rec.getState()).toBe("idle");
    await h.rec.start();
    expect(h.gum).toHaveBeenCalledWith({ audio: true });
    expect(h.states).toEqual(["requesting", "recording"]);
    expect(h.recorders).toHaveLength(1);
    expect(h.recorders[0].started).toHaveLength(1);
    expect(h.rec.getState()).toBe("recording");
  });

  it("stops: recording → stopping → idle, emits a File and releases every track", async () => {
    const h = harness();
    await h.rec.start();
    const r = h.recorders[0];
    r.emit(new Blob(["aa"], { type: "audio/webm" }));
    r.emit(new Blob(["bb"]));
    h.rec.stop();
    expect(h.states).toEqual(["requesting", "recording", "stopping", "idle"]);
    expect(h.files).toHaveLength(1);
    const f = h.files[0];
    expect(f.name).toMatch(/^recording-\d{8}-\d{6}\.webm$/);
    expect(f.type).toBe("audio/webm;codecs=opus");
    expect(await f.text()).toBe("aabb");
    for (const t of h.tracks) expect(t.stop).toHaveBeenCalledTimes(1);
    expect(h.rec.getState()).toBe("idle");
  });

  it("ticks elapsed seconds and auto-stops at the 30s cap", async () => {
    vi.useFakeTimers();
    const h = harness();
    await h.rec.start();
    vi.advanceTimersByTime(5000);
    expect(h.ticks).toContain(5);
    h.recorders[0].emit(new Blob(["x"]));
    vi.advanceTimersByTime((MAX_RECORD_SECONDS - 5) * 1000);
    expect(MAX_RECORD_SECONDS).toBe(30);
    expect(h.files).toHaveLength(1);
    expect(h.rec.getState()).toBe("idle");
    for (const t of h.tracks) expect(t.stop).toHaveBeenCalledTimes(1);
  });

  it("maps permission denial to a Chinese error and returns to idle", async () => {
    const h = harness({
      gum: async () => {
        throw Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
      },
    });
    await h.rec.start();
    expect(h.errors).toHaveLength(1);
    expect(h.errors[0].kind).toBe("denied");
    expect(h.errors[0].message).toContain("权限");
    expect(h.states).toEqual(["requesting", "idle"]);
    expect(h.recorders).toHaveLength(0);
    expect(h.rec.getState()).toBe("idle");
  });

  it("maps a missing microphone to the no-device error", async () => {
    const h = harness({
      gum: async () => {
        throw Object.assign(new Error("Requested device not found"), { name: "NotFoundError" });
      },
    });
    await h.rec.start();
    expect(h.errors[0].kind).toBe("no-device");
    expect(h.errors[0].message).toContain("麦克风");
    expect(h.rec.getState()).toBe("idle");
  });

  it("reports unsupported when neither getUserMedia nor MediaRecorder exist", async () => {
    const errors: RecorderError[] = [];
    const rec = createMicRecorder({ onError: (e) => errors.push(e) }, {});
    await rec.start();
    expect(errors).toHaveLength(1);
    expect(errors[0].kind).toBe("unsupported");
    expect(errors[0].message).toContain("不支持");
    expect(rec.getState()).toBe("idle");
  });

  it("reports unsupported without touching the mic when MediaRecorder is missing", async () => {
    const gum = vi.fn();
    const errors: RecorderError[] = [];
    const rec = createMicRecorder({ onError: (e) => errors.push(e) }, { getUserMedia: gum });
    await rec.start();
    expect(errors[0]?.kind).toBe("unsupported");
    expect(gum).not.toHaveBeenCalled();
  });

  it("ignores start while already recording", async () => {
    const h = harness();
    await h.rec.start();
    await h.rec.start();
    expect(h.gum).toHaveBeenCalledTimes(1);
    expect(h.states).toEqual(["requesting", "recording"]);
  });

  it("ignores stop while idle", () => {
    const h = harness();
    h.rec.stop();
    expect(h.states).toEqual([]);
    expect(h.errors).toEqual([]);
  });

  it("cancels a pending permission request and stops the late-arriving stream", async () => {
    let resolve!: (s: MediaStream) => void;
    const pending = new Promise<MediaStream>((res) => {
      resolve = res;
    });
    const h = harness({ gum: () => pending });
    const p = h.rec.start();
    expect(h.rec.getState()).toBe("requesting");
    h.rec.stop();
    expect(h.rec.getState()).toBe("idle");
    resolve(h.stream);
    await p;
    for (const t of h.tracks) expect(t.stop).toHaveBeenCalledTimes(1);
    expect(h.recorders).toHaveLength(0);
    expect(h.states).toEqual(["requesting", "idle"]);
  });

  it("dispose releases the microphone and suppresses late data", async () => {
    const h = harness();
    await h.rec.start();
    h.recorders[0].emit(new Blob(["x"]));
    h.rec.dispose();
    for (const t of h.tracks) expect(t.stop).toHaveBeenCalledTimes(1);
    expect(h.recorders[0].onstop).toBeNull();
    expect(h.files).toHaveLength(0);
    expect(h.rec.getState()).toBe("idle");
  });

  it("surfaces an empty recording as an error instead of an empty file", async () => {
    const h = harness();
    await h.rec.start();
    h.rec.stop();
    expect(h.files).toHaveLength(0);
    expect(h.errors).toHaveLength(1);
    expect(h.errors[0].message).toContain("未采集");
    for (const t of h.tracks) expect(t.stop).toHaveBeenCalledTimes(1);
  });

  it("releases the microphone on a runtime recorder error", async () => {
    const h = harness();
    await h.rec.start();
    const ev = {
      error: Object.assign(new Error("device lost"), { name: "NotReadableError" }),
    } as ErrorEvent;
    h.recorders[0].onerror?.(ev);
    expect(h.errors[0].kind).toBe("busy");
    expect(h.rec.getState()).toBe("idle");
    for (const t of h.tracks) expect(t.stop).toHaveBeenCalledTimes(1);
  });
});