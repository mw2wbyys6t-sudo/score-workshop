// 设计系统 tokens —— 现代浅色（Linear/Stripe 式），靛蓝→紫主渐变 + 珊瑚强调。
export const C = {
  paper: "#F6F7FB",
  surface: "#FFFFFF",
  ink: "#0F1222",
  ink2: "#5A5F73",
  ink3: "#9AA0B4",
  line: "#E7E9F2",
  primary: "#4F46E5",
  primary2: "#8B5CF6",
  primarySoft: "#EEF0FF",
  accent: "#FF5C7A",
  accentSoft: "#FFE9EE",
  accentText: "#BE123C",
  success: "#10B981",
  successSoft: "#E7F8F2",
  successText: "#047857",
  violet: "#8B5CF6",
  violetSoft: "#F1EBFF",
  amber: "#F59E0B",
  amberSoft: "#FFF4E0",
  wood: "#DDAE80",
  woodDark: "#A9763F",
  metal: "#DCE0EC",
  metalDark: "#98A0B8",
  glass: "rgba(255,255,255,.72)",
  stageBackdrop:
    "radial-gradient(70% 60% at 18% 0%, rgba(99,102,241,.10) 0%, transparent 60%), radial-gradient(60% 50% at 85% 10%, rgba(139,92,246,.08) 0%, transparent 60%), #F8F9FF",
  brandBand: "linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)",
} as const;

export const radius = { card: 20, control: 12, pill: 999 } as const;

export const grad = {
  primary: "linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)",
  stage: "radial-gradient(120% 90% at 20% 0%, #EEF0FF 0%, #F8F9FF 45%, #FDFDFF 100%)",
  ambient:
    "radial-gradient(60% 50% at 8% 0%, rgba(99,102,241,.07) 0%, transparent 60%), radial-gradient(50% 40% at 96% 8%, rgba(139,92,246,.06) 0%, transparent 60%), #F6F7FB",
};

export const shadow = {
  card: "0 1px 2px rgba(15,18,34,.04), 0 12px 32px -12px rgba(15,18,34,.12)",
  lift: "0 2px 4px rgba(15,18,34,.06), 0 16px 40px -12px rgba(79,70,229,.25)",
  pop: "0 8px 24px -8px rgba(15,18,34,.18)",
};

export const ease = "cubic-bezier(.4,0,.2,1)";