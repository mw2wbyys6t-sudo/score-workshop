import { describe, expect, it } from "vitest";
import { BAND_MEMBERS } from "./band";
import { selectPersonaVoice, VOICE_DISCLOSURE } from "./personaVoice";

describe("persona voice casting", () => {
  const voices = [
    { name: "Microsoft Xiaoxiao", lang: "zh-CN" },
    { name: "Microsoft Yunxi", lang: "zh-CN" },
    { name: "Microsoft David", lang: "en-US" },
  ];

  it("prefers an explicit system voice hint", () => {
    expect(selectPersonaVoice(voices, ["Yunxi"])?.name).toBe("Microsoft Yunxi");
    expect(selectPersonaVoice(voices, ["David"])?.name).toBe("Microsoft David");
  });

  it("falls back to a Chinese system voice before any foreign voice", () => {
    expect(selectPersonaVoice(voices, ["missing"])?.lang).toBe("zh-CN");
    expect(selectPersonaVoice([voices[2]!], ["missing"])?.name).toBe("Microsoft David");
    expect(selectPersonaVoice([], ["missing"])).toBeUndefined();
  });

  it("maps the five personas onto the available Chinese system voices", () => {
    const browserVoices = [
      { name: "Microsoft Huihui - Chinese (Simplified, PRC)", lang: "zh-CN" },
      { name: "Microsoft Kangkang - Chinese (Simplified, PRC)", lang: "zh-CN" },
      { name: "Microsoft Yaoyao - Chinese (Simplified, PRC)", lang: "zh-CN" },
    ];
    const selected = Object.fromEntries(
      BAND_MEMBERS.map((member) => [member.name, selectPersonaVoice(browserVoices, member.persona.voice.hints)?.name.split(" ")[1]]),
    );
    expect(selected).toEqual({
      Claude: "Huihui",
      Gemini: "Yaoyao",
      DeepSeek: "Kangkang",
      Grok: "Kangkang",
      GPT: "Huihui",
    });
  });

  it("gives each persona distinct rate and pitch without claiming official voices", () => {
    const signatures = BAND_MEMBERS.map((member) => `${member.persona.voice.rate}:${member.persona.voice.pitch}`);
    expect(new Set(signatures).size).toBe(5);
    expect(VOICE_DISCLOSURE).toContain("非官方");
  });
});
