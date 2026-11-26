import { describe, expect, it } from "vitest";
import { STAGE_SLOTS, LOCAL_CENTERS, groupOffset, focusPose, routePick, routeDrum } from "./ensembleLayout";
import { INSTRUMENTS } from "./instrument";

describe("ensembleLayout", () => {
  it("gives four distinct stage slots", () => {
    const keys = INSTRUMENTS.map((i) => STAGE_SLOTS[i].position.join(","));
    expect(new Set(keys).size).toBe(4);
  });

  it("groupOffset compensates local center so rig centers at slot", () => {
    for (const i of INSTRUMENTS) {
      const o = groupOffset(i);
      const s = STAGE_SLOTS[i].position;
      const c = LOCAL_CENTERS[i];
      expect(o).toEqual([s[0] - c[0], s[1] - c[1], s[2] - c[2]]);
    }
  });

  it("focusPose targets the slot center", () => {
    for (const i of INSTRUMENTS) expect(focusPose(i).target).toEqual(STAGE_SLOTS[i].position);
  });

  it("routes pick to pitched and drum to drums only", () => {
    expect(routePick("drums")).toBe(false);
    expect(routePick("guitar")).toBe(true);
    expect(routeDrum("drums")).toBe(true);
    expect(routeDrum("piano")).toBe(false);
  });

  it("provides a wider band camera without enabling instrument input", () => {
    const band = focusPose("band");
    const guitar = focusPose("guitar");
    expect(band.position[2]).toBeGreaterThan(guitar.position[2]);
    expect(band.target[1]).toBeGreaterThan(0);
    expect(routePick("band")).toBe(false);
    expect(routeDrum("band")).toBe(false);
  });
});