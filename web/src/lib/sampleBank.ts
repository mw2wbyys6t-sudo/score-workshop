import * as Tone from "tone";
import { INSTRUMENTS, type Instrument } from "./instrument";
import { pickSample, validateManifest, validateVelocity, type InstrumentManifest } from "./sampleSelection";
import { getSampleAudioContext } from "./audioContext";
import { createSampleToneGraph, type SampleMaster, type SampleToneGraph } from "./sampleToneGraph";
import { getDrumToneRoute, type TonePreset, type ToneRoute } from "./tonePresets";
import { SampleLru } from "./sampleLru";

export type BankState = "idle" | "loading" | "ready" | "error";
export interface SampleBankStatus {
  state: BankState;
  loaded: number;
  total: number;
  error: string | null;
}

/** 采样缓存配置（Phase 8）：按解码字节预算 LRU 淘汰，可配。 */
export interface SampleBankConfig {
  /** 已解码采样驻留总字节预算；超出按最久未用淘汰并 dispose，播放时按需重新加载校验。 */
  cacheBudgetBytes?: number;
}

/** 默认 256 MiB：四乐器全量解码约 2.5 GB，必须设上限；典型曲目工作集远小于整 bank。 */
export const DEFAULT_CACHE_BUDGET_BYTES = 256 * 1024 * 1024;

export interface SampleCacheStats {
  entries: number;
  bytes: number;
  capacity: number;
}

export interface SampleVoice {
  playbackRate: number;
  connect(target: unknown): unknown;
  start(time: number, offset: number, duration: number): unknown;
  stop(): unknown;
  onstop(callback: () => void): unknown;
  dispose(): unknown;
}

export interface SampleBankDependencies {
  loadManifest(instrument: Instrument, signal?: AbortSignal): Promise<unknown>;
  loadBuffer(url: string, expectedSha256: string, signal?: AbortSignal): Promise<Tone.ToneAudioBuffer>;
  createPlayer(buffer: Tone.ToneAudioBuffer): SampleVoice;
  createMaster(): SampleMaster;
  createToneGraph(master: SampleMaster): SampleToneGraph;
  now(): number;
  stopTransport(): void;
  /** 估算解码后字节数（float32）；缺省按 length×numberOfChannels×4，未知时记 1。 */
  bufferBytes?(buffer: Tone.ToneAudioBuffer): number;
}

export async function loadVerifiedBuffer(url: string, expectedSha256: string, signal?: AbortSignal): Promise<Tone.ToneAudioBuffer> {
  const response = await fetch(`/samples/${url}`, { signal });
  if (!response.ok) throw new Error(`采样文件加载失败：${url}（HTTP ${response.status}）`);
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const actual = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (actual !== expectedSha256) throw new Error(`采样文件校验失败：${url}`);
  const context = getSampleAudioContext();
  await context.resume();
  const decoded = await (context.rawContext as AudioContext).decodeAudioData(bytes.slice(0));
  return new Tone.ToneAudioBuffer(decoded);
}

export async function loadSampleManifest(instrument: Instrument, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(`/samples/${instrument}.json`, { signal });
  if (!response.ok) throw new Error(`采样清单加载失败：${instrument}.json（HTTP ${response.status}）`);
  try {
    return await response.json();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`采样清单解析失败：${instrument}.json（${detail}）`);
  }
}

const defaultDependencies: SampleBankDependencies = {
  loadManifest: loadSampleManifest,
  loadBuffer: loadVerifiedBuffer,
  createPlayer: (buffer) => {
    const player = new Tone.Player({ url: buffer, context: getSampleAudioContext(), fadeIn: 0.005, fadeOut: 0.005 });
    return {
      get playbackRate() { return player.playbackRate; },
      set playbackRate(value: number) { player.playbackRate = value; },
      connect: (target) => player.connect(target as Tone.ToneAudioNode),
      start: (time, offset, duration) => player.start(time, offset, duration),
      stop: () => player.stop(),
      onstop: (callback) => { player.onstop = callback; },
      dispose: () => player.dispose(),
    };
  },
  createMaster: () => {
    const context = getSampleAudioContext();
    const limiter = new Tone.Limiter({ context, threshold: -1 });
    const ceiling = 10 ** (-1 / 20);
    const curve = Float32Array.from({ length: 4097 }, (_, index) => {
      const input = index / 2048 - 1;
      return Math.max(-ceiling, Math.min(ceiling, input));
    });
    const safety = new Tone.WaveShaper({ context, mapping: curve });
    safety.oversample = "4x";
    // Oversampling reconstruction can exceed the curve bound between samples.
    const sampleCeiling = new Tone.WaveShaper({ context, mapping: curve });
    sampleCeiling.oversample = "none";
    sampleCeiling.toDestination();
    safety.connect(sampleCeiling);
    limiter.connect(safety);
    return new Tone.Gain({ context, gain: 0.9 }).connect(limiter);
  },
  createToneGraph: (master) => createSampleToneGraph(master),
  now: () => getSampleAudioContext().currentTime + getSampleAudioContext().lookAhead,
  stopTransport: () => {
    Tone.Transport.stop();
    Tone.Transport.cancel();
  },
  bufferBytes: (buffer) => {
    const frames = buffer.length;
    const channels = buffer.numberOfChannels;
    return Number.isFinite(frames) && Number.isFinite(channels) && frames > 0 && channels > 0
      ? frames * channels * 4
      : 1;
  },
};

function idleStatus(): SampleBankStatus {
  return { state: "idle", loaded: 0, total: 0, error: null };
}

export interface SampleBank {
  getStatus(instrument: Instrument): SampleBankStatus;
  subscribe(listener: () => void): () => void;
  loadInstrument(instrument: Instrument): Promise<void>;
  validateSample(instrument: Instrument, midi: number, velocity: number): void;
  playSample(instrument: Instrument, midi: number, velocity: number, duration: number, time?: number, output?: Tone.ToneAudioNode): Promise<void>;
  playDrumSample(piece: string, technique: string, velocity: number, duration: number, time?: number, output?: Tone.ToneAudioNode): Promise<void>;
  setTonePreset(preset: TonePreset): void;
  setVolume(value: number): void;
  stopSamples(): void;
  getMaster(): SampleMaster;
  /** LRU 缓存诊断：驻留条数/字节/预算。 */
  getCacheStats(): SampleCacheStats;
}

interface CachedSample {
  instrument: Instrument;
  path: string;
  buffer: Tone.ToneAudioBuffer;
}

export function createSampleBank(overrides: Partial<SampleBankDependencies> = {}, config: SampleBankConfig = {}): SampleBank {
  const dependencies = { ...defaultDependencies, ...overrides };
  const statuses = new Map<Instrument, SampleBankStatus>(INSTRUMENTS.map((instrument) => [instrument, idleStatus()]));
  const manifests = new Map<Instrument, InstrumentManifest>();
  const buffers = new Map<Instrument, Map<string, Tone.ToneAudioBuffer>>();
  const cursors = new Map<Instrument, Map<string, number>>();
  const pending = new Map<Instrument, Promise<void>>();
  const pendingReloads = new Map<string, Promise<Tone.ToneAudioBuffer>>();
  const operations = new Set<AbortController>();
  const listeners = new Set<() => void>();
  const voices = new Set<SampleVoice>();
  // 活跃发声计数：正在播放的采样不被 LRU 淘汰（避免 dispose 影响发声）。
  const activeByBuffer = new Map<Tone.ToneAudioBuffer, number>();
  const voiceBuffers = new Map<SampleVoice, Tone.ToneAudioBuffer>();
  const disposedBuffers = new WeakSet<Tone.ToneAudioBuffer>();
  const disposeBuffer = (buffer: Tone.ToneAudioBuffer) => {
    if (disposedBuffers.has(buffer)) return;
    disposedBuffers.add(buffer);
    buffer.dispose?.();
  };
  const retainBuffer = (buffer: Tone.ToneAudioBuffer) => {
    activeByBuffer.set(buffer, (activeByBuffer.get(buffer) ?? 0) + 1);
  };
  const releaseVoiceBuffer = (voice: SampleVoice) => {
    const buffer = voiceBuffers.get(voice);
    if (!buffer) return;
    voiceBuffers.delete(voice);
    const remaining = (activeByBuffer.get(buffer) ?? 1) - 1;
    if (remaining > 0) activeByBuffer.set(buffer, remaining);
    else activeByBuffer.delete(buffer);
  };
  const cacheKey = (instrument: Instrument, path: string) => `${instrument}:${path}`;
  const cache = new SampleLru<string, CachedSample>({
    capacity: config.cacheBudgetBytes ?? DEFAULT_CACHE_BUDGET_BYTES,
    onEvict: (_key, entry) => {
      buffers.get(entry.instrument)?.delete(entry.path);
      disposeBuffer(entry.buffer);
    },
    canEvict: (_key, entry) => (activeByBuffer.get(entry.buffer) ?? 0) === 0,
  });
  const master = dependencies.createMaster();
  let tone: SampleToneGraph;
  try {
    tone = dependencies.createToneGraph(master);
  } catch (error) {
    try {
      master.dispose();
    } catch {
      // Preserve the original graph creation failure.
    }
    throw error;
  }
  let generation = 0;

  const notify = () => listeners.forEach((listener) => listener());
  const status = (instrument: Instrument) => statuses.get(instrument)!;
  const update = (instrument: Instrument, patch: Partial<SampleBankStatus>) => {
    statuses.set(instrument, { ...status(instrument), ...patch });
    notify();
  };
  const clearBank = (instrument: Instrument) => {
    manifests.delete(instrument);
    const resident = buffers.get(instrument);
    if (resident) for (const path of [...resident.keys()]) cache.delete(cacheKey(instrument, path));
    buffers.delete(instrument);
    cursors.delete(instrument);
  };
  const stopVoices = () => {
    for (const voice of [...voices]) {
      voices.delete(voice);
      releaseVoiceBuffer(voice);
      voice.stop();
      voice.dispose();
    }
  };

  const load = async (instrument: Instrument): Promise<void> => {
    if (status(instrument).state === "ready") return;
    const existing = pending.get(instrument);
    if (existing) return existing;
    const loadGeneration = generation;
    const controller = new AbortController();
    operations.add(controller);
    clearBank(instrument);
    const bankBuffers = new Map<string, Tone.ToneAudioBuffer>();
    buffers.set(instrument, bankBuffers);
    update(instrument, { state: "loading", loaded: 0, total: 0, error: null });
    // 状态监听器可能同步 stop 并重试；旧 load 不得继续启动请求或覆盖新 pending。
    if (loadGeneration !== generation || controller.signal.aborted) {
      operations.delete(controller);
      if (buffers.get(instrument) === bankBuffers) clearBank(instrument);
      return;
    }
    let operation: Promise<void> | undefined;
    operation = (async () => {
      try {
        const manifest = validateManifest(await dependencies.loadManifest(instrument, controller.signal));
        if (manifest.instrument !== instrument) throw new Error(`采样清单乐器不匹配：期望 ${instrument}，实际 ${manifest.instrument}`);
        if (loadGeneration !== generation) return;
        const paths = [...new Set(Object.keys(manifest.checksums))];
        update(instrument, { total: paths.length });
        let count = 0;
        for (const path of paths) {
          const buffer = await dependencies.loadBuffer(path, manifest.checksums[path], controller.signal);
          if (loadGeneration !== generation) { disposeBuffer(buffer); return; }
          bankBuffers.set(path, buffer);
          cache.set(cacheKey(instrument, path), { instrument, path, buffer }, dependencies.bufferBytes!(buffer));
          count += 1;
          update(instrument, { loaded: count });
        }
        if (loadGeneration !== generation) return;
        manifests.set(instrument, manifest);
        cursors.set(instrument, new Map());
        update(instrument, { state: "ready", loaded: paths.length, total: paths.length, error: null });
      } catch (error) {
        if (loadGeneration !== generation) return;
        clearBank(instrument);
        const message = error instanceof Error ? error.message : String(error);
        update(instrument, { state: "error", loaded: status(instrument).loaded, total: status(instrument).total, error: message });
        throw error;
      } finally {
        operations.delete(controller);
        if (loadGeneration !== generation && buffers.get(instrument) === bankBuffers) clearBank(instrument);
        if (pending.get(instrument) === operation) pending.delete(instrument);
      }
    })();
    pending.set(instrument, operation);
    return operation;
  };

  const ensureReady = async (instrument: Instrument) => {
    if (status(instrument).state !== "ready") await load(instrument);
    if (!manifests.has(instrument) || !buffers.has(instrument)) throw new Error(`${instrument} 采样未完整加载`);
  };

  const validate = (instrument: Instrument, midi: number, velocity: number) => {
    const manifest = manifests.get(instrument);
    if (!manifest) throw new Error(`${instrument} 采样未完整加载`);
    validateVelocity(velocity);
    pickSample(manifest.groups, midi, velocity, new Map());
  };

  const reload = (
    instrument: Instrument,
    path: string,
    expectedSha256: string,
    loadGeneration: number,
    signal: AbortSignal,
  ): Promise<Tone.ToneAudioBuffer> => {
    const key = cacheKey(instrument, path);
    const existing = pendingReloads.get(key);
    if (existing) return existing;
    let operation: Promise<Tone.ToneAudioBuffer>;
    // Defer execution so the pending entry exists even if a dependency throws synchronously.
    operation = Promise.resolve().then(async () => {
      try {
        const buffer = await dependencies.loadBuffer(path, expectedSha256, signal);
        if (loadGeneration !== generation || signal.aborted) {
          disposeBuffer(buffer);
          throw new DOMException("采样加载已取消", "AbortError");
        }
        return buffer;
      } finally {
        if (pendingReloads.get(key) === operation) pendingReloads.delete(key);
      }
    });
    pendingReloads.set(key, operation);
    return operation;
  };

  const play = async (
    instrument: Instrument,
    route: ToneRoute,
    midi: number,
    velocity: number,
    duration: number,
    time: number | undefined,
    key?: string,
    output?: Tone.ToneAudioNode,
  ) => {
    const playGeneration = generation;
    const controller = new AbortController();
    operations.add(controller);
    try {
      await ensureReady(instrument);
      if (playGeneration !== generation || controller.signal.aborted) return;
      const manifest = manifests.get(instrument)!;
      const bankBuffers = buffers.get(instrument)!;
      const selection = pickSample(manifest.groups, midi, velocity, cursors.get(instrument)!, key);
      let buffer = bankBuffers.get(selection.variant);
      if (buffer) {
        cache.touch(cacheKey(instrument, selection.variant));
      } else {
        // LRU 已淘汰：同 key 共享在途重载，完成后只插入一次，避免覆盖窗口重复下载/释放。
        buffer = await reload(instrument, selection.variant, manifest.checksums[selection.variant], playGeneration, controller.signal);
        if (playGeneration !== generation || controller.signal.aborted) {
          disposeBuffer(buffer);
          return;
        }
        if (bankBuffers.get(selection.variant) !== buffer) {
          bankBuffers.set(selection.variant, buffer);
          cache.set(cacheKey(instrument, selection.variant), { instrument, path: selection.variant, buffer }, dependencies.bufferBytes!(buffer));
        }
      }
      if (!Number.isFinite(duration) || duration <= 0) throw new Error("采样持续时间必须大于 0");
      // output 缺省走银行共享音色图；多轨混音时传入每轨 Gain/Pan 链路的输入节点。
      const input = output ?? tone.input(route);
      const voiceBuffer = buffer;
      const voice = dependencies.createPlayer(voiceBuffer);
      voiceBuffers.set(voice, voiceBuffer);
      retainBuffer(voiceBuffer);
      voice.playbackRate = selection.playbackRate;
      voice.connect(input);
      voices.add(voice);
      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        voices.delete(voice);
        releaseVoiceBuffer(voice);
        voice.dispose();
      };
      voice.onstop(cleanup);
      try {
        voice.start(time ?? dependencies.now(), 0, duration);
      } catch (error) {
        voices.delete(voice);
        cleanup();
        throw error;
      }
    } catch (error) {
      if (playGeneration !== generation || controller.signal.aborted) return;
      throw error;
    } finally {
      operations.delete(controller);
    }
  };

  return {
    getStatus: status,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    loadInstrument: load,
    validateSample: validate,
    playSample: async (instrument, midi, velocity, duration, time, output) => {
      if (instrument === "drums") throw new Error("架子鼓请使用具体鼓件试听，不能作为旋律声部播放");
      await play(instrument, instrument, midi, velocity, duration, time, undefined, output);
    },
    async playDrumSample(piece, technique, velocity, duration, time, output) {
      const playGeneration = generation;
      try {
        await ensureReady("drums");
        if (playGeneration !== generation) return;
        const group = manifests.get("drums")!.groups.find((candidate) => candidate.piece === piece && candidate.technique === technique);
        if (!group) throw new Error(`架子鼓没有该演奏法：${piece}/${technique}`);
        const route = getDrumToneRoute(piece, technique);
        await play("drums", route, group.layers[0].low, velocity, duration, time, group.key, output);
      } catch (error) {
        if (playGeneration !== generation) return;
        throw error;
      }
    },
    setTonePreset(preset) {
      tone.setPreset(preset);
    },
    setVolume(value) {
      if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error("音量必须在 0 到 1 之间");
      master.gain.value = value;
    },
    stopSamples() {
      generation += 1;
      for (const controller of [...operations]) controller.abort();
      pending.clear();
      pendingReloads.clear();
      dependencies.stopTransport();
      stopVoices();
      for (const instrument of INSTRUMENTS) {
        if (status(instrument).state === "loading") update(instrument, idleStatus());
      }
      tone.resetRoom();
    },
    getMaster() {
      return master;
    },
    getCacheStats() {
      return { entries: cache.size, bytes: cache.weight, capacity: cache.capacity };
    },
  };
}

let globalBank: SampleBank | undefined;
let activeInstrument: Instrument = "piano";
function getBank(): SampleBank {
  return globalBank ??= createSampleBank();
}

export function getSampleBankStatus(): SampleBankStatus {
  return getBank().getStatus(activeInstrument);
}
export function subscribeSampleBank(listener: () => void): () => void {
  return getBank().subscribe(listener);
}
export function loadInstrument(instrument: Instrument): Promise<void> {
  activeInstrument = instrument;
  return getBank().loadInstrument(instrument);
}
export function getInstrumentBankStatus(instrument: Instrument): SampleBankStatus {
  return getBank().getStatus(instrument);
}
export function validateSample(instrument: Instrument, midi: number, velocity: number): void {
  getBank().validateSample(instrument, midi, velocity);
}
export function playSample(instrument: Instrument, midi: number, velocity: number, duration: number, time?: number, output?: Tone.ToneAudioNode): Promise<void> {
  activeInstrument = instrument;
  return getBank().playSample(instrument, midi, velocity, duration, time, output);
}
export function playDrumSample(piece: string, technique: string, velocity: number, duration: number, time?: number, output?: Tone.ToneAudioNode): Promise<void> {
  activeInstrument = "drums";
  return getBank().playDrumSample(piece, technique, velocity, duration, time, output);
}
export function getSampleMaster(): SampleMaster {
  return getBank().getMaster();
}
export function setSampleTonePreset(preset: TonePreset): void {
  getBank().setTonePreset(preset);
}
export function setSampleVolume(value: number): void {
  getBank().setVolume(value);
}
export function stopSamples(): void {
  getBank().stopSamples();
}
