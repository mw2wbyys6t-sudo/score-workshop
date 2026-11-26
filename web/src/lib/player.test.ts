import { describe, expect, it, vi } from "vitest";
import { createPlayback, type PlaybackDependencies } from "./player";
import type { MusicalScore } from "../types";
import type { TonePreset } from "./tonePresets";

const score = {
  divisions: 2,
  time_sig: { beats: 4, beat_type: 4 },
  parts: [{ measures: [{ elements: [
    { is_rest: false, pitches: [60, 64], duration_divisions: 2, note_type: "quarter", dots: 0, velocity: 30 },
    { is_rest: false, pitches: [67], duration_divisions: 2, note_type: "quarter", dots: 0 },
  ] }] }],
} as MusicalScore;

function harness() {
  const scheduled: { callback: () => void; time: number }[] = [];
  const transport = {
    scheduleOnce: vi.fn((callback: () => void, time: number) => scheduled.push({ callback, time })),
    bpm: { value: 120 },    start: vi.fn(), stop: vi.fn(), cancel: vi.fn(() => { scheduled.length = 0; }), seconds: 0,
  };
  const click = { volume: { value: 0 }, triggerAttackRelease: vi.fn() };
  const startAudio = vi.fn(async () => {});
  const loadInstrument = vi.fn(async (_instrument: "guitar" | "piano" | "bass" | "drums") => {});
  const validateSample = vi.fn((_instrument: "guitar" | "piano" | "bass" | "drums", _midi: number, _velocity: number) => {});
  const playSample = vi.fn(async (_instrument: "guitar" | "piano" | "bass" | "drums", _midi: number, _velocity: number, _duration: number, _time?: number) => {});
  const setSampleVolume = vi.fn();
  const setSampleTonePreset = vi.fn();
  const stopSamples = vi.fn();
  const dependencies = {
    startAudio, loadInstrument, validateSample, playSample, setSampleVolume, setSampleTonePreset, stopSamples,
    transport, createClick: vi.fn(() => click), gainToDb: (value: number) => value,
  } satisfies PlaybackDependencies;
  const player = createPlayback(dependencies);
  return { player, dependencies, transport, scheduled, click };
}

describe("sampled playback", () => {
  it("forwards a global tone preset without touching transport or volume", () => {
    const h = harness();
    h.player.setTonePreset("room");
    expect(h.dependencies.setSampleTonePreset).toHaveBeenCalledWith("room");
    expect(h.dependencies.setSampleVolume).not.toHaveBeenCalled();
    expect(h.transport.start).not.toHaveBeenCalled();
    expect(h.transport.stop).not.toHaveBeenCalled();
  });

  it("keeps volume and tone preset controls independent", () => {
    const h = harness();
    h.player.setVolume(0.35);
    h.player.setTonePreset("raw");
    h.player.setVolume(0.8);
    expect(h.dependencies.setSampleVolume.mock.calls).toEqual([[0.35], [0.8]]);
    expect(h.dependencies.setSampleTonePreset.mock.calls).toEqual([["raw"]]);
  });

  it("propagates an invalid preset error without stopping current audio", () => {
    const h = harness();
    h.dependencies.setSampleTonePreset.mockImplementationOnce(() => { throw new Error("未知音色预设"); });
    expect(() => h.player.setTonePreset("wide" as unknown as TonePreset)).toThrow("未知音色预设");
    expect(h.dependencies.stopSamples).not.toHaveBeenCalled();
    expect(h.transport.stop).not.toHaveBeenCalled();
  });

  it("preflights every pitch and velocity before starting Transport", async () => {
    const h = harness();
    await h.player.playScore(score, 120, vi.fn(), vi.fn(), { instrument: "bass" });
    expect(h.dependencies.validateSample.mock.calls).toEqual([["bass", 60, 30], ["bass", 64, 30], ["bass", 67, 100]]);
    expect(h.transport.start).toHaveBeenCalledOnce();
  });

  it("rejects an unsupported note before scheduling or starting playback", async () => {
    const h = harness();
    h.dependencies.validateSample.mockImplementation((_instrument, midi) => {
      if (midi === 67) throw new Error("unsupported native bass note");
    });
    await expect(h.player.playScore(score, 120, vi.fn(), vi.fn(), { instrument: "bass" })).rejects.toThrow("unsupported");
    expect(h.transport.scheduleOnce).not.toHaveBeenCalled();
    expect(h.transport.start).not.toHaveBeenCalled();
    expect(h.player.getPlaybackError()).toContain("unsupported");
  });

  it("does not start a score cancelled while audio startup is pending", async () => {
    const h = harness();
    let release!: () => void;
    h.dependencies.startAudio.mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; }));
    const pending = h.player.playScore(score, 120, vi.fn(), vi.fn(), { instrument: "guitar" });
    h.player.stop();
    release();
    await pending;
    expect(h.dependencies.loadInstrument).not.toHaveBeenCalled();
    expect(h.transport.scheduleOnce).not.toHaveBeenCalled();
    expect(h.transport.start).not.toHaveBeenCalled();
  });

  it("does not start a score cancelled while its sample bank is loading", async () => {
    const h = harness();
    let release!: () => void;
    h.dependencies.loadInstrument.mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; }));
    const pending = h.player.playScore(score, 120, vi.fn(), vi.fn(), { instrument: "guitar" });
    await vi.waitFor(() => expect(h.dependencies.loadInstrument).toHaveBeenCalledOnce());
    h.player.stop();
    release();
    await pending;
    expect(h.dependencies.validateSample).not.toHaveBeenCalled();
    expect(h.transport.scheduleOnce).not.toHaveBeenCalled();
    expect(h.transport.start).not.toHaveBeenCalled();
  });

  it("schedules independent samples with score velocity", async () => {
    const h = harness();
    await h.player.playScore(score, 120, vi.fn(), vi.fn(), { instrument: "guitar" });
    const noteEvent = h.scheduled.find((event) => event.time === 0)!;
    noteEvent.callback();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.dependencies.playSample).toHaveBeenCalledWith("guitar", 60, 30, expect.any(Number));
    expect(h.dependencies.playSample).toHaveBeenCalledWith("guitar", 64, 30, expect.any(Number));
  });

  it("applies score tempo while scheduling score times in seconds", async () => {
    const h = harness();
    await h.player.playScore(score, 30, vi.fn(), vi.fn(), { instrument: "guitar" });
    expect(h.transport.bpm.value).toBe(30);
    expect(h.scheduled.slice(0, 5).map((event) => event.time)).toEqual([0, 2, 0, 2, 4]);
    expect(h.scheduled[5].time).toBeCloseTo(4.1);
  });

  it("stops Transport and all sample voices when a scheduled sample fails", async () => {
    const h = harness();
    h.dependencies.playSample.mockRejectedValueOnce(new Error("missing FLAC"));
    await h.player.playScore(score, 120, vi.fn(), vi.fn(), { instrument: "piano" });
    h.scheduled.find((event) => event.time === 0)!.callback();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.transport.stop).toHaveBeenCalled();
    expect(h.dependencies.stopSamples).toHaveBeenCalled();
    expect(h.player.getPlaybackError()).toContain("missing FLAC");
  });

  it("keeps the metronome click separate and stop cancels scheduled events", async () => {
    const h = harness();
    await h.player.playScore(score, 120, vi.fn(), vi.fn(), { instrument: "piano", metronome: true });
    h.scheduled.forEach((event) => event.callback());
    expect(h.click.triggerAttackRelease).toHaveBeenCalled();
    h.player.stop();
    expect(h.transport.cancel).toHaveBeenCalled();
    expect(h.dependencies.stopSamples).toHaveBeenCalled();
    expect(h.scheduled).toHaveLength(0);
  });

  it("playNote propagates sample failures to its caller", async () => {
    const h = harness();
    h.dependencies.playSample.mockRejectedValueOnce(new Error("decode failed"));
    await expect(h.player.playNote(60, "piano")).rejects.toThrow("decode failed");
    expect(h.player.getPlaybackError()).toContain("decode failed");
  });
});

describe("practice range playback (endSec)", () => {
  // score: divisions=2, bpm=120 → 每元素 0.5s；事件 at 0（和弦 60/64）与 0.5（67），total 1.0s
  it("truncates events at endSec and ends playback there", async () => {
    const h = harness();
    const onEnd = vi.fn();
    await h.player.playScore(score, 120, vi.fn(), onEnd, { instrument: "guitar", endSec: 0.5 });
    h.scheduled.forEach((event) => event.callback());
    await Promise.resolve();
    await Promise.resolve();
    expect(h.dependencies.playSample).toHaveBeenCalledWith("guitar", 60, 30, expect.any(Number));
    expect(h.dependencies.playSample).toHaveBeenCalledWith("guitar", 64, 30, expect.any(Number));
    expect(h.dependencies.playSample).not.toHaveBeenCalledWith("guitar", 67, expect.any(Number), expect.any(Number));
    expect(onEnd).toHaveBeenCalledOnce();
    const endEvent = h.scheduled.find((event) => Math.abs(event.time - 0.6) < 1e-9);
    expect(endEvent).toBeDefined();
  });

  it("combines startSec and endSec into a clipped practice window", async () => {
    const h = harness();
    await h.player.playScore(score, 120, vi.fn(), vi.fn(), { instrument: "guitar", startSec: 0.25, endSec: 0.75 });
    const noteAt0 = h.scheduled.find((event) => event.time === 0)!;
    noteAt0.callback();
    await Promise.resolve();
    await Promise.resolve();
    // 首个和弦被 startSec 截断为 0.25s；67 在 0.5s 进入、0.75s 截断为 0.25s
    expect(h.dependencies.playSample).toHaveBeenCalledWith("guitar", 60, 30, 0.25 * 0.95);
    const noteAt025 = h.scheduled.find((event) => Math.abs(event.time - 0.25) < 1e-9 && event.callback !== noteAt0.callback)!;
    noteAt025.callback();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.dependencies.playSample).toHaveBeenCalledWith("guitar", 67, 100, 0.25 * 0.95);
  });

  it("ignores endSec at or before startSec (plays to the natural end)", async () => {
    const h = harness();
    const onEnd = vi.fn();
    await h.player.playScore(score, 120, vi.fn(), onEnd, { instrument: "guitar", startSec: 0.5, endSec: 0.25 });
    h.scheduled.forEach((event) => event.callback());
    await Promise.resolve();
    await Promise.resolve();
    expect(h.dependencies.playSample).toHaveBeenCalledWith("guitar", 67, 100, expect.any(Number));
    expect(onEnd).toHaveBeenCalledOnce();
  });
});
