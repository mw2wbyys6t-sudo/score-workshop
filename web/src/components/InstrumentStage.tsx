import { useEffect, useState } from "react";
import { C } from "../theme";
import { INSTRUMENTS, INSTRUMENT_NAMES, type Instrument } from "../lib/instrument";
import { getInstrumentBankStatus, subscribeSampleBank, type SampleBankStatus } from "../lib/sampleBank";
import type { ElementFingering } from "../types";
import { DRUM_ARTICULATIONS } from "../lib/drumKit";
import { StageBeams } from "./AccentMotifs";
import ConcertStage from "./ConcertStage";
import { BAND_LINEUP } from "../lib/band";
import type { StageEnvMode } from "../lib/stageEnv";
import type { StageQuality } from "../lib/stageLighting";
import type { TransportStatus } from "../lib/ensembleTransport";
import type { SecondsRange } from "../lib/concertVideoSync";
import type { StageAnimationEvent } from "../lib/stageAnimation";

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
  drumAudition?: number | null;
  drumAuditionMidi?: number | null;
  drumOnsets?: readonly string[];
  onDrumOnsetConsumed?: () => void;
  initialFocus?: Instrument | "band";
  playing?: boolean;
  playbackStatus?: TransportStatus;
  playbackRate?: number;
  animationRevision?: number;
  consumeAnimationEvents?: () => StageAnimationEvent[];
  registerAnimationConsumer?: () => () => void;
  transportTick?: number;
  ppq?: number;
  beatsPerBar?: number;
  /** 绝对 transport 秒（tempoMap 换算后），用于同步视频 currentTime。 */
  transportSeconds?: number;
  /** transport 循环的绝对秒区间；null/缺省表示不循环。 */
  loopSeconds?: SecondsRange | null;
}

const BASS_NOTES = [28, 33, 38, 43, 45, 48, 50, 52, 55, 57, 60, 64, 67, 71, 76, 79];
const IDLE_BANK: SampleBankStatus = { state: "idle", loaded: 0, total: 0, error: null };

export default function InstrumentStage({ instrument, onInstrumentChange, activeNotes, onPick, onDrum, fingering, low, high, ensembleNotes, drumAudition, drumAuditionMidi, drumOnsets, onDrumOnsetConsumed, initialFocus = "band", playing = false, playbackStatus, playbackRate, animationRevision, consumeAnimationEvents, registerAnimationConsumer, transportTick, ppq, beatsPerBar, transportSeconds, loopSeconds }: Props) {
  const [bank, setBank] = useState<SampleBankStatus>(IDLE_BANK);
  const [bandFocus, setBandFocus] = useState(initialFocus === "band");
  const [envMode, setEnvMode] = useState<StageEnvMode>("live");
  const [quality, setQuality] = useState<StageQuality>("high");
  const [autoFollow, setAutoFollow] = useState(false);
  useEffect(() => {
    setBank(getInstrumentBankStatus(instrument));
    return subscribeSampleBank(() => setBank(getInstrumentBankStatus(instrument)));
  }, [instrument]);

  return (
    <div className="card stage-card" style={{ display: "flex", flexDirection: "column", padding: 14, minHeight: 0 }}>
      <div className="stage-card-head">
        <span className="micro">虚拟乐队舞台</span>
        <div className="seg" aria-label="乐队视角">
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
          borderRadius: 4,
          border: `1px solid ${C.ink}`,
          background: C.ink,
          boxShadow: `5px 5px 0 ${C.pink}`,
          position: "relative",
          overflow: "hidden",
        }}
      >
        <StageBeams title="舞台灯光" />
        <div style={{ position: "relative", zIndex: 1, height: "100%" }}>
        <div className="instrument-3d-shell">
          <div className="instrument-3d-canvas">
            <ConcertStage
              focus={bandFocus ? "band" : instrument}
              audioInstrument={instrument}
              activeNotes={activeNotes}
              ensembleNotes={ensembleNotes}
              playing={playing}
              playbackStatus={playbackStatus}
              positionSeconds={transportSeconds}
              loopSeconds={loopSeconds}
              rate={playbackRate}
              syncRevision={animationRevision}
              consumeAnimationEvents={consumeAnimationEvents}
              registerAnimationConsumer={registerAnimationConsumer}
              idle={bank.state !== "loading"}
              onSelectInstrument={(next) => { setBandFocus(false); onInstrumentChange(next); }}
            />
          </div>
          {instrument === "bass" && (
            <div className="instrument-audition-strip bass-audition" aria-label="贝斯采样试听">
              {BASS_NOTES.map((midi) => (
                <button key={midi} className="btn" onClick={() => onPick(midi)} style={{ borderRadius: 4, background: activeNotes.includes(midi) ? C.primarySoft : C.surface }}>
                  {midi === 28 ? "E1 未采样" : ["E1", "A1", "D2", "G2", "A2", "C3", "D3", "E3", "G3", "A3", "C4", "E4", "G4", "B4", "E5", "G5"][BASS_NOTES.indexOf(midi)]}
                </button>
              ))}
            </div>
          )}
          {instrument === "drums" && (
            <>
              <div className="instrument-audition-strip drum-audition" aria-label="架子鼓采样试听">
                {DRUM_ARTICULATIONS.map((articulation) => (
                  <button
                    key={articulation.id}
                    className="btn"
                    onClick={() => onDrum(articulation.piece, articulation.technique)}
                    style={{ borderRadius: 4 }}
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
      {bandFocus && (
        <div className="stage-persona-legend" aria-label="舞台人格阵容">
          {BAND_LINEUP.map((member) => (
            <span key={member.role}><strong>{member.name}</strong> {member.label}</span>
          ))}
        </div>
      )}
      <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }} aria-label="舞台表现设置">
        <span className="micro">舞台</span>
        <div className="seg" aria-label="舞台环境">
          <button className={`seg-btn ${envMode === "live" ? "on-grad" : ""}`} type="button" aria-pressed={envMode === "live"} onClick={() => setEnvMode("live")}>Live</button>
          <button className={`seg-btn ${envMode === "rehearsal" ? "on-grad" : ""}`} type="button" aria-pressed={envMode === "rehearsal"} onClick={() => setEnvMode("rehearsal")}>排练室</button>
        </div>
        <div className="seg" aria-label="演奏跟随">
          <button className={`seg-btn ${autoFollow ? "on-grad" : ""}`} type="button" aria-pressed={autoFollow} onClick={() => setAutoFollow((value) => !value)}>跟随演奏</button>
        </div>
        <div className="seg" aria-label="画质">
          <button className={`seg-btn ${quality === "low" ? "on-grad" : ""}`} type="button" aria-pressed={quality === "low"} onClick={() => setQuality((value) => value === "high" ? "low" : "high")}>低画质</button>
        </div>
      </div>
      <div className="stage-meta">
        <span>{bandFocus ? "五人品牌拟人乐队 · 点击角色聚焦 · 手部与乐器随真实音符演出" : "点击角色聚焦 · 手部与乐器随真实音符演出"}</span>
        <span className={`status-chip ${bank.state === "error" ? "is-error" : bank.state === "ready" ? "is-ready" : bank.state === "loading" ? "is-loading" : "is-idle"}`}>
          {bank.state === "ready" ? `✓ ${bank.loaded}/${bank.total} 采样已校验` : bank.state === "loading" ? `加载并校验 ${bank.loaded}/${bank.total || "…"}` : bank.state === "error" ? "采样加载失败" : "尚未加载"}
        </span>
        {(bank.state === "error" || bank.state === "idle") && (
          <button className="btn" style={{ padding: "3px 10px", fontSize: 11, minHeight: 0 }} onClick={() => onInstrumentChange(instrument)}>{bank.state === "error" ? "重试" : "加载"}</button>
        )}
      </div>
      {bank.error && <div role="alert" style={{ marginTop: 6, fontSize: 11, color: C.accentText, whiteSpace: "pre-wrap" }}>{bank.error}</div>}
      {(instrument === "bass" || instrument === "drums") && <div style={{ marginTop: 4, fontSize: 11, color: C.ink2 }}>演出画面可点击角色聚焦；{instrument === "bass" ? "贝斯 TAB" : "鼓谱"}与教学联动已在乐谱区域提供。</div>}
    </div>
  );
}
