import { useState } from "react";
import { C } from "../theme";
import type { MusicalScore } from "../types";
import StaffView from "../score/StaffView";
import JianpuView from "../score/JianpuView";
import { MOCK_SCORE } from "../score/mock";

interface Props {
  score: MusicalScore | null;
  onSelect?: (m: number, e: number) => void;
  selected?: { m: number; e: number } | null;
  editedKeys?: Set<string>;
}

export default function ScoreWorkspace({ score, onSelect, selected, editedKeys }: Props) {
  const [tab, setTab] = useState<"staff" | "jianpu">("staff");
  const shown = score ?? MOCK_SCORE;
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
        {tab === "staff" ? <StaffView score={shown} /> : <JianpuView score={shown} onSelect={onSelect} selected={selected} editedKeys={editedKeys} />}
      </div>
    </div>
  );
}