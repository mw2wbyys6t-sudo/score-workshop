import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { stageEnvConfig, type StageEnvMode } from "../lib/stageEnv";
import type { StageQuality } from "../lib/stageLighting";
import { beamSweep } from "../lib/stageCinematic";
import { getStageGlowTexture } from "./stageGlow";
import { C } from "../theme";

const DUST_COUNT = 84;
const BEAM_X = [-5.4, -1.8, 1.8, 5.4];
const CROWD_COUNT = 11;

const fract = (value: number) => value - Math.floor(value);
const dustSeed = (index: number) => fract(Math.sin(index * 12.9898) * 43758.5453);

interface Props {
  mode: StageEnvMode;
  energy: number;
  quality: StageQuality;
}

/** 舞台氛围层：体积灯柱、灯柱落点、背景辉光与浮尘，让画面接近演唱会镜头而不是静态模型。 */
export default function StageEffects({ mode, energy, quality }: Props) {
  const env = stageEnvConfig(mode);
  const high = quality === "high";
  const texture = useMemo(getStageGlowTexture, []);
  const glowColor = env.backdrop.glow;
  const backdropZ = env.walls ? -8.7 : -9.05;
  const beamGroups = useRef<Array<THREE.Group | null>>([]);
  const beamMaterials = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const beamPools = useRef<Array<THREE.Mesh | null>>([]);
  const beamPoolMaterials = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const stripMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const edgeMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const backdropMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const floorMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const frontMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const dustMaterial = useRef<THREE.PointsMaterial>(null);
  const dustPoints = useRef<THREE.Points>(null);
  const dust = useMemo(() => {
    const positions = new Float32Array(DUST_COUNT * 3);
    const seeds = new Float32Array(DUST_COUNT);
    for (let index = 0; index < DUST_COUNT; index += 1) {
      const seed = dustSeed(index);
      seeds[index] = seed;
      positions[index * 3] = (seed * 2 - 1) * 10.5;
      positions[index * 3 + 1] = fract(seed * 7.3) * 6.2;
      positions[index * 3 + 2] = -7.8 + fract(seed * 3.7) * 13.2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return { geometry, positions, seeds };
  }, []);
  const crowd = useMemo(() => Array.from({ length: CROWD_COUNT }, (_, index) => {
    const seed = dustSeed(index + 37);
    return {
      x: -8 + 16 * ((index + 0.5) / CROWD_COUNT) + (seed - 0.5) * 0.5,
      z: 9.9 + seed * 2.1,
      height: 1.05 + fract(seed * 5.1) * 0.35,
    };
  }), []);

  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    const drive = Math.min(1, Math.max(0, Number.isFinite(energy) ? energy : 0));
    if (backdropMaterial.current) {
      backdropMaterial.current.opacity = 0.16 + drive * 0.24 + Math.sin(time * 0.5) * 0.03;
    }
    if (floorMaterial.current) {
      floorMaterial.current.opacity = 0.14 + drive * 0.22 + Math.sin(time * 0.7 + 1.2) * 0.02;
    }
    if (frontMaterial.current) {
      frontMaterial.current.opacity = 0.05 + drive * 0.07 + Math.sin(time * 0.55 + 2.4) * 0.012;
    }
    if (stripMaterial.current) {
      stripMaterial.current.opacity = 0.34 + drive * 0.28 + Math.sin(time * 1.4) * 0.07;
    }
    if (edgeMaterial.current) {
      edgeMaterial.current.opacity = 0.28 + drive * 0.24 + Math.sin(time * 0.9 + 1.8) * 0.05;
    }
    if (high && env.truss) {
      for (let index = 0; index < beamGroups.current.length; index += 1) {
        const group = beamGroups.current[index];
        const material = beamMaterials.current[index];
        const sweep = beamSweep(time, index, drive);
        if (group) {
          group.rotation.z = sweep.angle;
          group.rotation.x = sweep.tilt;
        }
        if (material) material.opacity = sweep.opacity;
        const pool = beamPools.current[index];
        const poolMaterial = beamPoolMaterials.current[index];
        if (pool) pool.position.x = BEAM_X[index] + sweep.angle * 6.2;
        if (poolMaterial) poolMaterial.opacity = 0.09 + drive * 0.11 + (sweep.opacity - 0.05) * 0.45;
      }
    }
    if (high && dustPoints.current && dustMaterial.current) {
      const attribute = dustPoints.current.geometry.getAttribute("position") as THREE.BufferAttribute;
      const array = attribute.array as Float32Array;
      for (let index = 0; index < DUST_COUNT; index += 1) {
        const seed = dust.seeds[index];
        const baseY = dust.positions[index * 3 + 1];
        array[index * 3] = dust.positions[index * 3] + Math.sin(time * 0.22 + seed * 9) * 0.6;
        array[index * 3 + 1] = (baseY + time * (0.1 + seed * 0.14)) % 6.2;
        array[index * 3 + 2] = dust.positions[index * 3 + 2] + Math.cos(time * 0.18 + seed * 7) * 0.5;
      }
      attribute.needsUpdate = true;
      dustMaterial.current.opacity = 0.3 + drive * 0.22;
    }
  });

  return (
    <group>
      <mesh position={[0, 3.7, backdropZ]} scale={[19, 8.4, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          ref={backdropMaterial}
          map={texture}
          color={glowColor}
          transparent
          opacity={0.2}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 1.0]} scale={[16, 12, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          ref={floorMaterial}
          map={texture}
          color={glowColor}
          transparent
          opacity={0.12}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 6.6]} scale={[18, 9, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          ref={frontMaterial}
          map={texture}
          color={glowColor}
          transparent
          opacity={0.07}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 0.06, 6.0]} scale={[19, 0.07, 0.07]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial ref={edgeMaterial} color={C.cyan} transparent opacity={0.32} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      {high && env.truss && (
        <mesh position={[0, 0.42, backdropZ + 0.22]} scale={[14.6, 0.1, 1]}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            ref={stripMaterial}
            color={C.cyan}
            transparent
            opacity={0.4}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}
      {high && env.truss && BEAM_X.map((x, index) => (
        <group
          key={`beam-${x}`}
          ref={(group) => { beamGroups.current[index] = group; }}
          position={[x, 9.1, -3.3]}
        >
          <mesh position={[0, -4.8, 0]}>
            <coneGeometry args={[2.35, 9.6, 26, 1, true]} />
            <meshBasicMaterial
              ref={(material) => { beamMaterials.current[index] = material; }}
              color={index % 2 === 0 ? C.pink : C.cyan}
              transparent
              opacity={0.1}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.2, 14, 12]} />
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
        </group>
      ))}
      {high && env.truss && BEAM_X.map((x, index) => (
        <mesh
          key={`beam-pool-${x}`}
          ref={(mesh) => { beamPools.current[index] = mesh; }}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[x, 0.012, -2.0]}
          scale={[5.2, 3.4, 1]}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            ref={(material) => { beamPoolMaterials.current[index] = material; }}
            map={texture}
            color={index % 2 === 0 ? C.pink : C.cyan}
            transparent
            opacity={0.14}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}
      {high && (
        <group>
          {crowd.map((person, index) => (
            <group key={`crowd-${index}`} position={[person.x, 0, person.z]}>
              <mesh position={[0, person.height * 0.55, 0]} scale={[1.2, 0.95, 0.8]}>
                <sphereGeometry args={[0.5, 12, 10]} />
                <meshBasicMaterial color="#04060A" />
              </mesh>
              <mesh position={[0, person.height, 0]}>
                <sphereGeometry args={[0.2, 12, 10]} />
                <meshBasicMaterial color="#060911" />
              </mesh>
            </group>
          ))}
        </group>
      )}
      {high && (
        <points ref={dustPoints} geometry={dust.geometry} frustumCulled={false}>
          <pointsMaterial
            ref={dustMaterial}
            map={texture}
            color="#E8F7FF"
            size={0.12}
            sizeAttenuation
            transparent
            opacity={0.32}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </points>
      )}
    </group>
  );
}
