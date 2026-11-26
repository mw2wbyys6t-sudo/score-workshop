import type { BeatInfo, ElementFingering, MusicalScore } from "../types";
import { isInstrument, type Instrument } from "./instrument";

export interface SavedProjectV1 {
  schemaVersion: 1;
  score: MusicalScore;
  beat: BeatInfo | null;
  fingering: ElementFingering[][];
  instrument: Instrument;
  peaks: number[];
  duration: number;
  savedAt: string;
}

export function serializeSavedProject(input: Omit<SavedProjectV1, "schemaVersion" | "savedAt">): string {
  const envelope: SavedProjectV1 = { schemaVersion: 1, ...input, savedAt: new Date().toISOString() };
  return JSON.stringify(envelope);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidScore(value: unknown): value is MusicalScore {
  return (
    isRecord(value) &&
    isRecord(value.time_sig) &&
    typeof value.divisions === "number" &&
    value.divisions > 0 &&
    Array.isArray(value.parts)
  );
}

export function parseSavedProject(raw: string | null): SavedProjectV1 | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data) || !isValidScore(data.score) || !isInstrument(data.instrument)) return null;

  const beat = data.beat ?? null;
  if (beat !== null && !isRecord(beat)) return null;
  const fingering = Array.isArray(data.fingering) ? (data.fingering as ElementFingering[][]) : [];

  const isV1 = data.schemaVersion === 1;
  const peaks = isV1 ? data.peaks : [];
  if (isV1 && (!Array.isArray(peaks) || !peaks.every((p) => typeof p === "number" && Number.isFinite(p)))) return null;
  const duration = isV1 ? data.duration : 0;
  if (isV1 && (typeof duration !== "number" || !Number.isFinite(duration) || duration < 0)) return null;

  return {
    schemaVersion: 1,
    score: data.score,
    beat: beat as BeatInfo | null,
    fingering,
    instrument: data.instrument,
    peaks: peaks as number[],
    duration: duration as number,
    savedAt: typeof data.savedAt === "string" ? data.savedAt : "",
  };
}