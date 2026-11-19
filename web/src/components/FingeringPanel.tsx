import { C } from "../theme";
import type { ElementFingering } from "../types";
import type { Instrument } from "../App";
import { midiToName } from "../lib/music";

interface Props {
  fingering: ElementFingering[];
  sel: { m: number; e: number } | null;
  instrument: Instrument;
}

export default function FingeringPanel({ fingering, sel, instrument }: Props) {
  const notes = sel && fingering[sel.m] ? fingering[sel.m].notes : [];
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "8px 14px",
        background: C.surface,
        border: `1.5px solid ${C.line}`,
        borderRadius: 12,
        minWidth: 260,
      }}
    >
      <span style={{ fontSize: 11, fontWeight: 700, color: C.ink3, letterSpacing: 1 }}>指法</span>
      {notes.length ? (
        notes.map((n, i) => (
          <span key={i} style={{ fontSize: 12, color: C.ink, display: "flex", alignItems: "center", gap: 4 }}>
            <b>{midiToName(n.midi)}</b>
            {instrument === "guitar" ? (
              <span style={{ color: C.ink2 }}>
                {n.string}弦{n.fret}品·<b style={{ color: C.primary }}>{n.finger}指</b>
              </span>
            ) : (
              <b style={{ color: C.primary }}>{n.finger}指</b>
            )}
          </span>
        ))
      ) : (
        <span style={{ fontSize: 12, color: C.ink3 }}>点简谱音符查看指法</span>
      )}
    </div>
  );
}