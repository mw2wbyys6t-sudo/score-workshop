import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { Instrument } from "../lib/instrument";
import { lightingLevels, type StageQuality } from "../lib/stageLighting";
import type { StageEnvMode } from "../lib/stageEnv";
import { C } from "../theme";

interface Props {
  mode: StageEnvMode;
  playing: boolean;
  energy: number;
  quality: StageQuality;
  activeKinds: Instrument[];
  activeCount: number;
}

/** 舞台灯光导演：沿用 3 盏灯避免切换页面时重建 shader，只导演强度/颜色脉冲。 */
export default function StageLighting({ mode, playing, energy, quality, activeKinds, activeCount }: Props) {
  const ambient = useRef<THREE.AmbientLight>(null);
  const key = useRef<THREE.DirectionalLight>(null);
  const rim = useRef<THREE.DirectionalLight>(null);
  const pulse = useRef(0);
  const lastKey = useRef("");
  const latest = useRef({ playing, energy, quality, activeKinds, activeCount });
  latest.current = { playing, energy, quality, activeKinds, activeCount };
  const colors = mode === "live"
    ? { key: "#F8FAFC", rim: C.pink }
    : { key: "#FFE3C2", rim: C.wood };
  const wash = useMemo(() => ({ pink: new THREE.Color(C.pink), cyan: new THREE.Color(C.cyan) }), []);

  useFrame(({ clock }, delta) => {
    const input = latest.current;
    const signature = input.activeKinds.join(",") + ":" + input.activeCount;
    if (input.activeCount > 0 && signature !== lastKey.current) pulse.current = 1;
    lastKey.current = signature;
    pulse.current = Math.max(0, pulse.current - delta * 2.4);
    const levels = lightingLevels({
      mode,
      playing: input.playing,
      pulse: pulse.current,
      energy: input.energy,
      quality: input.quality,
    });
    const damp = (light: THREE.Light | null, target: number) => {
      if (!light) return;
      light.intensity = THREE.MathUtils.damp(light.intensity, target, 6, delta);
    };
    const breathe = 1 + Math.sin(clock.elapsedTime * 0.5) * 0.04;
    damp(ambient.current, levels.ambient + levels.fill * 0.25);
    damp(key.current, levels.key * breathe);
    damp(rim.current, levels.rim + levels.spot * 0.15);
    if (mode === "live" && rim.current) {
      const mix = Math.sin(clock.elapsedTime * 0.1) * 0.5 + 0.5;
      rim.current.color.copy(wash.pink).lerp(wash.cyan, mix);
    }
  });

  return (
    <group>
      <ambientLight ref={ambient} intensity={0.6} />
      <directionalLight ref={key} position={[5, 10, 5]} intensity={1} color={colors.key} />
      <directionalLight ref={rim} position={[-6, 4, -7]} intensity={0.3} color={colors.rim} />
    </group>
  );
}
