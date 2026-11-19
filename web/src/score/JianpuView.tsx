import type { MusicalScore } from "../types";
import { midiToJianpu, durationLines } from "./jianpu";
import { C } from "../theme";

interface Props {
  score: MusicalScore;
}

const CELL = 56;
const ROW_H = 96;

export default function JianpuView({ score }: Props) {
  if (!score.parts.length) return null;
  const measures = score.parts[0].measures;

  // 计算总宽
  let cells = 0;
  measures.forEach((m) => (cells += m.elements.length + 1)); // +1 小节线
  const width = cells * CELL + 60;

  const out: React.ReactNode[] = [];
  let x = 40;
  let key = 0;

  // 调号标题
  out.push(
    <text key={key++} x={12} y={20} fontSize={13} fill={C.ink2}>
      1=C {score.time_sig.beats}/{score.time_sig.beat_type}
    </text>
  );

  measures.forEach((m) => {
    m.elements.forEach((el) => {
      const { under, dashes, dot } = durationLines(el.duration_divisions);
      const cy = 52;
      if (el.is_rest) {
        out.push(
          <text key={key++} x={x} y={cy} fontSize={24} fill={C.ink} textAnchor="middle" fontFamily="Georgia, serif">
            0
          </text>
        );
      } else {
        el.pitches.forEach((p, pi) => {
          const j = midiToJianpu(p, score.key_fifths);
          const y = cy - (pi - (el.pitches.length - 1) / 2) * 22; // 和弦垂直居中叠
          if (j.accidental) {
            out.push(
              <text key={key++} x={x - 14} y={y} fontSize={14} fill={C.ink} textAnchor="middle">
                {j.accidental === "#" ? "♯" : "♭"}
              </text>
            );
          }
          out.push(
            <text key={key++} x={x} y={y} fontSize={24} fill={C.ink} textAnchor="middle" fontFamily="Georgia, serif">
              {j.digit}
            </text>
          );
          // 八度点
          for (let d = 0; d < Math.abs(j.octaveDots); d++) {
            const dy = j.octaveDots > 0 ? y - 26 - d * 7 : y + 8 + d * 7;
            out.push(<circle key={key++} cx={x} cy={dy} r={2.4} fill={C.ink} />);
          }
        });
      }
      // 减时线（下方）
      for (let u = 0; u < under; u++) {
        out.push(
          <line key={key++} x1={x - 10} x2={x + 10} y1={cy + 8 + u * 5} y2={cy + 8 + u * 5} stroke={C.ink} strokeWidth={1.6} />
        );
      }
      // 增时线（右）
      for (let d = 0; d < dashes; d++) {
        out.push(
          <line key={key++} x1={x + 14 + d * 12} x2={x + 24 + d * 12} y1={cy - 8} y2={cy - 8} stroke={C.ink} strokeWidth={1.6} />
        );
      }
      if (dot) out.push(<circle key={key++} cx={x + 14} cy={cy - 8} r={2.4} fill={C.ink} />);
      x += CELL;
    });
    // 小节线
    out.push(<line key={key++} x1={x} x2={x} y1={30} y2={74} stroke={C.ink} strokeWidth={1.6} />);
    x += CELL * 0.5;
  });

  return (
    <div style={{ overflowX: "auto", width: "100%" }}>
      <svg width={width} height={ROW_H} style={{ display: "block" }}>
        {out}
      </svg>
    </div>
  );
}