import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BeatInfo, MusicalScore } from "../types";
import { detectPitch, pitchToMidi } from "./pitch";
import { buildTargets, feed, initFollow, rearmFollow, type FollowState, type FollowTolerance, type Target } from "./follow";

export interface FollowApi {
  state: FollowState;
  targets: Target[];
  current: Target | null;
  error: string | null;
  listening: boolean;
  /** 循环边界重开：保留累计统计，只清空单遍进度。 */
  rearm: () => void;
  /** 同步读取最新跟弹状态，供边界判定使用。 */
  latest: () => FollowState;
}

export interface FollowOptions {
  /** 提供 beat（bpm>0）时目标携带期望 onset/时值，启用节奏/时值判定。 */
  beat?: BeatInfo | null;
  /** 播放速度（缩放期望 onset），默认 1。 */
  rate?: number;
  tolerance?: FollowTolerance;
}

export function useFollow(score: MusicalScore | null, active: boolean, opts: FollowOptions = {}): FollowApi {
  const { beat = null, rate = 1, tolerance } = opts;
  const targets = useMemo(() => (score ? buildTargets(score, beat, rate) : []), [score, beat, rate]);
  const [state, setState] = useState<FollowState>(initFollow);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const ref = useRef({ state: initFollow(), targets, pushed: initFollow() });
  ref.current.targets = targets;
  const toleranceRef = useRef(tolerance);
  toleranceRef.current = tolerance;

  const rearm = useCallback(() => {
    const next = rearmFollow(ref.current.state);
    ref.current.state = next;
    ref.current.pushed = next;
    setState(next);
  }, []);

  const latest = useCallback(() => ref.current.state, []);

  useEffect(() => {
    if (!active) {
      setListening(false);
      return;
    }
    let cancelled = false;
    let ctx: AudioContext | null = null;
    let stream: MediaStream | null = null;
    let raf = 0;
    ref.current.state = initFollow();
    ref.current.pushed = initFollow();
    setState(initFollow());
    setError(null);

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        ctx = new AudioContext();
        await ctx.resume();
        if (cancelled) {
          if (ctx.state !== "closed") ctx.close();
          return;
        }
        const src = ctx.createMediaStreamSource(stream);
        const an = ctx.createAnalyser();
        an.fftSize = 2048;
        src.connect(an);
        const buf = new Float32Array(an.fftSize);
        setListening(true);
        let frame = 0;
        const loop = () => {
          raf = requestAnimationFrame(loop);
          frame++;
          if (frame % 2 !== 0) return; // ~30Hz 检测
          an.getFloatTimeDomainData(buf);
          const hz = detectPitch(buf, ctx!.sampleRate);
          const midi = hz != null ? pitchToMidi(hz) : null;
          const next = feed(ref.current.state, ref.current.targets, midi, performance.now(), toleranceRef.current);
          ref.current.state = next;
          const p = ref.current.pushed;
          if (
            next.index !== p.index || next.hits !== p.hits || next.misses !== p.misses ||
            next.last !== p.last || next.done !== p.done ||
            next.durationOk !== p.durationOk || next.durationOff !== p.durationOff
          ) {
            ref.current.pushed = next;
            setState(next);
          }
        };
        loop();
      } catch {
        stream?.getTracks().forEach((t) => t.stop());
        if (ctx && ctx.state !== "closed") ctx.close();
        if (!cancelled) setError("无法访问麦克风，请检查浏览器权限。");
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close();
      setListening(false);
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    ref.current.state = initFollow();
    ref.current.pushed = initFollow();
    setState(initFollow());
  }, [active, score, beat]);

  const current = targets[state.index] ?? null;
  return { state, targets, current, error, listening, rearm, latest };
}