import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { C } from "../theme";
import type { Instrument } from "../App";
import type { ElementFingering } from "../types";
import Fretboard from "../three/Fretboard";
import Keyboard from "../three/Keyboard";

interface Props {
  instrument: Instrument;
  onInstrumentChange: (i: Instrument) => void;
  activeNotes: number[];
  onPick: (midi: number) => void;
  fingering: ElementFingering[];
  low?: number;
  high?: number;
}

export default function InstrumentStage({ instrument, onInstrumentChange, activeNotes, onPick, fingering, low, high }: Props) {
  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", padding: 14, minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: C.ink3, letterSpacing: 1 }}>
          3D 乐器舞台
        </span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          {(["guitar", "piano"] as Instrument[]).map((i) => (
            <button
              key={i}
              onClick={() => onInstrumentChange(i)}
              style={{
                background: instrument === i ? C.primary : C.surface,
                color: instrument === i ? "#fff" : C.ink2,
                border: `1.5px solid ${instrument === i ? C.primary : C.line}`,
                borderRadius: 10,
                padding: "5px 14px",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {i === "guitar" ? "吉他" : "钢琴"}
            </button>
          ))}
        </div>
      </div>
      <div
        style={{
          flex: 1,
          minHeight: 320,
          borderRadius: 14,
          border: `1.5px solid ${C.line}`,
          background: "linear-gradient(180deg,#FFFFFF 0%,#F4F6FC 100%)",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {instrument === "guitar" ? (
          <Canvas camera={{ position: [6, 7.5, 6.5], fov: 40 }}>
            <ambientLight intensity={0.95} />
            <directionalLight position={[5, 10, 5]} intensity={1.2} />
            <directionalLight position={[-6, 4, -6]} intensity={0.5} color={C.primarySoft} />
            <Fretboard activeNotes={activeNotes} onPick={onPick} fingering={fingering} />
            <OrbitControls target={[6, 0, 0]} enablePan={false} enableZoom={false} minPolarAngle={0.3} maxPolarAngle={1.2} />
          </Canvas>
        ) : (
          <Canvas camera={{ position: [0, 6.5, 7.5], fov: 40 }}>
            <ambientLight intensity={0.95} />
            <directionalLight position={[0, 10, 5]} intensity={1.2} />
            <directionalLight position={[-6, 4, -6]} intensity={0.5} color={C.primarySoft} />
            <Keyboard activeNotes={activeNotes} onPick={onPick} fingering={fingering} low={low} high={high} />
            <OrbitControls target={[0, 0, 0]} enablePan={false} enableZoom={false} minPolarAngle={0.3} maxPolarAngle={1.2} />
          </Canvas>
        )}
      </div>
      <div style={{ marginTop: 8, fontSize: 11, color: C.ink3 }}>
        点击弦/键发声 · 拖动旋转视角
      </div>
    </div>
  );
}