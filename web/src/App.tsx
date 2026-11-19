import { useEffect, useRef, useState } from "react";
import { C } from "./theme";
import Header from "./components/Header";
import InstrumentStage from "./components/InstrumentStage";
import ScoreWorkspace from "./components/ScoreWorkspace";
import Waveform from "./components/Waveform";
import Toolbar from "./components/Toolbar";
import { fetchScore } from "./lib/api";
import { decodeFile, computePeaks } from "./lib/waveform";
import { playScore, playNote, stop, transportSeconds } from "./lib/player";
import type { MusicalScore, BeatInfo } from "./types";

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

  useEffect(() => () => stopPlayback(), []);

  function stopPlayback() {
    stop();
    setIsPlaying(false);
    setPlayhead(null);
    setActiveNotes([]);
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  }

  async function handleUpload(file: File) {
    stopPlayback();
    setStatus("loading");
    setErrorMsg("");
    try {
      const res = await fetchScore(file);
      setScore(res.score);
      setBeat(res.beat);
      const { samples, duration } = await decodeFile(file);
      setPeaks(computePeaks(samples, 240));
      setDuration(duration);
      setStatus("ready");
    } catch (e) {
      setStatus("error");
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  }

  async function handlePlay() {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    if (!score) return;
    const bpm = beat?.bpm && beat.bpm > 0 ? beat.bpm : 120;
    setIsPlaying(true);
    try {
      await playScore(
        score,
        bpm,
        (midis) => setActiveNotes(midis),
        () => stopPlayback()
      );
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
      <div
        style={{
          flex: 1,
          display: "grid",
          gridTemplateColumns: "42% 58%",
          gap: 16,
          padding: 16,
          minHeight: 0,
        }}
      >
        <InstrumentStage
          instrument={instrument}
          onInstrumentChange={setInstrument}
          activeNotes={activeNotes}
          onPick={handlePick}
        />
        <ScoreWorkspace score={score} />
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
      />
    </div>
  );
}