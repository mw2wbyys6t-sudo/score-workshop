import { useEffect, useState } from "react";
import { C } from "../theme";
import type { MusicalScore, ElementFingering } from "../types";
import type { Instrument } from "../lib/instrument";
import type { MusicEvent } from "../lib/musicIr";
import StaffView from "../score/StaffView";
import JianpuView from "../score/JianpuView";
import TabView from "../score/TabView";
import BassTabView from "../score/BassTabView";
import DrumView from "../score/DrumView";
import { MOCK_SCORE } from "../score/mock";

interface Props {
  score: MusicalScore | null;
  onSelect?: (p: number, m: number, e: number) => void;
  selected?: { p: number; m: number; e: number } | null;
  editedKeys?: Set<string>;
  playheadBeats?: number | null;
  fingering?: ElementFingering[][];
  instrument?: Instrument;
  /** 鼓轨 Music IR 事件（instrument=drums 时驱动鼓谱）。 */
  drumEvents?: readonly MusicEvent[];
}

export default function ScoreWorkspace({ score, onSelect, selected, editedKeys, playheadBeats, fingering = [], instrument = "guitar", drumEvents }: Props) {
  const [tab, setTab] = useState<"staff" | "jianpu" | "tab">(instrument === "drums" ? "tab" : "staff");
  const [part, setPart] = useState(0);
  useEffect(() => {
    if (instrument === "drums") setTab("tab");
  }, [instrument]);
  const shown = score ?? MOCK_SCORE;
  const activePart = Math.min(part, shown.parts.length - 1);
  const tabLabel = instrument === "bass" ? "四线谱" : instrument === "drums" ? "鼓谱" : "六线谱";
  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", padding: 14, minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <div className="seg">
          {(["staff", "jianpu", "tab"] as const).map((t) => (
            <button key={t} className={`seg-btn ${tab === t ? "on-grad" : ""}`} onClick={() => setTab(t)}>
              {t === "staff" ? "五线谱" : t === "jianpu" ? "简谱" : tabLabel}
            </button>
          ))}
        </div>
        {shown.parts.length > 1 && (
          <div className="seg">
            {shown.parts.map((pp, i) => (
              <button key={pp.id} className={`seg-btn ${activePart === i ? "on" : ""}`} onClick={() => setPart(i)}>
                {pp.name}
              </button>
            ))}
          </div>
        )}
        <div style={{ marginLeft: "auto", fontSize: 12, color: C.ink2 }}>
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
          <StaffView score={shown} playheadBeats={playheadBeats} selected={selected} />
        ) : tab === "jianpu" ? (
          <JianpuView score={shown} partIndex={activePart} onSelect={onSelect} selected={selected} editedKeys={editedKeys} playheadBeats={playheadBeats} />
        ) : instrument === "bass" ? (
          <BassTabView score={shown} partIndex={activePart} onSelect={onSelect} selected={selected} editedKeys={editedKeys} playheadBeats={playheadBeats} />
        ) : instrument === "drums" ? (
          <DrumView events={drumEvents} score={shown} partIndex={activePart} playheadBeats={playheadBeats} />
        ) : (
          <TabView score={shown} partIndex={activePart} fingering={fingering[activePart] ?? []} onSelect={onSelect} selected={selected} editedKeys={editedKeys} playheadBeats={playheadBeats} />
        )}
      </div>
    </div>
  );
}