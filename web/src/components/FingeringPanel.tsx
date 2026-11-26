import { C } from "../theme";
import type { NoteFingering, ScoreElement } from "../types";
import type { Instrument } from "../App";
import { midiToName } from "../lib/music";

interface Props {
  notes: NoteFingering[];
  instrument: Instrument;
  element?: ScoreElement | null;
  measure?: number | null;
}

const DUR: Record<string, string> = { whole: "全", half: "二分", quarter: "四分", eighth: "八分", "16th": "十六" };

export default function FingeringPanel({ notes, instrument, element, measure }: Props) {
  if (instrument === "bass" || instrument === "drums") {
    return (
      <div className="panel" style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 300, flexWrap: "wrap" }}>
        <span className="micro">音符 / 指法</span>
        <span style={{ fontSize: 12, color: C.ink2 }}>{instrument === "bass" ? "贝斯四弦指法与 TAB 将在后续阶段开放" : "架子鼓不使用旋律指法；鼓事件与鼓谱将在后续阶段开放"}</span>
      </div>
    );
  }
  return (
    <div className="panel" style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 300, flexWrap: "wrap" }}>
      <span className="micro">音符 / 指法</span>
      {element && !element.is_rest ? (
        <>
          <span className="chip" style={{ background: C.primarySoft, borderColor: "transparent", color: C.primary }}>
            <b>{element.pitches.map(midiToName).join(" ")}</b>
          </span>
          <span style={{ fontSize: 11, color: C.ink2 }}>
            MIDI {element.pitches.join("/")} · {DUR[element.note_type] ?? element.note_type}{element.dots ? "附点" : ""} · 第{measure}小节
          </span>
          <span style={{ width: 1, height: 18, background: C.line }} />
          {notes.map((n, i) => (
            <span key={i} style={{ fontSize: 12, color: C.ink, display: "flex", alignItems: "center", gap: 4 }}>
              {instrument === "guitar" ? (
                <span style={{ color: C.ink2 }}>{n.string}弦{n.fret}品·<b style={{ color: C.primary }}>{n.finger}指</b></span>
              ) : (
                <b style={{ color: C.primary }}>{n.finger}指</b>
              )}
            </span>
          ))}
        </>
      ) : (
        <span style={{ fontSize: 12, color: C.ink2 }}>点简谱/六线谱音符查看音符与指法信息</span>
      )}
    </div>
  );
}