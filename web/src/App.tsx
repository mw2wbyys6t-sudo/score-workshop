import { useEffect, useRef, useState } from "react";
import { C } from "./theme";
import Header from "./components/Header";
import InstrumentStage from "./components/InstrumentStage";
import ScoreWorkspace from "./components/ScoreWorkspace";
import Waveform from "./components/Waveform";
import Toolbar from "./components/Toolbar";
import EditPanel from "./components/EditPanel";
import FingeringPanel from "./components/FingeringPanel";
import { fetchScore } from "./lib/api";
import { decodeToMonoWav, computePeaks } from "./lib/waveform";
import { playScore, playNote, stop, transportSeconds } from "./lib/player";
import { shiftPitch, cycleDuration, deleteElement, editKey } from "./score/scoreEdit";
import type { MusicalScore, BeatInfo, ElementFingering } from "./types";

export type Instrument = "guitar" | "piano";
export type Status = "idle" | "loading" | "ready" | "error";

export default function App() {
  const [instrument, setInstrument] = useState<Instrument>("guitar");
  const [score, setScore] = useState<MusicalScore | null>(null);
  const [beat, setBeat] = useState<BeatInfo | null>(null);
  const [activeNotes, setActiveNotes] = useState<number[]>([]);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [duration, setDuration] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [isPlaying, setIsPlaying] = useState(false);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const timer = useRef<number | null>(null);

  // 编辑器状态
  const [sel, setSel] = useState<{ m: number; e: number } | null>(null);
  const [history, setHistory] = useState<MusicalScore[]>([]);
  const [future, setFuture] = useState<MusicalScore[]>([]);
  const [editedKeys, setEditedKeys] = useState<Set<string>>(new Set());
  const [file, setFile] = useState<File | null>(null);
  const [fingering, setFingering] = useState<ElementFingering[]>([]);

  useEffect(() => () => stopPlayback(), []);

  function stopPlayback() {
    stop();
    setIsPlaying(false);
    setPlayhead(null);
    setActiveNotes([]);
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  }

  async function handleUpload(f: File) {
    stopPlayback();
    setStatus("loading");
    setErrorMsg("");
    try {
      // 浏览器先解码成 WAV 再上传：后端只收 WAV，规避格式缺口；
      // 加密/不支持格式浏览器解不了 → 明确提示转码。
      let decoded;
      try {
        decoded = await decodeToMonoWav(f);
      } catch {
        setStatus("error");
        setErrorMsg("无法解码该音频（可能是 QQ 音乐加密格式）。请先转成普通 MP3/WAV/FLAC 再上传。");
        return;
      }
      const wavFile = new File([decoded.wav], "audio.wav", { type: "audio/wav" });
      const res = await fetchScore(wavFile, { instrument });
      setFile(wavFile);
      setScore(res.score);
      setBeat(res.beat);
      setFingering(res.fingering);
      setHistory([]);
      setFuture([]);
      setEditedKeys(new Set());
      setSel(null);
      setPeaks(computePeaks(decoded.samples, 240));
      setDuration(decoded.duration);
      setStatus("ready");
    } catch (e) {
      setStatus("error");
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  }

  async function handleMeterChange(bpb: number) {
    if (!file) return;
    stopPlayback();
    try {
      const res = await fetchScore(file, { beatsPerBar: bpb, instrument });
      setScore(res.score);
      setBeat(res.beat);
      setFingering(res.fingering);
      setHistory([]);
      setFuture([]);
      setEditedKeys(new Set());
      setSel(null);
    } catch (e) {
      setErrorMsg("meter: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  async function changeInstrument(i: Instrument) {
    setInstrument(i);
    if (!file) return;
    try {
      const res = await fetchScore(file, { instrument: i, beatsPerBar: score?.time_sig.beats });
      setScore(res.score);
      setBeat(res.beat);
      setFingering(res.fingering);
      setHistory([]);
      setFuture([]);
      setEditedKeys(new Set());
      setSel(null);
    } catch (e) {
      setErrorMsg("instrument: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  function applyEdit(next: MusicalScore, key: string) {
    if (!score) return;
    setHistory((h) => [...h, score]);
    setFuture([]);
    setScore(next);
    setEditedKeys((s) => new Set(s).add(key));
  }
  function undo() {
    if (!history.length || !score) return;
    const prev = history[history.length - 1];
    setFuture((f) => [score, ...f]);
    setScore(prev);
    setHistory((h) => h.slice(0, -1));
  }
  function redo() {
    if (!future.length || !score) return;
    const nxt = future[0];
    setHistory((h) => [...h, score]);
    setScore(nxt);
    setFuture((f) => f.slice(1));
  }
  const doShift = (d: number) => sel && score && applyEdit(shiftPitch(score, sel.m, sel.e, d), editKey(sel.m, sel.e));
  const doCycle = () => sel && score && applyEdit(cycleDuration(score, sel.m, sel.e), editKey(sel.m, sel.e));
  const doDelete = () => {
    if (sel && score) {
      applyEdit(deleteElement(score, sel.m, sel.e), editKey(sel.m, sel.e));
      setSel(null);
    }
  };

  async function handlePlay() {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    if (!score) return;
    const bpm = beat?.bpm && beat.bpm > 0 ? beat.bpm : 120;
    setIsPlaying(true);
    try {
      await playScore(score, bpm, (midis) => setActiveNotes(midis), () => stopPlayback());
      timer.current = window.setInterval(() => setPlayhead(transportSeconds()), 100);
    } catch (e) {
      setIsPlaying(false);
      setErrorMsg("play: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  function handlePick(midi: number) {
    setActiveNotes([midi]);
    playNote(midi);
  }

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", background: C.paper }}>
      <Header />
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "42% 58%", gap: 16, padding: 16, minHeight: 0 }}>
        <InstrumentStage
          instrument={instrument}
          onInstrumentChange={changeInstrument}
          activeNotes={activeNotes}
          onPick={handlePick}
          fingering={fingering}
        />
        <ScoreWorkspace score={score} onSelect={(m, e) => setSel({ m, e })} selected={sel} editedKeys={editedKeys} />
      </div>
      <div style={{ padding: "0 16px 8px", display: "flex", gap: 12 }}>
        <div style={{ flex: 1 }}>
          <EditPanel
            sel={sel}
            score={score}
            onShift={doShift}
            onCycle={doCycle}
            onDelete={doDelete}
            onUndo={undo}
            onRedo={redo}
            canUndo={history.length > 0}
            canRedo={future.length > 0}
          />
        </div>
        <FingeringPanel fingering={fingering} sel={sel} instrument={instrument} />
      </div>
      <div style={{ padding: "0 16px 16px" }}>
        <Waveform peaks={peaks} duration={duration} beat={beat} playhead={playhead} />
      </div>
      <Toolbar
        status={status}
        errorMsg={errorMsg}
        bpm={beat?.bpm ?? null}
        beatsPerBar={score?.time_sig.beats ?? null}
        isPlaying={isPlaying}
        onUpload={handleUpload}
        onPlay={handlePlay}
        onMeterChange={handleMeterChange}
      />
    </div>
  );
}