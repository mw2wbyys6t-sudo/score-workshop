import type { BeatInfo, ElementFingering, MusicalScore } from "../types";
import { isInstrument, type Instrument } from "./instrument";
import { musicalScoreToProject, validateMusicProject, type MusicProject } from "./musicIr";
import { getProjectDb } from "./projectDb";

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

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0;
}

function isFiniteNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(isFiniteNumber);
}

function isValidTuplet(value: unknown): boolean {
  return value === null || (
    isRecord(value) &&
    isPositiveNumber(value.actual) &&
    isPositiveNumber(value.normal) &&
    typeof value.start === "boolean" &&
    typeof value.stop === "boolean"
  );
}

function isValidElement(value: unknown): boolean {
  return (
    isRecord(value) &&
    Array.isArray(value.pitches) &&
    value.pitches.every((pitch) => Number.isInteger(pitch) && pitch >= 0 && pitch <= 127) &&
    isPositiveNumber(value.duration_divisions) &&
    typeof value.note_type === "string" &&
    typeof value.dots === "number" &&
    Number.isInteger(value.dots) &&
    value.dots >= 0 &&
    typeof value.is_rest === "boolean" &&
    typeof value.tie_start === "boolean" &&
    typeof value.tie_stop === "boolean" &&
    typeof value.chord === "boolean" &&
    isValidTuplet(value.tuplet)
  );
}

function isValidScore(value: unknown): value is MusicalScore {
  return (
    isRecord(value) &&
    isPositiveNumber(value.divisions) &&
    typeof value.key_fifths === "number" &&
    Number.isInteger(value.key_fifths) &&
    typeof value.meter_source === "string" &&
    isRecord(value.time_sig) &&
    isPositiveNumber(value.time_sig.beats) &&
    isPositiveNumber(value.time_sig.beat_type) &&
    Array.isArray(value.parts) &&
    value.parts.length > 0 &&
    value.parts.every((part) => (
      isRecord(part) &&
      typeof part.id === "string" &&
      typeof part.name === "string" &&
      Array.isArray(part.measures) &&
      part.measures.every((measure) => (
        isRecord(measure) &&
        isFiniteNumber(measure.number) &&
        Array.isArray(measure.elements) &&
        measure.elements.every(isValidElement)
      ))
    ))
  );
}

function isValidBeat(value: unknown): value is BeatInfo {
  return (
    isRecord(value) &&
    isFiniteNumberArray(value.beats) &&
    isFiniteNumberArray(value.downbeats) &&
    isPositiveNumber(value.bpm) &&
    isPositiveNumber(value.beats_per_bar)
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
  if (beat !== null && !isValidBeat(beat)) return null;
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

export function migrateLegacyProject(raw: string | null, now = new Date().toISOString()): MusicProject | null {
  const saved = parseSavedProject(raw);
  if (!saved) return null;
  try {
    const { project } = musicalScoreToProject(saved.score, saved.beat, saved.instrument, {
      id: "legacy-sw-project",
      title: saved.score.parts[0]?.name ?? "迁移项目",
      now,
    });
    return validateMusicProject(project).length === 0 ? project : null;
  } catch {
    return null;
  }
}

export interface LegacyMigrationStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type LegacyMigrationPlan =
  | { status: "invalid" }
  | { status: "consumed" }
  | { status: "ready"; project: MusicProject; fingerprint: string };

export const LEGACY_MIGRATION_KEY = "sw-project-migration-consumed-v1";

async function legacyFingerprint(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export type LegacyMigrationMarkerReader = (key: string) => Promise<string | null>;

export async function planLegacyMigration(
  raw: string | null,
  now = new Date().toISOString(),
  storage: LegacyMigrationStorage = localStorage,
  readMarker: LegacyMigrationMarkerReader = (key) => getProjectDb().readMigrationMarker(key),
): Promise<LegacyMigrationPlan> {
  if (!raw) return { status: "invalid" };
  const fingerprint = await legacyFingerprint(raw);
  const durableMarker = await readMarker(LEGACY_MIGRATION_KEY);
  if (durableMarker === fingerprint || storage.getItem(LEGACY_MIGRATION_KEY) === fingerprint) return { status: "consumed" };
  const project = migrateLegacyProject(raw, now);
  return project ? { status: "ready", project, fingerprint } : { status: "invalid" };
}
