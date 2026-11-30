import { describe, expect, it, vi } from "vitest";
import type { MusicProject } from "../../lib/musicIr";
import { appendDrumOnsets, clampPlaybackTick, consumeNextDrumOnset, isFreshPlaybackStart, projectDurationTick, scheduleLoopRate } from "./usePlaybackController";

const projectWithLateRest: MusicProject = {
  schemaVersion: 1,
  id: "late-rest",
  title: "含尾部休止",
  ppq: 480,
  tempoMap: [{ tick: 0, bpm: 120 }],
  markers: [],
  updatedAt: "2026-11-27T00:00:00.000Z",
  tracks: [{
    id: "track-1",
    name: "旋律",
    kind: "guitar",
    tonePreset: "natural",
    mixer: { volume: 0.9, pan: 0, mute: false, solo: false },
    events: [
      { id: "note-1", type: "note", trackId: "track-1", tick: 0, durationTicks: 960, midi: 60, velocity: 100 },
      { id: "rest-1", type: "rest", trackId: "track-1", tick: 1440, durationTicks: 480 },
    ],
  }],
};

const projectWithoutEvents: MusicProject = {
  ...projectWithLateRest,
  id: "empty",
  tracks: [{ ...projectWithLateRest.tracks[0], events: [] }],
};

describe("playback duration and seeking", () => {
  it("derives the longest event including trailing rests and handles empty projects", () => {
    expect(projectDurationTick(projectWithLateRest)).toBe(1920);
    expect(projectDurationTick(projectWithoutEvents)).toBe(0);
  });

  it("clamps seek to the real duration and never invents ticks", () => {
    expect(clampPlaybackTick(-1, 1920)).toBe(0);
    expect(clampPlaybackTick(2400, 1920)).toBe(1920);
    expect(clampPlaybackTick(480, 0)).toBe(0);
  });
});

describe("drum onset queue", () => {
  it("preserves order and repeated event IDs across batched snapshots", () => {
    const first = appendDrumOnsets([], ["kick-1"]);
    const queued = appendDrumOnsets(first, ["kick-1", "snare-1"]);
    expect(first).toEqual(["kick-1"]);
    expect(queued).toEqual(["kick-1", "kick-1", "snare-1"]);
  });

  it("consumes exactly one onset per animation frame without mutating the queue", () => {
    const queued = ["kick-1", "kick-1", "snare-1"] as const;
    expect(consumeNextDrumOnset(queued)).toEqual(["kick-1", "snare-1"]);
    expect(queued).toEqual(["kick-1", "kick-1", "snare-1"]);
    expect(consumeNextDrumOnset([])).toEqual([]);
  });
});

describe("loop attempt lifecycle", () => {
  it("captures a fresh attempt for every playback entry but not pause or resume", () => {
    expect(isFreshPlaybackStart("idle", "playing")).toBe(true);
    expect(isFreshPlaybackStart("stopped", "playing")).toBe(true);
    expect(isFreshPlaybackStart("ended", "playing")).toBe(true);
    expect(isFreshPlaybackStart("playing", "playing")).toBe(false);
    expect(isFreshPlaybackStart("paused", "playing")).toBe(false);
    expect(isFreshPlaybackStart("playing", "paused")).toBe(false);
  });
});

describe("loop rate scheduling", () => {
  it("defers rate changes until after the transport loop callback returns", async () => {
    const setRate = vi.fn();
    const current = {
      state: { status: "playing" as const, tick: 0, rate: 0.5, loop: { startTick: 0, endTick: 960 }, metronome: false, error: null },
      setRate,
    };
    scheduleLoopRate(() => current, 0.75);
    expect(setRate).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(setRate).toHaveBeenCalledWith(0.75);
  });

  it("does not restart a stopped or non-looping transport", async () => {
    const setRate = vi.fn();
    scheduleLoopRate(() => ({
      state: { status: "stopped" as const, tick: 0, rate: 0.5, loop: { startTick: 0, endTick: 960 }, metronome: false, error: null },
      setRate,
    }), 0.75);
    scheduleLoopRate(() => ({
      state: { status: "playing" as const, tick: 0, rate: 0.5, loop: null, metronome: false, error: null },
      setRate,
    }), 0.75);
    await Promise.resolve();
    expect(setRate).not.toHaveBeenCalled();
  });
});
