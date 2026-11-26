import { Suspense, useEffect, useRef, useState, type ComponentRef } from "react";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { INSTRUMENTS, type Instrument } from "../lib/instrument";
import { groupOffset, focusPose, stageNotesFor, isRigActive, routePick, routeDrum, type StageFocus } from "../lib/ensembleLayout";
import BandCharacterLayer from "../three/BandCharacterSprite";
import { StudioEnv, ModelBoundary } from "../three/stagePrimitives";
import Fretboard from "../three/Fretboard";
import Keyboard from "../three/Keyboard";
import GuitarModel from "../three/GuitarModel";
import PianoModel from "../three/PianoModel";
import BassModel, { BassFallback } from "../three/BassModel";
import DrumKitModel, { DrumKitFallback } from "../three/DrumKitModel";
import type { HiHatTechnique } from "../lib/drumKit";
import type { ElementFingering } from "../types";
import { C } from "../theme";
import { isWebGLAvailable, WEBGL_UNSUPPORTED_MESSAGE, WEBGL_CONTEXT_LOST_MESSAGE } from "../lib/webgl";
import WebGLFallback from "./WebGLFallback";

interface Props {
  focus: StageFocus;
  audioInstrument?: Instrument;
  activeNotes: number[];
  onPick: (midi: number) => Promise<boolean>;
  onDrum: (piece: string, technique: string) => Promise<boolean>;
  fingering: ElementFingering[];
  hiHatTechnique: HiHatTechnique;
  low?: number;
  high?: number;
  /** 合奏播放时按乐器分发的可闻轨高亮；提供时所有乐器 rig 同时高亮。 */
  ensembleNotes?: Partial<Record<Instrument, number[]>>;
  onSelectInstrument?: (instrument: Instrument) => void;
}

const noopPick = async () => false;
const noopDrum = async () => false;

function FocusControls({ focus }: { focus: StageFocus }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  useEffect(() => {
    const pose = focusPose(focus);
    const portraitBand = focus === "band" && size.width < size.height;
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = portraitBand ? 72 : 45;
      camera.updateProjectionMatrix();
    }
    camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    if (controls.current) {
      controls.current.target.set(pose.target[0], pose.target[1], pose.target[2]);
      controls.current.update();
    }
  }, [focus, camera, size.width, size.height]);
  return <OrbitControls ref={controls} enablePan={false} enableZoom={false} minPolarAngle={0.3} maxPolarAngle={1.35} />;
}

export default function EnsembleStage({ focus, audioInstrument, activeNotes, onPick, onDrum, fingering, hiHatTechnique, low, high, ensembleNotes, onSelectInstrument }: Props) {
  // WebGL guard：不可用（含 SSR/node）时渲染中文 DOM 回退，不进入 Canvas（不白屏）。
  const [webglOk] = useState(isWebGLAvailable);
  const [contextLost, setContextLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  if (!webglOk) return <WebGLFallback message={WEBGL_UNSUPPORTED_MESSAGE} />;
  if (contextLost) {
    return (
      <WebGLFallback
        message={WEBGL_CONTEXT_LOST_MESSAGE}
        onRetry={() => { setContextLost(false); setCanvasKey((key) => key + 1); }}
      />
    );
  }
  const noteInstrument: Instrument = audioInstrument ?? (focus === "band" ? "guitar" : focus);
  const rig = (i: Instrument) => {
    const active = isRigActive(focus, i);
    const notes = stageNotesFor(focus === "band" ? noteInstrument : focus, i, activeNotes, ensembleNotes);
    const pick = active && routePick(i) ? onPick : noopPick;
    const drum = active && routeDrum(i) ? onDrum : noopDrum;
    switch (i) {
      case "guitar":
        return (
          <ModelBoundary fallback={<Fretboard activeNotes={notes} onPick={pick} fingering={fingering} />}>
            <Suspense fallback={<Fretboard activeNotes={notes} onPick={pick} fingering={fingering} />}>
              <GuitarModel activeNotes={notes} onPick={pick} fingering={fingering} />
            </Suspense>
          </ModelBoundary>
        );
      case "piano":
        return (
          <ModelBoundary fallback={<Keyboard activeNotes={notes} onPick={pick} fingering={fingering} low={low} high={high} />}>
            <Suspense fallback={<Keyboard activeNotes={notes} onPick={pick} fingering={fingering} low={low} high={high} />}>
              <PianoModel activeNotes={notes} onPick={pick} fingering={fingering} />
            </Suspense>
          </ModelBoundary>
        );
      case "bass":
        return (
          <ModelBoundary fallback={<BassFallback activeNotes={notes} onPick={pick} />}>
            <Suspense fallback={<BassFallback activeNotes={notes} onPick={pick} />}>
              <BassModel activeNotes={notes} onPick={pick} />
            </Suspense>
          </ModelBoundary>
        );
      default:
        return (
          <ModelBoundary fallback={<DrumKitFallback hiHatTechnique={hiHatTechnique} onDrum={drum} />}>
            <Suspense fallback={<DrumKitFallback hiHatTechnique={hiHatTechnique} onDrum={drum} />}>
              <DrumKitModel hiHatTechnique={hiHatTechnique} onDrum={drum} />
            </Suspense>
          </ModelBoundary>
        );
    }
  };
  return (
    <Canvas
      key={canvasKey}
      camera={{ position: focusPose(focus).position, fov: 45 }}
      onCreated={({ gl }) => {
        // 上下文丢失（驱动重置/内存不足）：preventDefault 允许恢复，切换到可重试的中文回退。
        gl.domElement.addEventListener("webglcontextlost", (event) => {
          event.preventDefault();
          setContextLost(true);
        });
      }}
    >
      <StudioEnv />
      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 10, 5]} intensity={1.4} />
      <directionalLight position={[-6, 4, -6]} intensity={0.5} color={C.primarySoft} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <circleGeometry args={[16, 48]} />
        <meshStandardMaterial color="#EEF0FF" />
      </mesh>
      <BandCharacterLayer
        focus={focus}
        audioInstrument={noteInstrument}
        activeNotes={activeNotes}
        ensembleNotes={ensembleNotes}
        onSelectInstrument={onSelectInstrument}
      />
      {focus === "band" ? (
        <group position={groupOffset("drums")}>{rig("drums")}</group>
      ) : (
        INSTRUMENTS.map((i) => (
          <group key={i} position={groupOffset(i)}>{rig(i)}</group>
        ))
      )}
      <FocusControls focus={focus} />
    </Canvas>
  );
}