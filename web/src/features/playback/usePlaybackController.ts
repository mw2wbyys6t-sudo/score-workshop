import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MusicProject } from "../../lib/musicIr";
import { StageAnimationQueue, type StageAnimationEvent } from "../../lib/stageAnimation";
import {
  ensembleTransport,
  tickToSeconds,
  type ActiveState,
  type EnsembleTransport,
  type LoopRange,
  type TransportSnapshot,
  type TransportState,
} from "../../lib/ensembleTransport";

export interface PlaybackController {
  state: TransportState;
  active: ActiveState | null;
  drumOnsets: readonly string[];
  animationRevision: number;
  consumeAnimationEvents(): StageAnimationEvent[];
  registerAnimationConsumer(): () => void;
  canPlay: boolean;
  durationTick: number;
  play(startTick?: number): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): void;
  seek(tick: number): void;
  setRate(rate: number): void;
  setLoop(range: LoopRange | null): void;
  setMetronome(enabled: boolean): void;
  applyProject(project: MusicProject): void;
  consumeDrumOnset(): void;
  subscribe(listener: (snapshot: TransportSnapshot) => void): () => void;
  transportSeconds(): number;
}

export interface PlaybackCallbacks {
  onActive?: (active: ActiveState) => void;
  onEnd?: () => void;
  onLoop?: () => void;
}

export function isFreshPlaybackStart(previous: TransportState["status"], next: TransportState["status"]): boolean {
  return next === "playing" && previous !== "playing" && previous !== "paused";
}

/** 3A 在 onLoop 返回后才按原 generation 重启；速率变更必须排在该重启之后。 */
export function scheduleLoopRate(
  current: () => Pick<PlaybackController, "state" | "setRate"> | null,
  rate: number,
): void {
  queueMicrotask(() => {
    const controller = current();
    if (controller?.state.status === "playing" && controller.state.loop) controller.setRate(rate);
  });
}

export function appendDrumOnsets(current: readonly string[], incoming: readonly string[]): string[] {
  return incoming.length > 0 ? [...current, ...incoming] : [...current];
}

export function consumeNextDrumOnset(current: readonly string[]): string[] {
  return current.length > 1 ? current.slice(1) : [];
}

export function projectDurationTick(project: MusicProject | null): number {
  if (!project) return 0;
  return project.tracks.reduce(
    (maximum, track) => track.events.reduce((trackMaximum, event) => Math.max(trackMaximum, event.tick + event.durationTicks), maximum),
    0,
  );
}

export function clampPlaybackTick(tick: number, durationTick: number): number {
  if (!Number.isFinite(tick) || !Number.isFinite(durationTick) || durationTick <= 0) return 0;
  return Math.min(durationTick, Math.max(0, Math.round(tick)));
}

function nonEmptyActive(active: ActiveState): ActiveState | null {
  const notes = active.notes.length > 0 ? active.notes : [];
  const drums = active.drums.length > 0 ? active.drums : [];
  const byKind = Object.fromEntries(Object.entries(active.byKind).filter(([, values]) => values && values.length > 0));
  const drumOnsets = active.drumOnsets.length > 0 ? active.drumOnsets : [];
  return notes.length > 0 || drums.length > 0 || Object.keys(byKind).length > 0 || drumOnsets.length > 0
    ? { notes, drums, byKind, drumOnsets }
    : null;
}

export function usePlaybackController(
  project: MusicProject | null,
  beatsPerBar: number,
  callbacks: PlaybackCallbacks = {},
  transport: EnsembleTransport = ensembleTransport,
): PlaybackController {
  const [state, setState] = useState<TransportState>(() => transport.getState());
  const [active, setActive] = useState<ActiveState | null>(null);
  const [drumOnsets, setDrumOnsets] = useState<readonly string[]>([]);
  const drumOnsetQueue = useRef<string[]>([]);
  const animationQueue = useRef(new StageAnimationQueue(false));
  const animationConsumerRef = useRef(false);
  const animationRevisionRef = useRef(0);
  const [animationRevision, setAnimationRevision] = useState(0);
  const resetAnimation = () => {
    animationQueue.current.clear();
    animationRevisionRef.current += 1;
    setAnimationRevision(animationRevisionRef.current);
  };
  const clearDrumOnsets = () => {
    drumOnsetQueue.current = [];
    setDrumOnsets([]);
  };
  const consumeAnimationEvents = useCallback(() => animationQueue.current.drain(), []);
  const registerAnimationConsumer = useCallback(() => {
    animationConsumerRef.current = true;
    animationQueue.current.setActive(true);
    drumOnsetQueue.current = [];
    setDrumOnsets([]);
    return () => {
      animationConsumerRef.current = false;
      animationQueue.current.setActive(false);
    };
  }, []);
  const stateRef = useRef(state);
  stateRef.current = state;
  const latest = useRef({ project, beatsPerBar, callbacks });
  latest.current = { project, beatsPerBar, callbacks };
  const durationTick = projectDurationTick(project);
  const canPlay = project !== null && durationTick > 0;

  useEffect(() => transport.subscribe((snapshot) => {
    if (snapshot.type === "eventstart") {
      animationQueue.current.push(snapshot.event);
      return;
    }
    if (snapshot.type !== "state") return;
    stateRef.current = snapshot.state;
    setState(snapshot.state);
  }), [transport]);

  useEffect(() => {
    if (state.status !== "playing") return;
    const refresh = () => {
      const next = transport.getState();
      stateRef.current = next;
      setState(next);
    };
    refresh();
    const interval = window.setInterval(refresh, 50);
    return () => window.clearInterval(interval);
  }, [state.status, transport]);

  const play = async (startTick = stateRef.current.tick) => {
    const current = latest.current;
    const length = projectDurationTick(current.project);
    if (!current.project || length <= 0) return;
    const tick = clampPlaybackTick(startTick, length);
    setActive(null);
    clearDrumOnsets();
    resetAnimation();
    try {
      await transport.play(current.project, {
        startTick: tick,
        rate: stateRef.current.rate,
        loop: stateRef.current.loop,
        metronome: stateRef.current.metronome,
        beatsPerBar: current.beatsPerBar,
        onActive: (value) => {
          const next = nonEmptyActive(value);
          if (!animationConsumerRef.current && value.drumOnsets.length > 0) {
            drumOnsetQueue.current = appendDrumOnsets(drumOnsetQueue.current, value.drumOnsets);
            setDrumOnsets(drumOnsetQueue.current);
          }
          setActive(next);
          if (next) latest.current.callbacks.onActive?.(next);
        },
        onEnd: () => {
          setActive(null);
          clearDrumOnsets();
          resetAnimation();
          latest.current.callbacks.onEnd?.();
        },
        onLoop: () => {
          clearDrumOnsets();
          resetAnimation();
          latest.current.callbacks.onLoop?.();
        },
      });
    } catch {
      // transport publishes state.error; callers must not maintain a second playback error.
    }
  };

  return useMemo<PlaybackController>(() => ({
    state,
    active,
    drumOnsets,
    animationRevision,
    consumeAnimationEvents,
    registerAnimationConsumer,
    canPlay,
    durationTick,
    play,
    pause: () => {
      animationQueue.current.clear();
      clearDrumOnsets();
      transport.pause();
    },
    resume: () => transport.resume(),
    stop: () => {
      setActive(null);
      clearDrumOnsets();
      resetAnimation();
      transport.stop();
    },
    seek: (tick) => {
      clearDrumOnsets();
      resetAnimation();
      transport.seek(clampPlaybackTick(tick, durationTick));
    },
    setRate: (rate) => transport.setRate(rate),
    setLoop: (range) => transport.setLoop(range),
    setMetronome: (enabled) => transport.setMetronome(enabled),
    applyProject: (next) => {
      transport.applyProject(next);
      latest.current.project = next;
    },
    consumeDrumOnset: () => {
      drumOnsetQueue.current = consumeNextDrumOnset(drumOnsetQueue.current);
      setDrumOnsets(drumOnsetQueue.current);
    },
    subscribe: (listener) => transport.subscribe(listener),
    transportSeconds: () => {
      const current = latest.current.project;
      return current ? tickToSeconds(stateRef.current.tick, current.tempoMap, current.ppq) : 0;
    },
  }), [state, active, drumOnsets, animationRevision, canPlay, durationTick, transport, registerAnimationConsumer]);
}
