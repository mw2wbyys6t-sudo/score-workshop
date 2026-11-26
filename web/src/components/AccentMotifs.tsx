import { C } from "../theme";

interface Props {
  title: string;
  size?: number;
}

export function Sparkle({ title, size = 32 }: Props) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={title} focusable="false">
      <title>{title}</title>
      <path d="M16 3 l3 9 L28 16 l-9 3 L16 28 l-3-9 L4 16 l9-3 Z" fill={C.accent} opacity="0.8" />
      <circle cx="25" cy="7" r="2" fill={C.primary2} opacity="0.7" />
    </svg>
  );
}

export function SoundRings({ title, size = 40 }: Props) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" role="img" aria-label={title} focusable="false">
      <title>{title}</title>
      <circle cx="20" cy="20" r="5" fill={C.primary} opacity="0.85" />
      <circle cx="20" cy="20" r="11" fill="none" stroke={C.primary} strokeWidth="2" opacity="0.45" />
      <circle cx="20" cy="20" r="17" fill="none" stroke={C.primary2} strokeWidth="2" opacity="0.25" />
    </svg>
  );
}

export function StageBeams({ title, size = 240 }: Props) {
  return (
    <svg width={size} height={size} viewBox="0 0 240 240" role="img" aria-label={title} focusable="false" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
      <title>{title}</title>
      <polygon points="30,0 70,0 130,240 60,240" fill={C.primary} opacity="0.05" />
      <polygon points="120,0 150,0 200,240 140,240" fill={C.primary2} opacity="0.05" />
      <polygon points="190,0 220,0 240,180 210,240" fill={C.accent} opacity="0.04" />
    </svg>
  );
}