import type { TransportStatus } from "./ensembleTransport";

export interface SecondsRange {
  start: number;
  end: number;
}

export interface ConcertVideoSyncInput {
  positionSeconds?: number;
  loopSeconds?: SecondsRange | null;
  rate?: number;
  playbackStatus?: TransportStatus;
  currentTime?: number;
  duration?: number;
  forceSeek?: boolean;
}

export interface ConcertVideoSyncPlan {
  currentTime: number | null;
  playbackRate: number;
  loop: boolean;
  action: "play" | "pause";
}

const MAX_DRIFT_SECONDS = 0.3;

function nonNegativeFinite(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? value : 0;
}

/** 纯计算视频同步意图；React effect 只负责把这些值应用到 video 元素。 */
export function planConcertVideoSync(input: ConcertVideoSyncInput): ConcertVideoSyncPlan {
  const playbackStatus = input.playbackStatus ?? "stopped";
  const playbackRate = input.rate !== undefined && Number.isFinite(input.rate) && input.rate > 0 ? input.rate : 1;
  const candidate = input.loopSeconds;
  const loopSeconds = candidate
    && Number.isFinite(candidate.start)
    && Number.isFinite(candidate.end)
    && candidate.start >= 0
    && candidate.end > candidate.start
    ? { start: candidate.start, end: candidate.end }
    : null;
  const positionSeconds = nonNegativeFinite(input.positionSeconds);
  let target = positionSeconds;
  if (loopSeconds && positionSeconds >= loopSeconds.end) {
    const length = loopSeconds.end - loopSeconds.start;
    target = loopSeconds.start + ((positionSeconds - loopSeconds.start) % length);
  }

  const duration = input.duration !== undefined && Number.isFinite(input.duration) && input.duration > 0
    ? input.duration
    : null;
  if (duration !== null) {
    target = loopSeconds && target >= duration ? target % duration : Math.min(target, duration);
  }
  const currentTime = nonNegativeFinite(input.currentTime);
  const shouldSeek = duration !== null && (
    input.forceSeek === true
    || playbackStatus !== "playing"
    || Math.abs(currentTime - target) > MAX_DRIFT_SECONDS
  );

  return {
    currentTime: shouldSeek ? target : null,
    playbackRate,
    loop: loopSeconds !== null,
    action: playbackStatus === "playing" ? "play" : "pause",
  };
}
