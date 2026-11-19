import { useState } from "react";
import { C } from "../theme";

interface Props {
  score: any;
}

export default function ScoreWorkspace({ score }: Props) {
  const [tab, setTab] = useState<"staff" | "jianpu">("staff");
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
          {score ? "已加载谱面" : "上传音频后显示"}
        </div>
      </div>
      <div
        style={{
          flex: 1,
          minHeight: 280,
          borderRadius: 12,
          border: `1.5px solid ${C.line}`,
          background: C.paper,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: C.ink3,
          fontSize: 13,
          overflow: "auto",
        }}
      >
        {tab === "staff" ? "五线谱（Task 4 VexFlow）" : "简谱（Task 4 SVG）"}
      </div>
    </div>
  );
}