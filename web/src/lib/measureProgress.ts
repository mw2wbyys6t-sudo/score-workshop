/** 小节进度：全部由真实播放头、拍号与谱面小节数推导，不硬编码总长。 */

export interface MeasureProgress {
  current: number | null;
  total: number;
}

export function measureProgress(
  playheadBeats: number | null,
  beatsPerBar: number | null,
  measureCount: number,
): MeasureProgress {
  const total = Number.isFinite(measureCount) && measureCount > 0 ? Math.floor(measureCount) : 0;
  if (total === 0) return { current: null, total: 0 };
  if (playheadBeats == null || !Number.isFinite(playheadBeats)) return { current: null, total };
  if (beatsPerBar == null || !Number.isFinite(beatsPerBar) || beatsPerBar <= 0) return { current: null, total };
  const index = Math.floor(playheadBeats / beatsPerBar) + 1;
  return { current: Math.min(total, Math.max(1, index)), total };
}

export function measureLabel(progress: MeasureProgress): string {
  if (progress.total <= 0) return "—";
  return `${progress.current ?? "—"} / ${progress.total}`;
}