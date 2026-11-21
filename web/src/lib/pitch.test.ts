import { describe, expect, it } from "vitest";
import { detectPitch, freqToMidi, matchesMidi } from "./pitch";

function sine(hz: number, sr: number, n: number): Float32Array {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = 0.6 * Math.sin((2 * Math.PI * hz * i) / sr);
  return b;
}

describe("detectPitch", () => {
  it("detects 440Hz sine", () => {
    const hz = detectPitch(sine(440, 48000, 2048), 48000);
    expect(hz).not.toBeNull();
    expect(Math.abs(hz! - 440)).toBeLessThan(4);
  });
  it("detects guitar low E ~82Hz", () => {
    const hz = detectPitch(sine(82.4, 48000, 4096), 48000);
    expect(hz).not.toBeNull();
    expect(Math.abs(hz! - 82.4)).toBeLessThan(2);
  });
  it("silence returns null", () => {
    expect(detectPitch(new Float32Array(2048), 48000)).toBeNull();
  });
  it("440Hz maps to MIDI 69 and matches", () => {
    expect(Math.round(freqToMidi(440))).toBe(69);
    expect(matchesMidi(440, 69)).toBe(true);
    expect(matchesMidi(466.16, 69)).toBe(false);
  });
});