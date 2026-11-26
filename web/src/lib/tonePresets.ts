export const TONE_PRESETS = ["raw", "natural", "room"] as const;
export type TonePreset = (typeof TONE_PRESETS)[number];

export const TONE_ROUTES = [
  "guitar", "piano", "bass", "kick", "snare", "tom", "hi-hat", "ride", "crash",
] as const;
export type ToneRoute = (typeof TONE_ROUTES)[number];

export const TONE_PRESET_LABELS: Record<TonePreset, string> = {
  raw: "原声",
  natural: "自然",
  room: "房间",
};

export interface RouteToneSettings {
  trimDb: number;
  highpassHz: number;
  lowDb: number;
  midDb: number;
  highDb: number;
  lowFrequencyHz: number;
  highFrequencyHz: number;
  compressorThresholdDb: number;
  compressorRatio: number;
  attackSeconds: number;
  releaseSeconds: number;
  roomSendDb: number;
}

export interface PresetRouteSettings {
  rawGain: number;
  trimDb: number;
  dryGain: number;
  roomSendDb: number | null;
}

const ROUTE_TONE_SETTINGS: Record<ToneRoute, RouteToneSettings> = {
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

const DRUM_ROUTES: Record<string, ToneRoute> = {
  "kick/center": "kick",
  "snare/center-top": "snare",
  "tom/22-center": "tom",
  "tom/18-center": "tom",
  "tom/15-center": "tom",
  "tom/14-center": "tom",
  "hi-hat/closed": "hi-hat",
  "hi-hat/loose-closed": "hi-hat",
  "hi-hat/open": "hi-hat",
  "ride/bow": "ride",
  "crash/bow": "crash",
};

export function assertTonePreset(value: unknown): asserts value is TonePreset {
  if (!TONE_PRESETS.includes(value as TonePreset)) throw new Error(`未知音色预设：${String(value)}`);
}

export function assertToneRoute(value: unknown): asserts value is ToneRoute {
  if (!TONE_ROUTES.includes(value as ToneRoute)) throw new Error(`未知音色路由：${String(value)}`);
}

export function getDrumToneRoute(piece: string, technique: string): ToneRoute {
  const route = DRUM_ROUTES[`${piece}/${technique}`];
  if (!route) throw new Error(`未知鼓件：${piece}/${technique}`);
  return route;
}

export function getRouteToneSettings(route: ToneRoute): RouteToneSettings {
  assertToneRoute(route);
  return { ...ROUTE_TONE_SETTINGS[route] };
}

export function getPresetRouteSettings(preset: TonePreset, route: ToneRoute): PresetRouteSettings {
  assertTonePreset(preset);
  const settings = getRouteToneSettings(route);
  if (preset === "raw") return { rawGain: 1, trimDb: 0, dryGain: 0, roomSendDb: null };
  if (preset === "natural") return { rawGain: 0, trimDb: settings.trimDb, dryGain: 1, roomSendDb: null };
  return { rawGain: 0, trimDb: settings.trimDb, dryGain: 1, roomSendDb: settings.roomSendDb };
}
