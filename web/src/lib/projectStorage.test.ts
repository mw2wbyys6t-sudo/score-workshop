import { describe, expect, it } from "vitest";
import { parseSavedProject, serializeSavedProject, type SavedProjectV1 } from "./projectStorage";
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