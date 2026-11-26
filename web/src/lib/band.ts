import type { StageFocus } from "./ensembleLayout";
import type { Instrument } from "./instrument";

export type BandRole = "vocalist" | "guitarist" | "keyboardist" | "bassist" | "drummer";

export interface BandProp {
  image: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  motion: "strum" | "keys" | "percussion" | "voice";
}

export interface BandMember {
  id: BandRole;
  role: BandRole;
  label: string;
  stageRole: string;
  instrument: Instrument | null;
  image: string;
  gripImage: string;
  prop: BandProp;
  stage: [number, number, number];
  height: number;
  accent: string;
}

export const BAND_MEMBERS: readonly BandMember[] = [
  {
    id: "vocalist",
    role: "vocalist",
    label: "主唱",
    stageRole: "声场中心",
    instrument: null,
    image: "/characters/vocalist.webp",
    gripImage: "/characters/hands/vocalist.webp",
    prop: {
      image: "/characters/props/microphone-prop.svg",
      x: 1.0,
      y: 2.5,
      width: 0.52,
      height: 1.02,
      rotation: 0.18,
      motion: "voice",
    },
    stage: [0, 0, 8.0],
    height: 5.2,
    accent: "#f97316",
  },
  {
    id: "guitarist",
    role: "guitarist",
    label: "吉他手",
    stageRole: "旋律与扫弦",
    instrument: "guitar",
    image: "/characters/guitarist.webp",
    gripImage: "/characters/hands/guitarist.webp",
    prop: {
      image: "/characters/props/guitar-prop.svg",
      x: -0.05,
      y: 2.48,
      width: 3.26,
      height: 1.48,
      rotation: -0.13,
      motion: "strum",
    },
    stage: [-7.4, 0, -2.5],
    height: 5.0,
    accent: "#a855f7",
  },
  {
    id: "keyboardist",
    role: "keyboardist",
    label: "键盘手",
    stageRole: "和声与织体",
    instrument: "piano",
    image: "/characters/keyboardist.webp",
    gripImage: "/characters/hands/keyboardist.webp",
    prop: {
      image: "/characters/props/keytar-prop.svg",
      x: 0,
      y: 2.5,
      width: 2.35,
      height: 0.78,
      rotation: -0.04,
      motion: "keys",
    },
    stage: [-4.6, 0, -6.4],
    height: 4.9,
    accent: "#3b82f6",
  },
  {
    id: "bassist",
    role: "bassist",
    label: "贝斯手",
    stageRole: "低频与律动",
    instrument: "bass",
    image: "/characters/bassist.webp",
    gripImage: "/characters/hands/bassist.webp",
    prop: {
      image: "/characters/props/bass-prop.svg",
      x: 0,
      y: 2.53,
      width: 3.3,
      height: 1.24,
      rotation: -0.12,
      motion: "strum",
    },
    stage: [7.4, 0, -2.5],
    height: 5.0,
    accent: "#ef4444",
  },
  {
    id: "drummer",
    role: "drummer",
    label: "鼓手",
    stageRole: "节拍发动机",
    instrument: "drums",
    image: "/characters/drummer.webp",
    gripImage: "/characters/hands/drummer.webp",
    prop: {
      image: "/characters/props/drumsticks-prop.svg",
      x: 0,
      y: 2.40,
      width: 2.3,
      height: 1.69,
      rotation: 0,
      motion: "percussion",
    },
    stage: [2.4, 0, 3.5],
    height: 5.0,
    accent: "#94a3b8",
  },
];

export function memberForInstrument(instrument: Instrument): BandMember | undefined {
  return BAND_MEMBERS.find((member) => member.instrument === instrument);
}

export function bandMemberVisible(focus: StageFocus, role: BandRole): boolean {
  if (focus === "band") return true;
  return BAND_MEMBERS.find((member) => member.role === role)?.instrument === focus;
}

export interface BandActivity {
  instrument: Instrument;
  activeNotes: readonly number[];
  ensembleNotes?: Partial<Record<Instrument, number[]>> | null;
}

export function bandMemberNotes(role: BandRole, activity: BandActivity): readonly number[] {
  const member = BAND_MEMBERS.find((candidate) => candidate.role === role);
  if (!member) return [];
  if (member.role === "vocalist") {
    if (!activity.ensembleNotes) return [];
    return Object.values(activity.ensembleNotes).flatMap((notes) => notes ?? []);
  }
  if (member.instrument === null) return [];
  if (activity.ensembleNotes) return activity.ensembleNotes[member.instrument] ?? [];
  return member.instrument === activity.instrument ? activity.activeNotes : [];
}

export function bandMemberActive(role: BandRole, activity: BandActivity): boolean {
  return bandMemberNotes(role, activity).length > 0;
}

export interface BandPerformanceMotion {
  bounce: number;
  tilt: number;
  scale: number;
  glow: number;
}

export function bandMemberMotion(
  role: BandRole,
  active: boolean,
  pulse: number,
  time: number,
): BandPerformanceMotion {
  const index = Math.max(0, BAND_MEMBERS.findIndex((candidate) => candidate.role === role));
  const phase = time * 1.25 + index * 1.3;
  if (!active) {
    return {
      bounce: Math.sin(phase) * 0.012,
      tilt: Math.sin(time * 0.8 + index) * 0.0025,
      scale: 1,
      glow: 0.1,
    };
  }
  const strength = role === "drummer" ? 1.3 : role === "guitarist" || role === "bassist" ? 1.05 : role === "keyboardist" ? 0.92 : 0.85;
  const rhythm = role === "drummer" ? 5.8 : role === "vocalist" ? 3.2 : 4.4;
  const direction = index % 2 === 0 ? 1 : -1;
  return {
    bounce: (0.035 + pulse * 0.24) * strength + Math.sin(time * rhythm + index) * 0.022 * strength,
    tilt: (Math.sin(time * rhythm * 0.72 + index) * 0.006 + pulse * 0.018) * direction,
    scale: 1 + pulse * 0.034 * strength + Math.sin(time * 2.1 + index) * 0.0025,
    glow: Math.min(0.9, 0.22 + pulse * 0.5 + Math.sin(time * 3.2 + index) * 0.05),
  };
}
