import { useEffect, useRef } from "react";
import type { MusicalScore } from "../types";
import { BASS_TAB_LABELS, bassTabFromScore } from "../lib/bassTab";
import { MUSIC_IR_PPQ } from "../lib/musicIr";
import { editKey } from "./scoreEdit";
import { C } from "../theme";

interface Props {
  score: MusicalScore;
  partIndex?: number;
  onSelect?: (p: number, m: number, e: number) => void;
  selected?: { p: number; m: number; e: number } | null;
  editedKeys?: Set<string>;
  playheadBeats?: number | null;
}

const CELL = 56;
const LINE_GAP = 16;
const TOP = 34;
const ROW_H = TOP + 3 * LINE_GAP + 30;

/** 贝斯四线 TAB：G/D/A/E 自上而下，品数来自 lib/bassTab（复用 bass 指法映射）。 */
export default function BassTabView({ score, partIndex = 0, onSelect, selected, editedKeys, playheadBeats }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const cells = bassTabFromScore(score, partIndex);
  const p = score.parts.length ? Math.min(Math.max(0, partIndex), score.parts.length - 1) : 0;

  const positions: number[] = [];
  let x = 40;
  cells.forEach((cell, i) => {
    if (i > 0 && cell.m !== cells[i - 1].m) x += CELL * 0.5;
    positions.push(x);
    x += CELL;
  });
  const width = x + 40;

  let cursorX: number | null = null;
  if (playheadBeats != null && playheadBeats >= 0) {
    const playTick = playheadBeats * MUSIC_IR_PPQ;
    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i];
      if (cell.durationTicks > 0 && playTick >= cell.tick && playTick < cell.tick + cell.durationTicks) {
        cursorX = positions[i] + ((playTick - cell.tick) / cell.durationTicks) * CELL;
        break;
      }
    }
  }

  useEffect(() => {
    const sc = scrollRef.current;
    if (sc && cursorX != null) sc.scrollLeft = Math.max(0, Math.min(cursorX - sc.clientWidth * 0.5, sc.scrollWidth - sc.clientWidth));
  }, [cursorX]);

  if (!cells.length) return null;

  const out: React.ReactNode[] = [];
  let key = 0;
  out.push(<text key={key++} x={12} y={20} fontSize={13} fill={C.ink2}>TAB{score.parts.length > 1 ? ` · ${score.parts[p].name}` : ""}</text>);
  for (let s = 0; s < 4; s += 1) {
    out.push(<line key={key++} x1={30} x2={width - 20} y1={TOP + s * LINE_GAP} y2={TOP + s * LINE_GAP} stroke={C.ink3} strokeWidth={1} />);
    out.push(<text key={key++} x={12} y={TOP + s * LINE_GAP + 4} fontSize={10} fill={C.ink2}>{BASS_TAB_LABELS[s]}</text>);
  }

  cells.forEach((cell, i) => {
    const gx = positions[i];
    if (i > 0 && cell.m !== cells[i - 1].m) {
      out.push(<line key={key++} x1={gx - CELL * 0.25} x2={gx - CELL * 0.25} y1={TOP - 12} y2={TOP + 3 * LINE_GAP + 12} stroke={C.ink} strokeWidth={1.4} />);
    }
    const isSel = selected && selected.p === cell.p && selected.m === cell.m && selected.e === cell.e;
    const isEdited = editedKeys?.has(editKey(cell.p, cell.m, cell.e));
    const group: React.ReactNode[] = [];
    if (isSel) group.push(<rect key={key++} data-selected x={gx - 16} y={TOP - 12} width={32} height={3 * LINE_GAP + 24} rx={6} fill={C.primarySoft} stroke={C.primary} strokeWidth={1.2} />);
    for (const note of cell.notes) {
      const y = TOP + (note.string - 1) * LINE_GAP;
      group.push(<rect key={key++} x={gx - 8} y={y - 8} width={16} height={16} fill={C.surface} />);
      group.push(<text key={key++} x={gx} y={y + 4} fontSize={12} fontWeight={700} fill={C.ink} textAnchor="middle">{note.fret}</text>);
    }
    if (cell.rejected.length > 0) {
      group.push(
        <text key={key++} data-rejected x={gx} y={TOP + 3 * LINE_GAP + 22} fontSize={10} fill={C.amber} textAnchor="middle">
          <title>{`超出贝斯音域：${cell.rejected.join(", ")}`}</title>
          !{cell.rejected.length}
        </text>,
      );
    }
    if (isEdited) group.push(<circle key={key++} data-edited cx={gx + 12} cy={TOP - 14} r={3} fill={C.amber} />);
    out.push(
      <g key={key++} onClick={onSelect ? () => onSelect(cell.p, cell.m, cell.e) : undefined} style={{ cursor: onSelect ? "pointer" : "default" }}>
        <rect x={gx - 16} y={TOP - 12} width={32} height={3 * LINE_GAP + 24} fill="transparent" />
        {group}
      </g>,
    );
  });
  out.push(<line key={key++} x1={x - CELL * 0.25} x2={x - CELL * 0.25} y1={TOP - 12} y2={TOP + 3 * LINE_GAP + 12} stroke={C.ink} strokeWidth={1.4} />);

  if (cursorX != null) out.push(<line key={key++} data-playhead x1={cursorX} x2={cursorX} y1={TOP - 14} y2={TOP + 3 * LINE_GAP + 14} stroke={C.accent} strokeWidth={2} />);

  return (
    <div ref={scrollRef} style={{ overflowX: "auto", width: "100%" }}>
      <svg width={width} height={ROW_H} style={{ display: "block" }}>{out}</svg>
    </div>
  );
}