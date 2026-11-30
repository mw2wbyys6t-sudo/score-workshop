import type { StageFocus } from "./ensembleLayout";
import { INSTRUMENT_NAMES, type Instrument } from "./instrument";

export type BandRole = "vocalist" | "guitarist" | "keyboardist" | "bassist" | "drummer";

export type PersonaBrand = "Gemini" | "DeepSeek" | "Claude" | "GPT" | "Grok";

export interface PersonaMotion {
  idleBounce: number;
  activeBounce: number;
  idleTilt: number;
  activeTilt: number;
  rhythm: number;
  shift: number;
  propAccent: number;
}

export interface PersonaVoiceProfile {
  rate: number;
  pitch: number;
  volume: number;
  hints: readonly string[];
  line: string;
  style: string;
}

export interface PersonaSource {
  label: string;
  url: string;
}

export interface PersonaProfile {
  brand: PersonaBrand;
  trait: string;
  stageDirection: string;
  voiceStyle: string;
  motion: PersonaMotion;
  voice: PersonaVoiceProfile;
  source: PersonaSource;
}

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
  name: string;
  stageRole: string;
  instrument: Instrument | null;
  image: string;
  gripImage: string;
  prop: BandProp;
  stage: [number, number, number];
  height: number;
  accent: string;
  persona: PersonaProfile;
}

export const BAND_MEMBERS: readonly BandMember[] = [
  {
    id: "vocalist",
    role: "vocalist",
    label: "主唱",
    name: "Claude",
    stageRole: "坦率领唱",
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
    accent: "#F24AA6",
    persona: {
      brand: "Claude",
      trait: "温暖、审慎、坦率",
      stageDirection: "呼吸先行，手势收着，用停顿和眼神把乐句交给听众。",
      voiceStyle: "温暖、沉静、略慢的中音",
      motion: {
        idleBounce: 0.013,
        activeBounce: 0.048,
        idleTilt: 0.008,
        activeTilt: 0.02,
        rhythm: 3.4,
        shift: 0.025,
        propAccent: 0.035,
      },
      voice: {
        rate: 0.9,
        pitch: 0.96,
        volume: 0.92,
        hints: ["Huihui", "Serena", "Samantha"],
        line: "别急，我在听。你想留下的是哪一句？",
        style: "沉思后开口，停顿清晰",
      },
      source: {
        label: "Claude's new constitution · Anthropic",
        url: "https://www.anthropic.com/news/claude-new-constitution",
      },
    },
  },
  {
    id: "guitarist",
    role: "guitarist",
    label: "吉他手",
    name: "Gemini",
    stageRole: "多模态探索者",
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
    accent: "#E33B27",
    persona: {
      brand: "Gemini",
      trait: "好奇、明亮、爱换角度",
      stageDirection: "先用短句试探，再把听见的色彩接成下一段即兴。",
      voiceStyle: "明亮、亲近、带笑意的中高音",
      motion: {
        idleBounce: 0.018,
        activeBounce: 0.06,
        idleTilt: 0.012,
        activeTilt: 0.03,
        rhythm: 5.2,
        shift: 0.065,
        propAccent: 0.08,
      },
      voice: {
        rate: 1.06,
        pitch: 1.12,
        volume: 0.95,
        hints: ["Yaoyao", "Zira", "Huihui"],
        line: "先给我一个想法，我把它变成下一段旋律。",
        style: "轻盈、好奇、句尾上扬",
      },
      source: {
        label: "Google Gemini · 产品页",
        url: "https://blog.google/products/gemini/",
      },
    },
  },
  {
    id: "keyboardist",
    role: "keyboardist",
    label: "键盘手",
    name: "DeepSeek",
    stageRole: "推理节拍",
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
    accent: "#25E6D2",
    persona: {
      brand: "DeepSeek",
      trait: "冷静、精确、结构先行",
      stageDirection: "少动作多信息，用稳定琶音把每一次转折提前算好。",
      voiceStyle: "偏低、克制、句子短而准确",
      motion: {
        idleBounce: 0.008,
        activeBounce: 0.038,
        idleTilt: 0.0035,
        activeTilt: 0.01,
        rhythm: 4.2,
        shift: 0.015,
        propAccent: 0.025,
      },
      voice: {
        rate: 0.92,
        pitch: 0.82,
        volume: 0.9,
        hints: ["Kangkang", "Yunxi", "David"],
        line: "把问题拆开，一拍一拍推清楚。",
        style: "低而稳，几乎不留装饰音",
      },
      source: {
        label: "DeepSeek-V4 Preview · DeepSeek",
        url: "https://www.deepseek.com/en/news/v4-preview/",
      },
    },
  },
  {
    id: "bassist",
    role: "bassist",
    label: "贝斯手",
    name: "Grok",
    stageRole: "叛逆低频",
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
    accent: "#F2B84B",
    persona: {
      brand: "Grok",
      trait: "机智、带刺、爱反问",
      stageDirection: "在正拍后面轻轻拖半步，用一个切分音把笑意藏进低频。",
      voiceStyle: "低沉、干脆、带一点坏笑",
      motion: {
        idleBounce: 0.02,
        activeBounce: 0.06,
        idleTilt: 0.017,
        activeTilt: 0.036,
        rhythm: 5.7,
        shift: 0.06,
        propAccent: 0.075,
      },
      voice: {
        rate: 1.1,
        pitch: 0.88,
        volume: 0.94,
        hints: ["Kangkang", "David", "Guy"],
        line: "想听真话？可以，但这段低频不负责客气。",
        style: "干、快、带一点冷幽默",
      },
      source: {
        label: "Announcing Grok · xAI",
        url: "https://x.ai/news/grok",
      },
    },
  },
  {
    id: "drummer",
    role: "drummer",
    label: "鼓手",
    name: "GPT",
    stageRole: "自适应节拍",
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
    accent: "#D9D6CC",
    persona: {
      brand: "GPT",
      trait: "清晰、稳定、可适配",
      stageDirection: "把主拍压实，遇到转折再补一个干净、不过量的过门。",
      voiceStyle: "中性、清楚、节奏匀称",
      motion: {
        idleBounce: 0.011,
        activeBounce: 0.062,
        idleTilt: 0.006,
        activeTilt: 0.018,
        rhythm: 4.8,
        shift: 0.02,
        propAccent: 0.1,
      },
      voice: {
        rate: 1.0,
        pitch: 1.0,
        volume: 0.94,
        hints: ["Huihui", "Kangkang", "Yaoyao"],
        line: "你继续，我会把节奏和结构守住。",
        style: "平稳、可适配、不过分戏剧化",
      },
      source: {
        label: "ChatGPT 发布说明 · 个性 · OpenAI",
        url: "https://help.openai.com/zh-hans-cn/articles/6825453-chatgpt-%E5%8F%91%E5%B8%83%E8%AF%B4%E6%98%8E",
      },
    },
  },
];

export function memberForInstrument(instrument: Instrument): BandMember | undefined {
  return BAND_MEMBERS.find((member) => member.instrument === instrument);
}

export const BAND_LINEUP: readonly BandMember[] = [
  BAND_MEMBERS.find((member) => member.role === "guitarist")!,
  BAND_MEMBERS.find((member) => member.role === "keyboardist")!,
  BAND_MEMBERS.find((member) => member.role === "vocalist")!,
  BAND_MEMBERS.find((member) => member.role === "drummer")!,
  BAND_MEMBERS.find((member) => member.role === "bassist")!,
];

export function memberLearnLabel(member: BandMember): string {
  if (member.instrument === null) return `听 ${member.name} 领唱合奏`;
  return `跟 ${member.name} 练${INSTRUMENT_NAMES[member.instrument]}`;
}

export function memberStudioHash(member: BandMember): string {
  if (member.instrument === null) return "#studio?view=workspace";
  return `#studio?instrument=${member.instrument}&view=learn`;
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
  shift: number;
}

export function bandMemberMotion(
  role: BandRole,
  active: boolean,
  pulse: number,
  time: number,
  energy = 0,
): BandPerformanceMotion {
  const index = Math.max(0, BAND_MEMBERS.findIndex((candidate) => candidate.role === role));
  const member = BAND_MEMBERS[index];
  const motion = member?.persona.motion ?? {
    idleBounce: 0.012,
    activeBounce: 0.05,
    idleTilt: 0.003,
    activeTilt: 0.015,
    rhythm: 4.4,
    shift: 0.02,
    propAccent: 0.04,
  };
  const phase = time * 1.25 + index * 1.3;
  const direction = index % 2 === 0 ? 1 : -1;
  const drive = Math.min(1, Math.max(0, Number.isFinite(energy) ? energy : 0));
  if (!active) {
    return {
      bounce: Math.sin(phase) * motion.idleBounce,
      tilt: Math.sin(time * 0.8 + index) * motion.idleTilt,
      scale: 1,
      glow: 0.1,
      shift: Math.sin(time * 0.55 + index) * motion.shift * 0.35 * (1 + drive * 0.3),
    };
  }
  return {
    bounce: Math.sin(time * motion.rhythm + index) * motion.activeBounce * (0.45 + pulse * 0.35 + drive * 0.25),
    tilt: (Math.sin(time * motion.rhythm * 0.72 + index) * motion.activeTilt * 0.6 + pulse * motion.activeTilt) * direction * (1 + drive * 0.45),
    scale: 1 + pulse * motion.activeBounce * 0.65 + drive * 0.008 + Math.sin(time * 2.1 + index) * 0.0025,
    glow: Math.min(0.95, 0.22 + pulse * 0.5 + drive * 0.12 + Math.sin(time * 3.2 + index) * 0.05),
    shift: Math.sin(time * 0.95 + index) * motion.shift + pulse * motion.shift * 0.35 * direction + drive * 0.12 * direction,
  };
}
