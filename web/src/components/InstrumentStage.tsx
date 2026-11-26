import { useEffect, useState } from "react";
import { C, grad } from "../theme";
import { INSTRUMENTS, INSTRUMENT_NAMES } from "../lib/instrument";
import { getInstrumentBankStatus, subscribeSampleBank, type SampleBankStatus } from "../lib/sampleBank";
import type { Instrument } from "../App";
import type { ElementFingering } from "../types";
import { DRUM_ARTICULATIONS, HI_HAT_TECHNIQUES, type HiHatTechnique } from "../lib/drumKit";
import { StageBeams } from "./AccentMotifs";
import EnsembleStage from "./EnsembleStage";

interface Props {
  instrument: Instrument;
  onInstrumentChange: (i: Instrument) => void;
  activeNotes: number[];
  onPick: (midi: number) => Promise<boolean>;
  onDrum: (piece: string, technique: string) => Promise<boolean>;
  fingering: ElementFingering[];
  low?: number;
  high?: number;
  ensembleNotes?: Partial<Record<Instrument, number[]>>;
}

const BASS_NOTES = [28, 33, 38, 43, 45, 48, 50, 52, 55, 57, 60, 64, 67, 71, 76, 79];
const IDLE_BANK: SampleBankStatus = { state: "idle", loaded: 0, total: 0, error: null };

export default function InstrumentStage({ instrument, onInstrumentChange, activeNotes, onPick, onDrum, fingering, low, high, ensembleNotes }: Props) {
  const [bank, setBank] = useState<SampleBankStatus>(IDLE_BANK);
  const [hiHatTechnique, setHiHatTechnique] = useState<HiHatTechnique>("closed");
  const [bandFocus, setBandFocus] = useState(true);
  useEffect(() => {
    setBank(getInstrumentBankStatus(instrument));
    return subscribeSampleBank(() => setBank(getInstrumentBankStatus(instrument)));
  }, [instrument]);

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", padding: 14, minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span className="micro">虚拟乐队舞台</span>
        <div className="seg" style={{ marginLeft: "auto" }} aria-label="乐队视角">
          <button className={`seg-btn ${bandFocus ? "on-grad" : ""}`} aria-pressed={bandFocus} onClick={() => setBandFocus(true)}>
            全乐队
          </button>
          {INSTRUMENTS.map((i) => (
            <button
              key={i}
              className={`seg-btn ${!bandFocus && instrument === i ? "on-grad" : ""}`}
              aria-pressed={!bandFocus && instrument === i}
              onClick={() => { setBandFocus(false); onInstrumentChange(i); }}
            >
              {INSTRUMENT_NAMES[i]}
            </button>
          ))}
        </div>
      </div>
      <div
        style={{
          flex: 1,
          minHeight: 320,
          borderRadius: 16,
          border: `1px solid ${C.line}`,
          background: grad.stage,
          position: "relative",
          overflow: "hidden",
        }}
      >
        <StageBeams title="舞台灯光" />
        <div style={{ position: "relative", zIndex: 1, height: "100%" }}>
        <div className="instrument-3d-shell">
          <div className="instrument-3d-canvas">
            <EnsembleStage
              focus={bandFocus ? "band" : instrument}
              audioInstrument={instrument}
              activeNotes={activeNotes}
              onPick={onPick}
              onDrum={onDrum}
              fingering={fingering}
              hiHatTechnique={hiHatTechnique}
              low={low}
              high={high}
              ensembleNotes={ensembleNotes}
              onSelectInstrument={(next) => { setBandFocus(false); onInstrumentChange(next); }}
            />
          </div>
          {instrument === "bass" && (
            <div className="instrument-audition-strip bass-audition" aria-label="贝斯采样试听">
              {BASS_NOTES.map((midi) => (
                <button key={midi} className="btn" onClick={() => onPick(midi)} style={{ borderRadius: 12, background: activeNotes.includes(midi) ? C.primarySoft : C.surface }}>
                  {midi === 28 ? "E1 未采样" : ["E1", "A1", "D2", "G2", "A2", "C3", "D3", "E3", "G3", "A3", "C4", "E4", "G4", "B4", "E5", "G5"][BASS_NOTES.indexOf(midi)]}
                </button>
              ))}
            </div>
          )}
          {instrument === "drums" && (
            <>
              <div className="hi-hat-techniques" aria-label="踩镲演奏法">
                <span className="micro">踩镲</span>
                {HI_HAT_TECHNIQUES.map((technique) => (
                  <button
                    key={technique}
                    className={`btn ${hiHatTechnique === technique ? "on-grad" : ""}`}
                    aria-pressed={hiHatTechnique === technique}
                    onClick={() => setHiHatTechnique(technique)}
                  >
                    {technique === "closed" ? "闭" : technique === "loose-closed" ? "松闭" : "开"}
                  </button>
                ))}
              </div>
              <div className="instrument-audition-strip drum-audition" aria-label="架子鼓采样试听">
                {DRUM_ARTICULATIONS.map((articulation) => (
                  <button
                    key={articulation.id}
                    className="btn"
                    onClick={() => onDrum(articulation.piece, articulation.technique)}
                    style={{ borderRadius: 12 }}
                  >
                    {articulation.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        </div>
      </div>
      <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: C.ink2 }}>
        <span>{bandFocus ? "五人乐队 · 点击角色或乐器键聚焦 · 角色随真实音符演出" : "点击模型发声 · 拖动旋转视角"}</span>
        <span style={{ marginLeft: "auto", color: bank.state === "error" ? C.accentText : bank.state === "ready" ? C.successText : C.ink2 }}>
          {bank.state === "ready" ? `✓ ${bank.loaded}/${bank.total} 采样已校验` : bank.state === "loading" ? `加载并校验 ${bank.loaded}/${bank.total || "…"}` : bank.state === "error" ? "采样加载失败" : "尚未加载"}
        </span>
        {(bank.state === "error" || bank.state === "idle") && (
          <button className="btn" style={{ padding: "3px 10px", fontSize: 11 }} onClick={() => onInstrumentChange(instrument)}>{bank.state === "error" ? "重试" : "加载"}</button>
        )}
      </div>
      {bank.error && <div role="alert" style={{ marginTop: 6, fontSize: 11, color: C.accentText, whiteSpace: "pre-wrap" }}>{bank.error}</div>}
      {(instrument === "bass" || instrument === "drums") && <div style={{ marginTop: 4, fontSize: 11, color: C.ink2 }}>3D 模型可点击试听；贝斯 TAB、鼓谱和教学联动将在后续阶段提供。</div>}
    </div>
  );
}
