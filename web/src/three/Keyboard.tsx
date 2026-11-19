import { useMemo } from "react";
import * as THREE from "three";
import { ThreeEvent } from "@react-three/fiber";
import { C } from "../theme";
import { useToonGradient, makeToon } from "./toon";

const WHITE = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84];
const BLACK = [61, 63, 66, 68, 70, 73, 75, 78, 80, 82];
// 黑键位于哪些白键索引右侧（每个八度 C D F G A）
const BLACK_AFTER = [0, 1, 3, 4, 5, 7, 8, 10, 11, 12];
const WW = 0.62;
const BW = 0.36;
const DEPTH = 3.0;
const BDEPTH = 1.8;

interface Props {
  activeNotes: number[];
  onPick: (midi: number) => void;
}

export default function Keyboard({ activeNotes, onPick }: Props) {
  const gradient = useToonGradient();
  const white = useMemo(() => makeToon("#FFFFFF", gradient), [gradient]);
  const black = useMemo(() => makeToon(C.ink, gradient), [gradient]);
  const activeW = useMemo(() => makeToon(C.primary, gradient), [gradient]);
  const activeB = useMemo(() => makeToon(C.accent, gradient), [gradient]);
  const inkBasic = useMemo(() => new THREE.MeshBasicMaterial({ color: C.ink, side: THREE.BackSide }), []);

  const totalW = WHITE.length * WW;
  const isActive = (m: number) => activeNotes.includes(m);
  const pick = (m: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onPick(m);
  };

  return (
    <group position={[-totalW / 2, 0, 0]}>
      {/* 白键 */}
      {WHITE.map((m, i) => {
        const act = isActive(m);
        return (
          <group key={m} position={[i * WW + WW / 2, act ? -0.06 : 0, 0]}>
            <mesh material={act ? activeW : white} onClick={pick(m)}>
              <boxGeometry args={[WW - 0.05, 0.3, DEPTH]} />
            </mesh>
            <mesh material={inkBasic} scale={[1.06, 1.15, 1.02]}>
              <boxGeometry args={[WW - 0.05, 0.3, DEPTH]} />
            </mesh>
          </group>
        );
      })}
      {/* 黑键 */}
      {BLACK.map((m, k) => {
        const after = BLACK_AFTER[k];
        const x = (after + 1) * WW;
        const act = isActive(m);
        return (
          <group key={m} position={[x, act ? 0.12 : 0.2, -DEPTH / 2 + BDEPTH / 2]}>
            <mesh material={act ? activeB : black} onClick={pick(m)}>
              <boxGeometry args={[BW, 0.34, BDEPTH]} />
            </mesh>
            <mesh material={inkBasic} scale={[1.1, 1.12, 1.03]}>
              <boxGeometry args={[BW, 0.34, BDEPTH]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
