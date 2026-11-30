import { Suspense, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { INSTRUMENTS, type Instrument } from "../lib/instrument";
import { groupOffset, focusPose, stageNotesFor, isRigActive, routePick, routeDrum, type StageFocus } from "../lib/ensembleLayout";
import { stageEnvConfig, type StageEnvMode } from "../lib/stageEnv";
import type { StageQuality } from "../lib/stageLighting";
import StageEnvironment from "../three/StageEnvironment";
import StageEffects from "../three/StageEffects";
import StageLighting from "../three/StageLighting";
import CameraRig from "../three/CameraRig";
import StageRenderPump from "../three/StageRenderPump";
import BandCharacterLayer, { MicrophoneStand } from "../three/BandCharacterSprite";
import StageParticles from "../three/StageParticles";
import { particleQuality, readMotionEnvironment } from "../lib/stageParticles";
import { StudioEnv, ModelBoundary } from "../three/stagePrimitives";
import Fretboard from "../three/Fretboard";
import Keyboard from "../three/Keyboard";
import GuitarModel from "../three/GuitarModel";
import PianoModel from "../three/PianoModel";
import BassModel, { BassFallback } from "../three/BassModel";
import DrumKitModel, { DrumKitFallback } from "../three/DrumKitModel";
import type { HiHatTechnique } from "../lib/drumKit";
import type { ElementFingering } from "../types";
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
  envMode?: StageEnvMode;
  quality?: StageQuality;
  autoFollow?: boolean;
  playing?: boolean;
  /** 采样加载等重任务期间暂停待机环境帧，避免和主线程解码抢时间。 */
  idle?: boolean;
}

const noopPick = async () => false;
const noopDrum = async () => false;

export default function EnsembleStage({ focus, audioInstrument, activeNotes, onPick, onDrum, fingering, hiHatTechnique, low, high, ensembleNotes, onSelectInstrument, envMode = "live", quality = "high", autoFollow = false, playing = false, idle = true }: Props) {
  // WebGL guard：不可用（含 SSR/node）时渲染中文 DOM 回退，不进入 Canvas（不白屏）。
  const [webglOk] = useState(isWebGLAvailable);
  const [contextLost, setContextLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const [motionQuality] = useState(() => particleQuality(readMotionEnvironment()));
  const [degraded, setDegraded] = useState(false);
  const effectiveQuality: StageQuality = quality === "low" || degraded ? "low" : "high";
  const sparkQuality = effectiveQuality === "low" ? "off" : motionQuality;
  const fog = stageEnvConfig(envMode).fog;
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
  const activeKinds = INSTRUMENTS.filter((i) => {
    const count = ensembleNotes ? (ensembleNotes[i]?.length ?? 0) : focus === i ? activeNotes.length : 0;
    return count > 0;
  });
  const activeCount = INSTRUMENTS.reduce((sum, i) => sum + (ensembleNotes ? (ensembleNotes[i]?.length ?? 0) : focus === i ? activeNotes.length : 0), 0);
  const energy = Math.min(1, (activeCount + (activeKinds.includes("drums") ? 4 : 0)) / 12);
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
      dpr={[1, 1.75]}
      frameloop="demand"
      camera={{ position: focusPose(focus).position, fov: 45 }}
      onCreated={({ gl }) => {
        // 上下文丢失（驱动重置/内存不足）：preventDefault 允许恢复，切换到可重试的中文回退。
        gl.domElement.addEventListener("webglcontextlost", (event) => {
          event.preventDefault();
          setContextLost(true);
        });
      }}
    >
      <StageRenderPump active={playing || idle} playing={playing} quality={quality} onSlowChange={setDegraded} />
      {effectiveQuality === "high" && <fogExp2 attach="fog" args={[fog.color, fog.density]} />}
      <StudioEnv />
      <StageEnvironment mode={envMode} energy={energy} quality={effectiveQuality} />
      <StageEffects mode={envMode} energy={energy} quality={effectiveQuality} />
      <StageLighting mode={envMode} playing={playing} energy={energy} quality={effectiveQuality} activeKinds={activeKinds} activeCount={activeCount} />
      <BandCharacterLayer
        focus={focus}
        audioInstrument={noteInstrument}
        activeNotes={activeNotes}
        ensembleNotes={ensembleNotes}
        energy={energy}
        onSelectInstrument={onSelectInstrument}
      />
      {sparkQuality !== "off" && (
        <StageParticles
          focus={focus}
          audioInstrument={noteInstrument}
          activeNotes={activeNotes}
          ensembleNotes={ensembleNotes}
          quality={sparkQuality}
        />
      )}
      {focus === "band" ? (
        <>
          <MicrophoneStand />
          <group position={groupOffset("drums")}>{rig("drums")}</group>
        </>
      ) : (
        INSTRUMENTS.map((i) => (
          <group key={i} position={groupOffset(i)}>{rig(i)}</group>
        ))
      )}
      <CameraRig focus={focus} autoFollow={autoFollow} playing={playing} energy={energy} activeKinds={activeKinds} />
    </Canvas>
  );
}