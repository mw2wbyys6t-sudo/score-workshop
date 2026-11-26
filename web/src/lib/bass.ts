export const BASS_SCALE = 16;
export const BASS_FRET_COUNT = 24;
export const BASS_STRING_MIDI = [28, 33, 38, 43] as const;
export const BASS_STRING_SPACING = 0.6;
export const BASS_FRETBOARD_WIDTH = 2.2;

export function bassFretPosition(fret: number): number {
  if (!Number.isInteger(fret) || fret < 0 || fret > BASS_FRET_COUNT) throw new Error("贝斯品位必须在 0 到 24 之间");
  return BASS_SCALE - BASS_SCALE / 2 ** (fret / 12);
}

export function bassStringZ(stringIndex: number): number {
  if (!Number.isInteger(stringIndex) || stringIndex < 0 || stringIndex > 3) throw new Error("贝斯弦索引必须在 0 到 3 之间");
  return (stringIndex - 1.5) * BASS_STRING_SPACING;
}

export function bassStringAtZ(z: number): number | null {
  if (!Number.isFinite(z)) return null;
  let closest = 0;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < BASS_STRING_MIDI.length; index++) {
    const distance = Math.abs(z - bassStringZ(index));
    if (distance < closestDistance) {
      closest = index;
      closestDistance = distance;
    }
  }
  return closestDistance <= BASS_STRING_SPACING / 2 + Number.EPSILON ? closest : null;
}

export function bassFretAtX(x: number): number | null {
  if (!Number.isFinite(x) || x < 0 || x >= bassFretPosition(BASS_FRET_COUNT)) return null;
  if (x === 0) return 0;
  for (let fret = 1; fret <= BASS_FRET_COUNT; fret++) {
    if (bassFretPosition(fret) > x) return fret;
  }
  return null;
}

export function bassStringFret(midi: number): { string: number; fret: number } | null {
  if (!Number.isInteger(midi) || midi < 28 || midi > 67) return null;
  for (let stringIndex = 3; stringIndex >= 0; stringIndex--) {
    const fret = midi - BASS_STRING_MIDI[stringIndex];
    if (fret >= 0 && fret <= BASS_FRET_COUNT) return { string: 4 - stringIndex, fret };
  }
  return null;
}

export function bassMidiAt(stringIndex: number, fret: number): number | null {
  if (!Number.isInteger(stringIndex) || stringIndex < 0 || stringIndex > 3) return null;
  if (!Number.isInteger(fret) || fret < 0 || fret > BASS_FRET_COUNT) return null;
  return BASS_STRING_MIDI[stringIndex] + fret;
}

export function canPlayBassMidi(midi: number): boolean {
  return Number.isInteger(midi) && midi >= 33 && midi <= 67;
}

export function bassUnsupportedMessage(): string {
  return "该音在 3D 指板上存在，但贝斯采样从 MIDI 33 开始，暂不发声。";
}

export interface StringHit {
  id: number;
  stringIndex: number;
  startedAt: number;
}

export function bassStringDisplacement(hits: StringHit[], stringIndex: number, now: number): number {
  let displacement = 0;
  for (const hit of hits) {
    if (hit.stringIndex !== stringIndex) continue;
    const age = now - hit.startedAt;
    if (age < 0 || age >= 0.5) continue;
    displacement += Math.sin(age * 70) * 0.025 * Math.exp(-age * 8);
  }
  return displacement;
}
