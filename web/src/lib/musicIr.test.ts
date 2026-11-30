import { describe, expect, it } from "vitest";
import {
  MUSIC_IR_PPQ,
  defaultMixer,
  musicalScoreToProject,
  projectToMusicalScore,
  validateMusicProject,
  type MusicProject,
} from "./musicIr";
import type { BeatInfo, MusicalScore, ScoreElement } from "../types";

function el(over: Partial<ScoreElement> = {}): ScoreElement {
  return {
    pitches: [60],
    duration_divisions: 12,
    note_type: "quarter",
    dots: 0,
    is_rest: false,
    tie_start: false,
    tie_stop: false,
    chord: false,
    tuplet: null,
    ...over,
  };
}

function score(over: Partial<MusicalScore> = {}): MusicalScore {
  return {
    time_sig: { beats: 4, beat_type: 4 },
    key_fifths: 0,
    divisions: 12,
    meter_source: "user",
    parts: [
      {
        id: "P1",
        name: "Guitar",
        measures: [
          { number: 1, elements: [el(), el({ pitches: [64], duration_divisions: 6, note_type: "eighth" }), el({ pitches: [67], duration_divisions: 6, note_type: "eighth" }), el({ pitches: [], is_rest: true, duration_divisions: 24, note_type: "half" })] },
          { number: 2, elements: [el({ pitches: [60, 64, 67], velocity: 72 }), el({ duration_divisions: 24, note_type: "half" }), el({ duration_divisions: 6, note_type: "eighth", tie_start: true }), el({ duration_divisions: 6, note_type: "eighth", tie_stop: true })] },
        ],
      },
    ],
    ...over,
  };
}

const beat: BeatInfo = { beats: [0, 0.5, 1, 1.5], downbeats: [0, 1], bpm: 120, beats_per_bar: 4 };
const NOW = "2026-11-27T00:00:00.000Z";

describe("musicalScoreToProject", () => {
  it("produces a versioned PPQ-480 project with one track per part", () => {
    const { project } = musicalScoreToProject(score(), beat, "guitar", { id: "proj-1", title: "测试", now: NOW });
    expect(project.schemaVersion).toBe(1);
    expect(project.ppq).toBe(480);
    expect(MUSIC_IR_PPQ).toBe(480);
    expect(project.id).toBe("proj-1");
    expect(project.title).toBe("测试");
    expect(project.updatedAt).toBe(NOW);
    expect(project.tracks).toHaveLength(1);
    expect(project.tracks[0].id).toBe("P1");
    expect(project.tracks[0].kind).toBe("guitar");
    expect(project.tracks[0].name).toBe("Guitar");
    expect(project.tracks[0].mixer).toEqual(defaultMixer());
    expect(project.tracks[0].tonePreset).toBe("natural");
    expect(project.tempoMap).toEqual([{ tick: 0, bpm: 120 }]);
  });

  it("converts divisions to authoritative ticks (12 divisions -> 480 PPQ)", () => {
    const { project } = musicalScoreToProject(score(), null, "guitar", { now: NOW });
    const events = project.tracks[0].events;
    expect(events[0]).toMatchObject({ type: "note", tick: 0, durationTicks: 480, midi: 60, velocity: 100 });
    expect(events[1]).toMatchObject({ tick: 480, durationTicks: 240, midi: 64 });
    expect(events[2]).toMatchObject({ tick: 720, durationTicks: 240, midi: 67 });
    expect(events[3]).toMatchObject({ type: "rest", tick: 960, durationTicks: 960 });
    // measure 2 starts at tick 1920
    expect(events[4]).toMatchObject({ tick: 1920, durationTicks: 480 });
  });

  it("expands chords into independent note events sharing one tick", () => {
    const { project } = musicalScoreToProject(score(), null, "piano", { now: NOW });
    const chord = project.tracks[0].events.filter((e) => e.tick === 1920);
    expect(chord).toHaveLength(3);
    expect(chord.map((e) => (e.type === "note" ? e.midi : -1))).toEqual([60, 64, 67]);
    expect(chord.every((e) => e.type === "note" && e.velocity === 72 && e.durationTicks === 480)).toBe(true);
    expect(new Set(chord.map((e) => e.id)).size).toBe(3);
  });

  it("gives every event a stable deterministic id and matching trackId", () => {
    const a = musicalScoreToProject(score(), beat, "guitar", { id: "p", now: NOW });
    const b = musicalScoreToProject(score(), beat, "guitar", { id: "p", now: NOW });
    expect(a.project).toEqual(b.project);
    for (const event of a.project.tracks[0].events) {
      expect(event.id.length).toBeGreaterThan(0);
      expect(event.trackId).toBe("P1");
    }
    expect(new Set(a.project.tracks[0].events.map((e) => e.id)).size).toBe(a.project.tracks[0].events.length);
  });

  it("encodes ties as articulation and defaults tempo to 120 without beat", () => {
    const { project } = musicalScoreToProject(score(), null, "guitar", { now: NOW });
    expect(project.tempoMap).toEqual([{ tick: 0, bpm: 120 }]);
    const tied = project.tracks[0].events.filter((e) => e.type === "note" && e.articulation);
    expect(tied.map((e) => e.type === "note" && e.articulation)).toEqual(["tie-start", "tie-stop"]);
  });

  it("preserves score metadata and beat grids in the project instead of reporting loss", () => {
    const original = score({ time_sig: { beats: 3, beat_type: 4 }, key_fifths: -2, meter_source: "user" });
    const { project, loss } = musicalScoreToProject(original, beat, "guitar", { now: NOW });
    expect(project.timeSig).toEqual(original.time_sig);
    expect(project.keyFifths).toBe(-2);
    expect(project.meterSource).toBe("user");
    expect(project.viewDivisions).toBe(original.divisions);
    expect(project.beatGrid).toEqual({ beats: beat.beats, downbeats: beat.downbeats });
    expect(loss.map((entry) => entry.field)).not.toEqual(expect.arrayContaining(["time_sig", "key_fifths", "meter_source", "beat.beats", "beat.downbeats"]));
  });

  it("falls back to a finite default tempo when beat bpm is not finite", () => {
    const { project } = musicalScoreToProject(score(), { ...beat, bpm: Number.POSITIVE_INFINITY }, "guitar", { now: NOW });
    expect(project.tempoMap).toEqual([{ tick: 0, bpm: 120 }]);
    expect(validateMusicProject(project)).toEqual([]);
  });

  it("reports tuplet and non-integer tick rounding as loss instead of silently dropping", () => {
    const s = score({ divisions: 7 });
    s.parts[0].measures[0].elements[0] = el({ tuplet: { actual: 3, normal: 2, start: true, stop: false } });
    const { loss } = musicalScoreToProject(s, null, "guitar", { now: NOW });
    const fields = loss.map((l) => l.field);
    expect(fields).toContain("tuplet");
    expect(fields.some((f) => f === "tick" || f === "durationTicks")).toBe(true);
  });

  it("maps drum-kind pitched elements to rests with explicit pitch loss", () => {
    const { project, loss } = musicalScoreToProject(score(), null, "drums", { now: NOW });
    const notes = project.tracks[0].events.filter((e) => e.type === "note");
    expect(notes).toHaveLength(0);
    expect(loss.some((l) => l.field === "drum-pitch")).toBe(true);
  });

  it("keeps multiple parts as separate tracks", () => {
    const s = score();
    s.parts.push({ id: "P2", name: "伴奏", measures: [{ number: 1, elements: [el({ pitches: [48] })] }] });
    const { project } = musicalScoreToProject(s, null, "piano", { now: NOW });
    expect(project.tracks.map((t) => t.id)).toEqual(["P1", "P2"]);
    expect(project.tracks[1].events[0]).toMatchObject({ type: "note", midi: 48, trackId: "P2" });
  });
});

describe("projectToMusicalScore", () => {
  it("roundtrips a standard score exactly when view options are supplied", () => {
    const original = score();
    const { project } = musicalScoreToProject(original, beat, "guitar", { now: NOW });
    const { score: back, loss } = projectToMusicalScore(project, "P1", {
      timeSig: original.time_sig,
      keyFifths: original.key_fifths,
      divisions: original.divisions,
      meterSource: original.meter_source,
    });
    expect(back.time_sig).toEqual(original.time_sig);
    expect(back.key_fifths).toBe(original.key_fifths);
    expect(back.divisions).toBe(original.divisions);
    expect(back.meter_source).toBe(original.meter_source);
    expect(back.parts).toHaveLength(1);
    expect(back.parts[0].id).toBe("P1");
    expect(back.parts[0].name).toBe("Guitar");
    expect(back.parts[0].measures).toEqual(original.parts[0].measures);
    expect(loss).toEqual([]);
  });

  it("regroups same-tick note events into one chord element preserving pitch order", () => {
    const original = score();
    const { project } = musicalScoreToProject(original, null, "piano", { now: NOW });
    const { score: back } = projectToMusicalScore(project, "P1", { divisions: 12 });
    const chord = back.parts[0].measures[1].elements[0] as ScoreElement;
    expect(chord.pitches).toEqual([60, 64, 67]);
    expect(chord.velocity).toBe(72);
    expect(chord.is_rest).toBe(false);
  });

  it("uses persisted view metadata when conversion options are omitted", () => {
    const original = score({ time_sig: { beats: 6, beat_type: 8 }, key_fifths: 3, divisions: 24, meter_source: "detected" });
    const { project } = musicalScoreToProject(original, beat, "guitar", { now: NOW });
    const { score: back } = projectToMusicalScore(project, "P1");
    expect(back.time_sig).toEqual(original.time_sig);
    expect(back.key_fifths).toBe(3);
    expect(back.divisions).toBe(24);
    expect(back.meter_source).toBe("detected");
    expect(back.parts[0].id).toBe("P1");
  });

  it("throws for an unknown track id", () => {
    const { project } = musicalScoreToProject(score(), null, "guitar", { now: NOW });
    expect(() => projectToMusicalScore(project, "nope")).toThrow(/nope/);
  });

  it("reports drum events as loss and renders them as rests", () => {
    const { project } = musicalScoreToProject(score(), null, "guitar", { now: NOW });
    project.tracks[0].kind = "drums";
    project.tracks[0].events = [
      { id: "D1", type: "drum", trackId: "P1", tick: 0, durationTicks: 240, piece: "kick", technique: "center", velocity: 100 },
    ];
    const { score: back, loss } = projectToMusicalScore(project, "P1");
    expect(back.parts[0].measures[0].elements[0].is_rest).toBe(true);
    expect(loss.some((l) => l.field === "drum-piece" && l.eventId === "D1")).toBe(true);
  });

  it("splits events crossing a barline into tied elements and reports the split", () => {
    const { project } = musicalScoreToProject(score(), null, "guitar", { now: NOW });
    project.tracks[0].events = [
      { id: "X1", type: "note", trackId: "P1", tick: 1440, durationTicks: 960, midi: 60, velocity: 100 },
    ];
    const { score: back, loss } = projectToMusicalScore(project, "P1", { timeSig: { beats: 4, beat_type: 4 }, divisions: 12 });
    const m1 = back.parts[0].measures[0].elements;
    const m2 = back.parts[0].measures[1].elements;
    expect(m1[m1.length - 1]).toMatchObject({ tie_start: true, duration_divisions: 12 });
    expect(m2[0]).toMatchObject({ tie_stop: true, duration_divisions: 12 });
    expect(loss.some((l) => l.field === "measure-split")).toBe(true);
  });
});

describe("validateMusicProject", () => {
  function valid(): MusicProject {
    return musicalScoreToProject(score(), null, "guitar", { id: "proj-1", now: NOW }).project;
  }

  it("accepts a well-formed project", () => {
    expect(validateMusicProject(valid())).toEqual([]);
  });

  it("rejects wrong schemaVersion and ppq", () => {
    const p = valid();
    expect(validateMusicProject({ ...p, schemaVersion: 2 }).join()).toMatch(/schemaVersion/);
    expect(validateMusicProject({ ...p, ppq: 96 }).join()).toMatch(/ppq/);
  });

  it("rejects dangling event track references and duplicate event ids", () => {
    const p = valid();
    const dangling = { ...p, tracks: [{ ...p.tracks[0], events: [{ ...p.tracks[0].events[0], trackId: "ghost" }] }] };
    expect(validateMusicProject(dangling).join()).toMatch(/trackId/);
    const dup = { ...p, tracks: [{ ...p.tracks[0], events: [p.tracks[0].events[0], { ...p.tracks[0].events[1], id: p.tracks[0].events[0].id }] }] };
    expect(validateMusicProject(dup).join()).toMatch(/id/);
  });

  it("rejects negative ticks, non-positive durations and out-of-range mixer/velocity", () => {
    const p = valid();
    const ev = p.tracks[0].events[0];
    expect(validateMusicProject({ ...p, tracks: [{ ...p.tracks[0], events: [{ ...ev, tick: -1 }] }] }).join()).toMatch(/tick/);
    expect(validateMusicProject({ ...p, tracks: [{ ...p.tracks[0], events: [{ ...ev, durationTicks: 0 }] }] }).join()).toMatch(/durationTicks/);
    expect(validateMusicProject({ ...p, tracks: [{ ...p.tracks[0], mixer: { ...p.tracks[0].mixer, volume: 1.5 } }] }).join()).toMatch(/volume/);
    expect(validateMusicProject({ ...p, tracks: [{ ...p.tracks[0], mixer: { ...p.tracks[0].mixer, pan: -2 } }] }).join()).toMatch(/pan/);
    expect(validateMusicProject({ ...p, tracks: [{ ...p.tracks[0], events: [{ ...ev, velocity: 0 }] }] }).join()).toMatch(/velocity/);
  });

  it("rejects malformed optional view and audio metadata", () => {
    const invalid = [
      { timeSig: { beats: 0, beat_type: 4 } },
      { keyFifths: 8 },
      { viewDivisions: 0 },
      { durationSeconds: Number.POSITIVE_INFINITY },
      { peaks: [Number.NaN] },
      { beatGrid: { beats: [-1], downbeats: [0] } },
    ];
    for (const patch of invalid) {
      expect(validateMusicProject({ ...valid(), ...patch }).length, JSON.stringify(patch)).toBeGreaterThan(0);
    }
  });

  it("keeps legacy projects without optional metadata compatible with defaults", () => {
    const legacy = valid();
    delete legacy.timeSig;
    delete legacy.keyFifths;
    delete legacy.meterSource;
    delete legacy.viewDivisions;
    delete legacy.durationSeconds;
    delete legacy.peaks;
    delete legacy.beatGrid;
    expect(validateMusicProject(legacy)).toEqual([]);
    const { score } = projectToMusicalScore(legacy, "P1");
    expect(score.time_sig).toEqual({ beats: 4, beat_type: 4 });
    expect(score.key_fifths).toBe(0);
    expect(score.divisions).toBe(12);
  });

  it("rejects non-object input, empty tempoMap and non-finite tempo", () => {
    expect(validateMusicProject(null).length).toBeGreaterThan(0);
    expect(validateMusicProject({ ...valid(), tempoMap: [] }).join()).toMatch(/tempoMap/);
    expect(validateMusicProject({ ...valid(), tempoMap: [{ tick: 0, bpm: Number.POSITIVE_INFINITY }] }).join()).toMatch(/tempoMap/);
    expect(validateMusicProject({ ...valid(), tempoMap: [{ tick: 0, bpm: Number.NaN }] }).join()).toMatch(/tempoMap/);
  });
});