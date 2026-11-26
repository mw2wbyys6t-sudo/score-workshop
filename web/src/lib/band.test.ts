import { describe, expect, it } from "vitest";
import { BAND_MEMBERS, bandMemberActive, bandMemberMotion, bandMemberNotes, bandMemberVisible, memberForInstrument } from "./band";
import { INSTRUMENTS } from "./instrument";

describe("band roster", () => {
  it("has five unique members and covers all four instruments plus a vocalist", () => {
    expect(BAND_MEMBERS).toHaveLength(5);
    expect(new Set(BAND_MEMBERS.map((member) => member.id)).size).toBe(5);
    const instruments = BAND_MEMBERS.map((member) => member.instrument).filter((instrument) => instrument !== null);
    expect([...instruments].sort()).toEqual([...INSTRUMENTS].sort());
    expect(BAND_MEMBERS.filter((member) => member.instrument === null)).toHaveLength(1);
  });

  it("references local transparent character artwork with distinct stage positions", () => {
    for (const member of BAND_MEMBERS) {
      expect(member.image).toMatch(/^\/characters\/[a-z-]+\.webp$/);
      expect(member.gripImage).toBe(`/characters/hands/${member.id}.webp`);
      expect(member.prop.image).toMatch(/^\/characters\/props\/[a-z-]+\.svg$/);
      expect(member.prop.width).toBeGreaterThan(0);
      expect(member.prop.height).toBeGreaterThan(0);
      expect(member.height).toBeGreaterThan(2);
    }
    const positions = BAND_MEMBERS.map((member) => member.stage.join(","));
    expect(new Set(positions).size).toBe(BAND_MEMBERS.length);
  });

  it("resolves the visual member attached to each instrument", () => {
    expect(memberForInstrument("guitar")?.role).toBe("guitarist");
    expect(memberForInstrument("piano")?.role).toBe("keyboardist");
    expect(memberForInstrument("bass")?.role).toBe("bassist");
    expect(memberForInstrument("drums")?.role).toBe("drummer");
  });

  it("lights the matching instrumentalist and the vocalist only from real events", () => {
    expect(bandMemberActive("guitarist", { instrument: "guitar", activeNotes: [60], ensembleNotes: null })).toBe(true);
    expect(bandMemberActive("bassist", { instrument: "guitar", activeNotes: [60], ensembleNotes: null })).toBe(false);
    expect(bandMemberActive("vocalist", { instrument: "guitar", activeNotes: [60], ensembleNotes: null })).toBe(false);
    expect(bandMemberActive("drummer", { instrument: "drums", activeNotes: [], ensembleNotes: { drums: [36] } })).toBe(true);
    expect(bandMemberActive("vocalist", { instrument: "drums", activeNotes: [], ensembleNotes: { drums: [36] } })).toBe(true);
    expect(bandMemberActive("vocalist", { instrument: "drums", activeNotes: [], ensembleNotes: {} })).toBe(false);
  });

  it("shows the whole band in overview and only the matching player in instrument focus", () => {
    expect(BAND_MEMBERS.every((member) => bandMemberVisible("band", member.role))).toBe(true);
    expect(bandMemberVisible("guitar", "guitarist")).toBe(true);
    expect(bandMemberVisible("guitar", "vocalist")).toBe(false);
    expect(bandMemberVisible("guitar", "drummer")).toBe(false);
    expect(bandMemberVisible("piano", "keyboardist")).toBe(true);
  });

  it("routes live note events to the matching performer", () => {
    expect(bandMemberNotes("guitarist", { instrument: "guitar", activeNotes: [64, 67] })).toEqual([64, 67]);
    expect(bandMemberNotes("bassist", { instrument: "guitar", activeNotes: [64, 67] })).toEqual([]);
    expect(bandMemberNotes("keyboardist", { instrument: "guitar", activeNotes: [64], ensembleNotes: { piano: [48, 52] } })).toEqual([48, 52]);
    expect(bandMemberNotes("vocalist", { instrument: "guitar", activeNotes: [64], ensembleNotes: { guitar: [64], drums: [36] } })).toEqual([64, 36]);
    expect(bandMemberNotes("vocalist", { instrument: "guitar", activeNotes: [64] })).toEqual([]);
  });

  it("leaves the band in breathing idle motion until a real note arrives", () => {
    const idle = bandMemberMotion("guitarist", false, 0, 1.2);
    const hit = bandMemberMotion("guitarist", true, 1, 1.2);
    expect(hit.scale).toBeGreaterThan(idle.scale);
    expect(hit.glow).toBeGreaterThan(idle.glow);
    expect(Math.abs(hit.bounce)).toBeGreaterThan(Math.abs(idle.bounce));
    expect([idle, hit].every((motion) => Object.values(motion).every(Number.isFinite))).toBe(true);
  });
});
