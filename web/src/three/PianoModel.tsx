import { useMemo, useRef } from "react";
import * as THREE from "three";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { Text, useGLTF } from "@react-three/drei";
import { C } from "../theme";
import { PIANO_LEN, PIANO_WD, pianoKeyX, isBlackKey } from "../lib/music";
import type { ElementFingering } from "../types";

interface Props {
  activeNotes: number[];
  onPick: (midi: number) => void;
  fingering: ElementFingering[];
}

export default function PianoModel({ activeNotes, onPick, fingering }: Props) {
  const { scene } = useGLTF("/models/piano.glb");

  const model = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && o.name.startsWith("key_")) {
        mesh.material = (mesh.material as THREE.Material).clone();
        mesh.userData.baseY = mesh.position.y;
      }
    });
    return clone;
  }, [scene]);

  const keyRefs = useMemo(() => {
    const map = new Map<number, THREE.Mesh>();
    model.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name.startsWith("key_")) map.set(parseInt(o.name.slice(4), 10), o as THREE.Mesh); });
    return map;
  }, [model]);

  const active = new Set(activeNotes);
  const handColor = (m: number) => (m >= 60 ? C.primary : C.violet);

  // 高亮（左右手分配色）
  useMemo(() => {
    keyRefs.forEach((mesh, m) => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const on = active.has(m);
      mat.emissive.set(on ? handColor(m) : "#000000");
      mat.emissiveIntensity = on ? 0.55 : 0;
    });
  }, [activeNotes, keyRefs]);

  // 按键下沉动画
  useFrame((_, dt) => {
    const k = Math.min(1, dt * 16);
    keyRefs.forEach((mesh, m) => {
      const base = mesh.userData.baseY as number;
      const target = active.has(m) ? base - (isBlackKey(m) ? 0.07 : 0.05) : base;
      mesh.position.y += (target - mesh.position.y) * k;
    });
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.object.name.startsWith("key_")) onPick(parseInt(e.object.name.slice(4), 10));
  };

  const fingerOf = (m: number) => fingering.flatMap((e) => e.notes).find((n) => n.midi === m)?.finger ?? null;

  return (
    <group position={[-PIANO_LEN / 2, 0, 0]}>
      <primitive object={model} onClick={handleClick} />
      {activeNotes.map((m) => {
        const fg = fingerOf(m);
        if (fg == null) return null;
        return (
          <Text key={m} position={[pianoKeyX(m), 0.55, PIANO_WD / 2 - 0.3]} fontSize={0.22} color={C.ink} anchorX="center" anchorY="middle">
            {String(fg)}
          </Text>
        );
      })}
    </group>
  );
}