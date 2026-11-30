import { useEffect, useMemo, useRef, type ComponentRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { focusPose, type StageFocus } from "../lib/ensembleLayout";
import { soloFocus } from "../lib/stageLighting";
import type { Instrument } from "../lib/instrument";
import { dampValue } from "../lib/cameraDamping";
import { cinematicDrift } from "../lib/stageCinematic";

interface Props {
  focus: StageFocus;
  autoFollow: boolean;
  playing: boolean;
  energy: number;
  activeKinds: Instrument[];
}

/** 聚焦切换阻尼过渡；可选在合奏时跟随唯一独奏声部。手动拖拽会短暂打断自动跟随。 */
export default function CameraRig({ focus, autoFollow, playing, energy, activeKinds }: Props) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const manualUntil = useRef(0);
  const solo = autoFollow && focus === "band" && playing ? soloFocus("band", activeKinds) : null;
  const poseFocus: StageFocus = solo ?? focus;
  const pose = useMemo(() => focusPose(poseFocus), [poseFocus]);
  const desired = useRef({ position: [...pose.position], target: [...pose.target] });
  desired.current = { position: [...pose.position], target: [...pose.target] };

  useEffect(() => {
    const portraitBand = poseFocus === "band" && size.width < size.height;
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = portraitBand ? 72 : 45;
      camera.updateProjectionMatrix();
    }
    invalidate();
  }, [poseFocus, camera, size.width, size.height, invalidate]);

  useFrame(({ clock }, delta) => {
    if (performance.now() < manualUntil.current) return;
    const current = camera.position;
    const target = controls.current?.target;
    if (!target) return;
    const drift = cinematicDrift(clock.elapsedTime, energy, playing);
    const base = desired.current;
    const nextPosition = [
      dampValue(current.x, base.position[0] + drift.x, 5.5, delta),
      dampValue(current.y, base.position[1] + drift.y, 5.5, delta),
      dampValue(current.z, base.position[2] + drift.z, 5.5, delta),
    ];
    const nextTarget = [
      dampValue(target.x, base.target[0] + drift.targetX, 5.5, delta),
      dampValue(target.y, base.target[1] + drift.targetY, 5.5, delta),
      dampValue(target.z, base.target[2], 5.5, delta),
    ];
    current.set(nextPosition[0], nextPosition[1], nextPosition[2]);
    target.set(nextTarget[0], nextTarget[1], nextTarget[2]);
    controls.current?.update();
  });

  return (
    <OrbitControls
      ref={controls}
      enablePan={false}
      enableZoom={false}
      minPolarAngle={0.3}
      maxPolarAngle={1.35}
      onStart={() => { manualUntil.current = performance.now() + 1500; }}
      onChange={() => invalidate()}
    />
  );
}
