import { describe, expect, it } from "vitest";
import { notesFor, isRigActive, stageNotesFor } from "./ensembleLayout";

describe("ensemble routing", () => {
  it("only focused instrument receives active notes", () => {
    expect(notesFor("guitar", "guitar", [60])).toEqual([60]);
    expect(notesFor("guitar", "piano", [60])).toEqual([]);
  });

  it("isRigActive is true only for the focused instrument", () => {
    expect(isRigActive("drums", "drums")).toBe(true);
    expect(isRigActive("drums", "guitar")).toBe(false);
  });
});

describe("ensemble multi-track highlighting", () => {
  it("routes per-instrument notes to every rig when ensembleNotes is provided", () => {
    const ensembleNotes = { guitar: [60], piano: [72], bass: [40] };
    expect(stageNotesFor("guitar", "piano", [60], ensembleNotes)).toEqual([72]);
    expect(stageNotesFor("guitar", "guitar", [60], ensembleNotes)).toEqual([60]);
    expect(stageNotesFor("guitar", "bass", [60], ensembleNotes)).toEqual([40]);
    expect(stageNotesFor("guitar", "drums", [60], ensembleNotes)).toEqual([]);
  });

  it("falls back to focus-only routing without ensembleNotes", () => {
    expect(stageNotesFor("guitar", "guitar", [60])).toEqual([60]);
    expect(stageNotesFor("guitar", "piano", [60])).toEqual([]);
  });
});