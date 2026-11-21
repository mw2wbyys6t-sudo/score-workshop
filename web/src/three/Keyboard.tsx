import { useMemo, useRef } from "react";
import * as THREE from "three";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { C } from "../theme";
import { useToonGradient, makeToon } from "./toon";
import type { ElementFingering } from "../types";

const WW = 0.62;
const BW = 0.38;
const DEPTH = 3.0;
const BDEPTH = 1.8;
const BLACK_PC = [1, 3, 6, 8, 10];
const isBlack = (m: number) => BLACK_PC.includes(((m % 12) + 12) % 12);

interface Props {
  activeNotes: number[];
  onPick: (midi: number) => void;
  fingering: ElementFingering[];
  low?: number;
  high?: number;
}

interface KeyDef { midi: number; x: number; black: boolean; }

function buildKeys(low: number, high: number): KeyDef[] {
  const keys: KeyDef[] = [];
  let wi = 0;
  for (let m = low; m <= high; m++) {
    if (isBlack(m)) {
      keys.push({ midi: m, x: wi * WW, black: true });
    } else {
      keys.push({ midi: m, x: wi * WW + WW / 2, black: false });
      wi++;
    }
  }
  return keys;
}

export default function Keyboard({ activeNotes, onPick, fingering, low = 48, high = 84 }: Props) {
  const gradient = useToonGradient();
  const white = useMemo(() => makeToon("#FFFFFF", gradient), [gradient]);
  const black = useMemo(() => makeToon(C.ink, gradient), [gradient]);
  const activeW = useMemo(() => makeToon(C.primary, gradient), [gradient]);
  const activeB = useMemo(() => makeToon(C.accent, gradient), [gradient]);
  const inkBasic = useMemo(() => new THREE.MeshBasicMaterial({ color: C.ink, side: THREE.BackSide }), []);

  // 音域对齐到 C 边界，保证白键从 C 开始
  const lo = Math.floor(low / 12) * 12;
  const hi = Math.ceil((high + 1) / 12) * 12 - 1;
  const keys = useMemo(() => buildKeys(lo, hi), [lo, hi]);
  const totalW = ((hi - lo + 1 - keys.filter((k) => k.black).length) * WW);
  const isActive = (m: number) => activeNotes.includes(m);
  const fingerOf = (m: number) => fingering.flatMap((e) => e.notes).find((n) => n.midi === m)?.finger ?? null;
  const pick = (m: number) => (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onPick(m); };

  // 按键下沉动画：每键一个 ref，useFrame 里 lerp 到目标深度
  const pressRefs = useRef<Map<number, THREE.Group>>(new Map());
  useFrame((_, dt) => {
    const k = Math.min(1, dt * 14);
    pressRefs.current.forEach((g, m) => {
      const target = isActive(m) ? -0.12 : 0;
      g.position.y += (target - g.position.y) * k;
    });
  });

  return (
    <group position={[-totalW / 2, 0, 0]}>
      {keys.map((key) => {
        const act = isActive(key.midi);
        const fg = fingerOf(key.midi);
        const depth = key.black ? BDEPTH : DEPTH;
        const h = key.black ? 0.34 : 0.3;
        const z = key.black ? -DEPTH / 2 + BDEPTH / 2 : 0;
        return (
          <group
            key={key.midi}
            ref={(g) => { if (g) pressRefs.current.set(key.midi, g); else pressRefs.current.delete(key.midi); }}
            position={[key.x, 0, z]}
          >
            <mesh material={act ? (key.black ? activeB : activeW) : key.black ? black : white} onClick={pick(key.midi)}>
              <boxGeometry args={[key.black ? BW : WW - 0.05, h, depth]} />
            </mesh>
            <mesh material={inkBasic} scale={[1.06, 1.15, 1.02]}>
              <boxGeometry args={[key.black ? BW : WW - 0.05, h, depth]} />
            </mesh>
            {act && fg != null && (
              <Text position={[0, 0.3, depth / 2 - 0.4]} fontSize={0.28} color={key.black ? "#FFFFFF" : C.ink} anchorX="center" anchorY="middle">
                {String(fg)}
              </Text>
            )}
          </group>
        );
      })}
    </group>
  );
}