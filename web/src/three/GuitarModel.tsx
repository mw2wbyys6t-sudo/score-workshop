import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { Text, useGLTF } from "@react-three/drei";
import { C } from "../theme";
import { STRING_MIDI, FRET_COUNT, fretPosition, guitarStringFret } from "../lib/music";
import type { ElementFingering } from "../types";

const SCALE = 14;
const LEN = fretPosition(FRET_COUNT, SCALE) + 0.6;
function xToFret(x: number): number {
  for (let f = 1; f <= FRET_COUNT; f++) if (fretPosition(f, SCALE) > x) return f;
  return FRET_COUNT;
}
const stringZ = (s: number) => -1.0 + s * 0.4;

interface Props {
  activeNotes: number[];
  onPick: (midi: number) => void;
  fingering: ElementFingering[];
}

export default function GuitarModel({ activeNotes, onPick, fingering }: Props) {
  const { scene } = useGLTF("/models/guitar.glb");

  // 保留 glb 的 PBR 材质；每弦独立 clone 以便高亮
  const model = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && o.name.startsWith("string_")) mesh.material = (mesh.material as THREE.Material).clone();
    });
    return clone;
  }, [scene]);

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
        const m = mesh.material as THREE.MeshStandardMaterial;
        const on = activeStrings.has(s);
        m.emissive.set(on ? C.primary : "#000000");
        m.emissiveIntensity = on ? 0.7 : 0;
      }
    });
  }, [activeStrings, model]);

  // 拨弦微振
  const stringRefs = useMemo(() => {
    const map = new Map<number, THREE.Mesh>();
    model.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name.startsWith("string_")) map.set(parseInt(o.name.slice(7), 10), o as THREE.Mesh); });
    return map;
  }, [model]);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    stringRefs.forEach((mesh, s) => {
      mesh.position.y = activeStrings.has(s) ? 0.13 + Math.sin(t * 42 + s * 1.7) * 0.02 : 0.13;
    });
  });

  const markerMat = useMemo(() => new THREE.MeshStandardMaterial({ color: C.primary, roughness: 0.35, metalness: 0.1 }), []);

  const pickAt = (x: number, z: number) => {
    const s = Math.min(5, Math.max(0, Math.round((z + 1.0) / 0.4)));
    onPick(STRING_MIDI[s] + xToFret(x));
  };
  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.object.name.startsWith("string_")) {
      const s = parseInt(e.object.name.slice(7), 10);
      onPick(STRING_MIDI[s] + xToFret(e.point.x));
    }
  };
  const handleProxy = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); pickAt(e.point.x, e.point.z); };

  return (
    <group>
      <primitive object={model} onClick={handleClick} />
      <mesh position={[LEN / 2, 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]} onClick={handleProxy}>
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
            <mesh position={[x, 0.2, stringZ(s)]} material={markerMat}>
              <sphereGeometry args={[0.15, 20, 20]} />
            </mesh>
            <Text position={[x, 0.6, stringZ(s)]} fontSize={0.3} color={C.ink} anchorX="center" anchorY="middle">
              {String(finger)}
            </Text>
          </group>
        );
      })}
    </group>
  );
}