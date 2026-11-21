// 浏览器单音检测（自相关 ACF + 抛物线插值），供跟弹判定使用。
// 只处理单音（一次一件乐器/一个音），复调跟弹不在 MVP。

export const MIN_HZ = 60;
export const MAX_HZ = 1200;
const RMS_GATE = 0.01;

/** 返回基频 Hz；静音/噪声/无稳定周期返回 null。 */
export function detectPitch(buf: Float32Array, sampleRate: number): number | null {
  const n = buf.length;
  let rms = 0;
  for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / n);
  if (rms < RMS_GATE) return null;

  const minLag = Math.floor(sampleRate / MAX_HZ);
  const maxLag = Math.min(Math.floor(sampleRate / MIN_HZ), n - 2);
  if (maxLag <= minLag) return null;

  // 自相关，仅在候选 lag 范围计算
  const c = new Float64Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag + 1; lag++) {
    let sum = 0;
    for (let i = 0; i < n - lag; i++) sum += buf[i] * buf[i + lag];
    c[lag] = sum;
  }
  // 跳过起始下降段，找第一个谷后的最大峰
  let d = minLag;
  while (d < maxLag && c[d] > c[d + 1]) d++;
  let maxval = -1;
  let maxpos = -1;
  for (let i = d; i <= maxLag; i++) {
    if (c[i] > maxval) {
      maxval = c[i];
      maxpos = i;
    }
  }
  if (maxpos <= 0 || maxval <= 0) return null;
  // 峰值相对零 lag 能量太弱 → 非周期信号
  let e0 = 0;
  for (let i = 0; i < n; i++) e0 += buf[i] * buf[i];
  if (maxval / e0 < 0.3) return null;

  let t0 = maxpos;
  const x1 = c[t0 - 1], x2 = c[t0], x3 = c[t0 + 1];
  const a = (x1 + x3 - 2 * x2) / 2;
  const b = (x3 - x1) / 2;
  if (a) t0 = t0 - b / (2 * a);
  const hz = sampleRate / t0;
  if (hz < MIN_HZ || hz > MAX_HZ) return null;
  return hz;
}

export function freqToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

/** 四舍五入到最近 MIDI；偏差超过 halfSemitone 视为不同音。 */
export function pitchToMidi(hz: number): number {
  return Math.round(freqToMidi(hz));
}

/** 检测音高与目标 MIDI 是否同一音（±0.5 半音）。 */
export function matchesMidi(hz: number, target: number): boolean {
  return Math.abs(freqToMidi(hz) - target) <= 0.5;
}