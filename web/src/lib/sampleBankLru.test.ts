import { describe, expect, it, vi } from "vitest";
import type * as Tone from "tone";

vi.mock("./sampleToneGraph", () => ({
  createSampleToneGraph: vi.fn(() => ({
    input: vi.fn(() => ({}) as unknown as import("tone").ToneAudioNode),
    setPreset: vi.fn(),
    resetRoom: vi.fn(),
    dispose: vi.fn(),
  })),
}));

vi.mock("tone", () => {
  class Gain {
    gain = { value: 1 };
    connect = vi.fn(() => this);
    toDestination = vi.fn(() => this);
    disconnect = vi.fn();
    dispose = vi.fn();
  }
  return {
    Gain,
    Limiter: class { connect = vi.fn(() => this); dispose = vi.fn(); },
    WaveShaper: class { oversample = ""; connect = vi.fn(() => this); toDestination = vi.fn(() => this); dispose = vi.fn(); constructor(public options: unknown) {} },
    Player: class {},
    ToneAudioBuffer: class {},
    getContext: () => ({}),
    Transport: { stop: vi.fn(), cancel: vi.fn() },
  };
});

import { createSampleBank, DEFAULT_CACHE_BUDGET_BYTES, type SampleBankDependencies, type SampleVoice } from "./sampleBank";
import type { SampleMaster, SampleToneGraph } from "./sampleToneGraph";
import type { InstrumentManifest } from "./sampleSelection";

function manifest(instrument = "bass"): InstrumentManifest {
  return {
    version: 1,
    instrument: instrument as InstrumentManifest["instrument"],
    license: "CC0-1.0",
    source: { url: "https://example.test/source", version: "1" },
    checksums: { "one.flac": "a".repeat(64), "two.flac": "b".repeat(64), "three.flac": "c".repeat(64), "four.flac": "d".repeat(64) },
    groups: [{
      key: "33", piece: instrument, technique: "sustain",
      layers: [
        { velocityLow: 1, velocityHigh: 60, low: 33, high: 38, center: 37, variants: ["one.flac", "two.flac", "three.flac", "four.flac"] },
        { velocityLow: 61, velocityHigh: 127, low: 33, high: 38, center: 37, variants: ["one.flac"] },
      ],
    }],
  };
}

interface FakeBuffer { url: string; dispose: ReturnType<typeof vi.fn>; length?: number; numberOfChannels?: number; }

class FakeVoice implements SampleVoice {
  buffer!: Tone.ToneAudioBuffer;
  playbackRate = 1;
  connect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
  dispose = vi.fn();
  callback: (() => void) | null = null;
  onstop(callback: () => void) { this.callback = callback; }
  finish() { this.callback?.(); }
}

function harness(value = manifest()) {
  const voices: FakeVoice[] = [];
  const buffersByUrl = new Map<string, FakeBuffer[]>();
  const loadBuffer = vi.fn(async (url: string, _expectedSha256: string, _signal?: AbortSignal) => {
    const buffer: FakeBuffer = { url, dispose: vi.fn() };
    const list = buffersByUrl.get(url) ?? [];
    list.push(buffer);
    buffersByUrl.set(url, list);
    return buffer as unknown as Tone.ToneAudioBuffer;
  });
  const tone = {
    input: vi.fn(() => ({}) as unknown as Tone.ToneAudioNode),
    setPreset: vi.fn(), resetRoom: vi.fn(), dispose: vi.fn(),
  } satisfies SampleToneGraph;
  const loadManifest = vi.fn(async () => value as unknown);
  const dependencies: SampleBankDependencies = {
    loadManifest,
    loadBuffer,
    createPlayer: vi.fn((buffer: Tone.ToneAudioBuffer) => {
      const voice = new FakeVoice();
      voice.buffer = buffer;
      voices.push(voice);
      return voice;
    }),
    createMaster: vi.fn(() => ({ gain: { value: 1 }, disconnect: vi.fn(), dispose: vi.fn() }) as unknown as SampleMaster),
    createToneGraph: vi.fn(() => tone),
    now: () => 10,
    stopTransport: vi.fn(),
  };
  return { voices, buffersByUrl, loadBuffer, loadManifest, dependencies, tone };
}

describe("sampleBank LRU 采样缓存", () => {
  it("默认预算足够大：整 bank 驻留，不淘汰不 dispose", async () => {
    const h = harness();
    const bank = createSampleBank(h.dependencies);
    await bank.loadInstrument("bass");
    expect(bank.getCacheStats()).toMatchObject({ entries: 4, capacity: DEFAULT_CACHE_BUDGET_BYTES });
    for (const list of h.buffersByUrl.values()) for (const b of list) expect(b.dispose).not.toHaveBeenCalled();
    expect(bank.getStatus("bass")).toMatchObject({ state: "ready", loaded: 4, total: 4 });
  });

  it("小预算按条数淘汰最久未用并 dispose，校验语义（ready 4/4）不变", async () => {
    const h = harness();
    const bank = createSampleBank(h.dependencies, { cacheBudgetBytes: 2 });
    await bank.loadInstrument("bass");
    expect(h.loadBuffer).toHaveBeenCalledTimes(4);
    expect(bank.getStatus("bass")).toMatchObject({ state: "ready", loaded: 4, total: 4, error: null });
    expect(bank.getCacheStats().entries).toBe(2);
    expect(h.buffersByUrl.get("one.flac")![0].dispose).toHaveBeenCalledOnce();
    expect(h.buffersByUrl.get("two.flac")![0].dispose).toHaveBeenCalledOnce();
    expect(h.buffersByUrl.get("three.flac")![0].dispose).not.toHaveBeenCalled();
    expect(h.buffersByUrl.get("four.flac")![0].dispose).not.toHaveBeenCalled();
  });

  it("stop 后清理整 bank 旧操作已解码的部分缓存", async () => {
    const h = harness();
    const bank = createSampleBank(h.dependencies, { cacheBudgetBytes: 8 });
    let release!: (buffer: Tone.ToneAudioBuffer) => void;
    const load = h.loadBuffer.getMockImplementation()!;
    h.loadBuffer.mockImplementation(async (url, expectedSha256, signal) => {
      if (url === "two.flac") return new Promise((resolve) => { release = resolve; });
      return load(url, expectedSha256, signal);
    });
    const loading = bank.loadInstrument("bass");
    await vi.waitFor(() => expect(h.loadBuffer).toHaveBeenCalledTimes(2));
    expect(bank.getCacheStats().entries).toBe(1);
    bank.stopSamples();
    const stale: FakeBuffer = { url: "two.flac", dispose: vi.fn() };
    release(stale as unknown as Tone.ToneAudioBuffer);
    await loading;

    expect(bank.getCacheStats().entries).toBe(0);
    expect(h.buffersByUrl.get("one.flac")![0].dispose).toHaveBeenCalledOnce();
    expect(stale.dispose).toHaveBeenCalledOnce();
    expect(bank.getStatus("bass").state).toBe("idle");
  });

  it("播放被淘汰采样时按 checksum 按需重新加载并再次入缓存", async () => {
    const h = harness();
    const bank = createSampleBank(h.dependencies, { cacheBudgetBytes: 2 });
    await bank.loadInstrument("bass");
    // round robin 第一发选中 one.flac（已被淘汰）→ 重新加载
    await bank.playSample("bass", 37, 60, 0.5);
    expect(h.loadBuffer).toHaveBeenCalledTimes(5);
    expect(h.loadBuffer).toHaveBeenLastCalledWith("one.flac", "a".repeat(64), expect.any(AbortSignal));
    expect((h.voices[0].buffer as unknown as FakeBuffer).url).toBe("one.flac");
    expect(bank.getCacheStats().entries).toBe(2);
    expect(h.buffersByUrl.get("three.flac")![0].dispose).toHaveBeenCalledOnce();
  });

  it("同一被淘汰采样的并发按需重载只下载一次并共享 buffer", async () => {
    const h = harness();
    const bank = createSampleBank(h.dependencies, { cacheBudgetBytes: 2 });
    await bank.loadInstrument("bass");
    let release!: (buffer: Tone.ToneAudioBuffer) => void;
    h.loadBuffer.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const first = bank.playSample("bass", 37, 90, 0.5);
    const second = bank.playSample("bass", 37, 90, 0.5);
    await vi.waitFor(() => expect(h.loadBuffer).toHaveBeenCalledTimes(5));
    const reloaded: FakeBuffer = { url: "one.flac", dispose: vi.fn() };
    release(reloaded as unknown as Tone.ToneAudioBuffer);
    await Promise.all([first, second]);

    expect(h.loadBuffer).toHaveBeenCalledTimes(5);
    expect(h.voices).toHaveLength(2);
    expect(h.voices[0].buffer).toBe(reloaded);
    expect(h.voices[1].buffer).toBe(reloaded);
    expect(reloaded.dispose).not.toHaveBeenCalled();
    expect(bank.getCacheStats().entries).toBe(2);
  });

  it("stop 取消按需重载，迟到 buffer 释放且停止后的播放不复用取消请求", async () => {
    const h = harness();
    const bank = createSampleBank(h.dependencies, { cacheBudgetBytes: 2 });
    await bank.loadInstrument("bass");
    let release!: (buffer: Tone.ToneAudioBuffer) => void;
    let signal: AbortSignal | undefined;
    h.loadBuffer.mockImplementationOnce((_url, _expectedSha256, receivedSignal) => {
      signal = receivedSignal;
      return new Promise((resolve) => { release = resolve; });
    });
    const playing = bank.playSample("bass", 37, 60, 0.5);
    await vi.waitFor(() => expect(h.loadBuffer).toHaveBeenCalledTimes(5));
    bank.stopSamples();
    expect(signal?.aborted).toBe(true);
    const stale: FakeBuffer = { url: "one.flac", dispose: vi.fn() };
    release(stale as unknown as Tone.ToneAudioBuffer);
    await playing;

    expect(stale.dispose).toHaveBeenCalledOnce();
    expect(h.voices).toHaveLength(0);
    expect(bank.getCacheStats().entries).toBe(2);
    await bank.playSample("bass", 37, 60, 0.5);
    expect(h.loadBuffer).toHaveBeenCalledTimes(6);
    expect(h.voices).toHaveLength(1);
    expect(h.voices[0].buffer).not.toBe(stale);
  });

  it("播放已驻留采样会刷新 LRU，后续加载其他乐器不会误淘汰", async () => {
    const bassManifest = manifest();
    bassManifest.groups[0].layers[1].variants = ["four.flac"];
    const h = harness(bassManifest);
    const bank = createSampleBank(h.dependencies, { cacheBudgetBytes: 3 });
    await bank.loadInstrument("bass");
    await bank.playSample("bass", 37, 60, 0.5);
    h.voices.forEach((voice) => voice.finish());
    const frequentlyUsed = h.buffersByUrl.get("four.flac")![0];
    await bank.playSample("bass", 37, 90, 0.5);
    h.voices.forEach((voice) => voice.finish());

    const guitarManifest = manifest("guitar");
    guitarManifest.checksums = { "one.flac": "a".repeat(64), "two.flac": "b".repeat(64) };
    guitarManifest.groups[0].layers[0].variants = ["one.flac", "two.flac"];
    guitarManifest.groups[0].layers[1].variants = ["one.flac"];
    h.loadManifest.mockResolvedValue(guitarManifest as unknown);
    await bank.loadInstrument("guitar");

    expect(frequentlyUsed.dispose).not.toHaveBeenCalled();
    await bank.playSample("bass", 37, 90, 0.5);
    expect(h.loadBuffer).toHaveBeenCalledTimes(7);
    expect(h.voices[h.voices.length - 1].buffer).toBe(frequentlyUsed);
  });

  it("按需重载失败即停：playSample 拒绝且错误透传", async () => {
    const h = harness();
    const bank = createSampleBank(h.dependencies, { cacheBudgetBytes: 2 });
    await bank.loadInstrument("bass");
    h.loadBuffer.mockRejectedValueOnce(new Error("decode failed"));
    await expect(bank.playSample("bass", 37, 60, 0.5)).rejects.toThrow("decode failed");
    expect(h.voices).toHaveLength(0);
  });

  it("正在发声的采样受保护，不被淘汰 dispose", async () => {
    const h = harness();
    const bank = createSampleBank(h.dependencies, { cacheBudgetBytes: 2 });
    await bank.loadInstrument("bass");
    // velocity 90 → 第二层仅 one.flac；重载 one 并创建活跃 voice
    await bank.playSample("bass", 37, 90, 0.5);
    const activeBuffer = h.buffersByUrl.get("one.flac")![1];
    expect((h.voices[0].buffer as unknown as FakeBuffer)).toBe(activeBuffer);
    // 加载另一乐器触发淘汰：four 可淘汰，one 正在发声受保护
    h.loadManifest.mockImplementation(async () => manifest("guitar"));
    await bank.loadInstrument("guitar");
    expect(activeBuffer.dispose).not.toHaveBeenCalled();
    expect(h.buffersByUrl.get("four.flac")![0].dispose).toHaveBeenCalledOnce();
    // 发声结束后保护解除
    h.voices[0].finish();
    await bank.playSample("guitar", 37, 60, 0.5);
    expect(activeBuffer.dispose).toHaveBeenCalledOnce();
  });

  it("字节预算：按解码字节数（length×channels×4）加权淘汰", async () => {
    const h = harness();
    h.loadBuffer.mockImplementation(async (url: string) => {
      const buffer: FakeBuffer = { url, dispose: vi.fn(), length: 1000, numberOfChannels: 1 };
      const list = h.buffersByUrl.get(url) ?? [];
      list.push(buffer);
      h.buffersByUrl.set(url, list);
      return buffer as unknown as Tone.ToneAudioBuffer;
    });
    const bank = createSampleBank(h.dependencies, { cacheBudgetBytes: 8000 });
    await bank.loadInstrument("bass");
    expect(bank.getCacheStats()).toMatchObject({ entries: 2, bytes: 8000, capacity: 8000 });
    expect(h.buffersByUrl.get("one.flac")![0].dispose).toHaveBeenCalledOnce();
    expect(h.buffersByUrl.get("two.flac")![0].dispose).toHaveBeenCalledOnce();
  });

  it("加载失败停止后续解码，不留下迟到驻留缓存", async () => {
    const h = harness();
    const load = h.loadBuffer.getMockImplementation()!;
    h.loadBuffer.mockImplementation(async (url, expectedSha256) => {
      if (url === "two.flac") throw new Error("decode failed");
      return load(url, expectedSha256);
    });
    const bank = createSampleBank(h.dependencies, { cacheBudgetBytes: 8 });
    await expect(bank.loadInstrument("bass")).rejects.toThrow("decode failed");
    expect(h.loadBuffer).toHaveBeenCalledTimes(2);
    expect(bank.getCacheStats().entries).toBe(0);
    expect(h.buffersByUrl.get("one.flac")![0].dispose).toHaveBeenCalledOnce();
  });

  it("加载失败清理已驻留条目并 dispose，重试后重新驻留", async () => {
    const h = harness();
    const bank = createSampleBank(h.dependencies, { cacheBudgetBytes: 8 });
    h.loadBuffer.mockRejectedValueOnce(new Error("decode failed"));
    await expect(bank.loadInstrument("bass")).rejects.toThrow("decode failed");
    expect(bank.getCacheStats().entries).toBe(0);
    expect(h.loadBuffer).toHaveBeenCalledTimes(1);
    expect(h.buffersByUrl.size).toBe(0);
    await bank.loadInstrument("bass");
    expect(bank.getStatus("bass").state).toBe("ready");
    expect(bank.getCacheStats().entries).toBe(4);
  });
});