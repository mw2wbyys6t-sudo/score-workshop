export const INSTRUMENTS = ["guitar", "piano", "bass", "drums"] as const;

export type Instrument = (typeof INSTRUMENTS)[number];
export type PitchedInstrument = Exclude<Instrument, "drums">;
export type TranscriptionInstrument = "guitar" | "piano";

export const INSTRUMENT_NAMES: Record<Instrument, string> = {
  guitar: "吉他",
  piano: "钢琴",
  bass: "贝斯",
  drums: "架子鼓",
};

export function isInstrument(value: unknown): value is Instrument {
  return typeof value === "string" && (INSTRUMENTS as readonly string[]).includes(value);
}

export function isPitchedInstrument(value: Instrument): value is PitchedInstrument {
  return value !== "drums";
}

export function isTranscriptionInstrument(value: Instrument): value is TranscriptionInstrument {
  return value === "guitar" || value === "piano";
}
