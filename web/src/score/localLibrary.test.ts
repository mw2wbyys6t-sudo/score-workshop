import { describe, expect, it } from "vitest";
import shippedIndex from "../../public/local-library/index.json";
import shipped from "../../public/local-library/five-twenty-am.json";
import { beatInfoForLocalSong, parseLocalSongAsset, parseLocalSongIndex } from "./localLibrary";

const shippedAsset = (): unknown => shipped;

describe("local song library", () => {
  it("lists the user-provided transcription separately from public-domain songs", () => {
    const songs = parseLocalSongIndex(shippedIndex);
    expect(songs.map((song) => song.id)).toContain("five-twenty-am");
    expect(songs.find((song) => song.id === "five-twenty-am")?.title).toBe("5:20AM");
  });

  it("rejects an unsafe or malformed local index", () => {
    expect(() => parseLocalSongIndex({ version: 2, songs: [] })).toThrow(/index/i);
    expect(() => parseLocalSongIndex({ version: 1, songs: [{ id: "../x", title: "x", description: "x", assetPath: "/local-library/x.json" }] })).toThrow(/index|id|path/i);
    expect(() => parseLocalSongIndex({ version: 1, songs: [{ id: "x", title: "x", description: "x", assetPath: "/elsewhere/x.json" }] })).toThrow(/index|path/i);
  });

  it("parses the shipped transcription with piano metadata and a real waveform", () => {
    const asset = parseLocalSongAsset(shippedAsset(), "five-twenty-am");
    expect(asset.title).toBe("5:20AM");
    expect(asset.instrument).toBe("piano");
    expect(asset.durationSeconds).toBeCloseTo(35.213, 3);
    expect(asset.peaks).toHaveLength(240);
    expect(asset.peaks.every((peak) => peak >= 0 && peak <= 4)).toBe(true);
    expect(asset.score.parts[0].name).toBe("5:20AM");
    expect(asset.score.parts[0].measures).toHaveLength(17);
  });

  it("builds a transport grid from the score meter and tempo", () => {
    const beat = beatInfoForLocalSong(parseLocalSongAsset(shippedAsset(), "five-twenty-am"));
    expect(beat.bpm).toBe(120);
    expect(beat.beats_per_bar).toBe(4);
    expect(beat.beats).toHaveLength(68);
    expect(beat.beats[1]).toBeCloseTo(0.5, 5);
    expect(beat.downbeats).toHaveLength(17);
  });

  it("rejects mismatched ids, out-of-range tempos and malformed score data", () => {
    const base = shippedAsset();
    expect(() => parseLocalSongAsset(base, "other-song")).toThrow(/id/i);
    expect(() => parseLocalSongAsset({ ...(base as object), bpm: Number.NaN }, "five-twenty-am")).toThrow(/bpm|tempo/i);
    expect(() => parseLocalSongAsset({ ...(base as object), peaks: [1, "x"] }, "five-twenty-am")).toThrow(/peaks|waveform/i);
    expect(() => parseLocalSongAsset({ ...(base as object), score: { parts: [] } }, "five-twenty-am")).toThrow(/score/i);
  });
});
