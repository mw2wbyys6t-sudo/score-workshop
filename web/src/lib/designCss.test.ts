import { describe, expect, it } from "vitest";
import css from "../styles.css?raw";

function ruleBody(selector: string): string {
  const match = css.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`));
  expect(match, `expected rule ${selector}`).not.toBeNull();
  return match![1];
}

describe("styles.css accessibility guards", () => {
  it("extends focus-visible to select and textarea", () => {
    expect(css).toContain("select:focus-visible");
    expect(css).toContain("textarea:focus-visible");
  });

  it("honors prefers-reduced-motion", () => {
    expect(css).toContain("prefers-reduced-motion");
  });

  it("uses ink2 for required micro labels instead of low-contrast ink3", () => {
    expect(ruleBody(".micro")).toContain("color: var(--ink2)");
  });

  it("uses solid primary instead of gradient for small white-text buttons", () => {
    const primary = ruleBody(".btn-primary");
    expect(primary).not.toContain("var(--grad-primary)");
    expect(primary).toContain("background: var(--primary)");
    const seg = ruleBody(".seg-btn.on-grad");
    expect(seg).not.toContain("var(--grad-primary)");
    expect(seg).toContain("background: var(--primary)");
  });

  it("defines high-contrast success/accent text tokens", () => {
    expect(css).toContain("--success-text:");
    expect(css).toContain("--accent-text:");
  });

  it("gives stage audition and hi-hat controls a 44px touch target", () => {
    expect(ruleBody(".hi-hat-techniques .btn")).toContain("min-height: 44px");
    expect(ruleBody(".instrument-audition-strip .btn")).toContain("min-height: 44px");
  });

  it("defines glass card and stage backdrop tokens", () => {
    expect(css).toContain("--glass-bg:");
    expect(css).toContain("--stage-backdrop:");
    expect(css).toContain(".glass-card");
  });

  it("defines spacing and type scale vars", () => {
    for (const v of ["--space-1:", "--space-3:", "--space-4:", "--type-2:", "--type-4:", "--type-6:"]) expect(css).toContain(v);
  });

  it("docks transport as glass bar and wraps audition strips", () => {
    expect(css).toContain(".transport-dock");
    expect(ruleBody(".transport-dock")).toContain("backdrop-filter");
    expect(ruleBody(".instrument-audition-strip")).toContain("flex-wrap: wrap");
  });

  it("renders cards and panels as glass surfaces", () => {
    expect(ruleBody(".card")).toContain("var(--glass-bg)");
    expect(ruleBody(".panel")).toContain("var(--glass-bg)");
  });

  it("gives the record control a 44px touch target and a high-contrast chip", () => {
    expect(ruleBody(".btn-record")).toContain("min-height: 44px");
    expect(ruleBody(".record-chip")).toContain("color: var(--accent-text)");
    expect(css).toContain("--accent-soft:");
  });

  it("animates the recording dot under the global reduced-motion guard", () => {
    expect(ruleBody(".record-dot")).toContain("animation: rec-pulse");
    expect(css).toContain("@keyframes rec-pulse");
    expect(css).toContain("prefers-reduced-motion");
  });

  it("gives compose panel controls a 44px touch target and ink2 micro copy", () => {
    expect(ruleBody(".compose-panel .btn")).toContain("min-height: 44px");
    expect(ruleBody(".compose-panel .input")).toContain("min-height: 44px");
    expect(ruleBody(".compose-note")).toContain("color: var(--ink2)");
    expect(ruleBody(".compose-panel .micro")).toContain("color: var(--ink2)");
  });

  it("gives mixer panel controls a 44px touch target and ink2 micro copy", () => {
    expect(ruleBody(".mixer-panel .btn")).toContain("min-height: 44px");
    expect(ruleBody(".mixer-panel .input")).toContain("min-height: 44px");
    expect(ruleBody(".mixer-range")).toContain("min-height: 44px");
    expect(ruleBody(".mixer-panel .micro")).toContain("color: var(--ink2)");
    expect(ruleBody(".mixer-note")).toContain("color: var(--ink2)");
    expect(ruleBody(".mixer-track")).toContain("var(--glass-bg)");
  });

  it("gives follow and practice panel controls a 44px touch target and ink2 micro copy", () => {
    expect(ruleBody(".follow-panel .btn")).toContain("min-height: 44px");
    expect(ruleBody(".follow-panel .micro")).toContain("color: var(--ink2)");
    expect(ruleBody(".practice-panel .btn")).toContain("min-height: 44px");
    expect(ruleBody(".practice-panel .input")).toContain("min-height: 44px");
    expect(ruleBody(".practice-panel .micro")).toContain("color: var(--ink2)");
    expect(ruleBody(".practice-note")).toContain("color: var(--ink2)");
    expect(ruleBody(".practice-stats")).toContain("color: var(--ink2)");
  });
});