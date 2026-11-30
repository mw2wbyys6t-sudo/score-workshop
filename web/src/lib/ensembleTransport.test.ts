import { describe, expect, it, vi, type Mock } from "vitest";
import * as Tone from "tone";
import {
  activeTracks,
  createEnsembleTransport,
  defaultEnsembleDependencies,
  eventsFromPosition,
  eventsToSchedule,
  highlightBounds,
  secondsToTick,
  tickToSeconds,
  type EnsembleTransportDependencies,
  type ScheduledEvent,
  type TrackChain,
  type TransportSnapshot,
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

  it("uses the original order of same-tick tempo entries", () => {
    const tempo120Last = [{ tick: 0, bpm: 60 }, { tick: 0, bpm: 120 }];
    const tempo60Last = [{ tick: 0, bpm: 120 }, { tick: 0, bpm: 60 }];
    expect(tickToSeconds(240, tempo120Last)).toBe(0.25);
    expect(tickToSeconds(240, tempo60Last)).toBe(0.5);
  });
});

describe("secondsToTick", () => {
  it("inverts single and multi-segment tempo maps at exact boundaries", () => {
    const map = [{ tick: 0, bpm: 120 }, { tick: 960, bpm: 60 }];
    expect(secondsToTick(0, map)).toBe(0);
    expect(secondsToTick(0.5, map)).toBe(480);
    expect(secondsToTick(1, map)).toBe(960);
    expect(secondsToTick(2, map)).toBe(1440);
  });

  it("sorts tempo changes, uses the first tempo early and falls back to 120bpm", () => {
    const map = [{ tick: 960, bpm: 60 }, { tick: 0, bpm: 120 }];
    expect(secondsToTick(0.25, map)).toBe(240);
    expect(secondsToTick(2, map)).toBe(1440);
    expect(secondsToTick(0.25, [{ tick: 480, bpm: 120 }])).toBe(240);
    expect(secondsToTick(0.5, [])).toBe(480);
    expect(secondsToTick(-1, map)).toBe(0);
  });

  it("round-trips ticks across tempo changes without mutating the map", () => {
    const map = [{ tick: 0, bpm: 90 }, { tick: 480, bpm: 150 }, { tick: 1200, bpm: 60 }];
    const before = structuredClone(map);
    for (const tick of [0, 240, 480, 777, 1200, 1800]) {
      expect(secondsToTick(tickToSeconds(tick, map), map)).toBeCloseTo(tick, 8);
    }
    expect(map).toEqual(before);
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

  it("keeps every track event identity regardless of mute and solo", () => {
    const muted = project({ tracks: [track({ mixer: { volume: 0.9, pan: 0, mute: true, solo: false } }), drumTrack()] });
    expect(eventsToSchedule(muted).map((event) => [event.trackId, event.eventId, event.tick, event.durationTicks])).toEqual([
      ["T1", "N1", 0, 480],
      ["T2", "D1", 0, 240],
      ["T1", "N2", 480, 480],
    ]);
    const solo = project({ tracks: [track(), drumTrack(), track({ id: "T3", mixer: { volume: 0.9, pan: 0, mute: false, solo: true }, events: [{ id: "N3", type: "note", trackId: "T3", tick: 0, durationTicks: 480, midi: 72, velocity: 100 }] })] });
    expect(eventsToSchedule(solo).map((event) => [event.trackId, event.eventId])).toEqual([
      ["T1", "N1"], ["T2", "D1"], ["T3", "N3"], ["T1", "N2"],
    ]);
  });

  it("keeps tick identity and articulation in the schedule", () => {
    const p = project();
    p.tracks[0].events[0] = { id: "N1", type: "note", trackId: "T1", tick: 0, durationTicks: 480, midi: 60, velocity: 100, articulation: "tie-start" };
    const event = eventsToSchedule(p).find((item) => item.eventId === "N1");
    expect(event).toMatchObject({ tick: 0, durationTicks: 480, articulation: "tie-start" });
  });

  it("uses the tempo map for tick->seconds conversion", () => {
    const p = project({ tempoMap: [{ tick: 0, bpm: 60 }] });
    expect(eventsToSchedule(p).find((e) => e.eventId === "N2")!.at).toBeCloseTo(1, 10);
  });

  it("is deterministic for identical input", () => {
    expect(eventsToSchedule(project())).toEqual(eventsToSchedule(project()));
  });
});

describe("eventsFromPosition", () => {
  const sustained: ScheduledEvent = {
    trackId: "T1", eventId: "sustained", kind: "guitar", type: "note",
    tick: 0, durationTicks: 1920, at: 0, duration: 2, velocity: 100, midi: 60,
  };
  const boundary: ScheduledEvent = {
    trackId: "T1", eventId: "boundary", kind: "guitar", type: "note",
    tick: 960, durationTicks: 960, at: 1, duration: 1, velocity: 90, midi: 64,
  };
  const ended: ScheduledEvent = {
    trackId: "T1", eventId: "ended", kind: "guitar", type: "note",
    tick: 0, durationTicks: 960, at: 0, duration: 1, velocity: 80, midi: 67,
  };
  const future: ScheduledEvent = {
    trackId: "T1", eventId: "future", kind: "guitar", type: "note",
    tick: 1920, durationTicks: 480, at: 2, duration: 0.5, velocity: 70, midi: 69,
  };

  it("keeps sustained events for their end without inventing an onset", () => {
    expect(eventsFromPosition([ended, sustained, boundary, future], 1, 1)).toEqual([
      { event: sustained, onset: false, at: 0, duration: 0.95, endsAt: 1 },
      { event: boundary, onset: true, at: 0, duration: 0.95, endsAt: 1 },
      { event: future, onset: true, at: 1, duration: 0.475, endsAt: 1.5 },
    ]);
  });

  it("scales remaining event time and duration by playback rate", () => {
    expect(eventsFromPosition([sustained, future], 1, 0.5)).toEqual([
      { event: sustained, onset: false, at: 0, duration: 1.9, endsAt: 2 },
      { event: future, onset: true, at: 2, duration: 0.95, endsAt: 3 },
    ]);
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

  it("publishes drum pitches and distinct onsets for consecutive identical hits", () => {
    const drums = drumTrack();
    drums.events = [
      { ...drums.events[0], id: "D1" },
      { ...drums.events[0], id: "D2", tick: 240 },
    ];
    const bounds = highlightBounds(eventsToSchedule(project({ tracks: [drums] })));
    expect(bounds.map((bound) => [bound.at, bound.active.byKind.drums ?? [], bound.active.drumOnsets])).toEqual([
      [0, [36], ["D1"]],
      [0.25, [36], ["D2"]],
      [0.5, [], []],
    ]);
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

function deferred() {
  let resolve!: () => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function makeFakeClick() {
  const notes: string[] = [];
  return {
    notes,
    volume: { value: 0 },
    triggerAttackRelease: vi.fn((note: string) => { notes.push(note); }),
    dispose: vi.fn(),
  };
}

function advanceTransport(h: ReturnType<typeof harness>, seconds: number) {
  h.transport.seconds = seconds;
  for (const item of [...h.scheduled]) {
    if (item.time <= seconds + 1e-9) item.callback(item.time);
  }
}

function harness(createClick: EnsembleTransportDependencies["createClick"] = () => makeFakeClick()) {
  const scheduled: { callback: (time?: number) => void; time: number }[] = [];
  const transport = {
    scheduleOnce: vi.fn((callback: (time?: number) => void, time: number) => { scheduled.push({ callback, time }); return 1; }),
    bpm: { value: 120 },
    start: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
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
    playSample: vi.fn(async (_kind: TrackKind, _midi: number, _velocity: number, _duration: number, _time?: number, _output?: unknown) => {}),
    playDrumSample: vi.fn(async (_piece: string, _technique: string, _velocity: number, _duration: number, _time?: number, _output?: unknown) => {}),
    stopSamples: vi.fn(() => {}),
    getMaster: vi.fn(() => master),
    createTrackChain: vi.fn((_master: unknown, _kind: TrackKind) => { const c = makeChain(); chains.push(c); return c; }),
    createClick: vi.fn(createClick),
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

  it("preloads, validates and builds chains for initially inaudible tracks", async () => {
    const h = harness();
    const p = project();
    p.tracks[0].mixer.mute = true;
    await h.et.play(p);
    expect(h.dependencies.loadInstrument.mock.calls).toEqual([["guitar"], ["drums"]]);
    expect(h.dependencies.validateSample.mock.calls).toEqual([["guitar", 60, 100], ["guitar", 64, 90]]);
    expect(h.dependencies.createTrackChain).toHaveBeenCalledTimes(2);
    expect(h.chains[0].setAudible).toHaveBeenLastCalledWith(false);
    expect(h.chains[1].setAudible).toHaveBeenLastCalledWith(true);
    expect(h.transport.start).toHaveBeenCalledOnce();
  });

  it("rejects a missing sample on an initially muted track before starting", async () => {
    const h = harness();
    const p = project();
    p.tracks[0].mixer.mute = true;
    h.dependencies.validateSample.mockImplementation((kind, midi) => {
      if (kind === "guitar" && midi === 64) throw new Error("缺少吉他采样");
    });
    await expect(h.et.play(p)).rejects.toThrow("缺少吉他采样");
    expect(h.transport.start).not.toHaveBeenCalled();
    expect(h.dependencies.createTrackChain).not.toHaveBeenCalled();
    expect(h.et.getState()).toMatchObject({ status: "stopped", error: "缺少吉他采样" });
  });

  it("pauses without resetting or cancelling and resumes the same position", async () => {
    const h = harness();
    await h.et.play(project());
    const cancelCount = h.transport.cancel.mock.calls.length;
    h.transport.seconds = 0.25;
    h.et.pause();
    expect(h.transport.pause).toHaveBeenCalledOnce();
    expect(h.transport.cancel).toHaveBeenCalledTimes(cancelCount);
    expect(h.transport.seconds).toBe(0.25);
    expect(h.et.getState()).toMatchObject({ status: "paused", tick: 240 });
    h.et.resume();
    expect(h.transport.resume).toHaveBeenCalledOnce();
    expect(h.transport.cancel).toHaveBeenCalledTimes(cancelCount);
    expect(h.et.getState()).toMatchObject({ status: "playing", tick: 240 });
  });

  it("resumes a Tone-style shared transport through start when resume is unavailable", async () => {
    const h = harness();
    const transport = { ...h.transport };
    delete (transport as Partial<typeof transport>).resume;
    const et = createEnsembleTransport({ ...h.dependencies, transport });
    await et.play(project());
    et.pause();
    const starts = transport.start.mock.calls.length;
    et.resume();
    expect(transport.start).toHaveBeenCalledTimes(starts + 1);
    expect(et.getState().status).toBe("playing");
  });

  it("keeps scheduled callbacks inert while paused without invalidating them for resume", async () => {
    const h = harness();
    const snapshots: TransportSnapshot[] = [];
    h.et.subscribe((snapshot) => snapshots.push(snapshot));
    await h.et.play(project());
    const first = h.scheduled.find((item) => item.time === 0)!;
    h.et.pause();
    first.callback();
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(snapshots.some((snapshot) => snapshot.type === "eventstart")).toBe(false);
    h.et.resume();
    first.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledOnce();
    expect(snapshots.some((snapshot) => snapshot.type === "eventstart" && snapshot.event.eventId === "N1")).toBe(true);
  });

  it("refreshes active notes immediately when seeking inside a sustained note", async () => {
    const h = harness();
    const onActive = vi.fn();
    await h.et.play(project(), { onActive });
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();
    expect(onActive).toHaveBeenLastCalledWith(expect.objectContaining({ notes: [60] }));
    h.et.seek(240);
    expect(onActive).toHaveBeenLastCalledWith({ notes: [60], drums: [], byKind: { guitar: [60] }, drumOnsets: [] });
    h.et.seek(1080);
    expect(onActive).toHaveBeenLastCalledWith({ notes: [], drums: [], byKind: {}, drumOnsets: [] });
  });

  it("does not retrigger a sustained note when seeking into its middle", async () => {
    const h = harness();
    const p = project({ tracks: [track({ events: [
      { id: "N1", type: "note", trackId: "T1", tick: 0, durationTicks: 960, midi: 60, velocity: 100 },
    ] })] });
    const onActive = vi.fn();
    const snapshots: TransportSnapshot[] = [];
    h.et.subscribe((snapshot) => snapshots.push(snapshot));
    await h.et.play(p, { onActive });

    h.et.seek(240);
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();

    expect(onActive).toHaveBeenLastCalledWith({ notes: [60], drums: [], byKind: { guitar: [60] }, drumOnsets: [] });
    expect(snapshots.some((snapshot) => snapshot.type === "eventstart" && snapshot.event.eventId === "N1")).toBe(false);
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    advanceTransport(h, 0.75);
    expect(snapshots.some((snapshot) => snapshot.type === "eventend" && snapshot.event.eventId === "N1")).toBe(true);
  });

  it("does not retrigger a sustained note when a loop restarts inside it", async () => {
    const h = harness();
    const p = project({ tracks: [track({ events: [
      { id: "N1", type: "note", trackId: "T1", tick: 0, durationTicks: 960, midi: 60, velocity: 100 },
    ] })] });
    const onActive = vi.fn();
    const snapshots: TransportSnapshot[] = [];
    h.et.subscribe((snapshot) => snapshots.push(snapshot));
    await h.et.play(p, { loop: { startTick: 240, endTick: 480 }, onActive });

    h.scheduled.find((item) => Math.abs(item.time - 0.5) < 1e-9)!.callback();
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();

    expect(h.et.getState()).toMatchObject({ status: "playing", tick: 240 });
    expect(onActive).toHaveBeenLastCalledWith({ notes: [60], drums: [], byKind: { guitar: [60] }, drumOnsets: [] });
    expect(snapshots.some((snapshot) => snapshot.type === "eventstart" && snapshot.event.eventId === "N1")).toBe(false);
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
  });

  it("retriggers a new onset when a loop wraps to the event start", async () => {
    const h = harness();
    const p = project({ tracks: [track({ events: [
      { id: "N1", type: "note", trackId: "T1", tick: 0, durationTicks: 960, midi: 60, velocity: 100 },
    ] })] });
    const snapshots: TransportSnapshot[] = [];
    h.et.subscribe((snapshot) => snapshots.push(snapshot));
    await h.et.play(p, { loop: { startTick: 0, endTick: 480 } });

    h.scheduled.find((item) => Math.abs(item.time - 0.5) < 1e-9)!.callback();
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();

    expect(snapshots.filter((snapshot) => snapshot.type === "eventstart" && snapshot.event.eventId === "N1")).toHaveLength(1);
    expect(h.dependencies.playSample).toHaveBeenCalledOnce();
    expect(h.dependencies.playSample.mock.calls[0]).toEqual(["guitar", 60, 100, 0.95, undefined, { route: "guitar" }]);
  });

  it("does not queue a drum attack for a paused seek onto an onset", async () => {
    const h = harness();
    const onActive = vi.fn();
    await h.et.play(project(), { onActive });
    h.et.pause();
    h.et.seek(0);
    expect(onActive).toHaveBeenLastCalledWith(expect.objectContaining({
      drums: [{ piece: "kick", technique: "center" }],
      byKind: expect.objectContaining({ drums: [36] }),
      drumOnsets: [],
    }));
  });

  it("queues the exact drum onset when resuming from a paused seek onto it", async () => {
    const h = harness();
    const onActive = vi.fn();
    await h.et.play(project(), { onActive });
    h.et.pause();
    h.et.seek(0);
    expect(onActive).toHaveBeenLastCalledWith(expect.objectContaining({ drumOnsets: [] }));
    h.et.resume();
    expect(onActive).toHaveBeenLastCalledWith(expect.objectContaining({
      drums: [{ piece: "kick", technique: "center" }],
      drumOnsets: ["D1"],
    }));
  });

  it("publishes the starting active state only once at a scheduled boundary", async () => {
    const h = harness();
    const onActive = vi.fn();
    await h.et.play(project(), { onActive });
    expect(onActive).toHaveBeenCalledOnce();
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();
    expect(onActive).toHaveBeenCalledOnce();
    expect(onActive).toHaveBeenCalledWith(expect.objectContaining({ notes: [60], drumOnsets: ["D1"] }));
  });

  it("rebuilds the schedule after seek and keeps late callbacks inert", async () => {
    const h = harness();
    await h.et.play(project());
    const stale = h.scheduled.map((item) => item.callback);
    h.et.seek(480);
    expect(h.transport.cancel).toHaveBeenCalled();
    expect(h.transport.stop).toHaveBeenCalled();
    expect(h.dependencies.stopSamples).toHaveBeenCalled();
    expect(h.dependencies.createTrackChain).toHaveBeenCalledTimes(2);
    expect(h.chains[0].dispose).not.toHaveBeenCalled();
    expect(h.transport.seconds).toBe(0);
    const current = h.scheduled.find((item) => item.time === 0)!;
    current.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledTimes(1);
    expect(h.dependencies.playSample.mock.calls[0][1]).toBe(64);
    stale.forEach((callback) => callback());
    expect(h.dependencies.playSample).toHaveBeenCalledTimes(1);
    expect(h.et.getState()).toMatchObject({ status: "playing", tick: 480 });
  });

  it("seeks while paused from zero and leaves a valid paused transport for resume", async () => {
    const h = harness();
    await h.et.play(project());
    h.et.pause();
    h.transport.seconds = 0.2;
    h.et.seek(480);
    expect(h.transport.seconds).toBe(0);
    expect(h.transport.start).toHaveBeenCalledTimes(2);
    expect(h.transport.pause).toHaveBeenCalledTimes(2);
    expect(h.et.getState()).toMatchObject({ status: "paused", tick: 480 });
    const current = h.scheduled.find((item) => item.time === 0)!;
    current.callback();
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    h.et.resume();
    current.callback();
    expect(h.dependencies.playSample.mock.calls[0][1]).toBe(64);
  });

  it("derives pause and seek ticks through a multi-tempo map", async () => {
    const h = harness();
    const p = project({
      tempoMap: [{ tick: 0, bpm: 120 }, { tick: 960, bpm: 60 }],
      tracks: [track({ events: [
        { id: "N1", type: "note", trackId: "T1", tick: 0, durationTicks: 480, midi: 60, velocity: 100 },
        { id: "N2", type: "note", trackId: "T1", tick: 960, durationTicks: 480, midi: 64, velocity: 90 },
        { id: "N3", type: "note", trackId: "T1", tick: 1920, durationTicks: 480, midi: 67, velocity: 80 },
      ] })],
    });
    await h.et.play(p);
    h.transport.seconds = 1;
    h.et.pause();
    expect(h.et.getState().tick).toBe(960);
    h.et.seek(1440);
    expect(h.et.getState()).toMatchObject({ status: "paused", tick: 1440 });
    h.et.resume();
    h.transport.seconds = 0.5;
    expect(h.et.getState().tick).toBe(1680);
  });

  it("scales scheduled seconds and sample durations by rate without mutating ticks", async () => {
    const h = harness();
    const p = project();
    const before = structuredClone(p);
    await h.et.play(p, { rate: 0.5 });
    const first = h.scheduled.find((item) => item.time === 0)!;
    const second = h.scheduled.find((item) => item.time === 1)!;
    first.callback();
    expect(h.dependencies.playSample.mock.calls[0][3]).toBe(0.95);
    expect(second).toBeDefined();
    expect(h.et.getState()).toMatchObject({ rate: 0.5 });
    expect(eventsToSchedule(p).find((item) => item.eventId === "N2")!.tick).toBe(480);
    expect(p).toEqual(before);
  });

  it("changes rate at the current tick and invalidates the previous schedule", async () => {
    const h = harness();
    const p = project();
    await h.et.play(p);
    h.transport.seconds = 0.25;
    const stale = h.scheduled.map((item) => item.callback);
    h.et.setRate(0.5);
    expect(h.et.getState()).toMatchObject({ status: "playing", tick: 240, rate: 0.5 });
    expect(h.transport.seconds).toBe(0);
    expect(h.scheduled.some((item) => Math.abs(item.time - 0.5) < 1e-9)).toBe(true);
    stale.forEach((callback) => callback());
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    h.transport.seconds = 0.25;
    expect(h.et.getState().tick).toBe(360);
    expect(p.tempoMap).toEqual([{ tick: 0, bpm: 120 }]);
    expect(p.tracks[0].events.map((event) => event.tick)).toEqual([0, 480]);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("rejects invalid rate %s without changing playback", async (rate) => {
    const h = harness();
    await h.et.play(project());
    const before = h.et.getState();
    const scheduled = [...h.scheduled];
    expect(() => h.et.setRate(rate)).toThrow(RangeError);
    expect(h.et.getState()).toEqual(before);
    expect(h.scheduled).toEqual(scheduled);
  });

  it("publishes an invalid play rate without interrupting the active run", async () => {
    const h = harness();
    await h.et.play(project());
    const states: TransportSnapshot[] = [];
    h.et.subscribe((snapshot) => states.push(snapshot));
    const scheduled = [...h.scheduled];
    await expect(h.et.play(project(), { rate: 0 })).rejects.toThrow("播放速度");
    expect(h.et.getState()).toMatchObject({ status: "playing", rate: 1, error: "播放速度必须是大于 0 的有限数" });
    expect(h.scheduled).toEqual(scheduled);
    expect(states.some((snapshot) => snapshot.type === "state" && snapshot.state.error?.includes("播放速度"))).toBe(true);
  });

  it("publishes a project clone failure without starting audio", async () => {
    const h = harness();
    const broken = project();
    Object.defineProperty(broken, "tracks", { get() { throw new Error("项目克隆失败"); } });
    const states: TransportSnapshot[] = [];
    h.et.subscribe((snapshot) => states.push(snapshot));
    await expect(h.et.play(broken)).rejects.toThrow("项目克隆失败");
    expect(h.dependencies.startAudio).not.toHaveBeenCalled();
    expect(h.et.getState()).toMatchObject({ status: "idle", error: "项目克隆失败" });
    expect(states.some((snapshot) => snapshot.type === "state" && snapshot.state.error === "项目克隆失败")).toBe(true);
  });

  it.each([
    { startTick: -1, endTick: 480 },
    { startTick: 480, endTick: 480 },
    { startTick: 481, endTick: 480 },
    { startTick: Number.NaN, endTick: 480 },
    { startTick: 0, endTick: Number.POSITIVE_INFINITY },
    { startTick: 0.5, endTick: 480 },
  ])("rejects invalid loop range $startTick..$endTick without changing playback", async (range) => {
    const h = harness();
    await h.et.play(project());
    const before = h.et.getState();
    const scheduled = [...h.scheduled];
    expect(() => h.et.setLoop(range)).toThrow(RangeError);
    expect(h.et.getState()).toEqual(before);
    expect(h.scheduled).toEqual(scheduled);
  });

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY])("rejects invalid seek tick %s without changing playback", async (tick) => {
    const h = harness();
    await h.et.play(project());
    const before = h.et.getState();
    expect(() => h.et.seek(tick)).toThrow(RangeError);
    expect(h.et.getState()).toEqual(before);
  });

  it("re-enters the loop range without old callbacks", async () => {
    const h = harness();
    const states: TransportSnapshot[] = [];
    const onActive = vi.fn();
    await h.et.play(project(), { loop: { startTick: 0, endTick: 480 }, onActive });
    const unsubscribe = h.et.subscribe((snapshot) => states.push(snapshot));
    const stale = h.scheduled.map((item) => item.callback);
    const boundary = h.scheduled.find((item) => Math.abs(item.time - 0.5) < 1e-9)!;
    boundary.callback();
    expect(onActive).toHaveBeenLastCalledWith(expect.objectContaining({ notes: [60], drums: [{ piece: "kick", technique: "center" }], drumOnsets: ["D1"] }));
    expect(onActive.mock.calls.filter(([active]) => active.drumOnsets.includes("D1"))).toHaveLength(2);
    expect(states.some((snapshot) => snapshot.type === "state" && snapshot.state.status === "playing" && snapshot.state.tick === 0)).toBe(true);
    expect(h.et.getState().loop).toEqual({ startTick: 0, endTick: 480 });
    expect(h.transport.seconds).toBe(0);
    expect(h.scheduled.length).toBeGreaterThan(0);
    stale.forEach((callback) => callback());
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(h.dependencies.playDrumSample).not.toHaveBeenCalled();
    const current = h.scheduled.find((item) => item.time === 0)!;
    current.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledOnce();
    unsubscribe();
  });

  it("publishes one loop-start attack when trainer rate changes in the loop callback microtask", async () => {
    const h = harness();
    const onActive = vi.fn();
    await h.et.play(project(), {
      loop: { startTick: 0, endTick: 480 },
      onActive,
      onLoop: () => {
        queueMicrotask(() => {
          if (h.et.getState().status === "playing") h.et.setRate(0.75);
        });
      },
    });
    h.scheduled.find((item) => Math.abs(item.time - 0.5) < 1e-9)!.callback();
    await Promise.resolve();
    expect(onActive.mock.calls.filter(([active]) => active.drumOnsets.includes("D1"))).toHaveLength(2);
    expect(h.et.getState()).toMatchObject({ tick: 0, rate: 0.75, status: "playing" });
  });

  it("sets and clears a loop while preserving the current tick", async () => {
    const h = harness();
    await h.et.play(project());
    h.transport.seconds = 0.25;
    h.et.setLoop({ startTick: 0, endTick: 960 });
    expect(h.et.getState()).toMatchObject({ tick: 240, loop: { startTick: 0, endTick: 960 } });
    expect(h.scheduled.some((item) => Math.abs(item.time - 0.75) < 1e-9)).toBe(true);
    h.et.setLoop(null);
    expect(h.et.getState()).toMatchObject({ tick: 240, loop: null });
  });

  it("lets an initially muted track sound later without replay", async () => {
    const h = harness();
    const p = project();
    p.tracks[0].mixer.mute = true;
    await h.et.play(p);
    p.tracks[0].mixer.mute = false;
    h.et.applyProject(p);
    for (const item of h.scheduled.filter((scheduled) => Math.abs(scheduled.time - 0.5) < 1e-9)) item.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledTimes(1);
    expect(h.dependencies.playSample).toHaveBeenCalledWith("guitar", 64, 90, 0.475, undefined, { route: "guitar" });
  });

  it("filters eventstart and onActive against the latest mute and solo state", async () => {
    const h = harness();
    const p = project();
    p.tracks[0].mixer.mute = true;
    const onActive = vi.fn();
    const snapshots: TransportSnapshot[] = [];
    h.et.subscribe((snapshot) => snapshots.push(snapshot));
    await h.et.play(p, { onActive });
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();
    expect(onActive).toHaveBeenLastCalledWith(expect.objectContaining({ notes: [], drums: [{ piece: "kick", technique: "center" }] }));
    expect(onActive.mock.calls[0][0].byKind.guitar).toBeUndefined();
    expect(snapshots.some((snapshot) => snapshot.type === "eventstart" && snapshot.event.trackId === "T1")).toBe(false);
    expect(snapshots.some((snapshot) => snapshot.type === "eventstart" && snapshot.event.trackId === "T2")).toBe(true);

    p.tracks[0].mixer.mute = false;
    h.et.applyProject(p);
    for (const item of h.scheduled.filter((scheduled) => Math.abs(scheduled.time - 0.5) < 1e-9)) item.callback();
    expect(onActive).toHaveBeenLastCalledWith(expect.objectContaining({ notes: [64], drums: [] }));
    expect(snapshots.some((snapshot) => snapshot.type === "eventstart" && snapshot.event.eventId === "N2")).toBe(true);
  });

  it("publishes eventstart/eventend with the same event identity", async () => {
    const h = harness();
    const p = project();
    p.tracks[0].events[0] = { id: "N1", type: "note", trackId: "T1", tick: 0, durationTicks: 480, midi: 60, velocity: 100, articulation: "tie-start" };
    const snapshots: TransportSnapshot[] = [];
    h.et.subscribe((snapshot) => snapshots.push(snapshot));
    await h.et.play(p);
    const first = h.scheduled.find((item) => item.time === 0)!;
    first.callback();
    const start = snapshots.find((snapshot) => snapshot.type === "eventstart" && snapshot.event.eventId === "N1");
    expect(start).toMatchObject({ type: "eventstart", event: { eventId: "N1", tick: 0, durationTicks: 480, articulation: "tie-start" } });
    const end = h.scheduled.find((item) => Math.abs(item.time - 0.5) < 1e-9)!;
    end.callback();
    const finish = snapshots.find((snapshot) => snapshot.type === "eventend" && snapshot.event.eventId === "N1");
    expect(finish).toEqual({ type: "eventend", event: start?.type === "eventstart" ? start.event : undefined });
  });

  it("emits eventend when a sounding track becomes inaudible during its note", async () => {
    const h = harness();
    const snapshots: TransportSnapshot[] = [];
    h.et.subscribe((snapshot) => snapshots.push(snapshot));
    await h.et.play(project());
    h.scheduled.find((item) => item.time === 0)!.callback();
    const p = project();
    p.tracks[0].mixer.mute = true;
    h.et.applyProject(p);
    h.scheduled.find((item) => Math.abs(item.time - 0.5) < 1e-9)!.callback();
    expect(snapshots).toContainEqual(expect.objectContaining({ type: "eventend", event: expect.objectContaining({ eventId: "N1", tick: 0 }) }));
  });

  it("subscribe emits the current state immediately and unsubscribe removes the listener", async () => {
    const h = harness();
    const snapshots: TransportSnapshot[] = [];
    const unsubscribe = h.et.subscribe((snapshot) => snapshots.push(snapshot));
    expect(snapshots).toEqual([{ type: "state", state: { status: "idle", tick: 0, rate: 1, loop: null, metronome: false, error: null } }]);
    await h.et.play(project());
    expect(snapshots[snapshots.length - 1]).toMatchObject({ type: "state", state: { status: "playing" } });
    unsubscribe();
    const count = snapshots.length;
    h.et.pause();
    h.scheduled.find((item) => item.time === 0)!.callback();
    expect(snapshots).toHaveLength(count);
  });

  it("ends at the natural duration including trailing rests", async () => {
    const h = harness();
    const onEnd = vi.fn();
    const p = project({ tracks: [track(), {
      ...drumTrack(),
      events: [{ id: "R2", type: "rest", trackId: "T2", tick: 480, durationTicks: 960 }],
    }] });
    await h.et.play(p, { onEnd });
    const end = h.scheduled.find((item) => Math.abs(item.time - 1.6) < 1e-9)!;
    expect(end).toBeDefined();
    end.callback();
    expect(h.et.getState()).toMatchObject({ status: "ended", tick: 1440 });
    expect(h.et.isPlaying()).toBe(false);
    expect(onEnd).toHaveBeenCalledOnce();
    end.callback();
    expect(onEnd).toHaveBeenCalledOnce();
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
    // Event start/end callbacks intentionally precede the highlight boundary at the same time.
    for (const item of h.scheduled.filter((s) => s.time === 0)) item.callback();
    expect(onActive).toHaveBeenCalledWith(expect.objectContaining({ notes: [60] }));
    const end = h.scheduled.find((s) => Math.abs(s.time - 1.1) < 1e-9)!;
    end.callback();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it("records failure and does not start transport when loading fails", async () => {
    const h = harness();
    h.dependencies.loadInstrument.mockRejectedValueOnce(new Error("采样加载失败"));
    await expect(h.et.play(project())).rejects.toThrow("采样加载失败");
    expect(h.transport.start).not.toHaveBeenCalled();
    expect(h.et.getError()).toContain("采样加载失败");
    expect(h.et.isPlaying()).toBe(false);
  });

  it("uses a seek made during delayed startAudio when playback begins", async () => {
    const h = harness();
    const audio = deferred();
    h.dependencies.startAudio.mockReturnValueOnce(audio.promise);
    const playing = h.et.play(project());
    h.et.seek(480);
    expect(h.transport.start).not.toHaveBeenCalled();
    expect(h.chains).toHaveLength(0);
    audio.resolve();
    await playing;
    expect(h.et.getState()).toMatchObject({ status: "playing", tick: 480 });
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledOnce();
    expect(h.dependencies.playSample.mock.calls[0][1]).toBe(64);
  });

  it("keeps seek, rate and loop made during the first instrument load as pending play intent", async () => {
    const h = harness();
    const loading = deferred();
    h.dependencies.loadInstrument.mockReturnValueOnce(loading.promise);
    const playing = h.et.play(project());
    await vi.waitFor(() => expect(h.dependencies.loadInstrument).toHaveBeenCalledOnce());
    h.et.seek(480);
    h.et.setRate(0.5);
    h.et.setLoop({ startTick: 480, endTick: 960 });
    expect(h.transport.start).not.toHaveBeenCalled();
    expect(h.et.getState().status).not.toBe("paused");
    expect(h.chains).toHaveLength(0);
    loading.resolve();
    await playing;
    expect(h.et.getState()).toMatchObject({
      status: "playing",
      tick: 480,
      rate: 0.5,
      loop: { startTick: 480, endTick: 960 },
    });
    expect(h.chains).toHaveLength(2);
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledOnce();
    expect(h.dependencies.playSample.mock.calls[0][1]).toBe(64);
  });

  it("keeps a stopped load cancelled after its deferred instrument resolves", async () => {
    const h = harness();
    const loading = deferred();
    h.dependencies.loadInstrument.mockReturnValueOnce(loading.promise);
    const playing = h.et.play(project());
    await vi.waitFor(() => expect(h.dependencies.loadInstrument).toHaveBeenCalledOnce());
    h.et.stop();
    loading.resolve();
    await playing;
    expect(h.et.getState().status).toBe("stopped");
    expect(h.transport.start).not.toHaveBeenCalled();
    expect(h.chains).toHaveLength(0);
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(h.dependencies.playDrumSample).not.toHaveBeenCalled();
  });

  it("ignores an older deferred load after a newer play owns the generation", async () => {
    const h = harness();
    const oldLoading = deferred();
    const newLoading = deferred();
    h.dependencies.loadInstrument
      .mockReturnValueOnce(oldLoading.promise)
      .mockReturnValueOnce(newLoading.promise);
    const oldProject = project({ id: "old" });
    oldProject.tracks[0].events[0] = { id: "N1", type: "note", trackId: "T1", tick: 0, durationTicks: 480, midi: 72, velocity: 100 };
    const oldPlay = h.et.play(oldProject);
    await vi.waitFor(() => expect(h.dependencies.loadInstrument).toHaveBeenCalledOnce());
    const newPlay = h.et.play(project({ id: "new" }));
    await vi.waitFor(() => expect(h.dependencies.loadInstrument).toHaveBeenCalledTimes(2));
    oldLoading.resolve();
    await oldPlay;
    expect(h.transport.start).not.toHaveBeenCalled();
    expect(h.chains).toHaveLength(0);
    newLoading.resolve();
    await newPlay;
    expect(h.et.getState().status).toBe("playing");
    expect(h.chains).toHaveLength(2);
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledOnce();
    expect(h.dependencies.playSample.mock.calls[0][1]).toBe(60);
  });

  it.each([
    {
      label: "adding a track",
      pattern: /轨道/,
      mutate: (p: MusicProject) => { p.tracks.push(track({ id: "T3" })); },
    },
    {
      label: "removing a track",
      pattern: /轨道/,
      mutate: (p: MusicProject) => { p.tracks.pop(); },
    },
    {
      label: "changing a track kind",
      pattern: /轨道/,
      mutate: (p: MusicProject) => { p.tracks[0].kind = "piano"; },
    },
    {
      label: "changing an event tick",
      pattern: /事件/,
      mutate: (p: MusicProject) => { p.tracks[0].events[0].tick = 240; },
    },
    {
      label: "changing the tempo map",
      pattern: /tempoMap/,
      mutate: (p: MusicProject) => { p.tempoMap[0].bpm = 60; },
    },
    {
      label: "changing ppq",
      pattern: /ppq/,
      mutate: (p: MusicProject) => { Object.assign(p, { ppq: 960 }); },
    },
  ])("rejects $label without changing authoritative playback, chains or schedule", async ({ mutate, pattern }) => {
    const h = harness();
    await h.et.play(project());
    const before = h.et.getState();
    const chains = [...h.chains];
    const scheduled = [...h.scheduled];
    const changed = project();
    mutate(changed);
    expect(() => h.et.applyProject(changed)).toThrow(pattern);
    expect(h.et.getState()).toEqual(before);
    expect(h.chains).toEqual(chains);
    expect(h.scheduled).toEqual(scheduled);
    expect(h.dependencies.createTrackChain).toHaveBeenCalledTimes(2);
    for (const chain of h.chains) expect(chain.dispose).not.toHaveBeenCalled();
    for (const item of h.scheduled.filter((entry) => entry.time === 0)) item.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledOnce();
    expect(h.dependencies.playSample.mock.calls[0][1]).toBe(60);
    expect(h.dependencies.playDrumSample).toHaveBeenCalledOnce();
  });

  it("rejects an in-place structural edit without replacing the authoritative project", async () => {
    const h = harness();
    const p = project();
    await h.et.play(p);
    const scheduled = [...h.scheduled];
    p.tracks[0].events[0].tick = 240;
    expect(() => h.et.applyProject(p)).toThrow(/事件/);
    expect(h.scheduled).toEqual(scheduled);
    for (const item of h.scheduled.filter((entry) => entry.time === 0)) item.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledOnce();
    expect(h.dependencies.playSample.mock.calls[0][1]).toBe(60);
  });

  it("accepts same-structure mixer, preset and name updates without rebuilding playback", async () => {
    const h = harness();
    await h.et.play(project());
    const before = h.et.getState();
    const scheduled = [...h.scheduled];
    const next = project();
    next.tracks[0].name = "更新后的吉他";
    next.tracks[0].mixer = { volume: 0.3, pan: -0.5, mute: true, solo: false };
    next.tracks[0].tonePreset = "room";
    expect(() => h.et.applyProject(next)).not.toThrow();
    expect(h.et.getState()).toEqual(before);
    expect(h.scheduled).toEqual(scheduled);
    expect(h.dependencies.createTrackChain).toHaveBeenCalledTimes(2);
    expect(h.dependencies.loadInstrument).toHaveBeenCalledTimes(2);
    expect(h.chains[0].setVolume).toHaveBeenLastCalledWith(0.3);
    expect(h.chains[0].setPan).toHaveBeenLastCalledWith(-0.5);
    expect(h.chains[0].setPreset).toHaveBeenLastCalledWith("room");
    expect(h.chains[0].setAudible).toHaveBeenLastCalledWith(false);
  });

  it("publishes the still-audible guitar at a boundary defined only by a muted drum", async () => {
    const h = harness();
    const p = project();
    const onActive = vi.fn();
    await h.et.play(p, { onActive });
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();
    p.tracks[1].mixer.mute = true;
    h.et.applyProject(p);
    for (const item of h.scheduled.filter((scheduled) => Math.abs(scheduled.time - 0.25) < 1e-9)) item.callback();
    expect(onActive).toHaveBeenLastCalledWith({ notes: [60], drums: [], byKind: { guitar: [60] }, drumOnsets: [] });
  });

  it("clears active instrumentation immediately when every track becomes muted", async () => {
    const h = harness();
    const p = project();
    const onActive = vi.fn();
    await h.et.play(p, { onActive });
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();
    expect(onActive).toHaveBeenLastCalledWith(expect.objectContaining({ notes: [60] }));
    p.tracks.forEach((entry) => { entry.mixer.mute = true; });
    h.et.applyProject(p);
    expect(onActive).toHaveBeenLastCalledWith({ notes: [], drums: [], byKind: {}, drumOnsets: [] });
  });

  it("publishes an empty active state at every original boundary after all tracks are muted", async () => {
    const h = harness();
    const p = project();
    const onActive = vi.fn();
    await h.et.play(p, { onActive });
    p.tracks.forEach((entry) => { entry.mixer.mute = true; });
    h.et.applyProject(p);
    onActive.mockClear();
    for (const at of [0.25, 0.5, 1]) {
      for (const item of h.scheduled.filter((scheduled) => Math.abs(scheduled.time - at) < 1e-9)) item.callback();
    }
    expect(onActive).toHaveBeenCalledTimes(3);
    for (const [active] of onActive.mock.calls) expect(active).toEqual({ notes: [], drums: [], byKind: {}, drumOnsets: [] });
  });

  it("keeps natural ended stable when a sample promise rejects late", async () => {
    const h = harness();
    const sample = deferred();
    const onEnd = vi.fn();
    h.dependencies.playSample.mockReturnValueOnce(sample.promise);
    await h.et.play(project(), { onEnd });
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();
    const end = h.scheduled.find((item) => Math.abs(item.time - 1.1) < 1e-9)!;
    end.callback();
    sample.reject(new Error("迟到采样失败"));
    await sample.promise.catch(() => undefined);
    expect(h.et.getState()).toMatchObject({ status: "ended", tick: 960, error: null });
    for (const chain of h.chains) expect(chain.dispose).not.toHaveBeenCalled();
    end.callback();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it("updates rate and loop after ended without reopening or rebuilding the clock", async () => {
    const h = harness();
    const onEnd = vi.fn();
    await h.et.play(project(), { onEnd });
    const end = h.scheduled.find((item) => Math.abs(item.time - 1.1) < 1e-9)!;
    end.callback();
    h.transport.seconds = 0.75;
    const starts = h.transport.start.mock.calls.length;
    const pauses = h.transport.pause.mock.calls.length;
    const scheduled = [...h.scheduled];
    h.et.setRate(0.5);
    h.et.setLoop({ startTick: 480, endTick: 960 });
    expect(h.et.getState()).toMatchObject({
      status: "ended",
      tick: 960,
      rate: 0.5,
      loop: { startTick: 480, endTick: 960 },
      error: null,
    });
    expect(h.transport.start).toHaveBeenCalledTimes(starts);
    expect(h.transport.pause).toHaveBeenCalledTimes(pauses);
    expect(h.transport.seconds).toBe(0.75);
    expect(h.scheduled).toEqual(scheduled);
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it("allows an explicit seek after ended to create a playable paused position", async () => {
    const h = harness();
    await h.et.play(project());
    h.scheduled.find((item) => Math.abs(item.time - 1.1) < 1e-9)!.callback();
    h.et.seek(480);
    expect(h.et.getState()).toMatchObject({ status: "paused", tick: 480 });
    const starts = h.transport.start.mock.calls.length;
    const pauses = h.transport.pause.mock.calls.length;
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    h.et.resume();
    expect(h.transport.start).toHaveBeenCalledTimes(starts);
    expect(h.transport.pause).toHaveBeenCalledTimes(pauses);
    for (const item of h.scheduled.filter((scheduled) => scheduled.time === 0)) item.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledOnce();
    expect(h.dependencies.playSample.mock.calls[0][1]).toBe(64);
  });

  it.each([480, 720])("normalizes play startTick %s at or beyond loop end to a non-zero loop", async (startTick) => {
    const h = harness();
    await h.et.play(project({ tracks: [track()] }), {
      startTick,
      loop: { startTick: 0, endTick: 480 },
    });
    expect(h.et.getState()).toMatchObject({ status: "playing", tick: 0, loop: { startTick: 0, endTick: 480 } });
    const atZero = h.scheduled.filter((item) => item.time === 0);
    expect(atZero).toHaveLength(1);
    atZero[0].callback();
    expect(h.dependencies.playSample).toHaveBeenCalledOnce();
    expect(h.dependencies.playSample.mock.calls[0][1]).toBe(60);
    h.scheduled.find((item) => Math.abs(item.time - 0.5) < 1e-9)!.callback();
    expect(h.et.getState()).toMatchObject({ status: "playing", tick: 0 });
    const restartedAtZero = h.scheduled.filter((item) => item.time === 0);
    expect(restartedAtZero).toHaveLength(1);
    restartedAtZero[0].callback();
    expect(h.dependencies.playSample).toHaveBeenCalledTimes(2);
    expect(h.dependencies.playSample.mock.calls[1][1]).toBe(60);
  });

  it.runIf(typeof globalThis.OfflineAudioContext === "function")("preserves an independent real Tone Transport position through pause and start fallback resume", async () => {
    const previousContext = Tone.getContext();
    const context = new Tone.OfflineContext(1, 0.1, 44100);
    try {
      Tone.setContext(context);
      const transport = context.transport;
      try {
        const h = harness();
        const et = createEnsembleTransport({ ...h.dependencies, transport });
        await et.play(project());
        transport.seconds = 0.25;
        et.pause();
        expect(transport.state).toBe("paused");
        expect(transport.seconds).toBeCloseTo(0.25, 8);
        expect("resume" in transport).toBe(false);
        et.resume();
        expect(transport.state).toBe("started");
        expect(transport.seconds).toBeCloseTo(0.25, 8);
        expect(et.transportSeconds()).toBeCloseTo(0.25, 8);
        et.stop();
      } finally {
        transport.dispose();
      }
    } finally {
      context.dispose();
      Tone.setContext(previousContext);
    }
  });

  it("R1 suppresses the old N1 callback after an eventstart listener seeks to N2", async () => {
    const h = harness();
    await h.et.play(project({ tracks: [track()] }));
    const oldCallback = h.scheduled.find((item) => item.time === 0)!;
    const snapshots: TransportSnapshot[] = [];
    let sought = false;
    h.et.subscribe((snapshot) => {
      snapshots.push(snapshot);
      if (snapshot.type === "eventstart" && snapshot.event.eventId === "N1" && !sought) {
        sought = true;
        h.et.seek(480);
      }
    });

    oldCallback.callback();

    expect(snapshots.some((snapshot) => snapshot.type === "eventstart" && snapshot.event.eventId === "N1")).toBe(true);
    expect(h.et.getState()).toMatchObject({ status: "playing", tick: 480 });
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(h.dependencies.playDrumSample).not.toHaveBeenCalled();
    for (const chain of h.chains) expect(chain.input).not.toHaveBeenCalled();

    const newCallback = h.scheduled.find((item) => item.time === 0)!;
    newCallback.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledOnce();
    expect(h.dependencies.playSample.mock.calls[0][1]).toBe(64);
    expect(h.chains[0].input).toHaveBeenCalledOnce();
  });

  it("R1 suppresses the old N1 callback after an eventstart listener stops", async () => {
    const h = harness();
    await h.et.play(project({ tracks: [track()] }));
    const oldCallback = h.scheduled.find((item) => item.time === 0)!;
    const oldChain = h.chains[0];
    const snapshots: TransportSnapshot[] = [];
    let stopped = false;
    h.et.subscribe((snapshot) => {
      snapshots.push(snapshot);
      if (snapshot.type === "eventstart" && snapshot.event.eventId === "N1" && !stopped) {
        stopped = true;
        h.et.stop();
      }
    });

    oldCallback.callback();

    expect(snapshots.some((snapshot) => snapshot.type === "eventstart" && snapshot.event.eventId === "N1")).toBe(true);
    expect(h.et.getState().status).toBe("stopped");
    expect(oldChain.dispose).toHaveBeenCalledOnce();
    expect(oldChain.input).not.toHaveBeenCalled();
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(h.dependencies.playDrumSample).not.toHaveBeenCalled();
    expect(h.scheduled).toEqual([]);
  });

  it("R1 rechecks audibility after an eventstart listener applies a same-structure mute", async () => {
    const h = harness();
    const p = project({ tracks: [track()] });
    await h.et.play(p);
    const oldCallback = h.scheduled.find((item) => item.time === 0)!;
    const snapshots: TransportSnapshot[] = [];
    let muted = false;
    h.et.subscribe((snapshot) => {
      snapshots.push(snapshot);
      if (snapshot.type === "eventstart" && snapshot.event.eventId === "N1" && !muted) {
        muted = true;
        const next = project({ tracks: [track({ mixer: { volume: 0.9, pan: 0, mute: true, solo: false } })] });
        h.et.applyProject(next);
      }
    });

    oldCallback.callback();

    expect(snapshots.some((snapshot) => snapshot.type === "eventstart" && snapshot.event.eventId === "N1")).toBe(true);
    expect(h.chains[0].setAudible).toHaveBeenLastCalledWith(false);
    expect(h.chains[0].input).not.toHaveBeenCalled();
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(h.dependencies.playDrumSample).not.toHaveBeenCalled();
  });

  it("R2 rejects a same-tick tempoMap reorder without changing playback authority", async () => {
    const h = harness();
    const p = project({
      tracks: [track()],
      tempoMap: [{ tick: 0, bpm: 60 }, { tick: 0, bpm: 120 }],
    });
    await h.et.play(p);
    const before = h.et.getState();
    const chains = [...h.chains];
    const scheduled = [...h.scheduled];
    const reordered = structuredClone(p);
    reordered.tempoMap.reverse();

    expect(() => h.et.applyProject(reordered)).toThrow(/tempoMap/);

    expect(h.et.getState()).toEqual(before);
    expect(h.chains).toEqual(chains);
    expect(h.scheduled).toEqual(scheduled);
    expect(h.dependencies.createTrackChain).toHaveBeenCalledOnce();
    expect(h.chains[0].dispose).not.toHaveBeenCalled();
    h.transport.seconds = 0.25;
    expect(h.et.getState().tick).toBe(240);
    h.scheduled.find((item) => item.time === 0)!.callback();
    expect(h.dependencies.playSample).toHaveBeenCalledOnce();
    expect(h.dependencies.playSample.mock.calls[0][1]).toBe(60);
  });

  it("R3 keeps a fresh idle transport inert after applyProject, seek and resume", () => {
    const h = harness();
    const before = h.et.getState();
    expect(() => h.et.applyProject(project())).not.toThrow();
    h.et.seek(480);
    h.et.resume();

    expect(h.et.getState()).toMatchObject({ status: "idle", tick: 480 });
    expect(h.transport.start).not.toHaveBeenCalled();
    expect(h.transport.pause).not.toHaveBeenCalled();
    expect(h.transport.resume).not.toHaveBeenCalled();
    expect(h.scheduled).toEqual([]);
    expect(h.dependencies.createTrackChain).not.toHaveBeenCalled();
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(h.dependencies.playDrumSample).not.toHaveBeenCalled();
    expect(h.et.isPlaying()).toBe(false);
    expect(before.status).toBe("idle");
  });

  it("R3 keeps a stopped transport inert after applyProject, seek and resume", async () => {
    const h = harness();
    await h.et.play(project());
    h.et.stop();
    const starts = h.transport.start.mock.calls.length;
    const pauses = h.transport.pause.mock.calls.length;
    const resumes = h.transport.resume.mock.calls.length;
    const next = project();
    next.tracks[0].mixer.volume = 0.3;
    expect(() => h.et.applyProject(next)).not.toThrow();

    h.et.seek(480);
    h.et.resume();

    expect(h.et.getState()).toMatchObject({ status: "stopped", tick: 480 });
    expect(h.transport.start).toHaveBeenCalledTimes(starts);
    expect(h.transport.pause).toHaveBeenCalledTimes(pauses);
    expect(h.transport.resume).toHaveBeenCalledTimes(resumes);
    expect(h.dependencies.createTrackChain).toHaveBeenCalledTimes(2);
    expect(h.scheduled).toEqual([]);
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(h.dependencies.playDrumSample).not.toHaveBeenCalled();
  });

  it("R3 updates stopped rate without starting the clock or making resume play", async () => {
    const h = harness();
    await h.et.play(project());
    h.et.stop();
    const starts = h.transport.start.mock.calls.length;
    const pauses = h.transport.pause.mock.calls.length;
    const resumes = h.transport.resume.mock.calls.length;
    h.et.applyProject(project());

    h.et.setRate(0.5);
    h.et.resume();

    expect(h.et.getState()).toMatchObject({ status: "stopped", rate: 0.5 });
    expect(h.transport.start).toHaveBeenCalledTimes(starts);
    expect(h.transport.pause).toHaveBeenCalledTimes(pauses);
    expect(h.transport.resume).toHaveBeenCalledTimes(resumes);
    expect(h.dependencies.createTrackChain).toHaveBeenCalledTimes(2);
    expect(h.scheduled).toEqual([]);
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(h.dependencies.playDrumSample).not.toHaveBeenCalled();
  });

  it("R3 updates stopped loop without starting the clock or making resume play", async () => {
    const h = harness();
    await h.et.play(project());
    h.et.stop();
    const starts = h.transport.start.mock.calls.length;
    const pauses = h.transport.pause.mock.calls.length;
    const resumes = h.transport.resume.mock.calls.length;
    h.et.applyProject(project());

    h.et.setLoop({ startTick: 480, endTick: 960 });
    h.et.resume();

    expect(h.et.getState()).toMatchObject({ status: "stopped", loop: { startTick: 480, endTick: 960 } });
    expect(h.transport.start).toHaveBeenCalledTimes(starts);
    expect(h.transport.pause).toHaveBeenCalledTimes(pauses);
    expect(h.transport.resume).toHaveBeenCalledTimes(resumes);
    expect(h.dependencies.createTrackChain).toHaveBeenCalledTimes(2);
    expect(h.scheduled).toEqual([]);
    expect(h.dependencies.playSample).not.toHaveBeenCalled();
    expect(h.dependencies.playDrumSample).not.toHaveBeenCalled();
  });

  it("reuses the player Transport singleton, never a second Transport", () => {
    expect(sharedTransport).toBe(Tone.Transport);
    expect(defaultEnsembleDependencies().transport).toBe(sharedTransport);
  });
});

describe("EnsembleTransport metronome and loop callback", () => {
  it("keeps metronome enabled across stop and schedules accented quarter-note clicks", async () => {
    const h = harness();
    const metronomeProject = project();
    metronomeProject.tracks[0].events.push({
      id: "R2",
      type: "rest",
      trackId: "T1",
      tick: 960,
      durationTicks: 960,
    });
    await h.et.play(metronomeProject, { metronome: true, beatsPerBar: 4 });
    h.et.setMetronome(true);
    h.et.stop();
    expect(h.et.getState().metronome).toBe(true);
    h.et.seek(0);
    await h.et.play(metronomeProject, { metronome: h.et.getState().metronome, beatsPerBar: 4 });
    advanceTransport(h, 1.5);
    expect(h.dependencies.createClick.mock.results[h.dependencies.createClick.mock.results.length - 1].value.notes).toEqual(["C6", "C5", "C5", "C5"]);
  });

  it("fires onLoop only at a valid loop boundary and preserves rate/loop/metronome", async () => {
    const onLoop = vi.fn();
    const h = harness();
    await h.et.play(project(), { rate: 0.75, loop: { startTick: 0, endTick: 960 }, metronome: true, beatsPerBar: 3, onLoop });
    h.et.setRate(0.5);
    expect(h.et.getState()).toMatchObject({ rate: 0.5, metronome: true, loop: { startTick: 0, endTick: 960 } });
    h.et.pause();
    h.et.seek(480);
    h.et.resume();
    advanceTransport(h, 1);
    expect(onLoop).toHaveBeenCalledTimes(1);
    expect(h.et.getState().tick).toBe(0);
    h.et.stop();
    expect(onLoop).toHaveBeenCalledTimes(1);
  });

  it("keeps quarter-note tick identity while toggling metronome across a tempo change", async () => {
    const h = harness();
    const p = project({
      tracks: [track({ events: [{ id: "R1", type: "rest", trackId: "T1", tick: 0, durationTicks: 2400 }] })],
      tempoMap: [{ tick: 0, bpm: 120 }, { tick: 960, bpm: 60 }],
    });
    await h.et.play(p);
    advanceTransport(h, 1.5);
    expect(h.et.getState().tick).toBe(1200);
    expect(h.dependencies.createClick.mock.results[h.dependencies.createClick.mock.results.length - 1].value.notes).toEqual([]);

    h.et.setMetronome(true);
    advanceTransport(h, 0.5);
    expect(h.dependencies.createClick.mock.results[h.dependencies.createClick.mock.results.length - 1].value.notes).toEqual(["C5"]);

    h.et.setMetronome(false);
    advanceTransport(h, 0.5);
    expect(h.dependencies.createClick.mock.results[h.dependencies.createClick.mock.results.length - 1].value.notes).toEqual([]);

    h.et.setMetronome(true);
    advanceTransport(h, 0.5);
    expect(h.dependencies.createClick.mock.results[h.dependencies.createClick.mock.results.length - 1].value.notes).toEqual(["C6"]);
  });

  it("starts clicks at the next quarter note after a non-bar seek and accents by tick", async () => {
    const h = harness();
    const p = project({ tracks: [track({ events: [{ id: "R1", type: "rest", trackId: "T1", tick: 0, durationTicks: 1920 }] })] });
    await h.et.play(p, { startTick: 240, metronome: true, beatsPerBar: 3 });
    expect(h.et.getState().tick).toBe(240);
    advanceTransport(h, 1.25);
    expect(h.dependencies.createClick.mock.results[h.dependencies.createClick.mock.results.length - 1].value.notes).toEqual(["C5", "C5", "C6"]);
  });

  it("sets metronome without a project and rejects non-boolean values", () => {
    const h = harness();
    h.et.setMetronome(true);
    expect(h.et.getState()).toMatchObject({ status: "idle", metronome: true });
    expect(h.dependencies.createClick).not.toHaveBeenCalled();
    expect(() => h.et.setMetronome("yes" as unknown as boolean)).toThrow(TypeError);
    expect(h.et.getState().metronome).toBe(true);
    expect(h.transport.start).not.toHaveBeenCalled();
  });

  it("applies a metronome toggle made during pendingPlay to the eventual schedule", async () => {
    const h = harness();
    const playing = h.et.play(project(), { metronome: false });
    h.et.setMetronome(true);
    await playing;
    advanceTransport(h, 0.5);
    expect(h.et.getState().metronome).toBe(true);
    expect(h.dependencies.createClick.mock.results[h.dependencies.createClick.mock.results.length - 1].value.notes).toEqual(["C6", "C5"]);
  });

  it("does not repeat a click at the loop endpoint", async () => {
    const h = harness();
    await h.et.play(project(), { loop: { startTick: 0, endTick: 960 }, metronome: true, beatsPerBar: 4 });
    const loopClick = h.dependencies.createClick.mock.results[0].value;
    advanceTransport(h, 0.5);
    expect(loopClick.notes).toEqual(["C6", "C5"]);
    h.scheduled.find((item) => item.time === 1)!.callback();
    expect(loopClick.notes).toEqual(["C6", "C5"]);
  });

  it("forwards each click's scheduled time so repeated clicks stay monotonic", async () => {
    const times: Array<number | undefined> = [];
    const h = harness(() => ({
      volume: { value: 0 },
      triggerAttackRelease: vi.fn((_note: string, _duration: string, time?: number) => { times.push(time); }),
      dispose: vi.fn(),
    }));
    const metronomeProject = project();
    metronomeProject.tracks[0].events.push({ id: "R2", type: "rest", trackId: "T1", tick: 960, durationTicks: 960 });
    await h.et.play(metronomeProject, { metronome: true, beatsPerBar: 4 });
    advanceTransport(h, 1.5);
    expect(times).toEqual([0, 0.5, 1, 1.5]);
    expect(times.every((time, index) => index === 0 || time! > times[index - 1]!)).toBe(true);
  });

  it("disposes the old click before a rebuilt schedule creates its replacement", async () => {
    const h = harness();
    await h.et.play(project(), { metronome: true });
    const oldClick = h.dependencies.createClick.mock.results[0].value;
    const staleClickCallback = h.scheduled.find((item) => item.time === 0)!;
    h.et.seek(480);
    expect(oldClick.dispose).toHaveBeenCalledOnce();
    expect(h.dependencies.createClick).toHaveBeenCalledTimes(2);
    const currentClick = h.dependencies.createClick.mock.results[1].value;
    staleClickCallback.callback();
    expect(oldClick.notes).toEqual([]);
    h.scheduled.find((item) => item.time === 0)!.callback();
    expect(currentClick.notes).toEqual(["C5"]);
    h.et.stop();
    expect(currentClick.dispose).toHaveBeenCalledOnce();
  });

  it("ignores a stale loop boundary after seek invalidates its generation", async () => {
    const onLoop = vi.fn();
    const h = harness();
    await h.et.play(project(), { loop: { startTick: 0, endTick: 960 }, metronome: true, onLoop });
    const staleBoundary = h.scheduled.find((item) => item.time === 1)!;
    h.et.seek(480);
    staleBoundary.callback();
    expect(onLoop).not.toHaveBeenCalled();
    expect(h.et.getState().tick).toBe(480);
  });

  it("does not restart the loop when onLoop synchronously stops transport", async () => {
    const h = harness();
    const onLoop = vi.fn(() => { h.et.stop(); });
    await h.et.play(project(), { loop: { startTick: 0, endTick: 960 }, metronome: true, onLoop });
    const boundary = h.scheduled.find((item) => item.time === 1)!;
    boundary.callback();
    expect(onLoop).toHaveBeenCalledOnce();
    expect(h.et.getState()).toMatchObject({ status: "stopped", tick: 0 });
    expect(h.scheduled).toEqual([]);
  });

  it("preserves rate, loop, metronome and beatsPerBar across stop for explicit replay", async () => {
    const h = harness();
    const p = project({ tracks: [track({ events: [{ id: "R1", type: "rest", trackId: "T1", tick: 0, durationTicks: 1920 }] })] });
    await h.et.play(p, { rate: 0.5, loop: { startTick: 0, endTick: 960 }, metronome: true, beatsPerBar: 3 });
    h.et.stop();
    expect(h.et.getState()).toMatchObject({ status: "stopped", tick: 0, rate: 0.5, loop: { startTick: 0, endTick: 960 }, metronome: true });
    await h.et.play(p, { rate: h.et.getState().rate, loop: h.et.getState().loop, metronome: h.et.getState().metronome, beatsPerBar: 3 });
    advanceTransport(h, 1);
    expect(h.dependencies.createClick.mock.results[h.dependencies.createClick.mock.results.length - 1].value.notes).toEqual(["C6", "C5"]);
  });

  it("keeps metronome off by default and uses natural end rather than onLoop", async () => {
    const onEnd = vi.fn();
    const onLoop = vi.fn();
    const h = harness();
    await h.et.play(project(), { onEnd, onLoop });
    expect(h.et.getState().metronome).toBe(false);
    advanceTransport(h, 1.5);
    expect(h.dependencies.createClick.mock.results[h.dependencies.createClick.mock.results.length - 1].value.notes).toEqual([]);
    expect(h.et.getState().status).toBe("ended");
    expect(onEnd).toHaveBeenCalledOnce();
    expect(onLoop).not.toHaveBeenCalled();
  });
});