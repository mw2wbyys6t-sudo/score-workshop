import { describe, it, expect } from "vitest";
import { MOCK_SCORE } from "./mock";
import { cloneScore, shiftPitch, cycleDuration, deleteElement, divToType, createElement, insertElement, setPitch, setTimeSignature, setKeySignature, addMeasure, deleteMeasure, insertionPosition, selectionAfterElementDeletion, selectionAfterMeasureDeletion, remapEditedKeys, clampSelection, captureEditSnapshot, undoEditSnapshot, redoEditSnapshot } from "./scoreEdit";

describe("scoreEdit", () => {
  it("clone is deep", () => {
    const c = cloneScore(MOCK_SCORE);
    c.parts[0].measures[0].elements[0].pitches[0] = 99;
    expect(MOCK_SCORE.parts[0].measures[0].elements[0].pitches[0]).toBe(60);
  });
  it("shiftPitch +1 and clamps", () => {
    const up = shiftPitch(MOCK_SCORE, 0, 0, 0, 1);
    expect(up.parts[0].measures[0].elements[0].pitches[0]).toBe(61);
    const top = shiftPitch(MOCK_SCORE, 0, 2, 0, 100);
    expect(top.parts[0].measures[2].elements[0].pitches.every((p) => p <= 108)).toBe(true);
    const low = shiftPitch(MOCK_SCORE, 0, 0, 0, -100);
    expect(low.parts[0].measures[0].elements[0].pitches.every((p) => p >= 21)).toBe(true);
  });
  it("cycles duration and dots when the measure has room", () => {
    const partial = cloneScore(MOCK_SCORE);
    partial.parts[0].measures[0].elements.pop();
    const c = cycleDuration(partial, 0, 0, 0);
    expect(c.parts[0].measures[0].elements[0]).toMatchObject({ duration_divisions: 18, dots: 1, note_type: "quarter" });
  });
  it("rejects a duration change that would exceed the measure capacity", () => {
    expect(() => cycleDuration(MOCK_SCORE, 0, 0, 0)).toThrow(/小节|measure/i);
  });
  it("deleteElement removes without mutating original", () => {
    const d = deleteElement(MOCK_SCORE, 0, 0, 0);
    expect(d.parts[0].measures[0].elements.length).toBe(3);
    expect(MOCK_SCORE.parts[0].measures[0].elements.length).toBe(4);
  });
  it("divToType", () => {
    expect(divToType(12)).toEqual({ note_type: "quarter", dots: 0 });
    expect(divToType(48)).toEqual({ note_type: "whole", dots: 0 });
    expect(divToType(6)).toEqual({ note_type: "8th", dots: 0 });
  });
  it("creates normalized note and rest elements", () => {
    expect(createElement(MOCK_SCORE, { midi: 72 })).toMatchObject({ pitches: [72], is_rest: false, duration_divisions: 12, note_type: "quarter", chord: false, tuplet: null });
    expect(createElement(MOCK_SCORE, { isRest: true, durationDivisions: 24 })).toMatchObject({ pitches: [], is_rest: true, duration_divisions: 24, note_type: "half" });
  });
  it("inserts independent notes and rests into measures with remaining capacity", () => {
    const partial = cloneScore(MOCK_SCORE);
    partial.parts[0].measures[0].elements.pop();
    partial.parts[0].measures[1].elements.pop();
    const template = partial.parts[0].measures[0].elements[0];
    const withNote = insertElement(partial, 0, 0, 1, { ...template, pitches: [72], velocity: 90 });
    expect(withNote.parts[0].measures[0].elements[1]).toMatchObject({ pitches: [72], velocity: 90 });
    expect(withNote.parts[0].measures[0].elements).toHaveLength(4);
    expect(partial.parts[0].measures[0].elements).toHaveLength(3);
    withNote.parts[0].measures[0].elements[1].pitches[0] = 99;
    expect(template.pitches[0]).toBe(60);
    const withRest = insertElement(partial, 0, 1, 0, { ...template, pitches: [], is_rest: true });
    expect(withRest.parts[0].measures[1].elements[0].is_rest).toBe(true);
  });
  it("rejects insertion into a full measure without changing the source", () => {
    const template = MOCK_SCORE.parts[0].measures[0].elements[0];
    expect(() => insertElement(MOCK_SCORE, 0, 0, 1, template)).toThrow(/小节|measure/i);
    expect(MOCK_SCORE.parts[0].measures[0].elements).toHaveLength(4);
  });
  it("sets an arbitrary valid pitch and rejects out-of-range values", () => {
    expect(setPitch(MOCK_SCORE, 0, 0, 0, 21).parts[0].measures[0].elements[0].pitches).toEqual([21]);
    expect(setPitch(MOCK_SCORE, 0, 0, 0, 108).parts[0].measures[0].elements[0].pitches).toEqual([108]);
    expect(() => setPitch(MOCK_SCORE, 0, 0, 0, 20)).toThrow(/pitch/i);
    expect(() => setPitch(MOCK_SCORE, 0, 0, 0, 60.5)).toThrow(/pitch/i);
  });
  it("updates meter and key without mutating the source", () => {
    const partial = cloneScore(MOCK_SCORE);
    const quarter = MOCK_SCORE.parts[0].measures[0].elements[0];
    partial.parts.forEach((part) => part.measures.forEach((measure) => { measure.elements = [quarter, quarter, quarter]; }));
    const meter = setTimeSignature(partial, 6, 8);
    expect(meter.time_sig).toEqual({ beats: 6, beat_type: 8 });
    const key = setKeySignature(meter, -3);
    expect(key.key_fifths).toBe(-3);
    expect(MOCK_SCORE.time_sig).toEqual({ beats: 4, beat_type: 4 });
    expect(MOCK_SCORE.key_fifths).toBe(0);
    expect(() => setTimeSignature(MOCK_SCORE, 0, 4)).toThrow(/time/i);
    expect(() => setTimeSignature(MOCK_SCORE, 4, 3)).toThrow(/拍型|beat type/i);
    expect(() => setTimeSignature(MOCK_SCORE, 6, 8)).toThrow(/小节|measure/i);
    expect(() => setKeySignature(MOCK_SCORE, 8)).toThrow(/key/i);
  });
  it("adds a full rest measure and keeps measure numbers sequential", () => {
    const added = addMeasure(MOCK_SCORE, 0, 1);
    expect(added.parts[0].measures).toHaveLength(4);
    expect(added.parts[0].measures[2]).toMatchObject({ number: 3 });
    expect(added.parts[0].measures[2].elements[0]).toMatchObject({ is_rest: true, duration_divisions: 48, pitches: [] });
    expect(added.parts[0].measures.map((m) => m.number)).toEqual([1, 2, 3, 4]);
  });
  it("deletes a measure but refuses to remove the last one", () => {
    const deleted = deleteMeasure(MOCK_SCORE, 0, 1);
    expect(deleted.parts[0].measures.map((m) => m.number)).toEqual([1, 2]);
    const single = cloneScore(MOCK_SCORE);
    single.parts[0].measures = single.parts[0].measures.slice(0, 1);
    expect(() => deleteMeasure(single, 0, 0)).toThrow(/last/i);
  });
  it("inserts after the selection or at the end of the first measure", () => {
    expect(insertionPosition(MOCK_SCORE, { p: 0, m: 1, e: 2 })).toEqual({ p: 0, m: 1, e: 3 });
    expect(insertionPosition(MOCK_SCORE, null)).toEqual({ p: 0, m: 0, e: 4 });
  });
  it("keeps deletion selections in range", () => {
    expect(selectionAfterElementDeletion(MOCK_SCORE, 0, 0, 1)).toEqual({ p: 0, m: 0, e: 1 });
    expect(selectionAfterElementDeletion(MOCK_SCORE, 0, 0, 3)).toEqual({ p: 0, m: 0, e: 2 });
    const single = cloneScore(MOCK_SCORE);
    single.parts[0].measures[0].elements = single.parts[0].measures[0].elements.slice(0, 1);
    expect(selectionAfterElementDeletion(single, 0, 0, 0)).toBeNull();
    expect(selectionAfterMeasureDeletion(deleteMeasure(MOCK_SCORE, 0, 2), 0, 2)).toEqual({ p: 0, m: 1, e: 0 });
  });
  it("remaps edited element and measure indices after structural edits", () => {
    const keys = new Set(["0:0:1", "0:0:2", "0:1:0", "1:1:0"]);
    expect([...remapEditedKeys(keys, { kind: "insert-element", p: 0, m: 0, e: 1 })]).toEqual(["0:0:2", "0:0:3", "0:1:0", "1:1:0"]);
    expect([...remapEditedKeys(keys, { kind: "delete-element", p: 0, m: 0, e: 1 })]).toEqual(["0:0:1", "0:1:0", "1:1:0"]);
    expect([...remapEditedKeys(keys, { kind: "insert-measure", p: 0, m: 1 })]).toEqual(["0:0:1", "0:0:2", "0:2:0", "1:1:0"]);
    expect([...remapEditedKeys(keys, { kind: "delete-measure", p: 0, m: 0 })]).toEqual(["0:0:0", "1:1:0"]);
  });
  it("clamps stale selections after undo or redo", () => {
    expect(clampSelection(MOCK_SCORE, { p: 9, m: 9, e: 9 })).toBeNull();
    expect(clampSelection(MOCK_SCORE, { p: 0, m: 2, e: 4 })).toEqual({ p: 0, m: 2, e: 0 });
    expect(clampSelection(MOCK_SCORE, null)).toBeNull();
  });
  it("restores score, edited keys and selection together through undo and redo", () => {
    const original = captureEditSnapshot(MOCK_SCORE, new Set(["0:0:0"]), { p: 0, m: 0, e: 0 });
    const inserted = cloneScore(MOCK_SCORE);
    inserted.parts[0].measures[0].elements.splice(1, 0, inserted.parts[0].measures[0].elements[0]);
    const edited = captureEditSnapshot(inserted, new Set(["0:0:1"]), { p: 0, m: 0, e: 1 });
    const undone = undoEditSnapshot([original], [], edited)!;
    expect(undone.state).toEqual(original);
    expect(undone.future).toEqual([edited]);
    const redone = redoEditSnapshot(undone.history, undone.future, undone.state)!;
    expect(redone.state).toEqual(edited);
    expect(redone.history).toEqual([original]);
    edited.editedKeys.add("mutation");
    edited.selection!.e = 3;
    expect(undone.future[0].editedKeys).toEqual(new Set(["0:0:1"]));
    expect(undone.future[0].selection).toEqual({ p: 0, m: 0, e: 1 });
  });
});