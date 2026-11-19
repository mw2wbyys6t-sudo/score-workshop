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

// 浏览器解码 → 单声道 22050 WAV。后端只收 WAV，规避 symphonia 格式缺口；
// 浏览器解码能力广（mp3/m4a/flac/ogg）。加密文件浏览器也解不了 → 抛错由上层提示。
export async function decodeToMonoWav(
  file: File,
  targetRate = 22050
): Promise<{ wav: Blob; samples: Float32Array; duration: number }> {
  const ctx = new AudioContext();
  let audio: AudioBuffer;
  try {
    audio = await ctx.decodeAudioData(await file.arrayBuffer());
  } finally {
    await ctx.close();
  }
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * targetRate)), targetRate);
  const src = off.createBufferSource();
  src.buffer = audio;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  const samples = rendered.getChannelData(0);
  return { wav: encodeWav(samples, targetRate), samples, duration: audio.duration };
}

export function encodeWav(samples: Float32Array, rate: number): Blob {
  const n = samples.length;
  const buffer = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buffer);
  const ws = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  ws(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  ws(8, "WAVE");
  ws(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ws(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}