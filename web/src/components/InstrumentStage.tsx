import { C } from "../theme";
import type { Instrument } from "../App";

interface Props {
  instrument: Instrument;
  onInstrumentChange: (i: Instrument) => void;
  activeNotes: number[];
  onPick: (midi: number) => void;
}

export default function InstrumentStage({ instrument, onInstrumentChange }: Props) {
  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", padding: 14, minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: C.ink3, letterSpacing: 1 }}>
          3D 乐器舞台
        </span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          {(["guitar", "piano"] as Instrument[]).map((i) => (
            <button
              key={i}
              onClick={() => onInstrumentChange(i)}
              style={{
                background: instrument === i ? C.primary : C.surface,
                color: instrument === i ? "#fff" : C.ink2,
                border: `1.5px solid ${instrument === i ? C.primary : C.line}`,
                borderRadius: 10,
                padding: "5px 14px",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {i === "guitar" ? "吉他" : "钢琴"}
            </button>
          ))}
        </div>
      </div>
      <div
        style={{
          flex: 1,
          minHeight: 320,
          borderRadius: 14,
          border: `1.5px dashed ${C.line}`,
          background: "linear-gradient(180deg,#FFFFFF 0%,#F4F6FC 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: C.ink3,
          fontSize: 13,
        }}
      >
        3D {instrument === "guitar" ? "指板" : "键盘"}（Task 2/3 渲染）
      </div>
    </div>
  );
}