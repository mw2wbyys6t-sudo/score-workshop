import type { MusicalScore, BeatInfo, ElementFingering } from "../types";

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
  instrument?: "guitar" | "piano";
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

export async function fetchFingering(score: MusicalScore, instrument: "guitar" | "piano"): Promise<ElementFingering[][]> {
  const res = await fetch("/api/fingering", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ score, instrument }),
  });
  if (!res.ok) throw new Error(`fingering failed: ${res.status}`);
  const d = await res.json();
  return d.fingering;
}

export async function fetchHealth(): Promise<{ status: string }> {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error(`health failed: ${res.status}`);
  return res.json();
}