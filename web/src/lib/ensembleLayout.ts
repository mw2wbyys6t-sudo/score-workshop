import type { Instrument } from "./instrument";

export type StageFocus = Instrument | "band";

export const STAGE_SLOTS: Record<Instrument, { position: [number, number, number] }> = {
  guitar: { position: [-7, 0, 0] },
  piano: { position: [0, 0, -5] },
  bass: { position: [7, 0, 0] },
  drums: { position: [0, 0, 5] },
};

export const LOCAL_CENTERS: Record<Instrument, [number, number, number]> = {
  guitar: [6.5, 0, 0],
  piano: [0, 0, 0],
  bass: [7.5, 0, 0],
  drums: [0, 1.2, 0],
};

export function groupOffset(i: Instrument): [number, number, number] {
  const s = STAGE_SLOTS[i].position;
  const c = LOCAL_CENTERS[i];
  return [s[0] - c[0], s[1] - c[1], s[2] - c[2]];
}

export function focusPose(i: StageFocus): { position: [number, number, number]; target: [number, number, number] } {
  if (i === "band") return { position: [0, 4.9, 16.4], target: [0, 1.7, 1.6] };
  const t = STAGE_SLOTS[i].position;
  return { position: [t[0] + 5, t[1] + 7, t[2] + 9], target: t };
}

export function routePick(i: StageFocus): boolean {
  return i !== "drums" && i !== "band";
}

export function routeDrum(i: StageFocus): boolean {
  return i === "drums";
}

export function notesFor(focus: StageFocus, i: Instrument, active: number[]): number[] {
  return focus === i ? active : [];
}

/** 多轨合奏播放时按乐器分发 activeNotes（所有可闻轨高亮）；缺省回退聚焦单轨。 */
export function stageNotesFor(
  focus: StageFocus,
  i: Instrument,
  active: number[],
  ensembleNotes?: Partial<Record<Instrument, number[]>>,
): number[] {
  if (ensembleNotes) return ensembleNotes[i] ?? [];
  return notesFor(focus, i, active);
}

export function isRigActive(focus: StageFocus, i: Instrument): boolean {
  return focus !== "band" && focus === i;
}