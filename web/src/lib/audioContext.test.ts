import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
  const context = { currentTime: 0 };
  return { context, getContext: vi.fn(() => context) };
});

vi.mock("tone", () => ({ getContext: state.getContext }));

describe("sample audio context", () => {
  beforeEach(() => vi.resetModules());

  it("caches one Tone Context for every audio subsystem", async () => {
    const { getSampleAudioContext } = await import("./audioContext");
    expect(getSampleAudioContext()).toBe(state.context);
    expect(getSampleAudioContext()).toBe(state.context);
  });
});
