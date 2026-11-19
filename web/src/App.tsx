import { useState } from "react";
import { C } from "./theme";
import Header from "./components/Header";
import InstrumentStage from "./components/InstrumentStage";
import ScoreWorkspace from "./components/ScoreWorkspace";
import Waveform from "./components/Waveform";
import Toolbar from "./components/Toolbar";

export type Instrument = "guitar" | "piano";

export default function App() {
  const [instrument, setInstrument] = useState<Instrument>("guitar");
  const [score, setScore] = useState<any>(null);
  const [activeNotes, setActiveNotes] = useState<number[]>([]);

  return (
    <div
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: C.paper,
      }}
    >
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
        <Waveform />
      </div>
      <Toolbar />
    </div>
  );
}