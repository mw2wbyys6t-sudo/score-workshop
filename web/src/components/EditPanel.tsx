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
  onInsertNote: () => void;
  onInsertRest: () => void;
  onPitch: (midi: number) => void;
  onTimeSignature: (beats: number, beatType: number) => void;
  onKeySignature: (fifths: number) => void;
  onAddMeasure: () => void;
  onDeleteMeasure: () => void;
  canDeleteMeasure: boolean;
}

export default function EditPanel({
  sel, score, onShift, onCycle, onDelete, onUndo, onRedo, canUndo, canRedo,
  onInsertNote, onInsertRest, onPitch, onTimeSignature, onKeySignature,
  onAddMeasure, onDeleteMeasure, canDeleteMeasure,
}: Props) {
  const el = sel && score ? score.parts[sel.p]?.measures[sel.m]?.elements[sel.e] : null;
  const btn = (label: string, onClick: () => void, disabled = false, color?: string, ariaLabel?: string) => (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={onClick}
      disabled={disabled}
      style={{
        background: color ?? C.surface,
        color: disabled ? C.ink3 : color ? "#fff" : C.ink2,
        border: `1.5px solid ${color ?? C.line}`,
        borderRadius: 4,
        padding: "5px 10px",
        fontSize: 12,
        fontWeight: 700,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {label}
    </button>
  );
  const numberInput = (label: string, value: number, min: number, max: number, onCommit: (value: number) => void) => (
    <input
      key={`${label}:${value}`}
      aria-label={label}
      type="number"
      min={min}
      max={max}
      defaultValue={value}
      onBlur={(event) => {
        const next = Number(event.target.value);
        if (Number.isInteger(next)) onCommit(next);
      }}
      style={{ width: 58, border: `1.5px solid ${C.line}`, borderRadius: 4, padding: "4px 6px", background: C.surface, color: C.ink, fontSize: 12 }}
    />
  );
  return (
    <div className="panel" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <span className="micro">编辑</span>
      {el ? (
        <>
          <span style={{ fontSize: 12, color: C.ink, fontWeight: 700 }}>
            {el.is_rest ? "休止" : el.pitches.map(midiToName).join(" ")}
          </span>
          {!el.is_rest && numberInput("音高 MIDI", el.pitches[0] ?? 60, 21, 108, onPitch)}
          {btn("♯ +1", () => onShift(1), el.is_rest)}
          {btn("♭ -1", () => onShift(-1), el.is_rest)}
          {btn("时值", onCycle)}
          {btn("删除", onDelete)}
        </>
      ) : (
        <span style={{ fontSize: 12, color: C.ink2 }}>点选五线谱或简谱音符以编辑</span>
      )}
      {btn("插入音符", onInsertNote, !score, undefined, "插入音符")}
      {btn("插入休止", onInsertRest, !score, undefined, "插入休止")}
      {score && (
        <>
          <span className="micro">拍号</span>
          {numberInput("每小节拍数", score.time_sig.beats, 1, 16, (beats) => onTimeSignature(beats, score.time_sig.beat_type))}
          <span className="micro">/</span>
          <select
            key={`拍号分母:${score.time_sig.beat_type}`}
            aria-label="拍号分母"
            defaultValue={score.time_sig.beat_type}
            onChange={(event) => onTimeSignature(score.time_sig.beats, Number(event.target.value))}
            style={{ width: 58, border: `1.5px solid ${C.line}`, borderRadius: 4, padding: "4px 6px", background: C.surface, color: C.ink, fontSize: 12 }}
          >
            {[1, 2, 4, 8, 16].map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <span className="micro">调号</span>
          {numberInput("调号升降号数", score.key_fifths, -7, 7, onKeySignature)}
          {btn("添加小节", onAddMeasure, false, undefined, "添加小节")}
          {btn("删除小节", onDeleteMeasure, !canDeleteMeasure, undefined, "删除小节")}
        </>
      )}
      <div style={{ width: 1.5, height: 18, background: C.line }} />
      {btn("撤销", onUndo, !canUndo)}
      {btn("重做", onRedo, !canRedo)}
    </div>
  );
}
