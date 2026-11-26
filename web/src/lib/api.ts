import type { MusicalScore, BeatInfo, ElementFingering } from "../types";
import type { TranscriptionInstrument } from "./instrument";
import type { MusicProject } from "./musicIr";

export interface ScoreResponse {
  score: MusicalScore;
  musicxml: string | null;
  beat: BeatInfo | null;
  fingering: ElementFingering[][];
}

export interface ScoreOpts {
  beatsPerBar?: number;
  subdivision?: number;
  format?: string;
  amp?: number;
  mergeMs?: number;
  instrument?: TranscriptionInstrument;
}

export async function fetchScore(file: File, opts: ScoreOpts = {}): Promise<ScoreResponse> {
  const fd = new FormData();
  fd.append("audio", file);
  if (opts.beatsPerBar) fd.append("beats_per_bar", String(opts.beatsPerBar));
  if (opts.subdivision) fd.append("subdivision", String(opts.subdivision));
  if (opts.format) fd.append("format", opts.format);
  if (opts.amp !== undefined) fd.append("amp", String(opts.amp));
  if (opts.mergeMs !== undefined) fd.append("merge_ms", String(opts.mergeMs));
  if (opts.instrument) fd.append("instrument", opts.instrument);
  const res = await fetch("/api/score", { method: "POST", body: fd });
  if (!res.ok) throw new Error(`score failed: ${res.status} ${await res.text()}`);
  return res.json();
}

export async function fetchFingering(score: MusicalScore, instrument: TranscriptionInstrument): Promise<ElementFingering[][]> {
  const res = await fetch("/api/fingering", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ score, instrument }),
  });
  if (!res.ok) throw new Error(`fingering failed: ${res.status}`);
  const d = await res.json();
  return d.fingering;
}

export async function fetchMusicXml(score: MusicalScore): Promise<string> {
  const res = await fetch("/api/musicxml", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ score }),
  });
  if (!res.ok) throw new Error(`musicxml failed: ${res.status} ${await res.text()}`);
  const d = await res.json();
  return d.musicxml;
}

export async function fetchHealth(): Promise<{ status: string }> {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error(`health failed: ${res.status}`);
  return res.json();
}
export interface ProjectSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface ProjectSaveResponse {
  id: string;
  updatedAt: string;
}

/** 后端项目持久化（additive）：POST /api/project 保存完整 MusicProject IR。 */
export async function postProject(project: MusicProject): Promise<ProjectSaveResponse> {
  const res = await fetch("/api/project", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(project),
  });
  if (!res.ok) throw new Error(`project save failed: ${res.status} ${await res.text()}`);
  return res.json();
}

/** GET /api/project?id=… 恢复项目；404 → null。 */
export async function fetchProject(id: string): Promise<MusicProject | null> {
  const res = await fetch(`/api/project?id=${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`project load failed: ${res.status} ${await res.text()}`);
  return res.json();
}

/** GET /api/project（无 id）列出已保存项目摘要。 */
export async function fetchProjectList(): Promise<ProjectSummary[]> {
  const res = await fetch("/api/project");
  if (!res.ok) throw new Error(`project list failed: ${res.status} ${await res.text()}`);
  const d = await res.json();
  return d.projects;
}
