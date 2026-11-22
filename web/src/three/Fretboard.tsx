import { useMemo, useRef } from "react";
import * as THREE from "three";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { C } from "../theme";
import { useToonGradient, makeToon } from "./toon";
import { STRING_MIDI, FRET_COUNT, fretPosition, guitarStringFret } from "../lib/music";
import type { ElementFingering } from "../types";

const SCALE = 14;
const LEN = fretPosition(FRET_COUNT, SCALE) + 0.6;
const WIDTH = 2.4;
const stringZ = (s: number) => -1.0 + s * (2.0 / 5);
const stringR = (s: number) => 0.055 - s * 0.007;

function xToFret(x: number): number {
  for (let f = 1; f <= FRET_COUNT; f++) {
    if (fretPosition(f, SCALE) > x) return f;
  }
  return FRET_COUNT;
}

interface Props {
  activeNotes: number[];
  onPick: (midi: number) => void;
  fingering: ElementFingering[];
}

export default function Fretboard({ activeNotes, onPick, fingering }: Props) {
  const gradient = useToonGradient();
  const wood = useMemo(() => makeToon(C.wood, gradient), [gradient]);
  const woodDark = useMemo(() => makeToon(C.woodDark, gradient), [gradient]);
  const metal = useMemo(() => makeToon(C.metal, gradient), [gradient]);
  const metalDark = useMemo(() => makeToon(C.metalDark, gradient), [gradient]);
  const inkBasic = useMemo(() => new THREE.MeshBasicMaterial({ color: C.ink, side: THREE.BackSide }), []);
  const accent = useMemo(() => makeToon(C.accent, gradient), [gradient]);
  const primary = useMemo(() => makeToon(C.primary, gradient), [gradient]);

  const frets = useMemo(() => Array.from({ length: FRET_COUNT }, (_, i) => i + 1), []);
  const markers = [3, 5, 7, 9, 12, 15, 17, 19, 21];
  const stringGlow = useMemo(() => makeToon(C.primary, gradient), [gradient]);

  const stringOf = (midi: number): number | null => {
    const nf = fingering.flatMap((e) => e.notes).find((n) => n.midi === midi);
    if (nf && nf.string != null) return 6 - nf.string;
    const sf = guitarStringFret(midi);
    return sf ? 6 - sf.string : null;
  };
  const activeStrings = new Set(activeNotes.map(stringOf).filter((s): s is number => s != null));

  // 拨弦振动：活跃弦横向微摆
  const stringRefs = useRef<Map<number, THREE.Mesh>>(new Map());
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    stringRefs.current.forEach((mesh, s) => {
      mesh.position.y = activeStrings.has(s) ? 0.09 + Math.sin(t * 42 + s * 1.7) * 0.022 : 0.09;
    });
  });

  const handleString = (s: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const x = e.point.x;
    const fret = xToFret(x);
    onPick(STRING_MIDI[s] + fret);
  };

  return (
    <group>
      {/* 指板面板 + 反向外壳描边 */}
      <mesh position={[LEN / 2, -0.06, 0]} material={wood}>
        <boxGeometry args={[LEN, 0.12, WIDTH]} />
      </mesh>
      <mesh position={[LEN / 2, -0.06, 0]} material={inkBasic} scale={[1.02, 1.6, 1.04]}>
        <boxGeometry args={[LEN, 0.12, WIDTH]} />
      </mesh>
      {/* 琴枕 */}
      <mesh position={[0, 0.02, 0]} material={metalDark}>
        <boxGeometry args={[0.12, 0.1, WIDTH]} />
      </mesh>
      {/* 品丝 */}
      {frets.map((f) => (
        <mesh key={f} position={[fretPosition(f, SCALE), 0.02, 0]} material={metal}>
          <boxGeometry args={[0.07, 0.07, WIDTH]} />
        </mesh>
      ))}
      {/* 品位点 */}
      {markers.map((f) => {
        const x = (fretPosition(f - 1, SCALE) + fretPosition(f, SCALE)) / 2;
        const double = f === 12;
        return (
          <group key={f}>
            <mesh position={[x, 0.01, double ? -0.5 : 0]} rotation={[-Math.PI / 2, 0, 0]} material={metalDark}>
              <circleGeometry args={[0.11, 24]} />
            </mesh>
            {double && (
              <mesh position={[x, 0.01, 0.5]} rotation={[-Math.PI / 2, 0, 0]} material={metalDark}>
                <circleGeometry args={[0.11, 24]} />
              </mesh>
            )}
          </group>
        );
      })}
      {/* 琴弦（可点击） */}
      {STRING_MIDI.map((_, s) => (
        <mesh
          key={s}
          ref={(m) => { if (m) stringRefs.current.set(s, m); else stringRefs.current.delete(s); }}
          position={[LEN / 2, 0.09, stringZ(s)]}
          rotation={[0, 0, Math.PI / 2]}
          material={activeStrings.has(s) ? stringGlow : s < 3 ? metalDark : metal}
          onClick={handleString(s)}
        >
          <cylinderGeometry args={[activeStrings.has(s) ? stringR(s) * 1.5 : stringR(s), stringR(s), LEN, 12]} />
        </mesh>
      ))}
      {/*  activeNotes 高亮 + 指号 */}
      {activeNotes.map((midi, i) => {
        const nf = fingering.flatMap((e) => e.notes).find((n) => n.midi === midi);
        const sf = nf && nf.string != null && nf.fret != null
          ? { string: nf.string, fret: nf.fret }
          : guitarStringFret(midi);
        if (!sf) return null;
        const s = 6 - sf.string;
        const x =
          sf.fret === 0
            ? 0.15
            : (fretPosition(sf.fret - 1, SCALE) + fretPosition(sf.fret, SCALE)) / 2;
        const finger = nf?.finger ?? 1;
        return (
          <group key={`${midi}-${i}`}>
            <mesh position={[x, 0.16, stringZ(s)]} material={i === 0 ? accent : primary}>
              <sphereGeometry args={[0.16, 20, 20]} />
            </mesh>
            <mesh position={[x, 0.16, stringZ(s)]} material={inkBasic} scale={1.25}>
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
