import { describe, expect, it } from "vitest";
import {
  TONE_PRESETS,
  TONE_PRESET_LABELS,
  TONE_ROUTES,
  getDrumToneRoute,
  getPresetRouteSettings,
  getRouteToneSettings,
  type TonePreset,
  type ToneRoute,
} from "./tonePresets";

const DRUM_ARTICULATIONS = [
  ["kick", "center", "kick"],
  ["snare", "center-top", "snare"],
  ["tom", "22-center", "tom"],
  ["tom", "18-center", "tom"],
  ["tom", "15-center", "tom"],
  ["tom", "14-center", "tom"],
  ["hi-hat", "closed", "hi-hat"],
  ["hi-hat", "loose-closed", "hi-hat"],
  ["hi-hat", "open", "hi-hat"],
  ["ride", "bow", "ride"],
  ["crash", "bow", "crash"],
] as const;

const EXPECTED_SETTINGS: Record<ToneRoute, {
  trimDb: number; highpassHz: number; lowDb: number; midDb: number; highDb: number;
  lowFrequencyHz: number; highFrequencyHz: number; compressorThresholdDb: number;
  compressorRatio: number; attackSeconds: number; releaseSeconds: number; roomSendDb: number;
}> = {
  guitar: { trimDb: 2, highpassHz: 40, lowDb: 0, midDb: -1, highDb: 0.75, lowFrequencyHz: 250, highFrequencyHz: 2600, compressorThresholdDb: -24, compressorRatio: 1.5, attackSeconds: 0.01, releaseSeconds: 0.15, roomSendDb: -18 },
  piano: { trimDb: 0.5, highpassHz: 30, lowDb: 0.5, midDb: -0.5, highDb: 0.5, lowFrequencyHz: 180, highFrequencyHz: 3200, compressorThresholdDb: -26, compressorRatio: 1.4, attackSeconds: 0.008, releaseSeconds: 0.18, roomSendDb: -17 },
  bass: { trimDb: 2, highpassHz: 30, lowDb: 0.75, midDb: -1.25, highDb: 0.75, lowFrequencyHz: 180, highFrequencyHz: 1800, compressorThresholdDb: -24, compressorRatio: 1.6, attackSeconds: 0.008, releaseSeconds: 0.12, roomSendDb: -20 },
  kick: { trimDb: 1.5, highpassHz: 28, lowDb: 0.75, midDb: -1, highDb: 0.25, lowFrequencyHz: 150, highFrequencyHz: 2200, compressorThresholdDb: -18, compressorRatio: 1.6, attackSeconds: 0.004, releaseSeconds: 0.1, roomSendDb: -24 },
  snare: { trimDb: 1.5, highpassHz: 110, lowDb: -0.5, midDb: -0.75, highDb: 1, lowFrequencyHz: 250, highFrequencyHz: 4000, compressorThresholdDb: -20, compressorRatio: 1.5, attackSeconds: 0.003, releaseSeconds: 0.09, roomSendDb: -22 },
  tom: { trimDb: 1.5, highpassHz: 35, lowDb: 0.5, midDb: -1, highDb: 0.5, lowFrequencyHz: 160, highFrequencyHz: 2500, compressorThresholdDb: -21, compressorRatio: 1.5, attackSeconds: 0.004, releaseSeconds: 0.1, roomSendDb: -22 },
  "hi-hat": { trimDb: 3, highpassHz: 240, lowDb: -1.5, midDb: 0, highDb: 0.75, lowFrequencyHz: 1200, highFrequencyHz: 6500, compressorThresholdDb: -28, compressorRatio: 1.3, attackSeconds: 0.001, releaseSeconds: 0.06, roomSendDb: -27 },
  ride: { trimDb: 3, highpassHz: 180, lowDb: -1.5, midDb: -0.5, highDb: 0.75, lowFrequencyHz: 1400, highFrequencyHz: 6000, compressorThresholdDb: -28, compressorRatio: 1.3, attackSeconds: 0.001, releaseSeconds: 0.08, roomSendDb: -24 },
  crash: { trimDb: 3, highpassHz: 180, lowDb: -1.5, midDb: -0.5, highDb: 0.75, lowFrequencyHz: 1400, highFrequencyHz: 6000, compressorThresholdDb: -28, compressorRatio: 1.3, attackSeconds: 0.001, releaseSeconds: 0.08, roomSendDb: -24 },
};

describe("tone presets", () => {
  it("exposes stable option values and visible labels", () => {
    expect(TONE_PRESETS).toEqual(["raw", "natural", "room"]);
    expect(TONE_PRESET_LABELS).toEqual({ raw: "原声", natural: "自然", room: "房间" });
    expect(TONE_ROUTES).toEqual(["guitar", "piano", "bass", "kick", "snare", "tom", "hi-hat", "ride", "crash"]);
  });

  it.each(DRUM_ARTICULATIONS)("maps %s/%s to %s", (piece, technique, route) => {
    expect(getDrumToneRoute(piece, technique)).toBe(route);
  });

  it.each(["guitar", "piano", "bass"] as const)("keeps %s on its own melodic route", (route) => {
    expect(getPresetRouteSettings("natural", route).dryGain).toBe(1);
  });

  it("rejects unknown articulations, routes and presets", () => {
    expect(() => getDrumToneRoute("timpani", "center")).toThrow("未知鼓件");
    expect(() => getDrumToneRoute("kick", "rim")).toThrow("未知鼓件");
    expect(() => getRouteToneSettings("strings" as unknown as ToneRoute)).toThrow("未知音色路由");
    expect(() => getPresetRouteSettings("wide" as unknown as TonePreset, "guitar")).toThrow("未知音色预设");
  });

  it.each(TONE_ROUTES)("keeps the approved parameters for %s", (route) => {
    expect(getRouteToneSettings(route)).toEqual(EXPECTED_SETTINGS[route]);
  });

  it.each(TONE_ROUTES)("derives raw, natural and room targets for %s", (route) => {
    const settings = getRouteToneSettings(route);
    expect(getPresetRouteSettings("raw", route)).toEqual({ rawGain: 1, trimDb: 0, dryGain: 0, roomSendDb: null });
    expect(getPresetRouteSettings("natural", route)).toEqual({ rawGain: 0, trimDb: settings.trimDb, dryGain: 1, roomSendDb: null });
    expect(getPresetRouteSettings("room", route)).toEqual({ rawGain: 0, trimDb: settings.trimDb, dryGain: 1, roomSendDb: settings.roomSendDb });
  });

  it("returns a copy so callers cannot mutate approved settings", () => {
    const settings = getRouteToneSettings("bass");
    settings.trimDb = 99;
    expect(getRouteToneSettings("bass").trimDb).toBe(2);
  });
});
