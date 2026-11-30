import { describe, expect, it } from "vitest";
import { LIBRARY_SONGS, libraryAudio, libraryScore, librarySong } from "./librarySongs";

const measureDiv = (song: { beats: number; beatType: number }) => (song.beats * 48) / song.beatType;

describe("public-domain song library", () => {
  it("ships at least two public-domain songs plus Jasmine in the app", () => {
    expect(LIBRARY_SONGS.length).toBeGreaterThanOrEqual(2);
    expect(LIBRARY_SONGS.map((song) => song.title)).toEqual(expect.arrayContaining(["小星星", "欢乐颂"]));
    expect(librarySong("twinkle")?.title).toBe("小星星");
    expect(librarySong("missing")).toBeUndefined();
  });

  it("builds full measures that add up to the meter for every song", () => {
    for (const song of LIBRARY_SONGS) {
      const score = libraryScore(song);
      expect(score.parts[0].name).toBe(song.title);
      expect(score.divisions).toBe(12);
      expect(score.parts[0].measures.length).toBeGreaterThan(0);
      for (const measure of score.parts[0].measures) {
        const total = measure.elements.reduce((sum, element) => sum + element.duration_divisions, 0);
        expect(total).toBe(measureDiv(song));
      }
      const sounding = score.parts[0].measures.flatMap((measure) => measure.elements)
        .filter((element) => !element.is_rest)
        .reduce((sum, element) => sum + element.duration_divisions, 0);
      const expected = song.melody.reduce((sum, [, beats]) => sum + beats, 0) * 12;
      expect(sounding).toBe(expected);
      for (const [midi] of song.melody) {
        expect(midi).toBeGreaterThanOrEqual(40);
        expect(midi).toBeLessThanOrEqual(84);
      }
    }
  });

  it("synthesizes an audio preview matching the score length", () => {
    for (const song of LIBRARY_SONGS) {
      const audio = libraryAudio(song);
      const beats = song.melody.reduce((sum, [, value]) => sum + value, 0);
      expect(audio.duration).toBeCloseTo((beats * 60) / song.bpm, 5);
      expect(audio.samples.length).toBeGreaterThan(0);
      expect(audio.peaks).toHaveLength(240);
    }
  });

  it("splits long notes across bars with tie flags instead of corrupting the measure", () => {
    const custom = {
      id: "test-split",
      title: "跨小节",
      bpm: 100,
      beats: 4,
      beatType: 4,
      melody: [[60, 3], [62, 3]] as [number, number][],
    };
    const measures = libraryScore(custom).parts[0].measures;
    expect(measures).toHaveLength(2);
    for (const measure of measures) {
      expect(measure.elements.reduce((sum, element) => sum + element.duration_divisions, 0)).toBe(48);
    }
    const tied = measures[0].elements[1];
    expect(tied.tie_start).toBe(true);
    expect(measures[1].elements[0].tie_stop).toBe(true);
  });
});
