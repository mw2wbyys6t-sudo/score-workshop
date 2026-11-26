import { C } from "../theme";

interface Props {
  title: string;
  size?: number;
}

export default function NoteSprite({ title, size = 48 }: Props) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={title} focusable="false">
      <title>{title}</title>
      <g fill={C.primary}>
        <ellipse cx="13" cy="35" rx="7" ry="5.2" transform="rotate(-18 13 35)" />
        <ellipse cx="35" cy="31" rx="7" ry="5.2" transform="rotate(-18 35 31)" />
        <rect x="18.5" y="13" width="3" height="22" rx="1.5" />
        <rect x="40.5" y="9" width="3" height="22" rx="1.5" />
        <path d="M18.5 13 L43.5 9 L43.5 15 L18.5 19 Z" />
      </g>
      <path d="M9 8 l1.6 4.2 L15 13.8 l-4.4 1.6 L9 19.6 l-1.6-4.2 L3 13.8 l4.4-1.6 Z" fill={C.accent} opacity="0.85" />
    </svg>
  );
}