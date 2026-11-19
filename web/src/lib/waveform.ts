// 音频采样 → 每桶绝对值峰值（波形显示）
export function computePeaks(samples: Float32Array, buckets: number): number[] {
  if (buckets <= 0 || samples.length === 0) return [];
  const out: number[] = new Array(buckets).fill(0);
  const per = samples.length / buckets;
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * per);
    const end = Math.min(samples.length, Math.floor((b + 1) * per));
    let max = 0;
    for (let i = start; i < end; i++) {
      const a = Math.abs(samples[i]);
      if (a > max) max = a;
    }
    out[b] = max;
  }
  return out;
}

// 解码音频文件为单声道采样（浏览器 AudioContext）
export async function decodeFile(file: File): Promise<{ samples: Float32Array; duration: number }> {
  const buf = await file.arrayBuffer();
  const ctx = new AudioContext();
  const audio = await ctx.decodeAudioData(buf);
  const ch = audio.getChannelData(0);
  const samples = new Float32Array(ch.length);
  samples.set(ch);
  const duration = audio.duration;
  await ctx.close();
  return { samples, duration };
}