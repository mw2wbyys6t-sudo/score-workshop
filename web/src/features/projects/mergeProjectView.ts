import type { MusicProject } from "../../lib/musicIr";

export function deriveProjectView(
  previous: MusicProject | null,
  nextView: MusicProject,
  options: { synchronizeTempo?: boolean } = {},
): MusicProject {
  if (!previous || previous.id !== nextView.id) return nextView;
  const merged = mergeProjectView(previous, nextView);
  return options.synchronizeTempo ? { ...merged, tempoMap: nextView.tempoMap } : merged;
}

/** 合并单轨视图与完整项目：可见轨更新，隐藏轨与项目级时序保持权威。 */
export function mergeProjectView(previous: MusicProject, nextView: MusicProject): MusicProject {
  const previousIds = new Set(previous.tracks.map((track) => track.id));
  const tracks = previous.tracks.map((previousTrack) => {
    const nextTrack = nextView.tracks.find((track) => track.id === previousTrack.id);
    if (!nextTrack) return previousTrack;
    if (previousTrack.kind !== nextTrack.kind) return nextTrack;
    return {
      ...nextTrack,
      mixer: previousTrack.mixer,
      tonePreset: previousTrack.tonePreset,
      ...(previousTrack.source ? { source: previousTrack.source } : {}),
    };
  });
  tracks.push(...nextView.tracks.filter((track) => !previousIds.has(track.id)));
  return {
    ...previous,
    tracks,
    updatedAt: nextView.updatedAt,
    timeSig: nextView.timeSig ?? previous.timeSig,
    keyFifths: nextView.keyFifths ?? previous.keyFifths,
    meterSource: nextView.meterSource ?? previous.meterSource,
    viewDivisions: nextView.viewDivisions ?? previous.viewDivisions,
    durationSeconds: nextView.durationSeconds ?? previous.durationSeconds,
    peaks: nextView.peaks ?? previous.peaks,
    beatGrid: nextView.beatGrid ?? previous.beatGrid,
  };
}
