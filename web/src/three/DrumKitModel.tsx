import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { C } from "../theme";
import {
  DRUM_ARTICULATIONS,
  DRUM_PHYSICALS,
  cymbalConeArgs,
  drumHitAmplitude,
  getDrumArticulation,
  getDrumPhysical,
  type DrumHit,
  type DrumPhysicalId,
  type HiHatTechnique,
} from "../lib/drumKit";

interface Props {
  hiHatTechnique: HiHatTechnique;
  onDrum: (piece: string, technique: string) => Promise<boolean>;
}

type HitRefs = { current: Map<DrumPhysicalId, THREE.Mesh> };

const PHYSICAL_NAMES = new Set<string>(DRUM_PHYSICALS.map((physical) => physical.nodeName));

const PHYSICAL_LAYOUT: {
  id: DrumPhysicalId;
  position: [number, number, number];
  radius: number;
  depth?: number;
}[] = [
  { id: "pad_kick", position: [0, 0.72, 0], radius: 1.05, depth: 0.78 },
  { id: "pad_snare", position: [0.05, 1.03, 0.72], radius: 0.57, depth: 0.34 },
  { id: "pad_tom_22", position: [-0.68, 1.58, -0.06], radius: 0.48, depth: 0.42 },
  { id: "pad_tom_18", position: [0.02, 1.72, 0.08], radius: 0.45, depth: 0.42 },
  { id: "pad_tom_15", position: [0.67, 1.58, 0.28], radius: 0.42, depth: 0.4 },
  { id: "pad_tom_14", position: [1.24, 1.02, 0.48], radius: 0.5, depth: 0.5 },
  { id: "cymbal_hi_hat", position: [-1.58, 1.55, 0.86], radius: 0.54 },
  { id: "cymbal_ride", position: [1.62, 1.74, -0.42], radius: 0.72 },
  { id: "cymbal_crash", position: [-1.72, 2.08, -0.58], radius: 0.78 },
];

function headPosition(position: [number, number, number], depth?: number): [number, number, number] {
  return depth == null ? position : [position[0], position[1], position[2] + depth / 2 + 0.025];
}

function useHitController(props: Props) {
  const hits = useRef<DrumHit[]>([]);
  const serial = useRef(0);
  const trigger = async (physicalId: DrumPhysicalId) => {
    const physical = getDrumPhysical(physicalId);
    const articulation = physicalId === "cymbal_hi_hat"
      ? getDrumArticulation("hi-hat", props.hiHatTechnique)
      : DRUM_ARTICULATIONS.find((candidate) => candidate.physicalId === physicalId)!;
    const started = await props.onDrum(articulation.piece, articulation.technique);
    if (started) {
      hits.current.push({
        id: ++serial.current,
        physicalId,
        startedAt: performance.now() / 1000,
        duration: physical.kind === "cymbal" ? 0.8 : 0.35,
      });
    }
  };
  return { hits, trigger };
}

function animateNodes(refs: HitRefs, hits: DrumHit[]) {
  const now = performance.now() / 1000;
  for (let index = hits.length - 1; index >= 0; index--) {
    if (now - hits[index].startedAt >= hits[index].duration) hits.splice(index, 1);
  }
  refs.current.forEach((mesh, physicalId) => {
    const amplitude = drumHitAmplitude(hits, physicalId, now);
    const physical = getDrumPhysical(physicalId);
    const baseScale = mesh.userData.baseScale as THREE.Vector3;
    const baseRotation = mesh.userData.baseRotation as THREE.Euler;
    const basePosition = mesh.userData.basePosition as THREE.Vector3;
    mesh.scale.copy(baseScale).multiplyScalar(1 + amplitude * (physical.kind === "cymbal" ? 0.015 : 0.035));
    mesh.position.copy(basePosition);
    if (physical.kind === "drum") mesh.position.z += amplitude * 0.045;
    mesh.rotation.set(
      baseRotation.x,
      baseRotation.y,
      baseRotation.z + (physical.kind === "cymbal" ? Math.sin(now * 35) * 0.04 * amplitude : 0),
    );
    const material = mesh.material as THREE.MeshStandardMaterial;
    material.emissive.set(amplitude > 0 ? C.accent : "#000000");
    material.emissiveIntensity = amplitude * 0.45;
  });
}

function DrumScene({ scene, hiHatTechnique, onDrum }: Props & { scene: THREE.Group }) {
  const [model, setModel] = useState<THREE.Group | null>(null);
  const refs = useRef(new Map<DrumPhysicalId, THREE.Mesh>());
  const { hits, trigger } = useHitController({ hiHatTechnique, onDrum });

  useEffect(() => {
    const clone = scene.clone(true);
    const materials: THREE.Material[] = [];
    clone.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !PHYSICAL_NAMES.has(object.name)) return;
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
      if (!mesh.isMesh || !PHYSICAL_NAMES.has(object.name)) return;
      mesh.userData.baseScale = mesh.scale.clone();
      mesh.userData.baseRotation = mesh.rotation.clone();
      mesh.userData.basePosition = mesh.position.clone();
      refs.current.set(object.name as DrumPhysicalId, mesh);
    });
    return () => refs.current.clear();
  }, [model]);

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (!PHYSICAL_NAMES.has(event.object.name)) return;
    event.stopPropagation();
    void trigger(event.object.name as DrumPhysicalId);
  };

  useFrame(() => {
    animateNodes(refs, hits.current);
  });

  if (!model) return null;
  return <primitive object={model} onClick={handleClick} />;
}

export function DrumKitFallback({ hiHatTechnique, onDrum }: Props) {
  const groupRef = useRef<THREE.Group>(null);
  const refs = useRef(new Map<DrumPhysicalId, THREE.Mesh>());
  const { hits, trigger } = useHitController({ hiHatTechnique, onDrum });

  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !PHYSICAL_NAMES.has(object.name)) return;
      mesh.userData.baseScale = mesh.scale.clone();
      mesh.userData.baseRotation = mesh.rotation.clone();
      mesh.userData.basePosition = mesh.position.clone();
      refs.current.set(object.name as DrumPhysicalId, mesh);
    });
    return () => refs.current.clear();
  }, []);

  useFrame(() => {
    animateNodes(refs, hits.current);
  });

  return (
    <group ref={groupRef}>
      {PHYSICAL_LAYOUT.filter((item) => item.depth != null).map(({ id, position, radius, depth }) => (
        <group key={`shell-${id}`}>
          <mesh position={[position[0], position[1], position[2] - depth! / 2]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[radius, radius, depth!, 48]} />
            <meshStandardMaterial color={id === "pad_snare" || id === "pad_tom_14" ? "#6B301C" : "#29414F"} metalness={0.35} roughness={0.24} />
          </mesh>
          <mesh position={headPosition(position, depth)}>
            <torusGeometry args={[radius * 0.97, 0.045, 10, 48]} />
            <meshStandardMaterial color="#B7C0CE" metalness={1} roughness={0.2} />
          </mesh>
        </group>
      ))}
      {PHYSICAL_LAYOUT.filter((item) => item.id.startsWith("cymbal_")).map(({ id, position }) => (
        <group key={`stand-${id}`}>
          <mesh position={[position[0], position[1] / 2, position[2]]}>
            <cylinderGeometry args={[0.035, 0.035, position[1], 16]} />
            <meshStandardMaterial color="#171B22" metalness={0.9} roughness={0.3} />
          </mesh>
          <mesh position={[position[0], 0.05, position[2]]}>
            <cylinderGeometry args={[0.3, 0.36, 0.06, 24]} />
            <meshStandardMaterial color="#171B22" metalness={0.9} roughness={0.3} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.68, -2.05]}>
        <cylinderGeometry args={[0.36, 0.36, 0.12, 32]} />
        <meshStandardMaterial color="#15171D" roughness={0.72} />
      </mesh>
      <mesh position={[0, 0.34, -2.05]}>
        <cylinderGeometry args={[0.04, 0.04, 0.62, 16]} />
        <meshStandardMaterial color="#171B22" metalness={0.9} roughness={0.3} />
      </mesh>
      <mesh position={[0.35, 0.08, 0]}>
        <boxGeometry args={[0.32, 0.08, 0.55]} />
        <meshStandardMaterial color="#171B22" metalness={0.9} roughness={0.3} />
      </mesh>
      {PHYSICAL_LAYOUT.map(({ id, position, radius, depth }) => {
        const physical = getDrumPhysical(id);
        return (
          <mesh
            key={id}
            name={id}
            position={headPosition(position, depth)}
            rotation={physical.kind === "cymbal" ? [-Math.PI / 2, 0, 0] : [Math.PI / 2, 0, 0]}
            onClick={(event) => { event.stopPropagation(); void trigger(id); }}
          >
            {physical.kind === "cymbal"
              ? <coneGeometry args={cymbalConeArgs(radius)} />
              : <cylinderGeometry args={[radius * 0.94, radius * 0.94, id === "pad_kick" ? 0.055 : 0.18, 48]} />}
            <meshStandardMaterial color={physical.kind === "cymbal" ? "#B8862F" : "#EAE5D8"} metalness={physical.kind === "cymbal" ? 0.9 : 0.05} roughness={physical.kind === "cymbal" ? 0.3 : 0.5} />
          </mesh>
        );
      })}
    </group>
  );
}

export default function DrumKitModel(props: Props) {
  const { scene } = useGLTF("/models/drum_kit.glb");
  return <DrumScene {...props} scene={scene} />;
}
