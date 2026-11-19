// 首调简谱：以 C 大调为基准，1=C4(60)。octaveDots 正=高音点（上方），负=低音点（下方）
const DIGIT = [1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6, 7];
const ACC = ["", "#", "", "#", "", "", "#", "", "#", "", "#", ""];

export interface JianpuNote {
  digit: number;
  octaveDots: number;
  accidental: string;
}

export function midiToJianpu(midi: number, _keyFifths = 0): JianpuNote {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1; // C4 = 4
  return { digit: DIGIT[pc], octaveDots: octave - 4, accidental: ACC[pc] };
}

// 时值（divisions，divisions=12/四分）→ 减时线数量 + 增时线 + 附点
// 四分=12 → 0 减时线；八分=6 → 1 减时线；十六分=3 → 2 减时线
export function durationLines(divisions: number): { under: number; dashes: number; dot: boolean } {
  if (divisions >= 24) {
    // 二分及以上：增时线
    const quarters = divisions / 12;
    return { under: 0, dashes: Math.round(quarters) - 1, dot: false };
  }
  if (divisions === 18) return { under: 0, dashes: 0, dot: true }; // 附点四分
  if (divisions === 12) return { under: 0, dashes: 0, dot: false };
  if (divisions === 9) return { under: 1, dashes: 0, dot: true }; // 附点八分
  if (divisions === 6) return { under: 1, dashes: 0, dot: false };
  if (divisions === 3) return { under: 2, dashes: 0, dot: false };
  return { under: 0, dashes: 0, dot: false };
}