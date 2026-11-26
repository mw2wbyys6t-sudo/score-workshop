import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AppShell from "./AppShell";

const html = renderToStaticMarkup(
  <AppShell
    header={<div>H</div>}
    stage={<div>S</div>}
    score={<div>C</div>}
    panels={<div>P</div>}
    waveform={<div>W</div>}
    transport={<div>T</div>}
    overlay={null}
  />
);

describe("AppShell", () => {
  it("renders landmark regions and all slots", () => {
    expect(html).toContain("<header");
    expect(html).toContain("<main");
    for (const s of ["H", "S", "C", "P", "W", "T"]) expect(html).toContain(`>${s}</div>`);
  });

  it("uses responsive two-column grid class", () => {
    expect(html).toContain("shell-grid");
  });
});