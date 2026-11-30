import { describe, expect, it } from "vitest";
import { animationDelta, applyStageAnimationEvents, createStageAnimationState, shouldPaintAnimationFrame, StageAnimationQueue, type StageAnimationEvent } from "./stageAnimation";

const note: StageAnimationEvent = { eventId: "note-1", kind: "guitar", type: "note", velocity: 100, midi: 60 };
const kick: StageAnimationEvent = { eventId: "kick-1", kind: "drums", type: "drum", velocity: 110, piece: "kick", technique: "center" };

describe("stage animation event queue", () => {
  it("preserves event identity, order and duplicate IDs until one frame drains them", () => {
    const queue = new StageAnimationQueue();
    queue.push(note, kick, kick);
    expect(queue.drain()).toEqual([note, kick, kick]);
    expect(queue.drain()).toEqual([]);
  });

  it("clears stale attacks on a transport boundary", () => {
    const queue = new StageAnimationQueue();
    queue.push(note);
    queue.clear();
    expect(queue.drain()).toEqual([]);
  });

  it("drops events while no stage consumer is available", () => {
    const queue = new StageAnimationQueue(false);
    queue.push(note);
    expect(queue.drain()).toEqual([]);
    queue.setActive(true);
    queue.push(note, kick);
    expect(queue.drain()).toEqual([note, kick]);
    queue.push(kick);
    queue.setActive(false);
    queue.push(note);
    expect(queue.drain()).toEqual([]);
  });
});

describe("stage animation attacks", () => {
  it("maps every real note start to its performer and preserves repeated event IDs", () => {
    const state = createStageAnimationState();
    applyStageAnimationEvents(state, [note, { ...note, eventId: "note-1", midi: 64 }]);
    expect(state.pulses.guitarist).toBe(1);
    expect(state.pulses.keyboardist).toBe(0);
    expect(state.drumStrikes).toEqual({ left: 0, right: 0 });
  });

  it("moves only the hand that plays each drum piece and leaves kick sticks still", () => {
    const state = createStageAnimationState();
    applyStageAnimationEvents(state, [
      { ...kick, piece: "kick" },
      { ...kick, piece: "snare" },
      { ...kick, piece: "ride" },
    ]);
    expect(state.drumStrikes).toEqual({ left: 1, right: 1 });
    expect(state.cymbals).toEqual({ left: 0, right: 1 });
    expect(state.pulses.drummer).toBe(1);

    const kickOnly = createStageAnimationState();
    applyStageAnimationEvents(kickOnly, [{ ...kick, piece: "kick" }]);
    expect(kickOnly.drumStrikes).toEqual({ left: 0, right: 0 });
    expect(kickOnly.cymbals).toEqual({ left: 0, right: 0 });
    expect(kickOnly.pulses.drummer).toBe(1);
  });
});

describe("stage animation clock", () => {
  it("paints one neutral frame after a seek reset while paused", () => {
    expect(shouldPaintAnimationFrame("paused", false)).toBe(false);
    expect(shouldPaintAnimationFrame("paused", true)).toBe(true);
    expect(shouldPaintAnimationFrame("ended", true)).toBe(true);
    expect(shouldPaintAnimationFrame("playing", false)).toBe(true);
  });

  it("freezes paused and ended playback", () => {
    expect(animationDelta("paused", 1 / 30, 1)).toBe(0);
    expect(animationDelta("ended", 1 / 30, 1)).toBe(0);
  });

  it("scales performance time by rate but keeps live auditions real-time", () => {
    expect(animationDelta("playing", 1 / 30, 0.5)).toBeCloseTo(1 / 60);
    expect(animationDelta("playing", 1 / 30, 2)).toBeCloseTo(1 / 15);
    expect(animationDelta("stopped", 1 / 30, 0.5)).toBeCloseTo(1 / 30);
  });

  it("rejects invalid clock input", () => {
    expect(animationDelta("playing", Number.NaN, 1)).toBe(0);
    expect(animationDelta("playing", -1, 1)).toBe(0);
    expect(animationDelta("playing", 1, Number.NaN)).toBe(0);
  });
});
