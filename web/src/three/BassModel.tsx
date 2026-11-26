import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { C } from "../theme";
import {
  BASS_FRETBOARD_WIDTH,
  BASS_FRET_COUNT,
  BASS_STRING_MIDI,
  bassFretAtX,
  bassFretPosition,
  bassMidiAt,
  bassStringAtZ,
  bassStringDisplacement,
  bassStringFret,
  bassStringZ,
  canPlayBassMidi,
  type StringHit,
} from "../lib/bass";

const LEN = bassFretPosition(BASS_FRET_COUNT) + 0.6;
const STRING_Y = 0.16;
const STRING_START = -1.8;
const STRING_END = LEN + 3.25;

interface Props {
  activeNotes: number[];
  onPick: (midi: number) => Promise<boolean>;
}

function ActiveMarkers({ activeNotes }: { activeNotes: number[] }) {
  return (
    <>
      {activeNotes.map((midi, index) => {
        const position = bassStringFret(midi);
        if (!position || !canPlayBassMidi(midi)) return null;
        const stringIndex = 4 - position.string;
        const x = position.fret === 0
          ? 0.15
          : (bassFretPosition(position.fret - 1) + bassFretPosition(position.fret)) / 2;
        return (
          <mesh key={`${midi}-${index}`} position={[x, 0.24, bassStringZ(stringIndex)]}>
            <sphereGeometry args={[0.14, 20, 20]} />
            <meshStandardMaterial color={C.primary} roughness={0.3} metalness={0.1} />
          </mesh>
        );
      })}
    </>
  );
}

function BassScene({ scene, activeNotes, onPick }: Props & { scene: THREE.Group }) {
  const [model, setModel] = useState<THREE.Group | null>(null);
  const stringRefs = useRef(new Map<number, THREE.Mesh>());
  const hits = useRef<StringHit[]>([]);
  const serial = useRef(0);
  const active = useMemo(() => new Set(activeNotes), [activeNotes]);

  useEffect(() => {
    const clone = scene.clone(true);
    const materials: THREE.Material[] = [];
    clone.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !object.name.startsWith("string_")) return;
      const cloned = (mesh.material as THREE.Material).clone();
      mesh.material = cloned;
      materials.push(cloned);
    });
    setModel(clone);
    return () => materials.forEach((material) => material.dispose());
  }, [scene]);

  useEffect(() => {
    if (!model) return;
    model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !object.name.startsWith("string_")) return;
      const index = Number(object.name.slice(7));
      stringRefs.current.set(index, mesh);
      mesh.userData.baseY = mesh.position.y;
    });
    return () => stringRefs.current.clear();
  }, [model]);

  const trigger = async (midi: number) => {
    const position = bassStringFret(midi);
    const started = await onPick(midi);
    if (started && position && canPlayBassMidi(midi)) {
      hits.current.push({ id: ++serial.current, stringIndex: 4 - position.string, startedAt: performance.now() / 1000 });
    }
  };

  const handleString = (stringIndex: number) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const fret = bassFretAtX(event.point.x);
    const midi = fret == null ? null : bassMidiAt(stringIndex, fret);
    if (midi != null) void trigger(midi);
  };

  const handleProxy = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const stringIndex = bassStringAtZ(event.point.z);
    const fret = bassFretAtX(event.point.x);
    if (stringIndex == null || fret == null) return;
    const midi = bassMidiAt(stringIndex, fret);
    if (midi != null) void trigger(midi);
  };

  const handleNode = (event: ThreeEvent<MouseEvent>) => {
    if (!event.object.name.startsWith("string_")) return;
    handleString(Number(event.object.name.slice(7)))(event);
  };

  useFrame(() => {
    const now = performance.now() / 1000;
    hits.current = hits.current.filter((hit) => now - hit.startedAt < 0.5);
    stringRefs.current.forEach((mesh, stringIndex) => {
      const baseY = mesh.userData.baseY as number;
      mesh.position.y = baseY + bassStringDisplacement(hits.current, stringIndex, now);
      const lit = [...active].some((midi) => bassStringFret(midi)?.string === 4 - stringIndex);
      const material = mesh.material as THREE.MeshStandardMaterial;
      material.emissive.set(lit ? C.primary : "#000000");
      material.emissiveIntensity = lit ? 0.65 : 0;
    });
  });

  if (!model) return null;
  return (
    <group>
      <primitive object={model} onClick={handleNode} />
      <mesh position={[LEN / 2, 0.22, 0]} rotation={[-Math.PI / 2, 0, 0]} onClick={handleProxy}>
        <planeGeometry args={[LEN, BASS_FRETBOARD_WIDTH]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <ActiveMarkers activeNotes={activeNotes} />
    </group>
  );
}

export function BassFallback({ activeNotes, onPick }: Props) {
  const stringRefs = useRef(new Map<number, THREE.Mesh>());
  const hits = useRef<StringHit[]>([]);
  const serial = useRef(0);
  const active = useMemo(() => new Set(activeNotes), [activeNotes]);

  const trigger = async (midi: number) => {
    const position = bassStringFret(midi);
    const started = await onPick(midi);
    if (started && position && canPlayBassMidi(midi)) {
      hits.current.push({ id: ++serial.current, stringIndex: 4 - position.string, startedAt: performance.now() / 1000 });
    }
  };

  const handleString = (stringIndex: number) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const fret = bassFretAtX(event.point.x);
    const midi = fret == null ? null : bassMidiAt(stringIndex, fret);
    if (midi != null) void trigger(midi);
  };

  const handleProxy = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const stringIndex = bassStringAtZ(event.point.z);
    const fret = bassFretAtX(event.point.x);
    if (stringIndex == null || fret == null) return;
    const midi = bassMidiAt(stringIndex, fret);
    if (midi != null) void trigger(midi);
  };

  useFrame(() => {
    const now = performance.now() / 1000;
    hits.current = hits.current.filter((hit) => now - hit.startedAt < 0.5);
    stringRefs.current.forEach((mesh, stringIndex) => {
      mesh.position.y = STRING_Y + bassStringDisplacement(hits.current, stringIndex, now);
    });
  });

  return (
    <group>
      <mesh position={[LEN + 1.4, -0.23, 0]}>
        <boxGeometry args={[3.8, 0.5, 3.0]} />
        <meshStandardMaterial color="#6E2E17" roughness={0.24} metalness={0.05} />
      </mesh>
      <mesh position={[-0.9, -0.03, 0]}>
        <boxGeometry args={[1.8, 0.16, 1.0]} />
        <meshStandardMaterial color="#6E2E17" roughness={0.24} metalness={0.05} />
      </mesh>
      <mesh position={[LEN / 2, -0.04, 0]}>
        <boxGeometry args={[LEN, 0.12, 0.62]} />
        <meshStandardMaterial color="#522C1B" roughness={0.38} />
      </mesh>
      <mesh position={[LEN / 2, 0.02, 0]}>
        <boxGeometry args={[LEN, 0.05, BASS_FRETBOARD_WIDTH]} />
        <meshStandardMaterial color="#241F1C" roughness={0.32} />
      </mesh>
      <mesh position={[0, 0.02, 0]}>
        <boxGeometry args={[0.12, 0.10, BASS_FRETBOARD_WIDTH]} />
        <meshStandardMaterial color="#E8E0CD" roughness={0.4} />
      </mesh>
      {Array.from({ length: BASS_FRET_COUNT }, (_, index) => index + 1).map((fret) => (
        <mesh key={fret} position={[bassFretPosition(fret), 0.02, 0]}>
          <boxGeometry args={[0.055, 0.06, BASS_FRETBOARD_WIDTH]} />
          <meshStandardMaterial color="#C7CDD8" metalness={0.9} roughness={0.25} />
        </mesh>
      ))}
      {[LEN + 0.25, LEN + 1.65].map((x) => (
        <mesh key={x} position={[x, 0.09, 0]}>
          <boxGeometry args={[0.18, 0.12, 1.25]} />
          <meshStandardMaterial color="#12151B" roughness={0.28} />
        </mesh>
      ))}
      <mesh position={[LEN + 3.25, 0.10, 0]}>
        <boxGeometry args={[0.26, 0.10, 1.55]} />
        <meshStandardMaterial color="#B7C0CE" metalness={1} roughness={0.22} />
      </mesh>
      {BASS_STRING_MIDI.map((_openMidi, stringIndex) => {
        const lit = [...active].some((midi) => bassStringFret(midi)?.string === 4 - stringIndex);
        return (
          <mesh
            key={stringIndex}
            name={`string_${stringIndex}`}
            ref={(mesh) => {
              if (mesh) stringRefs.current.set(stringIndex, mesh);
              else stringRefs.current.delete(stringIndex);
            }}
            position={[(STRING_START + STRING_END) / 2, STRING_Y, bassStringZ(stringIndex)]}
            rotation={[0, 0, Math.PI / 2]}
            onClick={handleString(stringIndex)}
          >
            <cylinderGeometry args={[0.045 - stringIndex * 0.005, 0.045 - stringIndex * 0.005, STRING_END - STRING_START, 12]} />
            <meshStandardMaterial color={lit ? C.primary : "#D9DEE8"} emissive={lit ? C.primary : "#000000"} emissiveIntensity={lit ? 0.65 : 0} metalness={0.9} roughness={0.25} />
          </mesh>
        );
      })}
      <mesh position={[LEN / 2, 0.22, 0]} rotation={[-Math.PI / 2, 0, 0]} onClick={handleProxy}>
        <planeGeometry args={[LEN, BASS_FRETBOARD_WIDTH]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <ActiveMarkers activeNotes={activeNotes} />
    </group>
  );
}

export default function BassModel(props: Props) {
  const { scene } = useGLTF("/models/bass.glb");
  return <BassScene {...props} scene={scene} />;
}
