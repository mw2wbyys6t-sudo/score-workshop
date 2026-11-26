export type DrumPiece = "kick" | "snare" | "tom" | "hi-hat" | "ride" | "crash";
export type DrumTechnique = "center" | "center-top" | "22-center" | "18-center" | "15-center" | "14-center" | "closed" | "loose-closed" | "open" | "bow";
export type DrumPhysicalId = "pad_kick" | "pad_snare" | "pad_tom_22" | "pad_tom_18" | "pad_tom_15" | "pad_tom_14" | "cymbal_hi_hat" | "cymbal_ride" | "cymbal_crash";
export const HI_HAT_TECHNIQUES = ["closed", "loose-closed", "open"] as const;
export type HiHatTechnique = (typeof HI_HAT_TECHNIQUES)[number];

export interface DrumArticulation {
  id: string;
  label: string;
  piece: DrumPiece;
  technique: DrumTechnique;
  physicalId: DrumPhysicalId;
}

export interface DrumPhysical {
  id: DrumPhysicalId;
  nodeName: DrumPhysicalId;
  label: string;
  kind: "drum" | "cymbal";
}

export const DRUM_ARTICULATIONS: readonly DrumArticulation[] = [
  { id: "kick-center", label: "底鼓", piece: "kick", technique: "center", physicalId: "pad_kick" },
  { id: "snare-center-top", label: "军鼓", piece: "snare", technique: "center-top", physicalId: "pad_snare" },
  { id: "tom-22-center", label: "高通鼓", piece: "tom", technique: "22-center", physicalId: "pad_tom_22" },
  { id: "tom-18-center", label: "中通鼓", piece: "tom", technique: "18-center", physicalId: "pad_tom_18" },
  { id: "tom-15-center", label: "低通鼓", piece: "tom", technique: "15-center", physicalId: "pad_tom_15" },
  { id: "tom-14-center", label: "落地通鼓", piece: "tom", technique: "14-center", physicalId: "pad_tom_14" },
  { id: "hi-hat-closed", label: "闭镲", piece: "hi-hat", technique: "closed", physicalId: "cymbal_hi_hat" },
  { id: "hi-hat-loose-closed", label: "松闭镲", piece: "hi-hat", technique: "loose-closed", physicalId: "cymbal_hi_hat" },
  { id: "hi-hat-open", label: "开镲", piece: "hi-hat", technique: "open", physicalId: "cymbal_hi_hat" },
  { id: "ride-bow", label: "叮叮镲", piece: "ride", technique: "bow", physicalId: "cymbal_ride" },
  { id: "crash-bow", label: "吊镲", piece: "crash", technique: "bow", physicalId: "cymbal_crash" },
] as const;

export const DRUM_PHYSICALS: readonly DrumPhysical[] = [
  { id: "pad_kick", nodeName: "pad_kick", label: "底鼓", kind: "drum" },
  { id: "pad_snare", nodeName: "pad_snare", label: "军鼓", kind: "drum" },
  { id: "pad_tom_22", nodeName: "pad_tom_22", label: "高通鼓", kind: "drum" },
  { id: "pad_tom_18", nodeName: "pad_tom_18", label: "中通鼓", kind: "drum" },
  { id: "pad_tom_15", nodeName: "pad_tom_15", label: "低通鼓", kind: "drum" },
  { id: "pad_tom_14", nodeName: "pad_tom_14", label: "落地通鼓", kind: "drum" },
  { id: "cymbal_hi_hat", nodeName: "cymbal_hi_hat", label: "踩镲", kind: "cymbal" },
  { id: "cymbal_ride", nodeName: "cymbal_ride", label: "叮叮镲", kind: "cymbal" },
  { id: "cymbal_crash", nodeName: "cymbal_crash", label: "吊镲", kind: "cymbal" },
] as const;

export function getDrumArticulation(piece: string, technique: string): DrumArticulation {
  const articulation = DRUM_ARTICULATIONS.find((candidate) => candidate.piece === piece && candidate.technique === technique);
  if (!articulation) throw new Error(`未知鼓件演奏法：${piece}/${technique}`);
  return articulation;
}

/** GM 打击乐映射（MIDI channel 10）：演奏法 id → GM 音符号。 */
export const DRUM_GM_MIDI: Readonly<Record<string, number>> = {
  "kick-center": 36,
  "snare-center-top": 38,
  "tom-22-center": 50,
  "tom-18-center": 48,
  "tom-15-center": 45,
  "tom-14-center": 41,
  "hi-hat-closed": 42,
  "hi-hat-loose-closed": 44,
  "hi-hat-open": 46,
  "ride-bow": 51,
  "crash-bow": 49,
};

export function drumGmMidi(piece: string, technique: string): number | null {
  const articulation = DRUM_ARTICULATIONS.find((candidate) => candidate.piece === piece && candidate.technique === technique);
  if (!articulation) return null;
  return DRUM_GM_MIDI[articulation.id] ?? null;
}

export function drumArticulationFromGm(midi: number): DrumArticulation | null {
  return DRUM_ARTICULATIONS.find((candidate) => DRUM_GM_MIDI[candidate.id] === midi) ?? null;
}

export function getDrumPhysical(nodeName: string): DrumPhysical {
  const physical = DRUM_PHYSICALS.find((candidate) => candidate.nodeName === nodeName);
  if (!physical) throw new Error(`未知鼓件节点：${nodeName}`);
  return physical;
}

export function cymbalConeArgs(radius: number): [number, number, number, number] {
  return [radius * 0.2, 0.11, 64, 1];
}

export interface DrumHit {
  id: number;
  physicalId: DrumPhysicalId;
  startedAt: number;
  duration: number;
}

export function drumHitAmplitude(hits: DrumHit[], physicalId: DrumPhysicalId, now: number): number {
  let amplitude = 0;
  for (const hit of hits) {
    if (hit.physicalId !== physicalId) continue;
    const age = now - hit.startedAt;
    if (age < 0 || age >= hit.duration) continue;
    amplitude += Math.exp(-age * (physicalId.startsWith("cymbal_") ? 5 : 12));
  }
  return Math.min(1, amplitude);
}
