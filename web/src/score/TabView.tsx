import { useEffect, useRef } from "react";
import type { MusicalScore, ElementFingering } from "../types";
import { editKey, flatElementIndex } from "./scoreEdit";
import { C } from "../theme";

interface Props {
  score: MusicalScore;
  partIndex?: number;
  fingering: ElementFingering[];
  onSelect?: (p: number, m: number, e: number) => void;
  selected?: { p: number; m: number; e: number } | null;
  editedKeys?: Set<string>;
  playheadBeats?: number | null;
}

const CELL = 56;
const LINE_GAP = 14;
const TOP = 34;
const ROW_H = TOP + 5 * LINE_GAP + 30;

export default function TabView({ score, partIndex = 0, fingering, onSelect, selected, editedKeys, playheadBeats }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  if (!score.parts.length) return null;
  const p = Math.min(partIndex, score.parts.length - 1);
  const measures = score.parts[p].measures;

  let cells = 0;
  measures.forEach((m) => (cells += m.elements.length + 1));
  const width = cells * CELL + 60;

  const out: React.ReactNode[] = [];
  let key = 0;
  let x = 40;

  out.push(<text key={key++} x={12} y={20} fontSize={13} fill={C.ink2}>TAB{score.parts.length > 1 ? ` · ${score.parts[p].name}` : ""}</text>);
  // 六条弦线（1=高音E 在上）
  for (let s = 0; s < 6; s++) {
    out.push(<line key={key++} x1={30} x2={width - 20} y1={TOP + s * LINE_GAP} y2={TOP + s * LINE_GAP} stroke={C.ink3} strokeWidth={1} />);
    out.push(<text key={key++} x={12} y={TOP + s * LINE_GAP + 4} fontSize={10} fill={C.ink2}>{["e", "B", "G", "D", "A", "E"][s]}</text>);
  }

  let cursorX: number | null = null;
  if (playheadBeats != null && playheadBeats >= 0) {
    let bx = 40, acc = 0;
    outer: for (const m of measures) {
      for (const el of m.elements) {
        const b = el.duration_divisions / score.divisions;
        if (playheadBeats < acc + b) { cursorX = bx + ((playheadBeats - acc) / b) * CELL; break outer; }
        acc += b; bx += CELL;
      }
      bx += CELL * 0.5;
    }
  }

  measures.forEach((m, mi) => {
    m.elements.forEach((el, ei) => {
      const isSel = selected && selected.p === p && selected.m === mi && selected.e === ei;
      const isEdited = editedKeys?.has(editKey(p, mi, ei));
      const gx = x;
      const flat = flatElementIndex(score, p, mi, ei);
      const fn = fingering[flat]?.notes ?? [];
      const group: React.ReactNode[] = [];
      if (isSel) group.push(<rect key={key++} x={gx - 16} y={TOP - 12} width={32} height={5 * LINE_GAP + 24} rx={6} fill={C.primarySoft} stroke={C.primary} strokeWidth={1.2} />);
      if (!el.is_rest) {
        for (const n of fn) {
          if (n.string == null || n.fret == null) continue;
          const y = TOP + (n.string - 1) * LINE_GAP;
          group.push(<rect key={key++} x={gx - 8} y={y - 8} width={16} height={16} fill={C.surface} />);
          group.push(<text key={key++} x={gx} y={y + 4} fontSize={12} fontWeight={700} fill={C.ink} textAnchor="middle">{n.fret}</text>);
        }
      }
      if (isEdited) group.push(<circle key={key++} cx={gx + 12} cy={TOP - 14} r={3} fill={C.amber} />);
      out.push(
        <g key={key++} onClick={onSelect ? () => onSelect(p, mi, ei) : undefined} style={{ cursor: onSelect ? "pointer" : "default" }}>
          <rect x={gx - 16} y={TOP - 12} width={32} height={5 * LINE_GAP + 24} fill="transparent" />
          {group}
        </g>,
      );
      x += CELL;
    });
    out.push(<line key={key++} x1={x} x2={x} y1={TOP - 12} y2={TOP + 5 * LINE_GAP + 12} stroke={C.ink} strokeWidth={1.4} />);
    x += CELL * 0.5;
  });

  if (cursorX != null) out.push(<line key={key++} x1={cursorX} x2={cursorX} y1={TOP - 14} y2={TOP + 5 * LINE_GAP + 14} stroke={C.accent} strokeWidth={2} />);

  useEffect(() => {
    const sc = scrollRef.current;
    if (sc && cursorX != null) sc.scrollLeft = Math.max(0, Math.min(cursorX - sc.clientWidth * 0.5, sc.scrollWidth - sc.clientWidth));
  }, [cursorX]);

  return (
    <div ref={scrollRef} style={{ overflowX: "auto", width: "100%" }}>
      <svg width={width} height={ROW_H} style={{ display: "block" }}>{out}</svg>
    </div>
  );
}