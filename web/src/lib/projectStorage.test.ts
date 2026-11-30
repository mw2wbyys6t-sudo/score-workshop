import { describe, expect, it } from "vitest";
import { LEGACY_MIGRATION_KEY, migrateLegacyProject, parseSavedProject, planLegacyMigration, serializeSavedProject, type SavedProjectV1 } from "./projectStorage";
import { validateMusicProject } from "./musicIr";
import type { MusicalScore } from "../types";

const score: MusicalScore = {
  time_sig: { beats: 4, beat_type: 4 },
  key_fifths: 0,
  divisions: 12,
  meter_source: "default",
  parts: [
    {
      id: "P1",
      name: "Guitar",
      measures: [
        {
          number: 1,
          elements: [
            { pitches: [60], duration_divisions: 12, note_type: "quarter", dots: 0, is_rest: false, tie_start: false, tie_stop: false, chord: false, tuplet: null },
          ],
        },
      ],
    },
  ],
};

const input: Omit<SavedProjectV1, "schemaVersion" | "savedAt"> = {
  score,
  beat: { beats: [0, 0.5], downbeats: [0], bpm: 120, beats_per_bar: 4 },
  fingering: [[{ notes: [{ midi: 60, string: 1, fret: 0, finger: 1 }] }]],
  instrument: "guitar",
  peaks: [0.1, 0.5, 0.2],
  duration: 2.5,
};

describe("serializeSavedProject / parseSavedProject", () => {
  it("roundtrips a valid v1 envelope", () => {
    const parsed = parseSavedProject(serializeSavedProject(input));
    expect(parsed).not.toBeNull();
    expect(parsed!.schemaVersion).toBe(1);
    expect(parsed!.score).toEqual(score);
    expect(parsed!.beat).toEqual(input.beat);
    expect(parsed!.fingering).toEqual(input.fingering);
    expect(parsed!.instrument).toBe("guitar");
    expect(parsed!.peaks).toEqual([0.1, 0.5, 0.2]);
    expect(parsed!.duration).toBe(2.5);
    expect(typeof parsed!.savedAt).toBe("string");
    expect(parsed!.savedAt.length).toBeGreaterThan(0);
  });

  it("migrates the legacy {score,beat,fingering,instrument} format with peaks/duration defaults", () => {
    const legacy = JSON.stringify({ score, beat: input.beat, fingering: input.fingering, instrument: "piano" });
    const parsed = parseSavedProject(legacy);
    expect(parsed).not.toBeNull();
    expect(parsed!.schemaVersion).toBe(1);
    expect(parsed!.score).toEqual(score);
    expect(parsed!.instrument).toBe("piano");
    expect(parsed!.peaks).toEqual([]);
    expect(parsed!.duration).toBe(0);
  });

  it("returns null for null, empty and malformed JSON", () => {
    expect(parseSavedProject(null)).toBeNull();
    expect(parseSavedProject("")).toBeNull();
    expect(parseSavedProject("{not json")).toBeNull();
  });

  it("returns null when score or parts is missing", () => {
    expect(parseSavedProject(JSON.stringify({ instrument: "guitar" }))).toBeNull();
    expect(parseSavedProject(JSON.stringify({ score: { ...score, parts: undefined }, instrument: "guitar" }))).toBeNull();
  });

  it("returns null for non-positive divisions", () => {
    expect(parseSavedProject(JSON.stringify({ score: { ...score, divisions: 0 }, instrument: "guitar" }))).toBeNull();
    expect(parseSavedProject(JSON.stringify({ score: { ...score, divisions: -3 }, instrument: "guitar" }))).toBeNull();
  });

  it("returns null for an unknown instrument", () => {
    expect(parseSavedProject(JSON.stringify({ score, instrument: "violin" }))).toBeNull();
  });

  it("returns null when peaks is not an array", () => {
    const raw = serializeSavedProject(input);
    const broken = JSON.stringify({ ...JSON.parse(raw), peaks: "loud" });
    expect(parseSavedProject(broken)).toBeNull();
  });

  it("accepts a null beat", () => {
    const parsed = parseSavedProject(serializeSavedProject({ ...input, beat: null }));
    expect(parsed).not.toBeNull();
    expect(parsed!.beat).toBeNull();
  });
});
it("migrates legacy localStorage data into a complete multi-track MusicProject", () => {
  const multiScore = {
    ...score,
    parts: [score.parts[0], { ...score.parts[0], id: "P2", name: "Piano" }],
  };
  const raw = serializeSavedProject({ ...input, score: multiScore });
  const migrated = migrateLegacyProject(raw, "2026-11-27T00:00:00.000Z");
  expect(migrated).toMatchObject({
    schemaVersion: 1,
    id: "legacy-sw-project",
    ppq: 480,
    updatedAt: "2026-11-27T00:00:00.000Z",
  });
  expect(migrated!.tracks).toHaveLength(multiScore.parts.length);
  expect(validateMusicProject(migrated!)).toEqual([]);
});

it("returns null instead of inventing a project from malformed legacy data", () => {
  expect(migrateLegacyProject("{not json")).toBeNull();
  expect(migrateLegacyProject(JSON.stringify({ score: input.score, instrument: "violin" }))).toBeNull();
});

it("rejects null, wrong-type and missing fields at every legacy nesting level", () => {
  const part = score.parts[0];
  const measure = part.measures[0];
  const element = measure.elements[0];
  const brokenScores: unknown[] = [
    null,
    { ...score, divisions: undefined },
    { ...score, divisions: "12" },
    { ...score, divisions: Number.POSITIVE_INFINITY },
    { ...score, key_fifths: undefined },
    { ...score, key_fifths: 0.5 },
    { ...score, meter_source: undefined },
    { ...score, meter_source: 4 },
    { ...score, time_sig: null },
    { ...score, time_sig: { beats: 0, beat_type: 4 } },
    { ...score, time_sig: { beats: 4, beat_type: "4" } },
    { ...score, parts: null },
    { ...score, parts: [] },
    { ...score, parts: [null] },
    { ...score, parts: ["P1"] },
    { ...score, parts: [{ ...part, id: undefined }] },
    { ...score, parts: [{ ...part, name: 4 }] },
    { ...score, parts: [{ ...part, measures: null }] },
    { ...score, parts: [{ ...part, measures: [null] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, number: "1" }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: null }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [null] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, pitches: null, is_rest: true }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, pitches: [60.5] }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, pitches: ["60"] }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, pitches: [128] }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, duration_divisions: undefined }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, duration_divisions: 0 }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, note_type: undefined }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, dots: undefined }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, dots: -1 }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, dots: 0.5 }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, is_rest: undefined }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, tie_start: 0 }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, tie_stop: undefined }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, chord: "false" }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, tuplet: [] }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, tuplet: { actual: 0, normal: 3, start: true, stop: false } }] }] }] },
    { ...score, parts: [{ ...part, measures: [{ ...measure, elements: [{ ...element, tuplet: { actual: 3, normal: 3, start: "yes", stop: false } }] }] }] },
  ];
  for (const broken of brokenScores) {
    const raw = JSON.stringify({ score: broken, instrument: "guitar" });
    expect(migrateLegacyProject(raw), JSON.stringify(broken)).toBeNull();
  }

  const brokenBeats: unknown[] = [
    { beats: null, downbeats: [0], bpm: 120, beats_per_bar: 4 },
    { beats: [0, "0.5"], downbeats: [0], bpm: 120, beats_per_bar: 4 },
    { beats: [0], downbeats: undefined, bpm: 120, beats_per_bar: 4 },
    { beats: [0], downbeats: [0], bpm: 0, beats_per_bar: 4 },
    { beats: [0], downbeats: [0], bpm: "120", beats_per_bar: 4 },
    { beats: [0], downbeats: [0], bpm: 120, beats_per_bar: undefined },
  ];
  for (const beat of brokenBeats) {
    const raw = JSON.stringify({ score, beat, instrument: "guitar" });
    expect(migrateLegacyProject(raw), JSON.stringify(beat)).toBeNull();
  }
});

it("returns null for nested malformed parts, measures and elements", () => {
  for (const broken of [
    { ...score, parts: [null] },
    { ...score, parts: [{ id: "P1", name: "Guitar" }] },
    { ...score, parts: [{ id: "P1", name: "Guitar", measures: [{ number: 1, elements: [null] }] }] },
    { ...score, parts: [{ id: "P1", name: "Guitar", measures: [{ number: 1, elements: [{ pitches: null }] }] }] },
  ]) {
    const raw = JSON.stringify({ score: broken, instrument: "guitar" });
    expect(() => migrateLegacyProject(raw)).not.toThrow();
    expect(migrateLegacyProject(raw)).toBeNull();
  }
});

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

describe("one-time legacy migration", () => {
  it("rejects an empty score without producing a consumable migration plan", async () => {
    const storage = memoryStorage();
    const raw = serializeSavedProject({ ...input, score: { ...score, parts: [] } });
    const plan = await planLegacyMigration(raw, undefined, storage, async () => null);
    expect(plan).toEqual({ status: "invalid" });
    expect(storage.getItem(LEGACY_MIGRATION_KEY)).toBeNull();
  });

  it("skips an already committed raw value without changing its bytes", async () => {
    const storage = memoryStorage();
    const raw = serializeSavedProject(input);
    storage.setItem("sw-project", raw);
    const first = await planLegacyMigration(raw, "2026-11-27T00:00:00.000Z", storage, async () => null);
    expect(first.status).toBe("ready");
    if (first.status !== "ready") throw new Error("expected ready migration");
    storage.setItem(LEGACY_MIGRATION_KEY, first.fingerprint);

    const second = await planLegacyMigration(raw, "2026-11-27T00:00:00.000Z", storage, async () => null);
    expect(second).toEqual({ status: "consumed" });
    expect(storage.getItem("sw-project")).toBe(raw);
    expect(storage.values.size).toBe(2);
  });

  it("reads the durable IndexedDB marker before considering migration", async () => {
    const storage = memoryStorage();
    const raw = serializeSavedProject(input);
    const plan = await planLegacyMigration(raw, undefined, storage, async (key) => key === LEGACY_MIGRATION_KEY ? "durable-fingerprint" : null);
    expect(plan.status).toBe("ready");
    if (plan.status !== "ready") throw new Error("expected ready migration");
    const consumed = await planLegacyMigration(raw, undefined, storage, async () => plan.fingerprint);
    expect(consumed).toEqual({ status: "consumed" });
    expect(storage.getItem(LEGACY_MIGRATION_KEY)).toBeNull();
  });

  it("allows a genuinely changed raw value to migrate", async () => {
    const storage = memoryStorage();
    const first = await planLegacyMigration(serializeSavedProject(input), undefined, storage, async () => null);
    if (first.status !== "ready") throw new Error("expected ready migration");
    storage.setItem(LEGACY_MIGRATION_KEY, first.fingerprint);

    const changed = serializeSavedProject({ ...input, duration: 3.5 });
    const second = await planLegacyMigration(changed, undefined, storage, async () => null);
    expect(second.status).toBe("ready");
  });
});
