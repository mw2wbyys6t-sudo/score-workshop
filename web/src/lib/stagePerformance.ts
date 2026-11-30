export interface MusicalBeatPhase {
  beat: number;
  beatPhase: number;
  barPhase: number;
}

export function musicalBeatPhase(tick: number, ppq: number, beatsPerBar: number): MusicalBeatPhase {
  if (!Number.isFinite(tick) || !Number.isFinite(ppq) || !Number.isFinite(beatsPerBar) || ppq <= 0 || beatsPerBar <= 0) {
    return { beat: 0, beatPhase: 0, barPhase: 0 };
  }
  const beats = tick / ppq;
  const beat = ((Math.floor(beats) % beatsPerBar) + beatsPerBar) % beatsPerBar;
  const beatPhase = beats - Math.floor(beats);
  return { beat, beatPhase, barPhase: (beat + beatPhase) / beatsPerBar };
}

export function retriggersNoteAttack(previous: readonly number[] | null, current: readonly number[]): boolean {
  if (current.length === 0) return false;
  const before = previous ? [...new Set(previous)].sort((a, b) => a - b) : [];
  const after = [...new Set(current)].sort((a, b) => a - b);
  return before.length !== after.length || before.some((note, index) => note !== after[index]);
}

export function retriggersDrumAttack(previous: readonly string[] | null, current: readonly string[]): boolean {
  if (current.length === 0) return false;
  const before = previous ? [...new Set(previous)].sort() : [];
  const after = [...new Set(current)].sort();
  return before.length !== after.length || before.some((eventId, index) => eventId !== after[index]);
}

export function isFreshDrumAudition(previous: number | null, current: number | null): boolean {
  return current !== null && Number.isFinite(current) && current !== previous;
}

export function noteAttackEnvelope(value: number, elapsedSeconds: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(elapsedSeconds) || elapsedSeconds < 0 || elapsedSeconds >= 0.5) return 0;
  return Math.min(1, Math.max(0, value)) * Math.exp(-3.2 * elapsedSeconds);
}

export function strikeEnvelope(beatPhase: number, attack: number): number {
  const phase = Number.isFinite(beatPhase) ? ((beatPhase % 1) + 1) % 1 : 0;
  const note = Math.min(1, Math.max(0, Number.isFinite(attack) ? attack : 0));
  if (note > 0) return note;
  return phase < 0.24 ? Math.exp(-9 * phase) : 0;
}

export function drumStrikeTarget2d(
  playing: boolean,
  timedOnsets: boolean,
  side: "left" | "right",
  selectedSide: "left" | "right",
  attack: number,
  beatPhase: number,
): number {
  if (timedOnsets) {
    if (!playing) return 0;
    return side === selectedSide ? Math.min(1, Math.max(0, Number.isFinite(attack) ? attack : 0)) : 0;
  }
  if (side !== selectedSide) return 0;
  if (!playing) return Math.min(1, Math.max(0, Number.isFinite(attack) ? attack : 0));
  return strikeEnvelope(beatPhase, attack);
}

export function drumHandForPiece(piece: string): "left" | "right" | null {
  if (piece === "kick") return null;
  if (piece === "hi-hat" || piece === "snare") return "left";
  return "right";
}

export function drumAuditionTarget(
  piece: string,
): { hand: "left" | "right"; cymbal: "left" | "right" | null } | null {
  const hand = drumHandForPiece(piece);
  if (!hand) return null;
  return {
    hand,
    cymbal: piece === "hi-hat" || piece === "ride" || piece === "crash" ? hand : null,
  };
}

export function drumStrikeMotion2d(side: "left" | "right", strike: number) {
  const amount = Math.min(1, Math.max(0, Number.isFinite(strike) ? strike : 0));
  if (amount === 0) return { x: 0, y: 0, rotation: 0 };
  const direction = side === "left" ? -1 : 1;
  return {
    x: direction * amount * 1.2,
    y: -amount * 3.2,
    rotation: direction * amount * 0.14,
  };
}
