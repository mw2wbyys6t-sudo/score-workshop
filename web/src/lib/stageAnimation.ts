import type { BandRole } from "./band";
import type { TransportStatus } from "./ensembleTransport";
import type { TrackKind } from "./musicIr";
import { drumHandForPiece } from "./stagePerformance";

export interface StageAnimationEvent {
  eventId: string;
  kind: TrackKind;
  type: "note" | "drum";
  velocity: number;
  midi?: number;
  piece?: string;
  technique?: string;
}

type HandSide = "left" | "right";

export interface StageAnimationState {
  pulses: Record<BandRole, number>;
  drumStrikes: Record<HandSide, number>;
  cymbals: Record<HandSide, number>;
}

const ROLE_BY_KIND: Record<TrackKind, BandRole> = {
  guitar: "guitarist",
  piano: "keyboardist",
  bass: "bassist",
  drums: "drummer",
};

export function createStageAnimationState(): StageAnimationState {
  return {
    pulses: { vocalist: 0, guitarist: 0, keyboardist: 0, bassist: 0, drummer: 0 },
    drumStrikes: { left: 0, right: 0 },
    cymbals: { left: 0, right: 0 },
  };
}

export function applyStageAnimationEvents(state: StageAnimationState, events: readonly StageAnimationEvent[]): void {
  for (const event of events) {
    state.pulses[ROLE_BY_KIND[event.kind]] = 1;
    if (event.type !== "drum") continue;
    const side = drumHandForPiece(event.piece ?? "");
    if (!side) continue;
    state.drumStrikes[side] = 1;
    if (event.piece === "hi-hat" || event.piece === "ride" || event.piece === "crash") state.cymbals[side] = 1;
  }
}

export class StageAnimationQueue {
  private events: StageAnimationEvent[] = [];

  constructor(private active = true) {}

  setActive(active: boolean): void {
    this.active = active;
    if (!active) this.clear();
  }

  push(...events: StageAnimationEvent[]): void {
    if (this.active) this.events.push(...events);
  }

  drain(): StageAnimationEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  clear(): void {
    this.events = [];
  }
}

export function shouldPaintAnimationFrame(status: TransportStatus, revisionChanged: boolean): boolean {
  return status !== "paused" && status !== "ended" || revisionChanged;
}

export function animationDelta(status: TransportStatus, elapsedSeconds: number, rate: number): number {
  if (status === "paused" || status === "ended") return 0;
  if (!Number.isFinite(elapsedSeconds) || !Number.isFinite(rate) || elapsedSeconds < 0 || rate <= 0) return 0;
  return elapsedSeconds * (status === "playing" ? rate : 1);
}
