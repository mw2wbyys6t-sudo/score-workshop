import { C } from "../theme";
import type { NoteFingering } from "../types";
import type { Instrument } from "../App";
import { midiToName } from "../lib/music";

interface Props {
  notes: NoteFingering[];
  instrument: Instrument;
}

export default function FingeringPanel({ notes, instrument }: Props) {
  return (
    <div className="panel" style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 260 }}>
      <span className="micro">指法</span>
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