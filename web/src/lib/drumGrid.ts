// 鼓谱纯布局：DRUM_ARTICULATIONS 片名行 × 时间列（tick 网格）。
// 事件驱动（Music IR drum 事件）或谱面驱动（GM 打击乐音高）二选一；hi-hat 三种演奏法各占一行。
import type { MusicalScore } from "../types";
import { DRUM_ARTICULATIONS, DRUM_GM_MIDI, drumArticulationFromGm, type DrumPiece, type DrumTechnique } from "./drumKit";
import { MUSIC_IR_PPQ, type MusicEvent } from "./musicIr";

/** 默认时间列宽 = 16 分音符（PPQ480 下 120 tick）。 */
export const DRUM_GRID_TICKS_PER_COLUMN = 120;

export interface DrumGridRow {
  id: string;
  label: string;
  piece: DrumPiece;
  technique: DrumTechnique;
  gmMidi: number;
}

export interface DrumGridHit {
  eventId: string;
  articulationId: string;
  row: number;
  tick: number;
  durationTicks: number;
  velocity: number;
  column: number;
}

export interface DrumGridLayout {
  rows: DrumGridRow[];
  ticksPerColumn: number;
  columns: number;
  totalTicks: number;
  hits: DrumGridHit[];
}

export interface DrumGridOptions {
  ticksPerColumn?: number;
}

const ROWS: DrumGridRow[] = DRUM_ARTICULATIONS.map((articulation) => ({
  id: articulation.id,
  label: articulation.label,
  piece: articulation.piece,
  technique: articulation.technique,
  gmMidi: DRUM_GM_MIDI[articulation.id] ?? 0,
}));

function buildLayout(hits: DrumGridHit[], ticksPerColumn: number): DrumGridLayout {
  const totalTicks = hits.reduce((max, hit) => Math.max(max, hit.tick + hit.durationTicks), 0);
  return {
    rows: ROWS,
    ticksPerColumn,
    columns: Math.ceil(totalTicks / ticksPerColumn),
    totalTicks,
    hits,
  };
}

/** Music IR 事件 → 网格；仅 drum 事件参与，未知演奏法跳过，列 = floor(tick / ticksPerColumn)。 */
export function drumGridFromEvents(events: readonly MusicEvent[], opts: DrumGridOptions = {}): DrumGridLayout {
  const ticksPerColumn = opts.ticksPerColumn && opts.ticksPerColumn > 0 ? opts.ticksPerColumn : DRUM_GRID_TICKS_PER_COLUMN;
  const hits: DrumGridHit[] = [];
  for (const event of events) {
    if (event.type !== "drum") continue;
    const row = ROWS.findIndex((candidate) => candidate.piece === event.piece && candidate.technique === event.technique);
    if (row < 0) continue;
    hits.push({
      eventId: event.id,
      articulationId: ROWS[row].id,
      row,
      tick: event.tick,
      durationTicks: event.durationTicks,
      velocity: event.velocity,
      column: Math.floor(event.tick / ticksPerColumn),
    });
  }
  hits.sort((a, b) => a.tick - b.tick || a.row - b.row);
  return buildLayout(hits, ticksPerColumn);
}

/** MusicalScore → 网格：GM 打击乐音高反查演奏法；非鼓音高/休止忽略，tick 按 divisions 累计。 */
export function drumGridFromScore(score: MusicalScore, partIndex = 0, opts: DrumGridOptions = {}): DrumGridLayout {
  const ticksPerColumn = opts.ticksPerColumn && opts.ticksPerColumn > 0 ? opts.ticksPerColumn : DRUM_GRID_TICKS_PER_COLUMN;
  const hits: DrumGridHit[] = [];
  if (score.parts.length > 0) {
    const p = Math.min(Math.max(0, partIndex), score.parts.length - 1);
    const divisions = score.divisions > 0 ? score.divisions : 12;
    let accDiv = 0;
    score.parts[p].measures.forEach((measure, mi) => {
      measure.elements.forEach((element, ei) => {
        const tick = Math.round((accDiv * MUSIC_IR_PPQ) / divisions);
        const durationTicks = Math.round((element.duration_divisions * MUSIC_IR_PPQ) / divisions);
        if (!element.is_rest) {
          element.pitches.forEach((midi, pi) => {
            const articulation = drumArticulationFromGm(midi);
            if (!articulation) return;
            const row = ROWS.findIndex((candidate) => candidate.id === articulation.id);
            hits.push({
              eventId: `${score.parts[p].id}-m${mi}-e${ei}-n${pi}`,
              articulationId: articulation.id,
              row,
              tick,
              durationTicks,
              velocity: 100,
              column: Math.floor(tick / ticksPerColumn),
            });
          });
        }
        accDiv += element.duration_divisions;
      });
    });
  }
  hits.sort((a, b) => a.tick - b.tick || a.row - b.row);
  return buildLayout(hits, ticksPerColumn);
}