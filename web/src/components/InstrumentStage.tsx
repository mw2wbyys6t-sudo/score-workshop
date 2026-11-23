import { Component, Suspense, useEffect, type ReactNode } from "react";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { C, grad } from "../theme";

// 程序化环境反射（无外部 HDR 下载），供 PBR 材质
function StudioEnv() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const tex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = tex;
    return () => { scene.environment = null; tex.dispose(); pmrem.dispose(); };
  }, [gl, scene]);
  return null;
}
import type { Instrument } from "../App";
import type { ElementFingering } from "../types";
import Fretboard from "../three/Fretboard";
import Keyboard from "../three/Keyboard";
import GuitarModel from "../three/GuitarModel";
import PianoModel from "../three/PianoModel";

class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() {
    return { err: true };
  }
  render() {
    return this.state.err ? this.props.fallback : this.props.children;
  }
}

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
        <span className="micro">3D 乐器舞台</span>
        <div className="seg" style={{ marginLeft: "auto" }}>
          {(["guitar", "piano"] as Instrument[]).map((i) => (
            <button key={i} className={`seg-btn ${instrument === i ? "on-grad" : ""}`} onClick={() => onInstrumentChange(i)}>
              {i === "guitar" ? "吉他" : "钢琴"}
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
        {instrument === "guitar" ? (
          <Canvas camera={{ position: [6.5, 10.5, 10.5], fov: 45 }}>
            <StudioEnv />
            <ambientLight intensity={0.5} />
            <directionalLight position={[5, 10, 5]} intensity={1.4} />
            <directionalLight position={[-6, 4, -6]} intensity={0.5} color={C.primarySoft} />
            <ModelBoundary fallback={<Fretboard activeNotes={activeNotes} onPick={onPick} fingering={fingering} />}>
              <Suspense fallback={<Fretboard activeNotes={activeNotes} onPick={onPick} fingering={fingering} />}>
                <GuitarModel activeNotes={activeNotes} onPick={onPick} fingering={fingering} />
              </Suspense>
            </ModelBoundary>
            <OrbitControls target={[6.5, 0, 0]} enablePan={false} enableZoom={false} minPolarAngle={0.3} maxPolarAngle={1.2} />
          </Canvas>
        ) : (
          <Canvas camera={{ position: [0, 8, 10], fov: 45 }}>
            <StudioEnv />
            <ambientLight intensity={0.5} />
            <directionalLight position={[0, 10, 5]} intensity={1.4} />
            <directionalLight position={[-6, 4, -6]} intensity={0.5} color={C.primarySoft} />
            <ModelBoundary fallback={<Keyboard activeNotes={activeNotes} onPick={onPick} fingering={fingering} low={low} high={high} />}>
              <Suspense fallback={<Keyboard activeNotes={activeNotes} onPick={onPick} fingering={fingering} low={low} high={high} />}>
                <PianoModel activeNotes={activeNotes} onPick={onPick} fingering={fingering} />
              </Suspense>
            </ModelBoundary>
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