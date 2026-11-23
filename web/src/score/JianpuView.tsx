import { useEffect, useRef } from "react";
import type { MusicalScore } from "../types";
import { midiToJianpu, durationLines } from "./jianpu";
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
const ROW_H = 110;

export default function JianpuView({ score, partIndex = 0, onSelect, selected, editedKeys, playheadBeats }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  if (!score.parts.length) return null;
  const p = Math.min(partIndex, score.parts.length - 1);
  const measures = score.parts[p].measures;

  // 播放光标 x：按元素时值累计拍数定位
  let cursorX: number | null = null;
  if (playheadBeats != null && playheadBeats >= 0) {
    let bx = 40;
    let acc = 0;
    outer: for (const m of measures) {
      for (const el of m.elements) {
        const b = el.duration_divisions / score.divisions;
        if (playheadBeats < acc + b) {
          cursorX = bx + ((playheadBeats - acc) / b) * CELL;
          break outer;
        }
        acc += b;
        bx += CELL;
      }
      bx += CELL * 0.5;
    }
    if (cursorX == null) cursorX = bx;
  }
  useEffect(() => {
    const sc = scrollRef.current;
    if (sc && cursorX != null) {
      sc.scrollLeft = Math.max(0, Math.min(cursorX - sc.clientWidth * 0.5, sc.scrollWidth - sc.clientWidth));
    }
  }, [cursorX]);

  let cells = 0;
  measures.forEach((m) => (cells += m.elements.length + 1));
  const width = cells * CELL + 60;

  const out: React.ReactNode[] = [];
  let x = 40;
  let key = 0;

  out.push(
    <text key={key++} x={12} y={20} fontSize={13} fill={C.ink2}>
      1=C {score.time_sig.beats}/{score.time_sig.beat_type}
      {score.parts.length > 1 ? ` · ${score.parts[p].name}` : ""}
    </text>
  );

  // 当前小节高亮
  const bpb = score.time_sig.beats;
  const curMeasure = playheadBeats != null ? Math.min(Math.floor(playheadBeats / bpb), measures.length - 1) : null;
  {
    let mx = 40;
    measures.forEach((m, mi) => {
      const w = m.elements.length * CELL + CELL * 0.5;
      if (curMeasure === mi) out.push(<rect key={key++} x={mx - 14} y={24} width={w} height={70} rx={8} fill={C.primarySoft} opacity={0.5} />);
      mx += w;
    });
  }

  measures.forEach((m, mi) => {
    m.elements.forEach((el, ei) => {
      const { under, dashes, dot } = durationLines(el.duration_divisions);
      const cy = 60;
      const isSel = selected && selected.p === p && selected.m === mi && selected.e === ei;
      const isEdited = editedKeys?.has(editKey(p, mi, ei));
      const gx = x;
      const group: React.ReactNode[] = [];
      if (isSel) {
        group.push(
          <rect key={key++} x={gx - 20} y={26} width={40} height={64} rx={8} fill={C.primarySoft} stroke={C.primary} strokeWidth={1.5} />
        );
      }
      if (el.is_rest) {
        group.push(
          <text key={key++} x={gx} y={cy} fontSize={24} fill={C.ink} textAnchor="middle" fontFamily="Georgia, serif">0</text>
        );
      } else {
        el.pitches.forEach((p, pi) => {
          const j = midiToJianpu(p, score.key_fifths);
          const y = cy - (pi - (el.pitches.length - 1) / 2) * 22;
          if (j.accidental) {
            group.push(
              <text key={key++} x={gx - 14} y={y} fontSize={14} fill={C.ink} textAnchor="middle">
                {j.accidental === "#" ? "♯" : "♭"}
              </text>
            );
          }
          group.push(
            <text key={key++} x={gx} y={y} fontSize={24} fill={C.ink} textAnchor="middle" fontFamily="Georgia, serif">
              {j.digit}
            </text>
          );
          for (let d = 0; d < Math.abs(j.octaveDots); d++) {
            const dy = j.octaveDots > 0 ? y - 26 - d * 7 : y + 8 + d * 7;
            group.push(<circle key={key++} cx={gx} cy={dy} r={2.4} fill={C.ink} />);
          }
        });
      }
      for (let u = 0; u < under; u++) {
        group.push(
          <line key={key++} x1={gx - 10} x2={gx + 10} y1={cy + 8 + u * 5} y2={cy + 8 + u * 5} stroke={C.ink} strokeWidth={1.6} />
        );
      }
      for (let d = 0; d < dashes; d++) {
        group.push(
          <line key={key++} x1={gx + 14 + d * 12} x2={gx + 24 + d * 12} y1={cy - 8} y2={cy - 8} stroke={C.ink} strokeWidth={1.6} />
        );
      }
      if (dot) group.push(<circle key={key++} cx={gx + 14} cy={cy - 8} r={2.4} fill={C.ink} />);
      if (isEdited) group.push(<circle key={key++} cx={gx + 16} cy={30} r={3} fill={C.amber} />);
      if (el.tie_start && !el.is_rest) {
        group.push(<path key={key++} d={`M ${gx} 34 Q ${gx + CELL / 2} 24 ${gx + CELL} 34`} fill="none" stroke={C.ink} strokeWidth={1.4} />);
      }

      out.push(
        <g
          key={key++}
          onClick={onSelect ? () => onSelect(p, mi, ei) : undefined}
          style={{ cursor: onSelect ? "pointer" : "default" }}
        >
          {/* 透明命中区 */}
          <rect x={gx - 20} y={26} width={40} height={64} fill="transparent" />
          {group}
        </g>
      );
      x += CELL;
    });
    out.push(<line key={key++} x1={x} x2={x} y1={30} y2={84} stroke={C.ink} strokeWidth={1.6} />);
    x += CELL * 0.5;
  });

  if (cursorX != null) {
    out.push(<line key={key++} x1={cursorX} x2={cursorX} y1={26} y2={90} stroke={C.accent} strokeWidth={2} />);
  }

  return (
    <div ref={scrollRef} style={{ overflowX: "auto", width: "100%" }}>
      <svg width={width} height={ROW_H} style={{ display: "block" }}>
        {out}
      </svg>
    </div>
  );
}