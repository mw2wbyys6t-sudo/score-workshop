import { describe, expect, it } from "vitest";
import { planConcertVideoSync } from "./concertVideoSync";

describe("planConcertVideoSync", () => {
  it.each(["idle", "paused", "stopped", "ended"] as const)("pauses the video for %s transport", (playbackStatus) => {
    expect(planConcertVideoSync({ playbackStatus, currentTime: 1, duration: 8 }).action).toBe("pause");
  });

  it("plays only while the transport is playing", () => {
    expect(planConcertVideoSync({ playbackStatus: "playing", currentTime: 1, duration: 8 }).action).toBe("play");
  });

  it("copies a valid transport rate and safely defaults an invalid rate", () => {
    expect(planConcertVideoSync({ playbackStatus: "playing", rate: 1.25 }).playbackRate).toBe(1.25);
    expect(planConcertVideoSync({ playbackStatus: "playing", rate: 0 }).playbackRate).toBe(1);
  });

  it("enables native looping only for a valid transport loop", () => {
    expect(planConcertVideoSync({ loopSeconds: { start: 2, end: 4 } }).loop).toBe(true);
    expect(planConcertVideoSync({ loopSeconds: null }).loop).toBe(false);
    expect(planConcertVideoSync({ loopSeconds: { start: 4, end: 4 } }).loop).toBe(false);
  });

  it("seeks to the transport position when a seek revision requires it", () => {
    expect(planConcertVideoSync({
      playbackStatus: "playing",
      positionSeconds: 3.25,
      currentTime: 3.2,
      duration: 8,
      forceSeek: true,
    }).currentTime).toBe(3.25);
  });

  it("does not repeatedly seek for ordinary playback drift", () => {
    expect(planConcertVideoSync({
      playbackStatus: "playing",
      positionSeconds: 3.25,
      currentTime: 3.2,
      duration: 8,
    }).currentTime).toBeNull();
  });

  it("corrects drift that exceeds the playback tolerance", () => {
    expect(planConcertVideoSync({
      playbackStatus: "playing",
      positionSeconds: 3.5,
      currentTime: 3,
      duration: 8,
    }).currentTime).toBe(3.5);
  });

  it("maps a wrapped transport loop back to its start", () => {
    expect(planConcertVideoSync({
      playbackStatus: "playing",
      positionSeconds: 4.5,
      loopSeconds: { start: 2, end: 4 },
      currentTime: 4.4,
      duration: 8,
      forceSeek: true,
    }).currentTime).toBe(2.5);
  });

  it("keeps a looped video on its asset cycle when the score is longer than the asset", () => {
    expect(planConcertVideoSync({
      playbackStatus: "playing",
      positionSeconds: 10.25,
      loopSeconds: { start: 0, end: 20 },
      currentTime: 2.2,
      duration: 8,
      forceSeek: true,
    }).currentTime).toBe(2.25);
  });

  it("clamps a non-looped video to the asset end", () => {
    expect(planConcertVideoSync({
      playbackStatus: "playing",
      positionSeconds: 10,
      loopSeconds: null,
      currentTime: 2,
      duration: 8,
      forceSeek: true,
    }).currentTime).toBe(8);
  });

  it("waits for media metadata before assigning currentTime", () => {
    expect(planConcertVideoSync({
      playbackStatus: "paused",
      positionSeconds: 3,
      currentTime: 0,
      duration: Number.NaN,
      forceSeek: true,
    }).currentTime).toBeNull();
  });

  it("normalizes invalid transport positions to the start", () => {
    expect(planConcertVideoSync({
      playbackStatus: "stopped",
      positionSeconds: Number.NaN,
      currentTime: 4,
      duration: 8,
      forceSeek: true,
    }).currentTime).toBe(0);
  });
});
