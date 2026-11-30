import { afterEach, describe, expect, it, vi } from "vitest";
import { observeCleanupSettlement } from "./harnessSettlement";

afterEach(() => {
  vi.useRealTimers();
});

describe("observeCleanupSettlement", () => {
  it("bounds a cleanup promise that remains pending", async () => {
    vi.useFakeTimers();
    const observation = observeCleanupSettlement(new Promise<void>(() => {}), 1500);
    await vi.advanceTimersByTimeAsync(1500);
    await expect(observation).resolves.toEqual({ settled: false, error: "cleanup timeout" });
  });

  it("reports successful cleanup before the deadline", async () => {
    vi.useFakeTimers();
    await expect(observeCleanupSettlement(Promise.resolve(), 1500)).resolves.toEqual({ settled: true, error: "" });
  });

  it("preserves a cleanup rejection message before the deadline", async () => {
    vi.useFakeTimers();
    await expect(observeCleanupSettlement(Promise.reject(new Error("blocked")), 1500)).resolves.toEqual({ settled: true, error: "blocked" });
  });
});
