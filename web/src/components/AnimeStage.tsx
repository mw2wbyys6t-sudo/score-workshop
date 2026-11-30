import { useEffect, useMemo, useRef } from "react";
import { BAND_MEMBERS, bandMemberNotes, type BandMember, type BandRole } from "../lib/band";
import { INSTRUMENTS, type Instrument } from "../lib/instrument";
import type { StageFocus } from "../lib/ensembleLayout";
import type { StageEnvMode } from "../lib/stageEnv";
import type { StageQuality } from "../lib/stageLighting";
import {
  BODY_RATIO_2D,
  HAND_RIGS_2D,
  PROP_SLOTS_2D,
  drumstickAngle2d,
  memberLayout2d,
  memberPose2d,
  handMotion2d,
  noteGripTarget2d,
  posedBodyUrl,
  posedHandUrl,
  stageCamera2d,
  transformedGripTarget2d,
  type HandPose2d,
  type MemberLayout2d,
} from "../lib/stageRig2d";
import { dampValue } from "../lib/cameraDamping";
import { drumAuditionTarget, drumStrikeMotion2d, drumStrikeTarget2d, isFreshDrumAudition, musicalBeatPhase, noteAttackEnvelope, retriggersNoteAttack } from "../lib/stagePerformance";
import { animationDelta, applyStageAnimationEvents, createStageAnimationState, shouldPaintAnimationFrame, type StageAnimationEvent } from "../lib/stageAnimation";
import { drumArticulationFromGm } from "../lib/drumKit";
import type { TransportStatus } from "../lib/ensembleTransport";

interface Props {
  focus: StageFocus;
  audioInstrument: Instrument;
  activeNotes: number[];
  ensembleNotes?: Partial<Record<Instrument, number[]>>;
  drumAudition?: number | null;
  drumAuditionMidi?: number | null;
  drumOnsets?: readonly string[];
  onDrumOnsetConsumed?: () => void;
  playing: boolean;
  playbackStatus?: TransportStatus;
  playbackRate?: number;
  animationRevision?: number;
  consumeAnimationEvents?: () => StageAnimationEvent[];
  registerAnimationConsumer?: () => () => void;
  transportTick?: number;
  ppq?: number;
  beatsPerBar?: number;
  transportSeconds?: number;
  envMode: StageEnvMode;
  quality: StageQuality;
  autoFollow: boolean;
  /** 采样加载期间暂停逐帧演奏动画，避免与主线程解码抢时间。 */
  idle?: boolean;
  onSelectInstrument?: (instrument: Instrument) => void;
}

const LED_BARS = 16;
const BEAMS = [0, 1, 2, 3, 4];
const DUST = 18;
const CROWD = 11;

type HandSide = "left" | "right";

interface HandRefs {
  slot: HTMLDivElement | null;
  outline: SVGPathElement | null;
  skin: SVGPathElement | null;
  shine: SVGPathElement | null;
  cuff: SVGCircleElement | null;
}

interface MemberRefs {
  body: HTMLDivElement | null;
  prop: HTMLImageElement | null;
  halo: HTMLDivElement | null;
  hands: Record<HandSide, HandRefs>;
  sticks: Record<HandSide, HTMLImageElement | null>;
  cymbals: Record<HandSide, SVGEllipseElement | null>;
}

interface DampedMotion {
  body: { x: number; y: number; rotation: number; scale: number };
  prop: { x: number; y: number; rotation: number };
  hands: Record<HandSide, { x: number; y: number; rotation: number }>;
}

const emptyHandRefs = (): HandRefs => ({ slot: null, outline: null, skin: null, shine: null, cuff: null });

const emptyRefs = (): Record<BandRole, MemberRefs> => ({
  vocalist: { body: null, prop: null, halo: null, hands: { left: emptyHandRefs(), right: emptyHandRefs() }, sticks: { left: null, right: null }, cymbals: { left: null, right: null } },
  guitarist: { body: null, prop: null, halo: null, hands: { left: emptyHandRefs(), right: emptyHandRefs() }, sticks: { left: null, right: null }, cymbals: { left: null, right: null } },
  keyboardist: { body: null, prop: null, halo: null, hands: { left: emptyHandRefs(), right: emptyHandRefs() }, sticks: { left: null, right: null }, cymbals: { left: null, right: null } },
  bassist: { body: null, prop: null, halo: null, hands: { left: emptyHandRefs(), right: emptyHandRefs() }, sticks: { left: null, right: null }, cymbals: { left: null, right: null } },
  drummer: { body: null, prop: null, halo: null, hands: { left: emptyHandRefs(), right: emptyHandRefs() }, sticks: { left: null, right: null }, cymbals: { left: null, right: null } },
});

function DrumKit2d({ cymbals }: { cymbals: MemberRefs["cymbals"] }) {
  return (
    <svg className="anime-drum-kit" viewBox="0 0 360 380" aria-hidden="true">
      <defs>
        <linearGradient id="kit-cymbal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F7DE9C" />
          <stop offset="0.55" stopColor="#D8AE4F" />
          <stop offset="1" stopColor="#9C7128" />
        </linearGradient>
        <radialGradient id="kit-head" cx="0.5" cy="0.42" r="0.62">
          <stop offset="0" stopColor="#F6F1E6" />
          <stop offset="0.72" stopColor="#D9D2C4" />
          <stop offset="1" stopColor="#A8A094" />
        </radialGradient>
        <linearGradient id="kit-shell" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#33414F" />
          <stop offset="1" stopColor="#101820" />
        </linearGradient>
      </defs>
      <g className="kit-stands" stroke="#8C9AA6" strokeWidth="3" fill="none" opacity="0.8">
        <path d="M108 94v234M86 360l22-32 22 32" />
        <path d="M252 84v230M230 348l22-34 22 34" />
        <path d="M140 152v196M118 360l22-32 22 32" />
        <path d="M230 198v118M212 344l18-28 18 28" />
      </g>
      <ellipse ref={(node) => { cymbals.left = node; }} className="kit-cymbal left" cx="108" cy="94" rx="54" ry="11" fill="url(#kit-cymbal)" />
      <ellipse cx="108" cy="90" rx="54" ry="10" fill="#F1D58C" opacity="0.55" />
      <ellipse ref={(node) => { cymbals.right = node; }} className="kit-cymbal right" cx="252" cy="84" rx="58" ry="12" fill="url(#kit-cymbal)" />
      <ellipse cx="252" cy="80" rx="58" ry="11" fill="#F1D58C" opacity="0.5" />
      <ellipse cx="140" cy="154" rx="34" ry="7" fill="#B98C33" />
      <ellipse cx="140" cy="148" rx="34" ry="7" fill="#E9CB79" />
      <ellipse cx="140" cy="143" rx="30" ry="6" fill="#F4DC97" opacity="0.9" />
      <g>
        <ellipse cx="230" cy="198" rx="42" ry="12" fill="url(#kit-head)" stroke="#7E8790" strokeWidth="2" />
        <path d="M188 198v26c0 7 19 12 42 12s42-5 42-12v-26" fill="url(#kit-shell)" stroke="#4B5866" strokeWidth="2" />
      </g>
      <g>
        <ellipse cx="204" cy="150" rx="30" ry="9" fill="url(#kit-head)" stroke="#7E8790" strokeWidth="2" />
        <path d="M174 150v20c0 6 13 10 30 10s30-4 30-10v-20" fill="url(#kit-shell)" stroke="#4B5866" strokeWidth="2" />
      </g>
      <g>
        <ellipse cx="300" cy="246" rx="36" ry="10" fill="url(#kit-head)" stroke="#7E8790" strokeWidth="2" />
        <path d="M264 246v54c0 7 16 12 36 12s36-5 36-12v-54" fill="url(#kit-shell)" stroke="#4B5866" strokeWidth="2" />
      </g>
      <g className="kit-kick">
        <circle cx="180" cy="300" r="58" fill="url(#kit-shell)" stroke="#4B5866" strokeWidth="4" />
        <circle cx="180" cy="300" r="48" fill="url(#kit-head)" />
        <circle cx="180" cy="300" r="9" fill="#1A222C" opacity="0.55" />
        <path d="M146 300h68M180 266v68" stroke="#B9B1A4" strokeWidth="1.5" opacity="0.45" />
      </g>
      <g fill="#C9D3DC" opacity="0.85">
        <circle cx="196" cy="120" r="3" />
        <circle cx="238" cy="120" r="3" />
      </g>
    </svg>
  );
}


function handPath(hand: HandPose2d, ratio: number): string {
  const ax = hand.anchor[0];
  const ay = hand.anchor[1] / ratio;
  const tx = hand.target[0];
  const ty = hand.target[1] / ratio;
  const mx = (ax + tx) / 2;
  const my = (ay + ty) / 2;
  const dx = tx - ax;
  const dy = ty - ay;
  const length = Math.hypot(dx, dy) || 1;
  const bow = 4.2;
  return `M ${ax.toFixed(2)} ${ay.toFixed(2)} Q ${(mx - (dy / length) * bow).toFixed(2)} ${(my + (dx / length) * bow).toFixed(2)} ${tx.toFixed(2)} ${ty.toFixed(2)}`;
}

export default function AnimeStage({ focus, audioInstrument, activeNotes, ensembleNotes, drumAudition, drumAuditionMidi, drumOnsets, onDrumOnsetConsumed, playing, playbackStatus = playing ? "playing" : "stopped", playbackRate = 1, animationRevision = 0, consumeAnimationEvents, registerAnimationConsumer, transportTick = 0, ppq = 480, beatsPerBar = 4, transportSeconds = 0, envMode, quality, autoFollow, idle = true, onSelectInstrument }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<HTMLDivElement>(null);
  const refs = useRef<Record<BandRole, MemberRefs>>(emptyRefs());
  const animationStateRef = useRef(createStageAnimationState());
  const activeRef = useRef<Record<BandRole, boolean>>({ vocalist: false, guitarist: false, keyboardist: false, bassist: false, drummer: false });
  const previousNotesRef = useRef<Record<BandRole, readonly number[] | null>>({ vocalist: null, guitarist: null, keyboardist: null, bassist: null, drummer: null });
  const previousDrumQueueRef = useRef<readonly string[] | null>(null);
  const drumOnsetConsumedRef = useRef(false);
  const previousDrumAuditionRef = useRef<number | null>(null);
  const previousPlaybackStatusRef = useRef(playbackStatus);
  const drumSideRef = useRef<HandSide>("right");
  const strikeRef = useRef<Record<HandSide, number>>({ left: 0, right: 0 });
  const motionRef = useRef<Partial<Record<BandRole, DampedMotion>>>({});
  const cameraState = useRef({ x: 0, y: 0, scale: 1.02, rot: 0 });
  const animationRevisionRef = useRef(animationRevision);
  const performanceTimeRef = useRef(transportSeconds);

  const activity = { instrument: audioInstrument, activeNotes, ensembleNotes };
  const notesByRole = Object.fromEntries(BAND_MEMBERS.map((member) => [member.role, bandMemberNotes(member.role, activity)])) as Record<BandRole, readonly number[]>;
  const activeByRole = Object.fromEntries(BAND_MEMBERS.map((member) => [member.role, notesByRole[member.role].length > 0])) as Record<BandRole, boolean>;
  const activeKinds = INSTRUMENTS.filter((instrument) => (ensembleNotes ? (ensembleNotes[instrument]?.length ?? 0) : focus === instrument ? activeNotes.length : 0) > 0);
  const activeCount = INSTRUMENTS.reduce((sum, instrument) => sum + (ensembleNotes ? (ensembleNotes[instrument]?.length ?? 0) : focus === instrument ? activeNotes.length : 0), 0);
  const energy = Math.min(1, (activeCount + (activeKinds.includes("drums") ? 4 : 0)) / 12);
  const layouts = Object.fromEntries(BAND_MEMBERS.map((member) => [member.role, memberLayout2d(focus, member.role)])) as Record<BandRole, MemberLayout2d>;
  const followLayouts = activeKinds.length > 0 ? BAND_MEMBERS.filter((member) => member.instrument && activeKinds.includes(member.instrument)).map((member) => layouts[member.role]) : [];
  const followX = autoFollow && focus === "band" && followLayouts.length > 0
    ? followLayouts.reduce((sum, layout) => sum + layout.x, 0) / followLayouts.length
    : null;
  const vocalistNotes = useMemo(
    () => ensembleNotes ? Object.values(ensembleNotes).flatMap((notes) => notes ?? []) : [],
    [ensembleNotes],
  );
  const attackNotes = { ...notesByRole, vocalist: vocalistNotes };
  const latest = useRef({ activeByRole, attackNotes, drumAudition, drumAuditionMidi, drumOnsets, onDrumOnsetConsumed, playing, playbackStatus, playbackRate, animationRevision, consumeAnimationEvents, energy, followX, transportTick, ppq, beatsPerBar, transportSeconds });
  latest.current = { activeByRole, attackNotes, drumAudition, drumAuditionMidi, drumOnsets, onDrumOnsetConsumed, playing, playbackStatus, playbackRate, animationRevision, consumeAnimationEvents, energy, followX, transportTick, ppq, beatsPerBar, transportSeconds };

  useEffect(() => {
    if (!registerAnimationConsumer || !consumeAnimationEvents || !idle) return;
    return registerAnimationConsumer();
  }, [idle, consumeAnimationEvents, registerAnimationConsumer]);

  useEffect(() => {
    if (!idle) return;
    let raf = 0;
    let last = performance.now();
    let lastPaint = 0;
    const interval = quality === "low" ? 1000 / 24 : 1000 / 30;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) { last = now; return; }
      if (now - lastPaint < interval - 1) return;
      lastPaint = now;
      const elapsed = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const input = latest.current;
      const resumed = previousPlaybackStatusRef.current === "paused" && input.playbackStatus === "playing";
      previousPlaybackStatusRef.current = input.playbackStatus;
      const revisionChanged = input.animationRevision !== animationRevisionRef.current;
      if (!shouldPaintAnimationFrame(input.playbackStatus, revisionChanged)) return;
      const frozen = input.playbackStatus === "paused" || input.playbackStatus === "ended";
      const dt = animationDelta(input.playbackStatus, elapsed, input.playbackRate);
      if (revisionChanged) {
        animationRevisionRef.current = input.animationRevision;
        animationStateRef.current = createStageAnimationState();
        strikeRef.current = { left: 0, right: 0 };
        motionRef.current = {};
        cameraState.current = { x: 0, y: 0, scale: 1.02, rot: 0 };
        previousNotesRef.current = BAND_MEMBERS.reduce<Record<BandRole, readonly number[]>>((previous, member) => {
          previous[member.role] = [...input.attackNotes[member.role]];
          return previous;
        }, { vocalist: [], guitarist: [], keyboardist: [], bassist: [], drummer: [] });
        previousDrumAuditionRef.current = input.drumAudition ?? null;
        drumSideRef.current = "right";
        drumOnsetConsumedRef.current = false;
        performanceTimeRef.current = input.transportSeconds;
      }
      const timedPlayback = !frozen && input.playbackStatus === "playing" && input.consumeAnimationEvents !== undefined;
      const events = timedPlayback ? input.consumeAnimationEvents?.() ?? [] : [];
      applyStageAnimationEvents(animationStateRef.current, events);
      if (input.playbackStatus === "playing") performanceTimeRef.current = input.transportSeconds;
      else performanceTimeRef.current += dt;
      const time = performanceTimeRef.current;
      const beat = musicalBeatPhase(input.transportTick, input.ppq, input.beatsPerBar);
      const timedDrumOnsets = input.drumOnsets !== undefined;
      if (input.drumOnsets !== previousDrumQueueRef.current) {
        previousDrumQueueRef.current = input.drumOnsets ?? null;
        drumOnsetConsumedRef.current = false;
      }
      const consumeDrumOnset = !timedPlayback && timedDrumOnsets && (input.drumOnsets?.length ?? 0) > 0 && !drumOnsetConsumedRef.current;
      const audition = input.drumAudition ?? null;
      const freshDrumAudition = !frozen && !resumed && isFreshDrumAudition(previousDrumAuditionRef.current, audition);
      previousDrumAuditionRef.current = audition;
      if (freshDrumAudition) {
        const piece = drumArticulationFromGm(input.drumAuditionMidi ?? -1)?.piece;
        const target = piece ? drumAuditionTarget(piece) : null;
        if (target) {
          drumSideRef.current = target.hand;
          animationStateRef.current.drumStrikes[target.hand] = 1;
          if (target.cymbal) animationStateRef.current.cymbals[target.cymbal] = 1;
        }
      }
      for (const hand of ["left", "right"] as const) {
        animationStateRef.current.drumStrikes[hand] = noteAttackEnvelope(animationStateRef.current.drumStrikes[hand], dt);
        animationStateRef.current.cymbals[hand] = noteAttackEnvelope(animationStateRef.current.cymbals[hand], dt);
      }
      for (const member of BAND_MEMBERS) {
        const active = input.activeByRole[member.role];
        const notes = input.attackNotes[member.role];
        const eventAttacked = animationStateRef.current.pulses[member.role] === 1;
        const attacked = !frozen && (member.role === "drummer"
          ? freshDrumAudition || (timedPlayback
            ? eventAttacked
            : consumeDrumOnset || (active && retriggersNoteAttack(previousNotesRef.current[member.role], notes)))
          : timedPlayback
            ? eventAttacked
            : active && retriggersNoteAttack(previousNotesRef.current[member.role], notes));
        if (!timedPlayback && member.role === "drummer" && attacked && !freshDrumAudition) {
          const piece = drumArticulationFromGm(input.drumAuditionMidi ?? -1)?.piece;
          const target = piece ? drumAuditionTarget(piece) : null;
          if (target) {
            drumSideRef.current = target.hand;
            animationStateRef.current.drumStrikes[target.hand] = 1;
            if (target.cymbal) animationStateRef.current.cymbals[target.cymbal] = 1;
          }
        }
        previousNotesRef.current[member.role] = [...notes];
        activeRef.current[member.role] = active;
        if (attacked) animationStateRef.current.pulses[member.role] = 1;
        const notePulse = noteAttackEnvelope(animationStateRef.current.pulses[member.role], dt);
        animationStateRef.current.pulses[member.role] = notePulse;
        const beatPulse = input.playing && active && beat.beatPhase < 0.24
          ? Math.exp(-9 * beat.beatPhase) * (beat.beat === 0 ? 0.8 : 0.35)
          : 0;
        const pulse = Math.max(notePulse, beatPulse);
        const pose = memberPose2d(member.role, active, pulse, time, input.energy);
        const target = refs.current[member.role];
        const damped = motionRef.current[member.role] ?? {
          body: { x: pose.body.shiftPx, y: pose.body.bouncePx, rotation: pose.body.tiltRad, scale: pose.body.scale },
          prop: { x: pose.prop.dx, y: pose.prop.dy, rotation: pose.prop.rot - member.prop.rotation },
          hands: {
            left: { x: HAND_RIGS_2D[member.role].left.target[0], y: HAND_RIGS_2D[member.role].left.target[1], rotation: 0 },
            right: { x: HAND_RIGS_2D[member.role].right.target[0], y: HAND_RIGS_2D[member.role].right.target[1], rotation: 0 },
          },
        };
        motionRef.current[member.role] = damped;
        damped.body.x = dampValue(damped.body.x, pose.body.shiftPx, 10, dt);
        damped.body.y = dampValue(damped.body.y, pose.body.bouncePx, 10, dt);
        damped.body.rotation = dampValue(damped.body.rotation, pose.body.tiltRad, 9, dt);
        damped.body.scale = dampValue(damped.body.scale, pose.body.scale, 8, dt);
        damped.prop.x = dampValue(damped.prop.x, pose.prop.dx, 14, dt);
        damped.prop.y = dampValue(damped.prop.y, pose.prop.dy, 14, dt);
        damped.prop.rotation = dampValue(damped.prop.rotation, pose.prop.rot - member.prop.rotation, 12, dt);
        if (target.body) {
          target.body.style.transform = `translate3d(${damped.body.x.toFixed(2)}px, ${damped.body.y.toFixed(2)}px, 0) rotate(${damped.body.rotation.toFixed(4)}rad) scale(${damped.body.scale.toFixed(3)})`;
        }
        if (target.prop) {
          const slot = PROP_SLOTS_2D[member.role];
          target.prop.style.transform = `translate3d(${damped.prop.x.toFixed(2)}px, ${damped.prop.y.toFixed(2)}px, 0) rotate(${(slot.baseRotation + damped.prop.rotation).toFixed(4)}rad)`;
        }
        const memberWidth = target.body?.offsetWidth || 100;
        for (const side of ["left", "right"] as const) {
          const hand = HAND_RIGS_2D[member.role][side];
          const followsProp = member.role !== "drummer" && !(member.role === "vocalist" && side === "left");
          const grip = followsProp
            ? transformedGripTarget2d(member.role, side, {
                dx: damped.prop.x,
                dy: damped.prop.y,
                rotation: damped.prop.rotation,
              }, memberWidth, noteGripTarget2d(member.role, side, notes))
            : { x: hand.target[0], y: hand.target[1], rotation: hand.rotation };
          const targetStrike = member.role === "drummer"
            ? timedPlayback
              ? animationStateRef.current.drumStrikes[side]
              : drumStrikeTarget2d(input.playing, timedDrumOnsets, side, drumSideRef.current, animationStateRef.current.drumStrikes[side], beat.beatPhase)
            : 0;
          const strike = dampValue(strikeRef.current[side], targetStrike, 28, dt);
          strikeRef.current[side] = strike;
          const motion = member.role === "drummer"
            ? drumStrikeMotion2d(side, strike)
            : handMotion2d(member.role, side, active, pulse, time, input.energy);
          const handState = damped.hands[side];
          if (member.role === "drummer") {
            handState.x = grip.x + motion.x;
            handState.y = grip.y + motion.y;
            handState.rotation = motion.rotation;
          } else {
            handState.x = dampValue(handState.x, grip.x + motion.x, followsProp ? 22 : 16, dt);
            handState.y = dampValue(handState.y, grip.y + motion.y, followsProp ? 22 : 16, dt);
            handState.rotation = dampValue(handState.rotation, motion.rotation, 18, dt);
          }
          const x = followsProp ? grip.x + motion.x : handState.x;
          const y = followsProp ? grip.y + motion.y : handState.y;
          const rotation = grip.rotation + (handState.rotation * 180) / Math.PI;
          const handRefs = target.hands[side];
          if (handRefs.slot) {
            handRefs.slot.style.left = `${x.toFixed(3)}%`;
            handRefs.slot.style.top = `${y.toFixed(3)}%`;
            handRefs.slot.style.transform = `translate(-50%, -50%) rotate(${rotation.toFixed(3)}deg)`;
          }
          const path = handPath({ ...hand, target: [x, y] }, BODY_RATIO_2D[member.role]);
          handRefs.outline?.setAttribute("d", path);
          handRefs.skin?.setAttribute("d", path);
          handRefs.shine?.setAttribute("d", path);
          handRefs.cuff?.setAttribute("cx", hand.anchor[0].toFixed(2));
          handRefs.cuff?.setAttribute("cy", (hand.anchor[1] / BODY_RATIO_2D[member.role]).toFixed(2));
          if (member.role === "drummer") {
            const stickAngle = drumstickAngle2d(side) + (side === "left" ? -1 : 1) * strike * 14;
            const stick = target.sticks[side];
            if (stick) stick.style.transform = `translate(0, -50%) rotate(${stickAngle.toFixed(2)}deg)`;
            const cymbal = target.cymbals[side];
            if (cymbal) cymbal.style.transform = `rotate(${((side === "left" ? -1 : 1) * animationStateRef.current.cymbals[side] * 7).toFixed(2)}deg)`;
          }
        }
        if (target.halo) {
          target.halo.style.opacity = `${(0.1 + pose.glow * 0.32).toFixed(3)}`;
          target.halo.style.transform = `scale(${(0.92 + pose.glow * 0.16).toFixed(3)})`;
        }
      }
      if (consumeDrumOnset) {
        drumOnsetConsumedRef.current = true;
        input.onDrumOnsetConsumed?.();
      }
      const camera = stageCamera2d(time, input.energy, input.playing, input.followX);
      const state = cameraState.current;
      state.x = dampValue(state.x, camera.x, 2.2, dt);
      state.y = dampValue(state.y, camera.y, 2.2, dt);
      state.scale = dampValue(state.scale, camera.scale, 2.2, dt);
      state.rot = dampValue(state.rot, camera.rot, 2.2, dt);
      if (cameraRef.current) {
        cameraRef.current.style.transform = `translate3d(${state.x.toFixed(3)}%, ${state.y.toFixed(3)}%, 0) scale(${state.scale.toFixed(4)}) rotate(${(state.rot * 57.2958).toFixed(3)}deg)`;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [idle, quality]);

  return (
    <div ref={stageRef} className={`anime-stage env-${envMode} quality-${quality}`} data-playback-status={playbackStatus} style={{ "--energy": energy } as React.CSSProperties} aria-label="2.5D 动漫乐队舞台">
      <div ref={cameraRef} className="anime-camera">
        <div className="anime-sky" />
        <div className="anime-haze" />
        <div className="anime-led" aria-hidden="true">
          {Array.from({ length: LED_BARS }, (_, index) => (
            <span key={`led-${index}`} style={{ animationDelay: `${(index % 4) * 0.18 + index * 0.05}s` }} />
          ))}
        </div>
        <div className="anime-beams" aria-hidden="true">
          {BEAMS.map((index) => <span key={`beam-${index}`} className={`anime-beam beam-${index}`} />)}
        </div>
        <div className="anime-floor" aria-hidden="true"><span className="anime-floor-grid" /></div>
        <div className="anime-crowd" aria-hidden="true">
          {Array.from({ length: CROWD }, (_, index) => (
            <span key={`crowd-${index}`} style={{ left: `${4 + index * (92 / (CROWD - 1))}%`, height: `${16 + (index % 3) * 4}%` }} />
          ))}
        </div>
        {BAND_MEMBERS.map((member) => {
          const layout = layouts[member.role];
          const instrument = member.instrument;
          const selectable = Boolean(instrument && onSelectInstrument);
          const select = () => { if (instrument && onSelectInstrument) onSelectInstrument(instrument); };
          const className = `anime-member role-${member.role} ${selectable ? "is-selectable" : ""}`;
          const style = {
            left: `${layout.x}%`,
            bottom: `${layout.bottom}%`,
            height: `${layout.height}%`,
            opacity: layout.opacity,
            zIndex: layout.z,
            filter: layout.blur > 0 ? `blur(${layout.blur}px) saturate(0.7)` : "none",
            "--accent": member.accent,
            "--ratio": BODY_RATIO_2D[member.role],
          } as React.CSSProperties;
          const ratio = BODY_RATIO_2D[member.role];
          const rig = HAND_RIGS_2D[member.role];
          const propSlot = PROP_SLOTS_2D[member.role];
          const leftPath = handPath(rig.left, ratio);
          const rightPath = handPath(rig.right, ratio);
          const strap = member.role === "guitarist" || member.role === "bassist"
            ? `M 40 ${(30 / ratio).toFixed(2)} L 64 ${(52 / ratio).toFixed(2)}`
            : member.role === "keyboardist"
              ? `M 62 ${(28 / ratio).toFixed(2)} L 50 ${(50 / ratio).toFixed(2)}`
              : null;
          const inner = (
            <>
              <div
                className="anime-halo"
                ref={(node) => { refs.current[member.role].halo = node; }}
                style={{ background: `radial-gradient(ellipse at 50% 62%, ${member.accent}66 0%, ${member.accent}22 42%, transparent 72%)` }}
              />
              <div className="anime-shadow" />
              <div className="anime-cutout" ref={(node) => { refs.current[member.role].body = node; }}>
                {member.role === "drummer" && <DrumKit2d cymbals={refs.current.drummer.cymbals} />}
                <img className="anime-body-img" src={posedBodyUrl(member.role)} alt={`${member.name} ${member.label}`} draggable={false} />
                <svg className="anime-arms" viewBox={`0 0 100 ${(100 / ratio).toFixed(2)}`} preserveAspectRatio="none" aria-hidden="true">
                  <path ref={(node) => { refs.current[member.role].hands.left.outline = node; }} className="anime-arm-outline" d={leftPath} />
                  <path ref={(node) => { refs.current[member.role].hands.right.outline = node; }} className="anime-arm-outline" d={rightPath} />
                  <path ref={(node) => { refs.current[member.role].hands.left.skin = node; }} className="anime-arm-skin" d={leftPath} />
                  <path ref={(node) => { refs.current[member.role].hands.right.skin = node; }} className="anime-arm-skin" d={rightPath} />
                  <path ref={(node) => { refs.current[member.role].hands.left.shine = node; }} className="anime-arm-shine" d={leftPath} />
                  <path ref={(node) => { refs.current[member.role].hands.right.shine = node; }} className="anime-arm-shine" d={rightPath} />
                  <circle ref={(node) => { refs.current[member.role].hands.left.cuff = node; }} className="anime-cuff" cx={rig.left.anchor[0]} cy={rig.left.anchor[1] / ratio} r={3.4} />
                  <circle ref={(node) => { refs.current[member.role].hands.right.cuff = node; }} className="anime-cuff" cx={rig.right.anchor[0]} cy={rig.right.anchor[1] / ratio} r={3.4} />
                  {strap && <path className="anime-strap" d={strap} />}
                </svg>
                {(["left", "right"] as const).map((side) => {
                  const hand = rig[side];
                  return (
                    <div
                      key={side}
                      ref={(node) => { refs.current[member.role].hands[side].slot = node; }}
                      className={`anime-hand-slot hand-${side}`}
                      style={{
                        left: `${hand.target[0]}%`,
                        top: `${hand.target[1]}%`,
                        width: `${hand.width}%`,
                        transform: `translate(-50%, -50%) rotate(${hand.rotation}deg)`,
                      }}
                    >
                      <img className="anime-hand-img" src={posedHandUrl(member.role, side)} alt="" draggable={false} />
                      {member.role === "drummer" && (
                        <img
                          ref={(node) => { refs.current[member.role].sticks[side] = node; }}
                          className="anime-stick-img"
                          src="/characters/props/drumstick.svg"
                          alt=""
                          draggable={false}
                          style={{ transform: `translate(0, -50%) rotate(${drumstickAngle2d(side)}deg)` }}
                        />
                      )}
                    </div>
                  );
                })}
                {member.role !== "drummer" && (
                  <div
                    className="anime-prop-slot"
                    style={{
                      left: `${propSlot.left}%`,
                      top: `${propSlot.top}%`,
                      width: `${propSlot.width}%`,
                      transform: "translate(-50%, -50%)",
                    }}
                  >
                    <img
                      className="anime-prop-img"
                      src={member.prop.image}
                      alt=""
                      draggable={false}
                      ref={(node) => { refs.current[member.role].prop = node; }}
                    />
                  </div>
                )}
              </div>
            </>
          );
          return selectable ? (
            <button key={member.id} type="button" className={className} style={style} aria-label={`聚焦${member.label}：${member.name}`} aria-pressed={focus === instrument} onClick={select}>
              {inner}
            </button>
          ) : (
            <div key={member.id} className={className} style={style}>{inner}</div>
          );
        })}
        <div className="anime-dust" aria-hidden="true">
          {Array.from({ length: DUST }, (_, index) => (
            <span key={`dust-${index}`} style={{ left: `${(index * 37) % 100}%`, animationDelay: `${(index % 7) * 1.3}s`, animationDuration: `${9 + (index % 5) * 2}s` }} />
          ))}
        </div>
      </div>
      <div className="stage-cinematic" aria-hidden="true" />
    </div>
  );
}
