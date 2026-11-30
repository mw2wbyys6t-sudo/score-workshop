import type { BeatInfo, MusicalScore } from "../types";

export interface LocalSongSummary {
  id: string;
  title: string;
  description: string;
  assetPath: string;
}

export interface LocalSongAsset {
  id: string;
  title: string;
  bpm: number;
  beats: number;
  beatType: number;
  instrument: "piano" | "guitar";
  durationSeconds: number;
  peaks: number[];
  score: MusicalScore;
}

const BEAT_TYPES = new Set([1, 2, 4, 8, 16]);
const LOCAL_INDEX_PATH = "/local-library/index.json";
const SAFE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function integerIn(value: unknown, min: number, max: number): value is number {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}

export function parseLocalSongIndex(raw: unknown): LocalSongSummary[] {
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.songs)) throw new Error("invalid local library index");
  const ids = new Set<string>();
  return raw.songs.map((song) => {
    if (!isRecord(song)
      || typeof song.id !== "string" || !SAFE_ID.test(song.id)
      || typeof song.title !== "string" || !song.title.trim()
      || typeof song.description !== "string" || !song.description.trim()
      || typeof song.assetPath !== "string" || !song.assetPath.startsWith("/local-library/")
      || song.assetPath.includes("..") || song.assetPath.includes("\\")) {
      throw new Error("invalid local library index entry");
    }
    if (ids.has(song.id)) throw new Error("duplicate local song id");
    ids.add(song.id);
    return { id: song.id, title: song.title, description: song.description, assetPath: song.assetPath };
  });
}

export function parseLocalSongAsset(raw: unknown, expectedId: string): LocalSongAsset {
  if (!isRecord(raw) || raw.id !== expectedId) throw new Error("local song id mismatch");
  if (raw.version !== 1) throw new Error("unsupported local song asset version");
  if (typeof raw.title !== "string" || !raw.title.trim()) throw new Error("invalid local song title");
  if (typeof raw.bpm !== "number" || !Number.isFinite(raw.bpm) || raw.bpm < 20 || raw.bpm > 400) {
    throw new Error("invalid local song bpm");
  }
  if (!integerIn(raw.beats, 1, 16) || !integerIn(raw.beatType, 1, 16) || !BEAT_TYPES.has(raw.beatType)) {
    throw new Error("invalid local song meter");
  }
  if (raw.instrument !== "piano" && raw.instrument !== "guitar") throw new Error("invalid local song instrument");
  if (typeof raw.durationSeconds !== "number" || !Number.isFinite(raw.durationSeconds) || raw.durationSeconds <= 0) {
    throw new Error("invalid local song duration");
  }
  if (!Array.isArray(raw.peaks) || raw.peaks.length === 0
    || raw.peaks.some((peak) => typeof peak !== "number" || !Number.isFinite(peak) || peak < 0 || peak > 4)) {
    throw new Error("invalid local song waveform peaks");
  }
  if (!isRecord(raw.score) || !Array.isArray(raw.score.parts) || raw.score.parts.length === 0) {
    throw new Error("invalid local song score");
  }
  const score = raw.score as unknown as MusicalScore;
  if (!isRecord(score.time_sig) || score.time_sig.beats !== raw.beats || score.time_sig.beat_type !== raw.beatType) {
    throw new Error("invalid local song score meter");
  }
  if (!integerIn(score.divisions, 1, 960)) throw new Error("invalid local song score divisions");
  for (const part of score.parts) {
    if (!part || !Array.isArray(part.measures) || part.measures.length === 0) throw new Error("invalid local song score measures");
    for (const measure of part.measures) {
      if (!measure || !Array.isArray(measure.elements)) throw new Error("invalid local song score elements");
    }
  }
  return {
    id: raw.id,
    title: raw.title,
    bpm: raw.bpm,
    beats: raw.beats,
    beatType: raw.beatType,
    instrument: raw.instrument,
    durationSeconds: raw.durationSeconds,
    peaks: [...raw.peaks],
    score,
  };
}

export function beatInfoForLocalSong(asset: LocalSongAsset): BeatInfo {
  const secondsPerBeat = 60 / asset.bpm;
  const quarterBeatsPerMeasure = asset.beats * 4 / asset.beatType;
  const measureCount = Math.max(1, ...asset.score.parts.map((part) => part.measures.length));
  const totalBeats = measureCount * quarterBeatsPerMeasure;
  const beats: number[] = [];
  const downbeats: number[] = [];
  for (let index = 0; index < totalBeats - 1e-6; index += 1) {
    beats.push(index * secondsPerBeat);
    if (Math.abs(index % quarterBeatsPerMeasure) < 1e-6) downbeats.push(index * secondsPerBeat);
  }
  return { beats, downbeats, bpm: asset.bpm, beats_per_bar: asset.beats };
}

export async function fetchLocalLibraryIndex(fetchImpl: typeof fetch = fetch): Promise<LocalSongSummary[]> {
  const response = await fetchImpl(LOCAL_INDEX_PATH);
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`本机曲库加载失败（HTTP ${response.status}）`);
  let raw: unknown;
  try {
    raw = await response.json();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`本机曲库解析失败（${detail}）`);
  }
  return parseLocalSongIndex(raw);
}

export async function fetchLocalSongAsset(id: string, fetchImpl: typeof fetch = fetch): Promise<LocalSongAsset> {
  if (!SAFE_ID.test(id)) throw new Error("未知的本机曲目");
  const summary = (await fetchLocalLibraryIndex(fetchImpl)).find((song) => song.id === id);
  if (!summary) throw new Error("未知的本机曲目");
  const response = await fetchImpl(summary.assetPath);
  if (!response.ok) throw new Error(`本机曲目加载失败：${summary.title}（HTTP ${response.status}）`);
  let raw: unknown;
  try {
    raw = await response.json();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`本机曲目解析失败：${summary.title}（${detail}）`);
  }
  return parseLocalSongAsset(raw, id);
}
