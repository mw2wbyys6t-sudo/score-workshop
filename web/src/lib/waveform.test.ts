import { describe, it, expect } from "vitest";
import { computePeaks } from "./waveform";

describe("computePeaks", () => {
  it("buckets max abs", () => {
    const s = new Float32Array([0.1, -0.5, 0.2, 0.9, -0.1, 0.3]);
    const p = computePeaks(s, 2);
    expect(p[0]).toBeCloseTo(0.5, 5);
    expect(p[1]).toBeCloseTo(0.9, 5);
  });
  it("single bucket", () => {
    const s = new Float32Array([0.2, -0.8, 0.4]);
    expect(computePeaks(s, 1)[0]).toBeCloseTo(0.8, 5);
  });
  it("empty", () => {
    expect(computePeaks(new Float32Array(0), 4)).toEqual([]);
    expect(computePeaks(new Float32Array([1]), 0)).toEqual([]);
  });
  it("bucket count preserved", () => {
    const s = new Float32Array([0.5, -0.5]);
    const p = computePeaks(s, 4);
    expect(p.length).toBe(4);
    // 至少一个桶捕获到峰值
    expect(Math.max(...p)).toBeCloseTo(0.5, 5);
  });
});