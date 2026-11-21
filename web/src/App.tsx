import { useEffect, useRef, useState } from "react";
import { C } from "./theme";
import Header from "./components/Header";
import InstrumentStage from "./components/InstrumentStage";
import ScoreWorkspace from "./components/ScoreWorkspace";
import Waveform from "./components/Waveform";
import Toolbar from "./components/Toolbar";
import EditPanel from "./components/EditPanel";
import FingeringPanel from "./components/FingeringPanel";
import FollowPanel from "./components/FollowPanel";
import { useFollow } from "./lib/useFollow";
import { fetchScore } from "./lib/api";
import { decodeToMonoWav, computePeaks } from "./lib/waveform";
import { playScore, playNote, stop, transportSeconds } from "./lib/player";
import { shiftPitch, cycleDuration, deleteElement, editKey, flatElementIndex } from "./score/scoreEdit";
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
  const [sel, setSel] = useState<{ p: number; m: number; e: number } | null>(null);
  const [history, setHistory] = useState<MusicalScore[]>([]);
  const [future, setFuture] = useState<MusicalScore[]>([]);
  const [editedKeys, setEditedKeys] = useState<Set<string>>(new Set());
  const [file, setFile] = useState<File | null>(null);
  const [fingering, setFingering] = useState<ElementFingering[][]>([]);
  const [followActive, setFollowActive] = useState(false);
  const follow = useFollow(score, followActive);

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
      let decoded;
      try {
        decoded = await decodeToMonoWav(f);
      } catch (e) {
        setStatus("error");
        const detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
        setErrorMsg(
          `无法读取或处理“${f.name}”。原因尚未确定，可能是编码不受支持、文件受保护或损坏，也可能是浏览器处理失败。\n` +
          "普通音频：请确认文件下载完整且能正常播放，尝试最新版 Chrome/Edge；仍失败时，将有权使用的无保护音频实际转码为 PCM WAV 后重试。\n" +
          "QQ 音乐 QMC/MFLAC/MGG 等受保护格式：当前不支持解码或解密，请改用授权获取的无保护音频。仅修改文件后缀无效。\n" +
          `技术信息：${detail}`
        );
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
  const doShift = (d: number) => sel && score && applyEdit(shiftPitch(score, sel.p, sel.m, sel.e, d), editKey(sel.p, sel.m, sel.e));
  const doCycle = () => sel && score && applyEdit(cycleDuration(score, sel.p, sel.m, sel.e), editKey(sel.p, sel.m, sel.e));
  const doDelete = () => {
    if (sel && score) {
      applyEdit(deleteElement(score, sel.p, sel.m, sel.e), editKey(sel.p, sel.m, sel.e));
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

  function toggleFollow() {
    if (!followActive) stopPlayback();
    setFollowActive((a) => !a);
  }
  const displayNotes = followActive && follow.current ? [follow.current.midi] : activeNotes;
  const displaySel = followActive && follow.current ? { p: 0, m: follow.current.measure, e: follow.current.element } : sel;
  const selNotes =
    sel && score && fingering[sel.p]
      ? fingering[sel.p][flatElementIndex(score, sel.p, sel.m, sel.e)]?.notes ?? []
      : [];

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", background: C.paper }}>
      <Header />
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "42% 58%", gap: 16, padding: 16, minHeight: 0 }}>
        <InstrumentStage
          instrument={instrument}
          onInstrumentChange={changeInstrument}
          activeNotes={displayNotes}
          onPick={handlePick}
          fingering={fingering.flat()}
        />
        <ScoreWorkspace score={score} onSelect={(p, m, e) => setSel({ p, m, e })} selected={displaySel} editedKeys={editedKeys} />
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
        <FingeringPanel notes={selNotes} instrument={instrument} />
        <div style={{ width: 300 }}>
          <FollowPanel
            active={followActive}
            onToggle={toggleFollow}
            disabled={!score}
            state={follow.state}
            targets={follow.targets}
            current={follow.current}
            error={follow.error}
            listening={follow.listening}
          />
        </div>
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