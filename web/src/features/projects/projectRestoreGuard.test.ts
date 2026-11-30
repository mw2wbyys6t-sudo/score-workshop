import { describe, expect, it } from "vitest";
import { createProjectRestoreGuard } from "./projectRestoreGuard";

describe("project restore guard", () => {
  it("accepts a captured request until a newer operation occurs", () => {
    const guard = createProjectRestoreGuard();
    const request = guard.capture();
    expect(guard.isCurrent(request)).toBe(true);
  });

  it("rejects an older request when a newer restore starts", () => {
    const guard = createProjectRestoreGuard();
    const older = guard.capture();
    const newer = guard.capture();
    expect(guard.isCurrent(older)).toBe(false);
    expect(guard.isCurrent(newer)).toBe(true);
  });

  it("rejects a pending restore after an intervening project mutation", () => {
    const guard = createProjectRestoreGuard();
    const request = guard.capture();
    guard.invalidate();
    expect(guard.isCurrent(request)).toBe(false);
  });

});
