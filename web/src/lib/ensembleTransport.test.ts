import { describe, expect, it, vi, type Mock } from "vitest";
import * as Tone from "tone";
import {
  activeTracks,
  createEnsembleTransport,
  defaultEnsembleDependencies,
  eventsToSchedule,
  highlightBounds,
  tickToSeconds,
  type EnsembleTransportDependencies,
  type TrackChain,
} from "./ensembleTransport";
import { sharedTransport } from "./player";
import type { TonePreset } from "./tonePresets";
import type { MusicProject, MusicTrack, TrackKind } from "./musicIr";

const NOW = "2026-11-27T00:00:00.000Z";

function track(over: Partial<MusicTrack> = {}): MusicTrack {
  return {
    id: "T1",
    name: "吉他",
    kind: "guitar",
    tonePreset: "natural",
    mixer: { volume: 0.9, pan: 0, mute: false, solo: false },
    events: [
      { id: "N1", type: "note", trackId: "T1", tick: 0, durationTicks: 480, midi: 60, velocity: 100 },
      { id: "N2", type: "note", trackId: "T1", tick: 480, durationTicks: 480, midi: 64, velocity: 90 },
    ],
    ...over,
  };
}

function drumTrack(): MusicTrack {
  return {
    id: "T2",
    name: "鼓",
    kind: "drums",
    tonePreset: "raw",
    mixer: { volume: 0.8, pan: 0.2, mute: false, solo: false },
    events: [
      { id: "D1", type: "drum", trackId: "T2", tick: 0, durationTicks: 240, piece: "kick", technique: "center", velocity: 110 },
      { id: "R1", type: "rest", trackId: "T2", tick: 240, durationTicks: 240 },
    ],
  };
}

function project(over: Partial<MusicProject> = {}): MusicProject {
  return {
    schemaVersion: 1,
    id: "p1",
    title: "合奏",
    ppq: 480,
    tempoMap: [{ tick: 0, bpm: 120 }],
    markers: [],
    updatedAt: NOW,
    tracks: [track(), drumTrack()],
    ...over,
  };
}

describe("tickToSeconds", () => {
  it("maps ticks through a single tempo (120bpm, PPQ480)", () => {
    expect(tickToSeconds(0, [{ tick: 0, bpm: 120 }])).toBe(0);
    expect(tickToSeconds(480, [{ tick: 0, bpm: 120 }])).toBeCloseTo(0.5, 10);
    expect(tickToSeconds(960, [{ tick: 0, bpm: 120 }])).toBeCloseTo(1, 10);
  });

  it("integrates a multi-segment tempo map", () => {
    const map = [{ tick: 0, bpm: 120 }, { tick: 960, bpm: 60 }];
    expect(tickToSeconds(960, map)).toBeCloseTo(1, 10);
    expect(tickToSeconds(1440, map)).toBeCloseTo(2, 10);
    expect(tickToSeconds(480, map)).toBeCloseTo(0.5, 10);
  });

  it("sorts an unsorted map and uses the first tempo before its tick", () => {
    const map = [{ tick: 960, bpm: 60 }, { tick: 0, bpm: 120 }];
    expect(tickToSeconds(1440, map)).toBeCloseTo(2, 10);
    expect(tickToSeconds(240, [{ tick: 480, bpm: 120 }])).toBeCloseTo(0.25, 10);
  });

  it("falls back to 120bpm for an empty map", () => {
    expect(tickToSeconds(480, [])).toBeCloseTo(0.5, 10);
  });
});

describe("activeTracks", () => {
  it("returns all unmuted tracks when no solo is set", () => {
    const tracks = [track(), drumTrack(), track({ id: "T3", mixer: { volume: 0.9, pan: 0, mute: true, solo: false } })];
    expect(activeTracks(tracks).map((t) => t.id)).toEqual(["T1", "T2"]);
  });

  it("returns only soloed unmuted tracks when any solo is set", () => {
    const tracks = [track(), drumTrack(), track({ id: "T3", mixer: { volume: 0.9, pan: 0, mute: false, solo: true } })];
    expect(activeTracks(tracks).map((t) => t.id)).toEqual(["T3"]);
  });

  it("excludes a track that is both soloed and muted", () => {
    const tracks = [track({ mixer: { volume: 0.9, pan: 0, mute: true, solo: true } }), track({ id: "T2", mixer: { volume: 0.9, pan: 0, mute: false, solo: true } })];
    expect(activeTracks(tracks).map((t) => t.id)).toEqual(["T2"]);
  });

  it("returns empty for no tracks", () => {
    expect(activeTracks([])).toEqual([]);
  });

  it("returns empty when every soloed track is muted (deterministic silence)", () => {
    const tracks = [track({ mixer: { volume: 0.9, pan: 0, mute: true, solo: true } }), drumTrack()];
    expect(activeTracks(tracks)).toEqual([]);
  });
});

describe("eventsToSchedule", () => {
  it("schedules note and drum events in seconds, skipping rests", () => {
    const schedule = eventsToSchedule(project());
    expect(schedule).toHaveLength(3);
    expect(schedule[0]).toMatchObject({ trackId: "T1", eventId: "N1", kind: "guitar", type: "note", midi: 60, velocity: 100, at: 0, duration: 0.5 });
    expect(schedule[1]).toMatchObject({ trackId: "T2", eventId: "D1", kind: "drums", type: "drum", piece: "kick", technique: "center", velocity: 110, at: 0, duration: 0.25 });
    expect(schedule[2]).toMatchObject({ trackId: "T1", eventId: "N2", at: 0.5, duration: 0.5, midi: 64 });
  });

  it("honors mute and solo when selecting tracks", () => {
    const muted = project({ tracks: [track({ mixer: { volume: 0.9, pan: 0, mute: true, solo: false } }), drumTrack()] });
    expect(eventsToSchedule(muted).every((e) => e.trackId === "T2")).toBe(true);
    const solo = project({ tracks: [track(), drumTrack(), track({ id: "T3", mixer: { volume: 0.9, pan: 0, mute: false, solo: true }, events: [{ id: "N3", type: "note", trackId: "T3", tick: 0, durationTicks: 480, midi: 72, velocity: 100 }] })] });
    expect(eventsToSchedule(solo).map((e) => e.eventId)).toEqual(["N3"]);
  });

  it("uses the tempo map for tick->seconds conversion", () => {
    const p = project({ tempoMap: [{ tick: 0, bpm: 60 }] });
    expect(eventsToSchedule(p).find((e) => e.eventId === "N2")!.at).toBeCloseTo(1, 10);
  });

  it("is deterministic for identical input", () => {
    expect(eventsToSchedule(project())).toEqual(eventsToSchedule(project()));
  });
});

describe("highlightBounds", () => {
  it("emits active note/drum state at every event boundary", () => {
    const bounds = highlightBounds(eventsToSchedule(project()));
    expect(bounds.map((b) => b.at)).toEqual([0, 0.25, 0.5, 1]);
    expect(bounds[0].active.notes).toEqual([60]);
    expect(bounds[0].active.drums).toEqual([{ piece: "kick", technique: "center" }]);
    expect(bounds[0].active.byKind.guitar).toEqual([60]);
    expect(bounds[1].active.drums).toEqual([]);
    expect(bounds[2].active.notes).toEqual([64]);
    expect(bounds[3].active.notes).toEqual([]);
  });

  it("returns no bounds for an empty schedule", () => {
    expect(highlightBounds([])).toEqual([]);
  });
});

interface MockChain extends TrackChain {
  setVolume: Mock<(value: number) => void>;
  setPan: Mock<(value: number) => void>;
  setPreset: Mock<(preset: TonePreset) => void>;
  setAudible: Mock<(audible: boolean) => void>;
  resetRoom: Mock<() => void>;
  dispose: Mock<() => void>;
}

function makeChain(): MockChain {
  return {
    input: vi.fn((route: string) => ({ route })) as unknown as TrackChain["input"],
    setVolume: vi.fn((_value: number) => {}),
    setPan: vi.fn((_value: number) => {}),
    setPreset: vi.fn((_preset: TonePreset) => {}),
    setAudible: vi.fn((_audible: boolean) => {}),
    resetRoom: vi.fn(() => {}),
    dispose: vi.fn(() => {}),
  };
}

function harness() {
  const scheduled: { callback: () => void; time: number }[] = [];
  const transport = {
    scheduleOnce: vi.fn((callback: () => void, time: number) => { scheduled.push({ callback, time }); return 1; }),
    bpm: { value: 120 },
    start: vi.fn(),
    stop: vi.fn(),
    cancel: vi.fn(() => { scheduled.length = 0; }),
    seconds: 0,
  };
  const chains: MockChain[] = [];
  const master = { master: true };
  const dependencies = {
    startAudio: vi.fn(async () => {}),
    loadInstrument: vi.fn(async () => {}),
    validateSample: vi.fn((_kind: TrackKind, _midi: number, _velocity: number) => {}),
    playSample: vi.fn(async () => {}),
    playDrumSample: vi.fn(async () => {}),
    stopSamples: vi.fn(() => {}),
    getMaster: vi.fn(() => master),
    createTrackChain: vi.fn((_master: unknown, _kind: TrackKind) => { const c = makeChain(); chains.push(c); return c; }),
    transport,
  } satisfies EnsembleTransportDependencies;
  const et = createEnsembleTransport(dependencies);
  return { et, dependencies, transport, scheduled, chains, master };
}

describe("createEnsembleTransport runtime", () => {
  it("loads active instruments, builds per-track chains and starts the shared transport", async () => {
    const h = harness();
    await h.et.play(project());
    expect(h.dependencies.loadInstrument.mock.calls).toEqual([["guitar"], ["drums"]]);
    expect(h.dependencies.createTrackChain).toHaveBeenCalledTimes(2);
    expect(h.dependencies.createTrackChain.mock.calls[0][0]).toBe(h.master);
    expect(h.chains[0].setVolume).toHaveBeenCalledWith(0.9);
    expect(h.chains[0].setPan).toHaveBeenCalledWith(0);
    expect(h.chains[0].setPreset).toHaveBeenCalledWith("natural");
    expect(h.chains[0].setAudible).toHaveBeenCalledWith(true);
    expect(h.chains[1].setPreset).toHaveBeenCalledWith("raw");
    expect(h.transport.start).toHaveBeenCalledOnce();
    expect(h.et.isPlaying()).toBe(true);
  });

  it("fires real samples routed through the track chain output", async () => {
    const h = harness();
    await h.et.play(project());
    for (const item of h.scheduled.filter((s) => s.time === 0)) item.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledWith("guitar", 60, 100, 0.475, undefined, { route: "guitar" });
    expect(h.dependencies.playDrumSample).toHaveBeenCalledWith("kick", "center", 110, 0.2375, undefined, { route: "kick" });
  });

  it("preflights pitched samples before starting", async () => {
    const h = harness();
    await h.et.play(project());
    expect(h.dependencies.validateSample.mock.calls).toEqual([["guitar", 60, 100], ["guitar", 64, 90]]);
  });

  it("applies mute in real time: silenced track neither sounds nor keeps tails", async () => {
    const h = harness();
    await h.et.play(project());
    const p = project();
    p.tracks[0].mixer.mute = true;
    h.et.applyProject(p);
    expect(h.chains[0].setAudible).toHaveBeenLastCalledWith(false);
    for (const item of h.scheduled.filter((s) => s.time === 0)) item.callback();
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(h.dependencies.playDrumSample).toHaveBeenCalled();
  });

  it("applies volume and pan in real time through the chain nodes", async () => {
    const h = harness();
    await h.et.play(project());
    const p = project();
    p.tracks[0].mixer.volume = 0.3;
    p.tracks[0].mixer.pan = -0.5;
    h.et.applyProject(p);
    expect(h.chains[0].setVolume).toHaveBeenLastCalledWith(0.3);
    expect(h.chains[0].setPan).toHaveBeenLastCalledWith(-0.5);
  });

  it("applies solo in real time: non-solo tracks are silenced and skip firing", async () => {
    const h = harness();
    await h.et.play(project());
    const p = project();
    p.tracks[1].mixer.solo = true;
    h.et.applyProject(p);
    expect(h.chains[0].setAudible).toHaveBeenLastCalledWith(false);
    expect(h.chains[1].setAudible).toHaveBeenLastCalledWith(true);
    for (const item of h.scheduled.filter((s) => s.time === 0)) item.callback();
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(h.dependencies.playDrumSample).toHaveBeenCalled();
  });

  it("applies preset changes without reloading samples", async () => {
    const h = harness();
    await h.et.play(project());
    const p = project();
    p.tracks[0].tonePreset = "room";
    h.et.applyProject(p);
    expect(h.chains[0].setPreset).toHaveBeenLastCalledWith("room");
    expect(h.dependencies.loadInstrument).toHaveBeenCalledTimes(2);
  });

  it("stop cancels transport, samples and chains; late callbacks are inert", async () => {
    const h = harness();
    await h.et.play(project());
    const captured = h.scheduled.map((s) => s.callback);
    h.et.stop();
    expect(h.transport.stop).toHaveBeenCalled();
    expect(h.transport.cancel).toHaveBeenCalled();
    expect(h.dependencies.stopSamples).toHaveBeenCalled();
    expect(h.chains[0].dispose).toHaveBeenCalled();
    expect(h.chains[1].dispose).toHaveBeenCalled();
    expect(h.et.isPlaying()).toBe(false);
    for (const cb of captured) cb();
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(h.dependencies.playDrumSample).not.toHaveBeenCalled();
  });

  it("drives highlight and end callbacks from scheduled boundaries", async () => {
    const h = harness();
    const onActive = vi.fn();
    const onEnd = vi.fn();
    await h.et.play(project(), { onActive, onEnd });
    const first = h.scheduled.find((s) => s.time === 0 && s.callback !== undefined)!;
    // highlight bound at 0 is scheduled after the two event callbacks
    const highlightAt0 = h.scheduled.filter((s) => s.time === 0)[2];
    highlightAt0.callback();
    expect(onActive).toHaveBeenCalledWith(expect.objectContaining({ notes: [60] }));
    const end = h.scheduled.find((s) => Math.abs(s.time - 1.1) < 1e-9)!;
    end.callback();
    expect(onEnd).toHaveBeenCalledOnce();
    expect(first).toBeDefined();
  });

  it("records failure and does not start transport when loading fails", async () => {
    const h = harness();
    h.dependencies.loadInstrument.mockRejectedValueOnce(new Error("采样加载失败"));
    await expect(h.et.play(project())).rejects.toThrow("采样加载失败");
    expect(h.transport.start).not.toHaveBeenCalled();
    expect(h.et.getError()).toContain("采样加载失败");
    expect(h.et.isPlaying()).toBe(false);
  });

  it("reuses the player Transport singleton, never a second Transport", () => {
    expect(sharedTransport).toBe(Tone.Transport);
    expect(defaultEnsembleDependencies().transport).toBe(sharedTransport);
  });
});