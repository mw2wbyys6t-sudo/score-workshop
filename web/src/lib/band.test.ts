import { describe, expect, it } from "vitest";
import { BAND_LINEUP, BAND_MEMBERS, bandMemberActive, bandMemberMotion, bandMemberNotes, bandMemberVisible, memberForInstrument, memberLearnLabel, memberStudioHash } from "./band";
import { INSTRUMENTS, INSTRUMENT_NAMES } from "./instrument";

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
    expect(bandMemberNotes("drummer", { instrument: "drums", activeNotes: [], ensembleNotes: { drums: [36, 42] } })).toEqual([36, 42]);
  });

  it("leaves the band in breathing idle motion until a real note arrives", () => {
    const idle = bandMemberMotion("guitarist", false, 0, 1.2);
    const hit = bandMemberMotion("guitarist", true, 1, 1.2);
    expect(hit.scale).toBeGreaterThan(idle.scale);
    expect(hit.glow).toBeGreaterThan(idle.glow);
    expect(Math.abs(hit.bounce)).toBeGreaterThan(Math.abs(idle.bounce));
    expect([idle, hit].every((motion) => Object.values(motion).every(Number.isFinite))).toBe(true);
  });

  it("scales active groove with the event energy without changing idle motion", () => {
    const idleLow = bandMemberMotion("guitarist", false, 0, 1.2, 0);
    const idleHigh = bandMemberMotion("guitarist", false, 0, 1.2, 1);
    expect(idleHigh.bounce).toBeCloseTo(idleLow.bounce, 6);
    const low = bandMemberMotion("guitarist", true, 0, 1.2, 0);
    const high = bandMemberMotion("guitarist", true, 0, 1.2, 1);
    expect(high.bounce).toBeGreaterThan(low.bounce);
    expect(high.glow).toBeGreaterThan(low.glow);
    expect(high.scale).toBeGreaterThan(low.scale);
  });

  it("gives all five performers a visibly distinct active groove", () => {
    const grooves = BAND_MEMBERS.map((member) => {
      const motion = bandMemberMotion(member.role, true, 1, 1.6);
      return `${motion.bounce.toFixed(4)}:${motion.tilt.toFixed(4)}:${motion.shift.toFixed(4)}`;
    });
    expect(new Set(grooves).size).toBe(BAND_MEMBERS.length);
  });
});

describe("band identity and learning entry", () => {
  it("maps the visual lineup to the five public AI personas in order", () => {
    expect(BAND_MEMBERS.map((member) => [member.role, member.name])).toEqual([
      ["vocalist", "Claude"],
      ["guitarist", "Gemini"],
      ["keyboardist", "DeepSeek"],
      ["bassist", "Grok"],
      ["drummer", "GPT"],
    ]);
    expect(BAND_LINEUP.map((member) => member.name)).toEqual(["Gemini", "DeepSeek", "Claude", "GPT", "Grok"]);
    expect(new Set(BAND_MEMBERS.map((member) => member.persona.source.url)).size).toBe(5);
  });

  it("gives every persona a distinct stage signature and synthetic voice profile", () => {
    const motions = BAND_MEMBERS.map((member) => Object.values(member.persona.motion).join(","));
    expect(new Set(motions).size).toBe(5);
    for (const member of BAND_MEMBERS) {
      expect(member.persona.trait.trim()).not.toBe("");
      expect(member.persona.stageDirection.trim()).not.toBe("");
      expect(member.persona.voice.line.trim()).not.toBe("");
      expect(member.persona.voice.style.trim()).not.toBe("");
      expect(member.persona.voice.rate).toBeGreaterThan(0);
      expect(member.persona.voice.pitch).toBeGreaterThan(0);
      expect(member.persona.source.url).toMatch(/^https:\/\//);
    }
    expect(new Set(BAND_MEMBERS.map((member) => member.persona.voice.line)).size).toBe(5);
  });

  it("gives every member a brand persona name distinct from the role label", () => {
    const names = BAND_MEMBERS.map((member) => member.name);
    expect(names.every((name) => name.trim().length > 0)).toBe(true);
    expect(new Set(names).size).toBe(BAND_MEMBERS.length);
    for (const member of BAND_MEMBERS) expect(member.name).not.toBe(member.label);
  });

  it("names the instrument in each instrumentalist's learning call to action", () => {
    for (const member of BAND_MEMBERS) {
      const label = memberLearnLabel(member);
      expect(label).toContain(member.name);
      if (member.instrument) expect(label).toContain(INSTRUMENT_NAMES[member.instrument]);
      else expect(label.length).toBeGreaterThan(0);
    }
  });

  it("deep-links instrumentalists into learn view and the vocalist into the band overview", () => {
    expect(memberStudioHash(memberForInstrument("guitar")!)).toBe("#studio?instrument=guitar&view=learn");
    expect(memberStudioHash(memberForInstrument("drums")!)).toBe("#studio?instrument=drums&view=learn");
    expect(memberStudioHash(BAND_MEMBERS.find((member) => member.instrument === null)!)).toBe("#studio?view=workspace");
  });
});
