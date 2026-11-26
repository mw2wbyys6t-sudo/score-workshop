import { useEffect, useRef } from "react";
import type { MusicalScore } from "../types";
import { drumGridFromEvents, drumGridFromScore, type DrumGridHit } from "../lib/drumGrid";
import { MUSIC_IR_PPQ, type MusicEvent } from "../lib/musicIr";
import { C } from "../theme";

interface Props {
  /** Music IR 鼓事件（优先）；缺省或无鼓事件时回退谱面 GM 音高驱动。 */
  events?: readonly MusicEvent[];
  score?: MusicalScore | null;
  partIndex?: number;
  playheadBeats?: number | null;
  ticksPerColumn?: number;
}

const LABEL_W = 76;
const CELL_W = 28;
const ROW_H = 22;
const TOP = 28;
const MIN_COLUMNS = 8;

function cross(x: number, y: number, key: number, stroke: string): React.ReactNode[] {
  return [
    <line key={key} x1={x - 4} y1={y - 4} x2={x + 4} y2={y + 4} stroke={stroke} strokeWidth={1.6} />,
    <line key={key + 1} x1={x - 4} y1={y + 4} x2={x + 4} y2={y - 4} stroke={stroke} strokeWidth={1.6} />,
  ];
}

/** 鼓谱：DRUM_ARTICULATIONS 片名行 × tick 时间列；鼓=实心符头，镲=×，hi-hat 演奏法附加标记。 */
export default function DrumView({ events, score, partIndex = 0, playheadBeats, ticksPerColumn }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const useEvents = events && events.some((event) => event.type === "drum");
  const layout = useEvents
    ? drumGridFromEvents(events, { ticksPerColumn })
    : score
      ? drumGridFromScore(score, partIndex, { ticksPerColumn })
      : drumGridFromEvents([], { ticksPerColumn });
  const columns = Math.max(layout.columns, MIN_COLUMNS);
  const width = LABEL_W + columns * CELL_W + 20;
  const gridH = layout.rows.length * ROW_H;
  const height = TOP + gridH + 18;

  let cursorX: number | null = null;
  if (playheadBeats != null && playheadBeats >= 0) {
    const playTick = playheadBeats * MUSIC_IR_PPQ;
    if (playTick <= columns * layout.ticksPerColumn) cursorX = LABEL_W + (playTick / layout.ticksPerColumn) * CELL_W;
  }

  useEffect(() => {
    const sc = scrollRef.current;
    if (sc && cursorX != null) sc.scrollLeft = Math.max(0, Math.min(cursorX - sc.clientWidth * 0.5, sc.scrollWidth - sc.clientWidth));
  }, [cursorX]);

  const out: React.ReactNode[] = [];
  let key = 0;
  out.push(<text key={key++} x={12} y={18} fontSize={13} fill={C.ink2}>鼓谱 · 每列 {layout.ticksPerColumn} tick</text>);

  layout.rows.forEach((row, i) => {
    const y = TOP + i * ROW_H + ROW_H / 2;
    out.push(<line key={key++} x1={LABEL_W} x2={width - 12} y1={y} y2={y} stroke={C.line} strokeWidth={1} />);
    out.push(<text key={key++} x={12} y={y + 4} fontSize={11} fill={C.ink2}>{row.label}</text>);
  });

  for (let c = 0; c <= columns; c += 1) {
    const x = LABEL_W + c * CELL_W;
    const isBeat = c % 4 === 0;
    out.push(<line key={key++} x1={x} x2={x} y1={TOP} y2={TOP + gridH} stroke={isBeat ? C.ink3 : C.line} strokeWidth={isBeat ? 1.2 : 1} />);
  }

  const hitGlyph = (hit: DrumGridHit, x: number, y: number): React.ReactNode[] => {
    const row = layout.rows[hit.row];
    const parts: React.ReactNode[] = [];
    if (row.piece === "hi-hat") {
      parts.push(...cross(x, y, key, C.ink));
      key += 2;
      if (row.technique === "open") parts.push(<circle key={key++} cx={x} cy={y - 9} r={3} fill="none" stroke={C.ink} strokeWidth={1.2} />);
      if (row.technique === "loose-closed") parts.push(<circle key={key++} cx={x} cy={y - 9} r={1.6} fill={C.ink} />);
    } else if (row.piece === "ride" || row.piece === "crash") {
      parts.push(...cross(x, y, key, C.ink));
      key += 2;
    } else {
      parts.push(<ellipse key={key++} cx={x} cy={y} rx={5} ry={3.6} fill={C.ink} transform={`rotate(-18 ${x} ${y})`} />);
    }
    return parts;
  };

  layout.hits.forEach((hit) => {
    const x = LABEL_W + hit.column * CELL_W + CELL_W / 2;
    const y = TOP + hit.row * ROW_H + ROW_H / 2;
    const row = layout.rows[hit.row];
    out.push(
      <g key={key++} data-articulation={hit.articulationId} {...(row.piece === "hi-hat" ? { "data-hihat": row.technique } : {})}>
        <title>{`${row.label} · tick ${hit.tick} · 力度 ${hit.velocity}`}</title>
        {hitGlyph(hit, x, y)}
      </g>,
    );
  });

  if (layout.hits.length === 0) {
    out.push(<text key={key++} x={LABEL_W + 16} y={TOP + gridH / 2} fontSize={12} fill={C.ink2}>暂无鼓事件 — 在 3D 舞台点按鼓件，或加载含鼓轨的项目</text>);
  }

  if (cursorX != null) out.push(<line key={key++} data-playhead x1={cursorX} x2={cursorX} y1={TOP - 6} y2={TOP + gridH + 6} stroke={C.accent} strokeWidth={2} />);

  return (
    <div ref={scrollRef} style={{ overflowX: "auto", width: "100%" }}>
      <svg width={width} height={height} style={{ display: "block" }}>{out}</svg>
    </div>
  );
}