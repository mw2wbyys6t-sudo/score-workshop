import { describe, expect, it } from "vitest";
import css from "../styles.css?raw";

function lastRuleBody(selector: string): string {
  const matches = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((match) => match[1].replace(/\/\*[\s\S]*?\*\//g, "").replace(/@[\w-]+[^{]*\{/g, "").split(",").some((candidate) => candidate.trim() === selector));
  expect(matches.length, `expected rule ${selector}`).toBeGreaterThan(0);
  return matches[matches.length - 1]![2];
}

describe("independent-label visual contract", () => {
  it("defines the paper, ink and signal palette", () => {
    for (const token of ["--paper: #f2f0e8", "--ink: #10151a", "--red: #e33b27", "--cyan: #25e6d2", "--pink: #f24aa6"]) {
      expect(css).toContain(token);
    }
  });

  it("uses solid printed surfaces rather than glass", () => {
    for (const selector of [".glass-card", ".card", ".panel", ".transport-dock", ".mixer-track"]) {
      const body = lastRuleBody(selector);
      expect(body.replace(/backdrop-filter:\s*none;?/g, "")).not.toContain("backdrop-filter");
      expect(body).not.toContain("var(--glass-bg)");
    }
    expect(lastRuleBody(".card")).toContain("var(--surface)");
    expect(lastRuleBody(".panel")).toContain("var(--surface)");
  });

  it("uses an ink band panel and a restrained paper landing background", () => {
    expect(lastRuleBody(".site-home")).toContain("var(--paper)");
    expect(lastRuleBody(".site-band-panel")).toContain("var(--ink)");
    expect(lastRuleBody(".site-primary-cta")).toContain("var(--action)");
  });

  it("keeps signal accents out of decorative orb and particle systems", () => {
    expect(lastRuleBody(".site-orb")).toContain("display: none");
    expect(lastRuleBody(".site-ambient-particles")).toContain("display: none");
  });

  it("uses the final artwork in both landing and workbench branding", () => {
    expect(css).toContain(".site-brand-mark");
    expect(css).toContain(".header-brand-mark");
  });

  it("defines the B+ token contract only once", () => {
    for (const token of ["--paper:", "--surface:", "--ink:", "--line:", "--red:", "--action:"]) {
      expect(css.match(new RegExp(token, "g")), token).toHaveLength(1);
    }
    expect(css).toContain("--paper: #f2f0e8");
    expect(css).toContain("--ink: #10151a");
    expect(css).toContain("--red: #e33b27");
    expect(css).toContain("--action: #d93423");
  });

  it("shares one header, toolbar and docked transport language across landing and studio", () => {
    expect(css).toMatch(/\.app-header \{[^}]*grid-template-columns: auto minmax\(0, 1fr\) auto/);
    expect(css).toMatch(/\.app-header \{[^}]*border-bottom: 2px solid var\(--ink\)/);
    expect(css).toContain('.app-nav-link[aria-current="page"]');
    expect(lastRuleBody(".workspace-toolbar")).toContain("background: var(--surface)");
    expect(css).toMatch(/\.transport-bar \{[^}]*position: fixed/);
    expect(lastRuleBody(".inline-error")).toContain("background: var(--accent-soft)");
    expect(lastRuleBody(".panel-loading")).toContain("background: var(--surface)");
  });

  it("keeps workspace sections full-width and the mobile header and transport usable", () => {
    expect(lastRuleBody(".workspace-home")).toContain("flex: 1 1 100%");
    expect(css).toMatch(/\.app-header \{[^}]*grid-template-areas: "brand nav actions"/);
    expect(css).toMatch(/@media \(max-width: 640px\) \{[\s\S]*?\.app-header \{[^}]*grid-template-areas:[\s\S]*?"brand"[\s\S]*?"actions"[\s\S]*?"nav"/);
    expect(css).toMatch(/@media \(max-width: 720px\) \{[\s\S]*?\.transport-bar \{[^}]*grid-template-areas:[\s\S]*?"play stop speed"[\s\S]*?"seek seek tick"/);
  });
});

describe("styles.css accessibility guards", () => {
  it("extends focus-visible to select and textarea", () => {
    expect(css).toContain("select:focus-visible");
    expect(css).toContain("textarea:focus-visible");
  });

  it("honors prefers-reduced-motion", () => {
    expect(css).toContain("prefers-reduced-motion");
  });

  it("uses ink2 for required micro labels instead of low-contrast ink3", () => {
    expect(lastRuleBody(".micro")).toContain("color: var(--ink2)");
  });

  it("uses solid primary instead of gradient for small white-text buttons", () => {
    const primary = lastRuleBody(".btn-primary");
    expect(primary).not.toContain("var(--grad-primary)");
    expect(primary).toContain("background: var(--action)");
    const seg = lastRuleBody(".seg-btn.on-grad");
    expect(seg).not.toContain("var(--grad-primary)");
    expect(seg).toContain("background: var(--action)");
  });

  it("defines high-contrast success/accent text tokens", () => {
    expect(css).toContain("--success-text:");
    expect(css).toContain("--accent-text:");
  });

  it("gives stage audition and hi-hat controls a 44px touch target", () => {
    expect(lastRuleBody(".hi-hat-techniques .btn")).toContain("min-height: 44px");
    expect(lastRuleBody(".instrument-audition-strip .btn")).toContain("min-height: 44px");
  });

  it("defines spacing and type scale vars", () => {
    for (const v of ["--space-1:", "--space-3:", "--space-4:", "--type-2:", "--type-4:", "--type-6:"]) expect(css).toContain(v);
  });

  it("gives persona voice auditions a 44px target and a printed panel", () => {
    expect(lastRuleBody(".site-persona-voice-button")).toContain("min-height: 44px");
    expect(lastRuleBody(".site-persona-voice-all")).toContain("min-height: 44px");
    expect(css).toMatch(/\.site-persona-voice \{[\s\S]*?background: var\(--surface\)/);
    expect(css).toContain("box-shadow: 4px 4px 0 var(--cyan)");
    expect(css).toContain(".site-persona-provenance {");
    expect(css).toContain("border-left: 3px solid var(--red)");
  });

  it("docks transport as a solid bar and wraps audition strips", () => {
    expect(css).toContain(".transport-dock");
    expect(lastRuleBody(".transport-dock").replace(/backdrop-filter:\s*none;?/g, "")).not.toContain("backdrop-filter");
    expect(lastRuleBody(".instrument-audition-strip")).toContain("flex-wrap: wrap");
  });

  it("gives the record control a 44px touch target and a high-contrast chip", () => {
    expect(lastRuleBody(".btn-record")).toContain("min-height: 44px");
    expect(lastRuleBody(".record-chip")).toContain("color: var(--accent-text)");
    expect(css).toContain("--accent-soft:");
  });

  it("animates the recording dot under the global reduced-motion guard", () => {
    expect(lastRuleBody(".record-dot")).toContain("animation: rec-pulse");
    expect(css).toContain("@keyframes rec-pulse");
    expect(css).toContain("prefers-reduced-motion");
  });

  it("gives compose panel controls a 44px touch target and ink2 micro copy", () => {
    expect(lastRuleBody(".compose-panel .btn")).toContain("min-height: 44px");
    expect(lastRuleBody(".compose-panel .input")).toContain("min-height: 44px");
    expect(lastRuleBody(".compose-note")).toContain("color: var(--ink2)");
    expect(lastRuleBody(".compose-panel .micro")).toContain("color: var(--ink2)");
  });

  it("gives mixer panel controls a 44px touch target and ink2 micro copy", () => {
    expect(lastRuleBody(".mixer-panel .btn")).toContain("min-height: 44px");
    expect(lastRuleBody(".mixer-panel .input")).toContain("min-height: 44px");
    expect(lastRuleBody(".mixer-range")).toContain("min-height: 44px");
    expect(lastRuleBody(".mixer-panel .micro")).toContain("color: var(--ink2)");
    expect(lastRuleBody(".mixer-note")).toContain("color: var(--ink2)");
    expect(lastRuleBody(".mixer-track")).not.toContain("var(--glass-bg)");
  });

  it("gives follow and practice panel controls a 44px touch target and ink2 micro copy", () => {
    expect(lastRuleBody(".follow-panel .btn")).toContain("min-height: 44px");
    expect(lastRuleBody(".follow-panel .micro")).toContain("color: var(--ink2)");
    expect(lastRuleBody(".practice-panel .btn")).toContain("min-height: 44px");
    expect(lastRuleBody(".practice-panel .input")).toContain("min-height: 44px");
    expect(lastRuleBody(".practice-panel .micro")).toContain("color: var(--ink2)");
    expect(lastRuleBody(".practice-note")).toContain("color: var(--ink2)");
    expect(lastRuleBody(".practice-stats")).toContain("color: var(--ink2)");
  });
});
