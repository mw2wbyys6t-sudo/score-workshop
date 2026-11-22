import { useState } from "react";
import { C } from "../theme";
import type { MusicalScore } from "../types";
import StaffView from "../score/StaffView";
import JianpuView from "../score/JianpuView";
import { MOCK_SCORE } from "../score/mock";

interface Props {
  score: MusicalScore | null;
  onSelect?: (p: number, m: number, e: number) => void;
  selected?: { p: number; m: number; e: number } | null;
  editedKeys?: Set<string>;
  playheadBeats?: number | null;
}

export default function ScoreWorkspace({ score, onSelect, selected, editedKeys, playheadBeats }: Props) {
  const [tab, setTab] = useState<"staff" | "jianpu">("staff");
  const [part, setPart] = useState(0);
  const shown = score ?? MOCK_SCORE;
  const activePart = Math.min(part, shown.parts.length - 1);
  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", padding: 14, minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <div style={{ display: "flex", background: C.paper, border: `1.5px solid ${C.line}`, borderRadius: 10, padding: 3 }}>
          {(["staff", "jianpu"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              style={{
                background: tab === t ? C.primary : "transparent",
                color: tab === t ? "#fff" : C.ink2,
                border: "none",
                borderRadius: 8,
                padding: "4px 16px",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {t === "staff" ? "五线谱" : "简谱"}
            </button>
          ))}
        </div>
        {shown.parts.length > 1 && (
          <div style={{ display: "flex", background: C.paper, border: `1.5px solid ${C.line}`, borderRadius: 10, padding: 3 }}>
            {shown.parts.map((pp, i) => (
              <button
                key={pp.id}
                onClick={() => setPart(i)}
                style={{
                  background: activePart === i ? C.violet : "transparent",
                  color: activePart === i ? "#fff" : C.ink2,
                  border: "none",
                  borderRadius: 8,
                  padding: "4px 12px",
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {pp.name}
              </button>
            ))}
          </div>
        )}
        <div style={{ marginLeft: "auto", fontSize: 12, color: C.ink3 }}>
          {score ? "已加载谱面" : "示例（上传音频后替换）"}
        </div>
      </div>
      <div
        style={{
          flex: 1,
          minHeight: 280,
          borderRadius: 12,
          border: `1.5px solid ${C.line}`,
          background: C.surface,
          padding: 12,
          overflow: "auto",
        }}
      >
        {tab === "staff" ? (
          <StaffView score={shown} playheadBeats={playheadBeats} />
        ) : (
          <JianpuView score={shown} partIndex={activePart} onSelect={onSelect} selected={selected} editedKeys={editedKeys} playheadBeats={playheadBeats} />
        )}
      </div>
    </div>
  );
}