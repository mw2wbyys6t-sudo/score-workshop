import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { stageEnvConfig, type StageEnvMode } from "../lib/stageEnv";
import type { StageQuality } from "../lib/stageLighting";
import { ledWave } from "../lib/stageCinematic";
import { C } from "../theme";

interface Props {
  mode: StageEnvMode;
  energy: number;
  quality: StageQuality;
}

/** 程序化舞台布景：Live 舞台与排练室共享角色/乐器，只替换环境几何与发光件。 */
export default function StageEnvironment({ mode, energy, quality }: Props) {
  const env = stageEnvConfig(mode);
  const walls = env.walls;
  const ledMaterials = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const bars = useMemo(() => Array.from({ length: 14 }, (_, index) => ({ x: -6.5 + index, phase: index * 0.63 })), []);

  useFrame(({ clock }) => {
    if (!env.backdrop.led) return;
    const time = clock.elapsedTime;
    for (let index = 0; index < ledMaterials.current.length; index += 1) {
      const material = ledMaterials.current[index];
      if (!material) continue;
      material.opacity = ledWave(time, index, energy, quality === "high");
    }
  });

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.015, 0]} receiveShadow>
        <circleGeometry args={[env.floor.radius, 64]} />
        <meshBasicMaterial color={env.floor.color} />
      </mesh>
      {Array.from({ length: env.floor.rings }, (_, index) => (
        <mesh key={`ring-${index}`} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008 + index * 0.001, 0]}>
          <ringGeometry args={[2.6 + index * 2.6, 2.68 + index * 2.6, 72]} />
          <meshBasicMaterial color={env.floor.ring} transparent opacity={0.24 - index * 0.045} toneMapped={false} depthWrite={false} />
        </mesh>
      ))}

      <mesh position={[0, 4.2, -9.2]}>
        <planeGeometry args={[26, 11]} />
        <meshBasicMaterial color={env.backdrop.color} toneMapped={false} />
      </mesh>

      {env.backdrop.led && (
        <group position={[0, 3.0, -8.85]} scale={[1.28, 1.18, 1]}>
          <mesh position={[0, 0, -0.04]}>
            <planeGeometry args={[14.4, 5.2]} />
            <meshBasicMaterial color="#060A12" toneMapped={false} />
          </mesh>
          {bars.map((bar, index) => (
            <mesh key={`led-${index}`} position={[bar.x, 0, 0]} scale={[0.56, 4.2, 0.04]}>
              <boxGeometry args={[1, 1, 1]} />
              <meshBasicMaterial
                ref={(material) => { ledMaterials.current[index] = material; }}
                color={index % 3 === 0 ? C.pink : C.cyan}
                transparent
                opacity={0.24}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      )}

      {walls && (
        <group>
          <mesh position={[0, 3.2, -8.8]}>
            <planeGeometry args={[20, 7.2]} />
            <meshBasicMaterial color={walls.color} />
          </mesh>
          <mesh position={[-9.8, 3.2, -1.5]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[14, 7]} />
            <meshBasicMaterial color={walls.color} />
          </mesh>
          <mesh position={[9.8, 3.2, -1.5]} rotation={[0, -Math.PI / 2, 0]}>
            <planeGeometry args={[14, 7]} />
            <meshBasicMaterial color={walls.color} />
          </mesh>
          {Array.from({ length: walls.panels * 2 }, (_, index) => {
            const column = index % walls.panels;
            const row = Math.floor(index / walls.panels);
            return (
              <mesh key={`panel-${index}`} position={[-4.2 + column * 2.8, 2.1 + row * 1.7, -8.66]}>
                <boxGeometry args={[2.2, 1.15, 0.08]} />
                <meshBasicMaterial color={walls.panel} />
              </mesh>
            );
          })}
          {walls.window && (
            <mesh position={[7.2, 4.1, -8.62]}>
              <planeGeometry args={[3.4, 2.4]} />
              <meshBasicMaterial color="#F6D6A8" transparent opacity={0.26} toneMapped={false} />
            </mesh>
          )}
        </group>
      )}

      {env.truss && (
        <group>
          <mesh position={[-7.2, 6.2, -3.4]}><boxGeometry args={[0.16, 6.8, 0.16]} /><meshBasicMaterial color="#4B5563" /></mesh>
          <mesh position={[7.2, 6.2, -3.4]}><boxGeometry args={[0.16, 6.8, 0.16]} /><meshBasicMaterial color="#4B5563" /></mesh>
          <mesh position={[0, 9.4, -3.4]}><boxGeometry args={[14.6, 0.14, 0.14]} /><meshBasicMaterial color="#4B5563" /></mesh>
          {[-5.4, -1.8, 1.8, 5.4].map((x) => (
            <mesh key={`fixture-${x}`} position={[x, 9.15, -3.3]} rotation={[0.5, 0, 0]}>
              <cylinderGeometry args={[0.16, 0.22, 0.42, 14]} />
              <meshBasicMaterial color="#1F2937" />
            </mesh>
          ))}
        </group>
      )}

      {Array.from({ length: env.amps }, (_, index) => {
        const x = index === 0 ? -8.6 : 8.6;
        return (
          <group key={`amp-${index}`} position={[x, 0, -2.2]} rotation={[0, x < 0 ? 0.35 : -0.35, 0]}>
            <mesh position={[0, 1.0, 0]}><boxGeometry args={[1.6, 2.0, 1.0]} /><meshBasicMaterial color="#1E2428" /></mesh>
            <mesh position={[0, 1.55, 0.52]}><circleGeometry args={[0.52, 28]} /><meshBasicMaterial color="#0B0F12" /></mesh>
            <mesh position={[0, 0.55, 0.52]}><circleGeometry args={[0.4, 24]} /><meshBasicMaterial color="#0B0F12" /></mesh>
          </group>
        );
      })}

      {Array.from({ length: env.monitors }, (_, index) => {
        const x = index === 0 ? -4.2 : 4.2;
        return (
          <mesh key={`monitor-${index}`} position={[x, 0.32, 4.2]} rotation={[0, x < 0 ? -0.35 : 0.35, 0]}>
            <boxGeometry args={[1.5, 0.62, 0.85]} />
            <meshBasicMaterial color="#20262B" />
          </mesh>
        );
      })}
    </group>
  );
}
