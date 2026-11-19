import { useState } from "react";
import { C } from "./theme";
import Header from "./components/Header";
import InstrumentStage from "./components/InstrumentStage";
import ScoreWorkspace from "./components/ScoreWorkspace";
import Waveform from "./components/Waveform";
import Toolbar from "./components/Toolbar";
import { fetchScore } from "./lib/api";
import { decodeFile, computePeaks } from "./lib/waveform";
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

  async function handleUpload(file: File) {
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
          onPick={(midi) => setActiveNotes([midi])}
        />
        <ScoreWorkspace score={score} />
      </div>
      <div style={{ padding: "0 16px 16px" }}>
        <Waveform peaks={peaks} duration={duration} beat={beat} />
      </div>
      <Toolbar
        status={status}
        errorMsg={errorMsg}
        bpm={beat?.bpm ?? null}
        beatsPerBar={score?.time_sig.beats ?? null}
        onUpload={handleUpload}
        onPlay={() => {}}
      />
    </div>
  );
}