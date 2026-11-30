import { describe, expect, it, vi } from "vitest";
import type * as Tone from "tone";

interface MockAudioNode {
  connect: ReturnType<typeof vi.fn>;
  toDestination: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
}

const audioGraph = vi.hoisted(() => ({
  gains: [] as (MockAudioNode & { gain: { value: number } })[],
  limiters: [] as MockAudioNode[],
  shapers: [] as (MockAudioNode & { options: { mapping?: Float32Array }; oversample: string })[],
}));

const globalToneGraph = vi.hoisted(() => ({
  input: vi.fn(() => ({}) as unknown as import("tone").ToneAudioNode),
  setPreset: vi.fn(),
  resetRoom: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock("./sampleToneGraph", () => ({
  createSampleToneGraph: vi.fn(() => globalToneGraph),
}));

vi.mock("tone", () => {
  class Gain {
    gain = { value: 1 };
    connect = vi.fn(() => this);
    toDestination = vi.fn(() => this);
    disconnect = vi.fn();
    dispose = vi.fn();
    constructor() { audioGraph.gains.push(this); }
  }
  class Limiter {
    connect = vi.fn(() => this);
    toDestination = vi.fn(() => this);
    disconnect = vi.fn();
    dispose = vi.fn();
    constructor() { audioGraph.limiters.push(this); }
  }
  class WaveShaper {
    oversample = "";
    connect = vi.fn(() => this);
    toDestination = vi.fn(() => this);
    disconnect = vi.fn();
    dispose = vi.fn();
    constructor(public options: { mapping?: Float32Array }) { audioGraph.shapers.push(this); }
  }
  return {
    Gain,
    Limiter,
    WaveShaper,
    Player: class {},
    ToneAudioBuffer: class {},
    getContext: () => ({}),
    Transport: { stop: vi.fn(), cancel: vi.fn() },
  };
});

import { createSampleBank, loadSampleManifest, loadVerifiedBuffer, setSampleTonePreset, setSampleVolume, type SampleBankDependencies, type SampleVoice } from "./sampleBank";
import { TONE_ROUTES, type TonePreset, type ToneRoute } from "./tonePresets";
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

function harness(value = manifest(), config: { cacheBudgetBytes?: number } = {}) {
  const voices: FakeVoice[] = [];
  const inputs = new Map<ToneRoute, Tone.ToneAudioNode>(
    TONE_ROUTES.map((route) => [route, { route } as unknown as Tone.ToneAudioNode]),
  );
  const tone = {
    input: vi.fn((route: ToneRoute) => inputs.get(route)!),
    setPreset: vi.fn(),
    resetRoom: vi.fn(),
    dispose: vi.fn(),
  } satisfies SampleToneGraph;
  const loadBuffer = vi.fn(async (url: string, _expectedSha256: string, _signal?: AbortSignal) => ({ url, dispose: vi.fn() }) as unknown as Tone.ToneAudioBuffer);
  const loadManifest = vi.fn(async (_instrument: InstrumentManifest["instrument"], _signal?: AbortSignal) => value);
  const createPlayer = vi.fn((buffer: Tone.ToneAudioBuffer) => {
    const voice = new FakeVoice();
    voice.buffer = buffer;
    voices.push(voice);
    return voice;
  });
  const stopTransport = vi.fn();
  const createMaster = vi.fn(() => ({ gain: { value: 1 }, disconnect: vi.fn(), dispose: vi.fn() }) as unknown as SampleMaster);
  const createToneGraph = vi.fn((_master: SampleMaster) => tone);
  const dependencies: SampleBankDependencies = {
    loadManifest, loadBuffer, createPlayer, createMaster, createToneGraph,
    now: () => 10, stopTransport,
  };
  const bank = createSampleBank(dependencies, config);
  return { bank, dependencies, voices, inputs, tone, createMaster, createToneGraph, loadBuffer, loadManifest, createPlayer, stopTransport };
}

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

function voiceUrl(voice: FakeVoice): string {
  return (voice.buffer as unknown as { url: string }).url;
}

describe("sample bank", () => {
  it("caps the master output with an active WaveShaper mapping", () => {
    createSampleBank({ createToneGraph: () => ({
      input: vi.fn(() => ({}) as unknown as Tone.ToneAudioNode),
      setPreset: vi.fn(), resetRoom: vi.fn(), dispose: vi.fn(),
    }) });
    const shaper = audioGraph.shapers[audioGraph.shapers.length - 2];
    const curve = shaper.options.mapping!;
    const ceiling = 10 ** (-1 / 20);
    expect(shaper.oversample).toBe("4x");
    expect(curve).toBeInstanceOf(Float32Array);
    expect(curve).toHaveLength(4097);
    expect(curve[0]).toBeCloseTo(-ceiling, 6);
    expect(curve[2048]).toBe(0);
    expect(curve[4096]).toBeCloseTo(ceiling, 6);
    expect(Math.max(...curve)).toBeLessThanOrEqual(ceiling);
  });

  it("clips oversampled reconstruction again in the sample domain", () => {
    const before = audioGraph.shapers.length;
    createSampleBank({ createToneGraph: () => ({
      input: vi.fn(() => ({}) as unknown as Tone.ToneAudioNode),
      setPreset: vi.fn(), resetRoom: vi.fn(), dispose: vi.fn(),
    }) });
    const created = audioGraph.shapers.slice(before);
    expect(created).toHaveLength(2);
    expect(created[0].oversample).toBe("4x");
    expect(created[1].oversample).toBe("none");
    const curve = created[1].options.mapping!;
    const ceiling = 10 ** (-1 / 20);
    expect(curve[0]).toBeCloseTo(-ceiling, 6);
    expect(curve[4096]).toBeCloseTo(ceiling, 6);
  });

  it("resolves manifest variants under the public samples directory and forwards cancellation", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 404 }));
    const controller = new AbortController();
    vi.stubGlobal("fetch", fetchMock);
    try {
      await expect(loadVerifiedBuffer("guitar/40/lowe-v1.flac", "a".repeat(64), controller.signal)).rejects.toThrow("HTTP 404");
      expect(fetchMock).toHaveBeenCalledWith("/samples/guitar/40/lowe-v1.flac", { signal: controller.signal });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("identifies a malformed instrument manifest in the error and forwards cancellation", async () => {
    const fetchMock = vi.fn(async () => new Response("{"));
    const controller = new AbortController();
    vi.stubGlobal("fetch", fetchMock);
    try {
      await expect(loadSampleManifest("bass", controller.signal)).rejects.toThrow(/bass\.json/);
      expect(fetchMock).toHaveBeenCalledWith("/samples/bass.json", { signal: controller.signal });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("loads and decodes every unique FLAC before ready", async () => {
    const h = harness();
    const states: string[] = [];
    h.bank.subscribe(() => states.push(h.bank.getStatus("bass").state));
    await h.bank.loadInstrument("bass");
    expect(h.loadBuffer).toHaveBeenCalledTimes(4);
    expect(h.bank.getStatus("bass")).toMatchObject({ state: "ready", loaded: 4, total: 4, error: null });
    expect(states).toContain("loading");
  });

  it("clears a failed bank without late decodes and allows retry", async () => {
    const h = harness();
    h.loadBuffer.mockRejectedValueOnce(new Error("decode failed"));
    await expect(h.bank.loadInstrument("bass")).rejects.toThrow("decode failed");
    expect(h.loadBuffer).toHaveBeenCalledTimes(1);
    expect(h.bank.getStatus("bass")).toMatchObject({ state: "error", loaded: 0, total: 4 });
    await h.bank.loadInstrument("bass");
    expect(h.bank.getStatus("bass").state).toBe("ready");
  });

  it("rejects missing manifest variants and a wrong instrument", async () => {
    const bad = manifest();
    delete bad.checksums["four.flac"];
    const h = harness(bad);
    await expect(h.bank.loadInstrument("bass")).rejects.toThrow();
    expect(h.bank.getStatus("bass").state).toBe("error");
    const wrong = harness(manifest("piano"));
    await expect(wrong.bank.loadInstrument("bass")).rejects.toThrow(/instrument|乐器/i);
  });

  it("rejects unsupported bass pitches without creating a Player", async () => {
    const h = harness();
    await h.bank.loadInstrument("bass");
    await expect(h.bank.playSample("bass", 28, 100, 0.5)).rejects.toThrow();
    expect(h.createPlayer).not.toHaveBeenCalled();
  });

  it("uses independent voices, source playback rate and per-layer round robin", async () => {
    const h = harness();
    await h.bank.loadInstrument("bass");
    await Promise.all([h.bank.playSample("bass", 38, 60, 0.5), h.bank.playSample("bass", 38, 60, 0.5)]);
    expect(h.voices).toHaveLength(2);
    expect(h.voices.map(voiceUrl)).toEqual(["one.flac", "two.flac"]);
    expect(h.voices[0].playbackRate).toBeCloseTo(2 ** (1 / 12));
    expect(h.voices[0].start).toHaveBeenCalledWith(10, 0, 0.5);
    await h.bank.playSample("bass", 38, 90, 0.5);
    expect(voiceUrl(h.voices[2])).toBe("one.flac");
  });

  it("selects drum articulations without melodic key lookup", async () => {
    const value = manifest("drums");
    value.groups[0].key = "36:center";
    value.groups[0].piece = "kick";
    value.groups[0].technique = "center";
    const h = harness(value);
    await h.bank.loadInstrument("drums");
    await h.bank.playDrumSample("kick", "center", 100, 0.5);
    expect(h.voices).toHaveLength(1);
    await expect(h.bank.playDrumSample("snare", "center", 100, 0.5)).rejects.toThrow();
    expect(h.voices).toHaveLength(1);
  });

  it("stop-all cancels Transport, stops every voice and invalidates stale loading", async () => {
    const h = harness();
    let release!: () => void;
    h.loadManifest.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(manifest()); }));
    const loading = h.bank.loadInstrument("bass");
    await Promise.resolve();
    h.bank.stopSamples();
    release();
    await loading;
    expect(h.stopTransport).toHaveBeenCalledOnce();
    expect(h.bank.getStatus("bass").state).toBe("idle");
    expect(h.loadBuffer).not.toHaveBeenCalled();
  });

  it("stop aborts an in-flight manifest and a retry never reuses its cancelled pending", async () => {
    const h = harness();
    let releaseOld!: (value: InstrumentManifest) => void;
    let oldSignal: AbortSignal | undefined;
    h.loadManifest.mockImplementationOnce((_instrument, signal) => {
      oldSignal = signal;
      return new Promise((resolve) => { releaseOld = resolve; });
    });
    const oldLoad = h.bank.loadInstrument("bass");
    await Promise.resolve();
    h.bank.stopSamples();
    expect(oldSignal?.aborted).toBe(true);

    const retry = h.bank.loadInstrument("bass");
    releaseOld(manifest());
    await Promise.all([oldLoad, retry]);
    expect(h.loadManifest).toHaveBeenCalledTimes(2);
    expect(h.loadBuffer).toHaveBeenCalledTimes(4);
    expect(h.bank.getStatus("bass").state).toBe("ready");
  });

  it("a synchronous Stop and retry from a loading listener never starts the cancelled load", async () => {
    const h = harness();
    let retry: Promise<void> | undefined;
    let stopped = false;
    const unsubscribe = h.bank.subscribe(() => {
      if (h.bank.getStatus("bass").state !== "loading" || stopped) return;
      stopped = true;
      h.bank.stopSamples();
      retry = h.bank.loadInstrument("bass");
    });
    const cancelled = h.bank.loadInstrument("bass");
    unsubscribe();
    await Promise.all([cancelled, retry]);
    expect(h.loadManifest).toHaveBeenCalledTimes(1);
    expect(h.loadBuffer).toHaveBeenCalledTimes(4);
    expect(h.bank.getStatus("bass").state).toBe("ready");
  });

  it("stop aborts an in-flight buffer and disposes a late decode without caching it", async () => {
    const h = harness();
    let release!: (buffer: Tone.ToneAudioBuffer) => void;
    let signal: AbortSignal | undefined;
    h.loadBuffer.mockImplementationOnce((_url, _expectedSha256, receivedSignal) => {
      signal = receivedSignal;
      return new Promise((resolve) => { release = resolve; });
    });
    const loading = h.bank.loadInstrument("bass");
    await Promise.resolve();
    await Promise.resolve();
    h.bank.stopSamples();
    expect(signal?.aborted).toBe(true);

    const stale = { url: "one.flac", dispose: vi.fn() } as unknown as Tone.ToneAudioBuffer;
    release(stale);
    await loading;
    expect((stale as unknown as { dispose: ReturnType<typeof vi.fn> }).dispose).toHaveBeenCalledOnce();
    expect(h.bank.getCacheStats().entries).toBe(0);
    expect(h.bank.getStatus("bass").state).toBe("idle");
  });

  it("disposes a reload that becomes stale between decode and cache ownership transfer", async () => {
    const h = harness(manifest(), { cacheBudgetBytes: 1 });
    h.dependencies.bufferBytes = () => 1;
    await h.bank.loadInstrument("bass");
    expect(h.bank.getCacheStats().entries).toBe(1);
    let release!: (buffer: Tone.ToneAudioBuffer) => void;
    h.loadBuffer.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const playing = h.bank.playSample("bass", 37, 60, 0.5);
    await vi.waitFor(() => expect(h.loadBuffer).toHaveBeenCalledTimes(5));
    const stale = { url: "one.flac", dispose: vi.fn() } as unknown as Tone.ToneAudioBuffer;
    release(stale);
    await Promise.resolve();
    h.bank.stopSamples();
    await playing;
    expect((stale as unknown as { dispose: ReturnType<typeof vi.fn> }).dispose).toHaveBeenCalledOnce();
    expect(h.bank.getCacheStats().entries).toBe(1);
    expect(h.createPlayer).not.toHaveBeenCalled();
  });

  it("ordinary stop preserves resident cache for subsequent playback", async () => {
    const h = harness();
    await h.bank.loadInstrument("bass");
    const resident = h.loadBuffer.mock.results.map((result) => result.value);
    h.bank.stopSamples();
    expect(h.bank.getCacheStats().entries).toBe(4);
    await h.bank.playSample("bass", 37, 60, 0.5);
    expect(h.loadBuffer).toHaveBeenCalledTimes(4);
    expect(h.voices[0].buffer).toBe(await resident[0]);
    for (const result of h.loadBuffer.mock.results) {
      const buffer = await result.value;
      expect((buffer as unknown as { dispose: ReturnType<typeof vi.fn> }).dispose).not.toHaveBeenCalled();
    }
  });

  it("cleans up naturally ended voices and disposes all active voices on stop", async () => {
    const h = harness();
    await h.bank.loadInstrument("bass");
    await h.bank.playSample("bass", 37, 60, 0.5);
    await h.bank.playSample("bass", 37, 60, 0.5);
    h.voices[0].finish();
    expect(h.voices[0].dispose).toHaveBeenCalledOnce();
    h.bank.stopSamples();
    expect(h.voices[1].stop).toHaveBeenCalledOnce();
    expect(h.voices[1].dispose).toHaveBeenCalledOnce();
  });
});

describe("sample tone routing", () => {
  it.each(["guitar", "piano", "bass"] as const)("connects %s voices to their own graph input", async (instrument) => {
    const h = harness(manifest(instrument));
    await h.bank.loadInstrument(instrument);
    await h.bank.playSample(instrument, 37, 100, 0.5);
    expect(h.tone.input).toHaveBeenCalledWith(instrument);
    expect(h.voices[0].connect).toHaveBeenCalledWith(h.inputs.get(instrument));
    expect(h.createToneGraph).toHaveBeenCalledWith(h.createMaster.mock.results[0].value);
  });

  const articulations = [
    ["kick", "center", "kick"], ["snare", "center-top", "snare"],
    ["tom", "22-center", "tom"], ["tom", "18-center", "tom"], ["tom", "15-center", "tom"], ["tom", "14-center", "tom"],
    ["hi-hat", "closed", "hi-hat"], ["hi-hat", "loose-closed", "hi-hat"], ["hi-hat", "open", "hi-hat"],
    ["ride", "bow", "ride"], ["crash", "bow", "crash"],
  ] as const;

  it.each(articulations)("connects %s/%s to %s", async (piece, technique, route) => {
    const value = manifest("drums");
    value.groups[0] = { key: "36:center", piece, technique, layers: value.groups[0].layers };
    const h = harness(value);
    await h.bank.loadInstrument("drums");
    await h.bank.playDrumSample(piece, technique, 100, 0.5);
    expect(h.voices[0].connect).toHaveBeenCalledWith(h.inputs.get(route));
  });

  it("rejects an unknown drum route before creating a Player", async () => {
    const value = manifest("drums");
    value.groups[0] = { key: "99:unknown", piece: "timpani", technique: "center", layers: value.groups[0].layers };
    const h = harness(value);
    await h.bank.loadInstrument("drums");
    await expect(h.bank.playDrumSample("timpani", "center", 100, 0.5)).rejects.toThrow("未知鼓件");
    expect(h.createPlayer).not.toHaveBeenCalled();
  });

  it("resolves the graph input before creating a Player", async () => {
    const h = harness();
    await h.bank.loadInstrument("bass");
    h.tone.input.mockImplementationOnce(() => { throw new Error("route unavailable"); });
    await expect(h.bank.playSample("bass", 37, 100, 0.5)).rejects.toThrow("route unavailable");
    expect(h.createPlayer).not.toHaveBeenCalled();
  });

  it("changes presets without reloading buffers, resetting round robin, stopping Transport or rebuilding inputs", async () => {
    const h = harness();
    await h.bank.loadInstrument("bass");
    await h.bank.playSample("bass", 38, 60, 0.5);
    const loads = h.loadBuffer.mock.calls.length;
    const inputCalls = h.tone.input.mock.calls.length;
    const master = h.createMaster.mock.results[0].value as SampleMaster;
    h.bank.setVolume(0.4);
    h.bank.setTonePreset("raw");
    h.bank.setTonePreset("room");
    await h.bank.playSample("bass", 38, 60, 0.5);
    expect(h.tone.setPreset.mock.calls).toEqual([["raw"], ["room"]]);
    expect(h.loadBuffer).toHaveBeenCalledTimes(loads);
    expect(h.tone.input).toHaveBeenCalledTimes(inputCalls + 1);
    expect(h.stopTransport).not.toHaveBeenCalled();
    expect(master.gain.value).toBe(0.4);
    expect(h.voices.map(voiceUrl)).toEqual(["one.flac", "two.flac"]);
  });

  it("forwards the module-level preset to the shared bank without changing volume", () => {
    const preset: TonePreset = "room";
    setSampleTonePreset(preset);
    setSampleVolume(0.4);
    expect(globalToneGraph.setPreset).toHaveBeenCalledWith(preset);
    const gains = audioGraph.gains;
    expect(gains[gains.length - 1].gain.value).toBe(0.4);
  });

  it("resets the room after stopping Transport and disposing all active voices", async () => {
    const h = harness();
    await h.bank.loadInstrument("bass");
    await h.bank.playSample("bass", 37, 100, 0.5);
    h.bank.stopSamples();
    expect(h.stopTransport).toHaveBeenCalledOnce();
    expect(h.voices[0].stop).toHaveBeenCalledOnce();
    expect(h.voices[0].dispose).toHaveBeenCalledOnce();
    expect(h.tone.resetRoom).toHaveBeenCalledOnce();
    expect(h.stopTransport.mock.invocationCallOrder[0]).toBeLessThan(h.voices[0].stop.mock.invocationCallOrder[0]);
    expect(h.voices[0].stop.mock.invocationCallOrder[0]).toBeLessThan(h.voices[0].dispose.mock.invocationCallOrder[0]);
    expect(h.voices[0].dispose.mock.invocationCallOrder[0]).toBeLessThan(h.tone.resetRoom.mock.invocationCallOrder[0]);
  });

  it("finishes stale-load cleanup even when room reset fails and permits retry", async () => {
    const h = harness();
    let release!: (value: InstrumentManifest) => void;
    h.loadManifest.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const loading = h.bank.loadInstrument("bass");
    await Promise.resolve();
    h.tone.resetRoom.mockImplementationOnce(() => { throw new Error("room reset failed"); });
    expect(() => h.bank.stopSamples()).toThrow("room reset failed");
    expect(h.stopTransport).toHaveBeenCalledOnce();
    expect(h.bank.getStatus("bass").state).toBe("idle");
    const retry = h.bank.loadInstrument("bass");
    release(manifest());
    await Promise.all([loading, retry]);
    expect(h.loadManifest).toHaveBeenCalledTimes(2);
    expect(h.bank.getStatus("bass").state).toBe("ready");
  });

  it.each(["melody", "drum"] as const)("does not create a %s voice after Stop invalidates an in-flight play", async (kind) => {
    const value = manifest(kind === "drum" ? "drums" : "bass");
    if (kind === "drum") {
      value.groups[0] = { key: "36:center", piece: "kick", technique: "center", layers: value.groups[0].layers };
    }
    const h = harness(value);
    await h.bank.loadInstrument(kind === "drum" ? "drums" : "bass");
    const playing = kind === "drum"
      ? h.bank.playDrumSample("kick", "center", 100, 0.5)
      : h.bank.playSample("bass", 37, 100, 0.5);
    h.bank.stopSamples();
    await playing;
    expect(h.createPlayer).not.toHaveBeenCalled();
    expect(h.tone.resetRoom).toHaveBeenCalledOnce();
  });

  it("does not reject a stale first drum load after Stop", async () => {
    const value = manifest("drums");
    value.groups[0] = { key: "36:center", piece: "kick", technique: "center", layers: value.groups[0].layers };
    const h = harness(value);
    let release!: (value: InstrumentManifest) => void;
    h.loadManifest.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const playing = h.bank.playDrumSample("kick", "center", 100, 0.5);
    await Promise.resolve();
    h.bank.stopSamples();
    release(value);
    await expect(playing).resolves.toBeUndefined();
    expect(h.createPlayer).not.toHaveBeenCalled();
    expect(h.bank.getStatus("drums").state).toBe("idle");
  });

  it("preserves the graph creation error when master disposal also fails", () => {
    const error = new Error("AudioWorklet unavailable");
    const master = {
      gain: { value: 0.9 }, disconnect: vi.fn(),
      dispose: vi.fn(() => { throw new Error("master disposal failed"); }),
    } as unknown as SampleMaster;
    let thrown: unknown;
    try {
      createSampleBank({ createMaster: () => master, createToneGraph: () => { throw error; } });
    } catch (caught) {
      thrown = caught;
    }
    expect(thrown).toBe(error);
    expect(master.dispose).toHaveBeenCalledOnce();
  });

  it("fails bank creation if the tone graph cannot be created", () => {
    const master = { gain: { value: 0.9 }, disconnect: vi.fn(), dispose: vi.fn() } as unknown as SampleMaster;
    const error = new Error("AudioWorklet unavailable");
    expect(() => createSampleBank({ createMaster: () => master, createToneGraph: () => { throw error; } })).toThrow(error);
    expect(master.dispose).toHaveBeenCalledOnce();
  });
});
