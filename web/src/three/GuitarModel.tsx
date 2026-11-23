import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ThreeEvent } from "@react-three/fiber";
import { Text, useGLTF } from "@react-three/drei";
import { C } from "../theme";
import { useToonGradient, makeToon } from "./toon";
import { STRING_MIDI, FRET_COUNT, fretPosition, guitarStringFret } from "../lib/music";
import type { ElementFingering } from "../types";

const SCALE = 14;
const LEN = fretPosition(FRET_COUNT, SCALE) + 0.6;
function xToFret(x: number): number {
  for (let f = 1; f <= FRET_COUNT; f++) if (fretPosition(f, SCALE) > x) return f;
  return FRET_COUNT;
}
const stringZ = (s: number) => -1.0 + s * (2.0 / 5);

interface Props {
  activeNotes: number[];
  onPick: (midi: number) => void;
  fingering: ElementFingering[];
}

export default function GuitarModel({ activeNotes, onPick, fingering }: Props) {
  const { scene } = useGLTF("/models/guitar.glb");
  const gradient = useToonGradient();

  const toon = useMemo(
    () => ({
      wood: makeToon(C.wood, gradient),
      woodDark: makeToon(C.woodDark, gradient),
      metal: makeToon(C.metal, gradient),
      metalDark: makeToon(C.metalDark, gradient),
      ink: makeToon(C.ink, gradient),
      white: makeToon("#FFFFFF", gradient),
      glow: makeToon(C.primary, gradient),
    }),
    [gradient],
  );

  const model = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        const name = (mesh.material as THREE.Material)?.name ?? "wood";
        mesh.userData.matKey = name;
        mesh.material = (toon as Record<string, THREE.Material>)[name] ?? toon.wood;
      }
    });
    return clone;
  }, [scene, toon]);

  // 活跃弦高亮
  const stringOf = (midi: number): number | null => {
    const nf = fingering.flatMap((e) => e.notes).find((n) => n.midi === midi);
    if (nf && nf.string != null) return 6 - nf.string;
    const sf = guitarStringFret(midi);
    return sf ? 6 - sf.string : null;
  };
  const activeStrings = new Set(activeNotes.map(stringOf).filter((s): s is number => s != null));
  useEffect(() => {
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && o.name.startsWith("string_")) {
        const s = parseInt(o.name.slice(7), 10);
        mesh.material = activeStrings.has(s) ? toon.glow : (toon as Record<string, THREE.Material>)[mesh.userData.matKey] ?? toon.metal;
      }
    });
  }, [activeStrings, model, toon]);

  const pickAt = (x: number, z: number) => {
    const s = Math.min(5, Math.max(0, Math.round((z + 1.0) / 0.4)));
    const fret = xToFret(x);
    onPick(STRING_MIDI[s] + fret);
  };
  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const name = e.object.name;
    if (name.startsWith("string_")) {
      const s = parseInt(name.slice(7), 10);
      onPick(STRING_MIDI[s] + xToFret(e.point.x));
    }
  };
  const handleProxy = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    pickAt(e.point.x, e.point.z);
  };

  return (
    <group>
      <primitive object={model} onClick={handleClick} />
      {/* 不可见拾取代理面：稳定命中 (弦,品)，避免细弦难点击 */}
      <mesh position={[LEN / 2, 0.14, 0]} rotation={[-Math.PI / 2, 0, 0]} onClick={handleProxy}>
        <planeGeometry args={[LEN, 2.4]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {activeNotes.map((midi, i) => {
        const nf = fingering.flatMap((e) => e.notes).find((n) => n.midi === midi);
        const sf = nf && nf.string != null && nf.fret != null ? { string: nf.string, fret: nf.fret } : guitarStringFret(midi);
        if (!sf) return null;
        const s = 6 - sf.string;
        const x = sf.fret === 0 ? 0.15 : (fretPosition(sf.fret - 1, SCALE) + fretPosition(sf.fret, SCALE)) / 2;
        const finger = nf?.finger ?? 1;
        return (
          <group key={`${midi}-${i}`}>
            <mesh position={[x, 0.16, stringZ(s)]} material={i === 0 ? toon.glow : toon.metal}>
              <sphereGeometry args={[0.16, 20, 20]} />
            </mesh>
            <Text position={[x, 0.55, stringZ(s)]} fontSize={0.3} color={C.ink} anchorX="center" anchorY="middle">
              {String(finger)}
            </Text>
          </group>
        );
      })}
    </group>
  );
}