import { C } from "../theme";
import type { MusicalScore } from "../types";
import { midiToName } from "../lib/music";

interface Props {
  sel: { p: number; m: number; e: number } | null;
  score: MusicalScore | null;
  onShift: (d: number) => void;
  onCycle: () => void;
  onDelete: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

export default function EditPanel({ sel, score, onShift, onCycle, onDelete, onUndo, onRedo, canUndo, canRedo }: Props) {
  const el = sel && score ? score.parts[sel.p]?.measures[sel.m]?.elements[sel.e] : null;
  const btn = (label: string, onClick: () => void, disabled = false, color?: string) => (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        background: color ?? C.surface,
        color: disabled ? C.ink3 : color ? "#fff" : C.ink2,
        border: `1.5px solid ${color ?? C.line}`,
        borderRadius: 8,
        padding: "5px 10px",
        fontSize: 12,
        fontWeight: 700,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {label}
    </button>
  );
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "8px 14px",
        background: C.surface,
        border: `1.5px solid ${C.line}`,
        borderRadius: 12,
      }}
    >
      <span style={{ fontSize: 11, fontWeight: 700, color: C.ink3, letterSpacing: 1 }}>编辑</span>
      {el ? (
        <>
          <span style={{ fontSize: 12, color: C.ink, fontWeight: 700 }}>
            {el.is_rest ? "休止" : el.pitches.map(midiToName).join(" ")}
          </span>
          {btn("♯ +1", () => onShift(1), el.is_rest)}
          {btn("♭ -1", () => onShift(-1), el.is_rest)}
          {btn("时值", onCycle)}
          {btn("删除", onDelete, false, C.accent)}
        </>
      ) : (
        <span style={{ fontSize: 12, color: C.ink3 }}>点简谱音符以编辑</span>
      )}
      <div style={{ width: 1.5, height: 18, background: C.line }} />
      {btn("撤销", onUndo, !canUndo)}
      {btn("重做", onRedo, !canRedo)}
    </div>
  );
}