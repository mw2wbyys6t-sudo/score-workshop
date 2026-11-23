import { useEffect, useMemo, useRef, useState } from "react";
import { C, grad } from "./theme";
import Header, { type View } from "./components/Header";
import InstrumentStage from "./components/InstrumentStage";
import ScoreWorkspace from "./components/ScoreWorkspace";
import Waveform from "./components/Waveform";
import Toolbar from "./components/Toolbar";
import EditPanel from "./components/EditPanel";
import FingeringPanel from "./components/FingeringPanel";
import FollowPanel from "./components/FollowPanel";
import { useFollow } from "./lib/useFollow";
import { fetchScore, fetchFingering } from "./lib/api";
import { decodeToMonoWav, computePeaks } from "./lib/waveform";
import { playScore, playNote, stop, setVolume, transportSeconds } from "./lib/player";
import { shiftPitch, cycleDuration, deleteElement, editKey, flatElementIndex } from "./score/scoreEdit";
import { jasmineScore, jasmineAudio, JASMINE_BPM } from "./score/jasmine";
import type { MusicalScore, BeatInfo, ElementFingering } from "./types";

export type Instrument = "guitar" | "piano";
export type Status = "idle" | "loading" | "ready" | "error";

const GRID: Record<View, string> = {
  workspace: "50% 50%",
  score: "38% 62%",
  fingering3d: "62% 38%",
  learn: "62% 38%",
};

export default function App() {
  const [instrument, setInstrument] = useState<Instrument>("guitar");
  const [view, setView] = useState<View>(() => (localStorage.getItem("sw-view") as View) || "workspace");
  const changeView = (v: View) => { setView(v); localStorage.setItem("sw-view", v); };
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

  const [sel, setSel] = useState<{ p: number; m: number; e: number } | null>(null);
  const [history, setHistory] = useState<MusicalScore[]>([]);
  const [future, setFuture] = useState<MusicalScore[]>([]);
  const [editedKeys, setEditedKeys] = useState<Set<string>>(new Set());
  const [file, setFile] = useState<File | null>(null);
  const [fingering, setFingering] = useState<ElementFingering[][]>([]);
  const [saved, setSaved] = useState(true);
  const [followActive, setFollowActive] = useState(false);
  const follow = useFollow(score, followActive);
  const [dragOver, setDragOver] = useState(false);

  // 播放控制
  const [rate, setRate] = useState(1);
  const [volume, setVolumeState] = useState(0.9);
  const [metronome, setMetronome] = useState(false);
  const [loop, setLoop] = useState(false);
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const [startSec, setStartSec] = useState(0);

  const kbRange = useMemo(() => {
    if (!score) return { low: 48, high: 84 };
    let mn = 127, mx = 0;
    for (const p of score.parts) for (const m of p.measures) for (const e of m.elements)
      if (!e.is_rest) for (const q of e.pitches) { mn = Math.min(mn, q); mx = Math.max(mx, q); }
    return mx === 0 ? { low: 48, high: 84 } : { low: mn, high: mx };
  }, [score]);

  // 编辑/undo/redo 后重算指法（Rust 同算法），TAB/3D/指法面板同步
  useEffect(() => {
    if (!score) return;
    let on = true;
    const t = setTimeout(() => {
      fetchFingering(score, instrument).then((f) => { if (on) setFingering(f); }).catch(() => {});
    }, 150);
    return () => { on = false; clearTimeout(t); };
  }, [score, instrument]);

  useEffect(() => () => stopPlayback(), []);

  function stopPlayback() {
    stop();
    setIsPlaying(false);
    setPlayhead(null);
    setActiveNotes([]);
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  }

  async function startPlayback(from: number) {
    if (!score) return;
    const bpm = beat?.bpm && beat.bpm > 0 ? beat.bpm : 120;
    setIsPlaying(true);
    setStartSec(from);
    try {
      await playScore(score, bpm, (m) => setActiveNotes(m), () => {
        if (loopRef.current) startPlayback(0);
        else stopPlayback();
      }, { rate, volume, startSec: from, metronome, beatsPerBar: score.time_sig.beats, instrument });
      if (timer.current) window.clearInterval(timer.current);
      timer.current = window.setInterval(() => setPlayhead(from + transportSeconds()), 100);
    } catch (e) {
      setIsPlaying(false);
      setErrorMsg("play: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  function handlePlay() {
    if (isPlaying) {
      const pos = playhead ?? startSec;
      stop();
      if (timer.current) window.clearInterval(timer.current);
      setIsPlaying(false);
      setStartSec(pos);
      return;
    }
    startPlayback(startSec);
  }
  function handleStop() {
    stopPlayback();
    setStartSec(0);
  }
  function handleSeek(sec: number) {
    setStartSec(sec);
    if (isPlaying) startPlayback(sec);
    else setPlayhead(sec);
  }

  function loadJasmine() {
    stopPlayback();
    setStartSec(0);
    const sc = jasmineScore();
    const au = jasmineAudio();
    const spb = 60 / JASMINE_BPM;
    const totalBeats = sc.parts[0].measures.length * 2;
    const beats: number[] = [];
    const downbeats: number[] = [];
    for (let i = 0; i < totalBeats; i++) { beats.push(i * spb); if (i % 2 === 0) downbeats.push(i * spb); }
    setScore(sc);
    setFile(null);
    setBeat({ beats, downbeats, bpm: JASMINE_BPM, beats_per_bar: 2 });
    setPeaks(au.peaks);
    setDuration(au.duration);
    setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
    setSaved(false);
    setStatus("ready");
  }

  async function handleUpload(f: File) {
    stopPlayback();
    setStartSec(0);
    setStatus("loading");
    setErrorMsg("");
    try {
      let decoded;
      try {
        decoded = await decodeToMonoWav(f);
      } catch (e) {
        setStatus("error");
        const detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
        setErrorMsg(`无法读取或处理“${f.name}”。可能是编码不受支持、文件受保护或损坏。\nQQ 音乐 QMC/MFLAC/MGG 等受保护格式不支持，请改用无保护音频。\n技术信息：${detail}`);
        return;
      }
      const wavFile = new File([decoded.wav], "audio.wav", { type: "audio/wav" });
      const res = await fetchScore(wavFile, { instrument });
      setFile(wavFile);
      setScore(res.score);
      setBeat(res.beat);
      setFingering(res.fingering);
      setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
      setPeaks(computePeaks(decoded.samples, 240));
      setDuration(decoded.duration);
      setSaved(false);
      setStatus("ready");
    } catch (e) {
      setStatus("error");
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  }

  async function refetch(opts: { beatsPerBar?: number; instrument?: Instrument }) {
    if (!file) return;
    stopPlayback();
    try {
      const res = await fetchScore(file, { instrument: opts.instrument ?? instrument, beatsPerBar: opts.beatsPerBar });
      setScore(res.score); setBeat(res.beat); setFingering(res.fingering);
      setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null); setSaved(false);
    } catch (e) {
      setErrorMsg(String(e instanceof Error ? e.message : e));
    }
  }
  const handleMeterChange = (bpb: number) => refetch({ beatsPerBar: bpb });
  const changeInstrument = (i: Instrument) => { setInstrument(i); refetch({ instrument: i, beatsPerBar: score?.time_sig.beats }); };

  function applyEdit(next: MusicalScore, key: string) {
    if (!score) return;
    setHistory((h) => [...h, score]);
    setFuture([]);
    setScore(next);
    setEditedKeys((s) => new Set(s).add(key));
    setSaved(false);
  }
  function undo() {
    if (!history.length || !score) return;
    const prev = history[history.length - 1];
    setFuture((f) => [score, ...f]);
    setScore(prev);
    setHistory((h) => h.slice(0, -1));
    setSaved(false);
  }
  function redo() {
    if (!future.length || !score) return;
    const nxt = future[0];
    setHistory((h) => [...h, score]);
    setScore(nxt);
    setFuture((f) => f.slice(1));
    setSaved(false);
  }
  const doShift = (d: number) => sel && score && applyEdit(shiftPitch(score, sel.p, sel.m, sel.e, d), editKey(sel.p, sel.m, sel.e));
  const doCycle = () => sel && score && applyEdit(cycleDuration(score, sel.p, sel.m, sel.e), editKey(sel.p, sel.m, sel.e));
  const doDelete = () => { if (sel && score) { applyEdit(deleteElement(score, sel.p, sel.m, sel.e), editKey(sel.p, sel.m, sel.e)); setSel(null); } };

  function handleSave() {
    if (!score) return;
    localStorage.setItem("sw-project", JSON.stringify({ score, beat, fingering, instrument }));
    setSaved(true);
  }
  async function handleExport() {
    if (!file || !score) return;
    try {
      const res = await fetchScore(file, { format: "musicxml", instrument, beatsPerBar: score.time_sig.beats });
      if (!res.musicxml) return;
      const blob = new Blob([res.musicxml], { type: "application/xml" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "score.musicxml";
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setErrorMsg("export: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  function handlePick(midi: number) { setActiveNotes([midi]); playNote(midi, instrument); }
  function handleSelect(p: number, m: number, e: number) {
    setSel({ p, m, e });
    if (!isPlaying && !followActive) {
      const el = score?.parts[p]?.measures[m]?.elements[e];
      if (el && !el.is_rest) setActiveNotes(el.pitches);
    }
  }
  function handleDrop(ev: React.DragEvent) {
    ev.preventDefault();
    setDragOver(false);
    const f = ev.dataTransfer.files?.[0];
    if (f) handleUpload(f);
  }
  function toggleFollow() { if (!followActive) stopPlayback(); setFollowActive((a) => !a); }

  // 快捷键（不覆盖输入框）
  const actions = useRef({ undo, redo, play: handlePlay, save: handleSave });
  actions.current = { undo, redo, play: handlePlay, save: handleSave };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? actions.current.redo() : actions.current.undo(); }
      else if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); actions.current.save(); }
      else if (e.code === "Space") { e.preventDefault(); actions.current.play(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const playheadBeats = playhead != null && beat?.bpm ? (playhead * beat.bpm) / 60 : null;
  const displayNotes = followActive && follow.current ? [follow.current.midi] : activeNotes;
  const displaySel = followActive && follow.current ? { p: 0, m: follow.current.measure, e: follow.current.element } : sel;
  const selNotes = sel && score && fingering[sel.p] ? fingering[sel.p][flatElementIndex(score, sel.p, sel.m, sel.e)]?.notes ?? [] : [];
  const selEl = sel && score ? score.parts[sel.p]?.measures[sel.m]?.elements[sel.e] : null;

  return (
    <div
      style={{ minHeight: "100%", display: "flex", flexDirection: "column", background: grad.ambient, position: "relative", overflowY: "auto", paddingBottom: 96 }}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      <Header view={view} onView={changeView} onUndo={undo} onRedo={redo} onSave={handleSave} onExport={handleExport} canUndo={history.length > 0} canRedo={future.length > 0} saved={saved} />
      <div className="ws-grid" style={{ flex: "0 0 auto", display: "grid", gridTemplateColumns: GRID[view], gap: 16, padding: 16, height: 560 }}>
        <InstrumentStage instrument={instrument} onInstrumentChange={changeInstrument} activeNotes={displayNotes} onPick={handlePick} fingering={fingering.flat()} low={kbRange.low} high={kbRange.high} />
        <ScoreWorkspace score={score} onSelect={handleSelect} selected={displaySel} editedKeys={editedKeys} playheadBeats={playheadBeats} fingering={fingering} />
      </div>
      <div style={{ padding: "0 16px 8px", display: "flex", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <EditPanel sel={sel} score={score} onShift={doShift} onCycle={doCycle} onDelete={doDelete} onUndo={undo} onRedo={redo} canUndo={history.length > 0} canRedo={future.length > 0} />
        </div>
        <FingeringPanel notes={selNotes} instrument={instrument} element={selEl} measure={sel ? sel.m + 1 : null} />
        <div style={{ width: 300 }}>
          <FollowPanel active={followActive} onToggle={toggleFollow} disabled={!score} state={follow.state} targets={follow.targets} current={follow.current} error={follow.error} listening={follow.listening} />
        </div>
      </div>
      <div style={{ padding: "0 16px 16px" }}>
        <Waveform peaks={peaks} duration={duration} beat={beat} playhead={playhead} onSeek={handleSeek} />
      </div>
      <Toolbar
        status={status} errorMsg={errorMsg} bpm={beat?.bpm ?? null} beatsPerBar={score?.time_sig.beats ?? null}
        isPlaying={isPlaying} onUpload={handleUpload} onPlay={handlePlay} onStop={handleStop} onMeterChange={handleMeterChange} onDemo={loadJasmine}
        rate={rate} onRate={setRate} volume={volume} onVolume={(v) => { setVolumeState(v); setVolume(v); }}
        metronome={metronome} onMetronome={() => setMetronome((m) => !m)} loop={loop} onLoop={() => setLoop((l) => !l)}
      />
      {(dragOver || status === "loading") && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(246,247,251,.7)", backdropFilter: "blur(2px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, pointerEvents: "none" }}>
          <div style={{ background: C.surface, border: `2px dashed ${C.primary}`, borderRadius: 18, padding: "24px 40px", textAlign: "center", boxShadow: "0 16px 40px rgba(15,18,34,.12)" }}>
            {status === "loading" ? <div className="sw-spin" style={{ margin: "0 auto" }} /> : <div style={{ fontSize: 26, color: C.primary }}>♪</div>}
            <div style={{ fontSize: 14, fontWeight: 700, color: C.ink, marginTop: 6 }}>{status === "loading" ? "正在解析音频 · 转谱中" : "松开以上传音频"}</div>
            <div style={{ fontSize: 12, color: C.ink2, marginTop: 4 }}>MP3 / WAV / FLAC / M4A</div>
          </div>
        </div>
      )}
    </div>
  );
}