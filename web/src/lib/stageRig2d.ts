import { BAND_MEMBERS, bandMemberMotion, type BandRole } from "./band";
import type { StageFocus } from "./ensembleLayout";
import { cinematicDrift } from "./stageCinematic";

export interface MemberLayout2d {
  x: number;
  bottom: number;
  height: number;
  opacity: number;
  blur: number;
  z: number;
}

const BAND_LAYOUT: Record<BandRole, Omit<MemberLayout2d, "opacity" | "blur">> = {
  vocalist: { x: 50, bottom: 8, height: 62, z: 6 },
  guitarist: { x: 22, bottom: 18, height: 52, z: 5 },
  bassist: { x: 78, bottom: 18, height: 52, z: 5 },
  keyboardist: { x: 36, bottom: 28, height: 46, z: 4 },
  drummer: { x: 66, bottom: 20, height: 42, z: 4 },
};

const safe = (value: number) => (Number.isFinite(value) ? value : 0);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function memberLayout2d(focus: StageFocus, role: BandRole): MemberLayout2d {
  const member = BAND_MEMBERS.find((candidate) => candidate.role === role);
  const base = BAND_LAYOUT[role];
  if (!member) return { ...base, opacity: 1, blur: 0 };
  if (focus !== "band" && member.instrument === focus) {
    return { x: 50, bottom: role === "drummer" ? 8 : 5, height: role === "drummer" ? 72 : 84, opacity: 1, blur: 0, z: 12 };
  }
  if (focus !== "band") {
    const side = base.x < 50 ? -1 : 1;
    return {
      x: clamp(base.x + side * 8, 6, 94),
      bottom: Math.max(2, base.bottom - 3),
      height: base.height * 0.78,
      opacity: 0.16,
      blur: 2.5,
      z: base.z,
    };
  }
  return { ...base, opacity: 1, blur: 0 };
}

export interface MemberPose2d {
  body: { shiftPx: number; bouncePx: number; tiltRad: number; scale: number };
  hand: { dx: number; dy: number; rot: number };
  prop: { dx: number; dy: number; rot: number };
  glow: number;
}

export function memberPose2d(role: BandRole, active: boolean, pulse: number, time: number, energy: number): MemberPose2d {
  const t = safe(time);
  const safePulse = clamp(safe(pulse), 0, 1);
  const motion = bandMemberMotion(role, active, safePulse, t, safe(energy));
  const member = BAND_MEMBERS.find((candidate) => candidate.role === role);
  const index = Math.max(0, BAND_MEMBERS.findIndex((candidate) => candidate.role === role));
  const rhythm = member?.persona.motion.rhythm ?? 4.6;
  const wave = Math.sin(t * rhythm + index);
  const drive = active ? 1 : 0.2;
  const accent = (member?.persona.motion.propAccent ?? 0.05) * drive * (1 + safePulse * 0.8);
  const propFactor = role === "drummer" ? 2.2 : role === "guitarist" || role === "bassist" ? 0.6 : 0.9;
  const handScale = role === "keyboardist" ? 0.7 : 1;
  const handDy = Math.sin(t * rhythm * 0.85 + index) * (8 + accent * 60) * drive * handScale;
  const handRot = wave * (0.01 + accent * 0.9) * drive * handScale;
  return {
    body: {
      shiftPx: motion.shift * 150,
      bouncePx: motion.bounce * 130,
      tiltRad: motion.tilt,
      scale: motion.scale,
    },
    hand: {
      dx: wave * accent * 26 * drive,
      dy: handDy,
      rot: handRot,
    },
    prop: {
      dx: wave * accent * 10 * drive,
      dy: Math.abs(wave) * accent * 14 * drive,
      rot: (member?.prop.rotation ?? 0) + wave * accent * propFactor,
    },
    glow: motion.glow,
  };
}

export interface StageCamera2d {
  x: number;
  y: number;
  scale: number;
  rot: number;
}

export function stageCamera2d(time: number, energy: number, playing: boolean, followX: number | null): StageCamera2d {
  const drive = clamp(safe(energy), 0, 1);
  const drift = cinematicDrift(safe(time), drive, playing);
  const pan = followX === null ? 0 : (followX - 50) * 0.04;
  return {
    x: clamp(drift.x * 1.2 + pan, -2.4, 2.4),
    y: clamp(drift.y * 2.2, -1.2, 1.2),
    scale: 1.02 + drive * 0.04 + (playing ? 0.01 : 0) + (followX === null ? 0 : 0.02),
    rot: drift.x * 0.004,
  };
}

/** 立绘宽高比（宽/高），手臂、乐器和握点都用这同一套归一化坐标。 */
export const BODY_RATIO_2D: Record<BandRole, number> = {
  vocalist: 539 / 1005,
  guitarist: 537 / 994,
  keyboardist: 524 / 1007,
  bassist: 546 / 972,
  drummer: 651 / 988,
};

export interface PropGrip2d {
  /** 握点在乐器图内的横坐标，0-1。 */
  u: number;
  /** 握点在乐器图内的纵坐标，0-1。 */
  v: number;
  /** 手部贴图相对乐器的额外旋转（度）。 */
  rotation: number;
}

export interface PropSlot2d {
  left: number;
  top: number;
  width: number;
  baseRotation: number;
  image: { width: number; height: number };
  grips: { left: PropGrip2d; right: PropGrip2d };
}

/**
 * 乐器槽位。left/top 是乐器中心相对角色宽/高的百分比；
 * grips 是琴颈、琴身、键盘等真实握点在乐器图内的归一化坐标。
 */
export const PROP_SLOTS_2D: Record<BandRole, PropSlot2d> = {
  vocalist: {
    left: 63,
    top: 18,
    width: 15,
    baseRotation: 0.3,
    image: { width: 150, height: 280 },
    grips: {
      left: { u: 0.5, v: 0.5, rotation: 0 },
      right: { u: 0.54, v: 0.72, rotation: -10 },
    },
  },
  guitarist: {
    left: 50,
    top: 40,
    width: 106,
    baseRotation: 0.34,
    image: { width: 660, height: 300 },
    grips: {
      left: { u: 0.36, v: 0.45, rotation: 52 },
      right: { u: 0.78, v: 0.62, rotation: -28 },
    },
  },
  keyboardist: {
    left: 50,
    top: 47,
    width: 88,
    baseRotation: 0,
    image: { width: 620, height: 200 },
    grips: {
      left: { u: 0.28, v: 0.74, rotation: 0 },
      right: { u: 0.72, v: 0.74, rotation: 0 },
    },
  },
  bassist: {
    left: 51,
    top: 40,
    width: 104,
    baseRotation: 0.32,
    image: { width: 720, height: 260 },
    grips: {
      left: { u: 0.4, v: 0.48, rotation: 46 },
      right: { u: 0.78, v: 0.63, rotation: -30 },
    },
  },
  drummer: {
    left: 50,
    top: 52,
    width: 0,
    baseRotation: 0,
    image: { width: 300, height: 220 },
    grips: {
      left: { u: 0.5, v: 0.5, rotation: 0 },
      right: { u: 0.5, v: 0.5, rotation: 0 },
    },
  },
};

export interface GripTarget2d {
  x: number;
  y: number;
  rotation: number;
}

function targetFromPropGrip(role: BandRole, grip: PropGrip2d): GripTarget2d {
  const slot = PROP_SLOTS_2D[role];
  const ratio = BODY_RATIO_2D[role];
  const propHeight = slot.width * ratio * (slot.image.height / slot.image.width);
  const dx = (grip.u - 0.5) * slot.width;
  const dy = (grip.v - 0.5) * propHeight;
  const cos = Math.cos(slot.baseRotation);
  const sin = Math.sin(slot.baseRotation);
  return {
    x: slot.left + dx * cos - (dy / ratio) * sin,
    y: slot.top + dx * ratio * sin + dy * cos,
    rotation: grip.rotation + (slot.baseRotation * 180) / Math.PI,
  };
}

/** 把乐器图内的握点换算成角色宽/高坐标系里的手部位置。 */
export function propGripTarget(role: BandRole, side: "left" | "right"): GripTarget2d {
  return targetFromPropGrip(role, PROP_SLOTS_2D[role].grips[side]);
}

export function noteGripTarget2d(role: BandRole, side: "left" | "right", notes: readonly number[]): GripTarget2d {
  const neutral = propGripTarget(role, side);
  const midiNotes = notes.filter((note) => Number.isInteger(note) && note >= 0 && note <= 127);
  if (midiNotes.length === 0) return neutral;
  const slot = PROP_SLOTS_2D[role];
  if (role === "guitarist" || role === "bassist") {
    if (side !== "left") return neutral;
    const range = role === "bassist" ? [28, 55] : [40, 79];
    const pitches = midiNotes.filter((note) => note >= range[0] && note <= range[1]);
    if (pitches.length === 0) return neutral;
    const pitch = Math.max(...pitches);
    const u = 0.2 + ((pitch - range[0]) / (range[1] - range[0])) * 0.265;
    return targetFromPropGrip(role, { ...slot.grips[side], u, v: 0.56 });
  }
  if (role === "keyboardist") {
    const range = side === "left" ? [48, 63] : [64, 76];
    const pitches = midiNotes.filter((note) => note >= range[0] && note <= range[1]);
    if (pitches.length === 0) return neutral;
    const pitch = side === "left" ? Math.min(...pitches) : Math.max(...pitches);
    const progress = (pitch - range[0]) / (range[1] - range[0]);
    const u = side === "left" ? 0.14 + progress * 0.32 : 0.62 + progress * 0.158;
    return targetFromPropGrip(role, { ...slot.grips[side], u });
  }
  return neutral;
}

export interface GripMotion2d {
  dx: number;
  dy: number;
  rotation: number;
}

export function transformedGripTarget2d(
  role: BandRole,
  side: "left" | "right",
  motion: GripMotion2d,
  memberWidth = 100,
  base = propGripTarget(role, side),
): GripTarget2d {
  const slot = PROP_SLOTS_2D[role];
  const ratio = BODY_RATIO_2D[role];
  const angle = safe(motion.rotation);
  const width = Math.max(1, safe(memberWidth));
  const dx = base.x - slot.left;
  const dy = base.y - slot.top;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: slot.left + dx * cos - (dy / ratio) * sin + (safe(motion.dx) / width) * 100,
    y: slot.top + dx * ratio * sin + dy * cos + (safe(motion.dy) / width) * 100 * ratio,
    rotation: base.rotation + (angle * 180) / Math.PI,
  };
}

export interface HandMotion2d {
  x: number;
  y: number;
  rotation: number;
}

export function handMotion2d(role: BandRole, side: "left" | "right", active: boolean, pulse: number, time: number, energy: number): HandMotion2d {
  const t = safe(time);
  const drive = (active ? 1 : 0.12) * (0.82 + clamp(safe(pulse), 0, 1) * 0.36);
  const member = BAND_MEMBERS.find((candidate) => candidate.role === role);
  const rhythm = member?.persona.motion.rhythm ?? 4.6;
  const phase = side === "left" ? 0 : Math.PI;
  const wave = Math.sin(t * rhythm + phase);
  if (role === "drummer") {
    const strike = Math.max(0, Math.sin(t * rhythm * 1.8 + phase)) ** 2;
    const direction = side === "left" ? 1 : -1;
    return {
      x: direction * (0.55 + strike * 0.9) * drive,
      y: (-1.2 + strike * 4.4) * drive,
      rotation: direction * (0.05 + strike * 0.13) * drive,
    };
  }
  if (role === "keyboardist") {
    return {
      x: 0,
      y: 0,
      rotation: wave * 0.035 * drive,
    };
  }
  if (role === "guitarist" || role === "bassist") {
    const strum = side === "right" ? Math.sin(t * rhythm * 2.15) : Math.sin(t * rhythm * 0.9 + 0.8);
    return {
      x: 0,
      y: 0,
      rotation: strum * (side === "right" ? 0.045 : 0.018) * drive,
    };
  }
  if (role === "vocalist" && side === "right") {
    return { x: 0, y: 0, rotation: wave * 0.015 * drive };
  }
  return { x: wave * 1.1 * drive, y: Math.sin(t * rhythm * 0.75 + 0.6) * 1.25 * drive, rotation: wave * 0.035 * drive };
}

export interface HandPose2d {
  anchor: [number, number];
  target: [number, number];
  rotation: number;
  width: number;
}

export interface MemberHands2d {
  left: HandPose2d;
  right: HandPose2d;
}

function handFromGrip(role: BandRole, side: "left" | "right", anchor: [number, number], width: number): HandPose2d {
  const grip = propGripTarget(role, side);
  return { anchor, target: [grip.x, grip.y], rotation: grip.rotation, width };
}

/** 左右手从袖口到乐器握点的锚点（相对角色宽/高的百分比）。 */
export const HAND_RIGS_2D: Record<BandRole, MemberHands2d> = {
  vocalist: {
    left: { anchor: [17.1, 44.2], target: [18, 48], rotation: 6, width: 19 },
    right: handFromGrip("vocalist", "right", [82.4, 44.2], 18),
  },
  guitarist: {
    left: handFromGrip("guitarist", "left", [11.8, 45.1], 20),
    right: handFromGrip("guitarist", "right", [89.9, 45.1], 20),
  },
  keyboardist: {
    left: handFromGrip("keyboardist", "left", [13.3, 45.4], 18),
    right: handFromGrip("keyboardist", "right", [87.7, 45.4], 18),
  },
  bassist: {
    left: handFromGrip("bassist", "left", [10.9, 45.4], 20),
    right: handFromGrip("bassist", "right", [89, 45.4], 20),
  },
  drummer: {
    left: { anchor: [16, 42.2], target: [34, 53], rotation: 28, width: 17 },
    right: { anchor: [84, 42.2], target: [66, 53], rotation: -28, width: 17 },
  },
};

export function drumstickAngle2d(side: "left" | "right"): number {
  return side === "left" ? 125 : 55;
}

export function posedBodyUrl(role: BandRole): string {
  return `/characters/posed/${role === "drummer" ? "drummer-seated" : role}-body.png`;
}

export function posedHandUrl(role: BandRole, side: "left" | "right"): string {
  return `/characters/posed/${role}-hand-${side === "left" ? "l" : "r"}.png`;
}
