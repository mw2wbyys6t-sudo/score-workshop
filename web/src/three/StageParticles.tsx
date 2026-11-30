import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { BAND_MEMBERS } from "../lib/band";
import type { StageFocus } from "../lib/ensembleLayout";
import type { Instrument } from "../lib/instrument";
import {
  changedNoteGroups,
  createParticlePool,
  emitBurst,
  particleBudget,
  stepParticles,
  type NoteGroups,
  type ParticleQuality,
} from "../lib/particles";
import { SPARK_POINT_SIZE, SPARK_RENDER_ORDER, sparkGroups, sparkSites, writeSparkBuffers } from "../lib/stageParticles";

const VERTEX = /* glsl */ `
attribute vec4 aColor;
attribute float aSize;
uniform float uScale;
varying vec4 vColor;
void main() {
  vColor = aColor;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.001, -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAGMENT = /* glsl */ `
varying vec4 vColor;
void main() {
  vec2 offset = gl_PointCoord - vec2(0.5);
  float radius = dot(offset, offset);
  if (radius > 0.25) discard;
  float soft = 1.0 - smoothstep(0.02, 0.25, radius);
  gl_FragColor = vec4(vColor.rgb, vColor.a * soft);
  #include <colorspace_fragment>
}
`;

interface Props {
  focus: StageFocus;
  audioInstrument: Instrument;
  activeNotes: readonly number[];
  ensembleNotes?: Partial<Record<Instrument, number[]>>;
  quality: ParticleQuality;
}

export default function StageParticles({ focus, audioInstrument, activeNotes, ensembleNotes, quality }: Props) {
  const budget = particleBudget(quality);
  const capacity = budget * BAND_MEMBERS.length;
  const pool = useMemo(() => createParticlePool(capacity), [capacity]);
  const buffers = useMemo(
    () => ({
      positions: new Float32Array(capacity * 3),
      colors: new Float32Array(capacity * 4),
      sizes: new Float32Array(capacity),
    }),
    [capacity],
  );
  const { geometry, position, color, size } = useMemo(() => {
    const positionAttr = new THREE.BufferAttribute(buffers.positions, 3);
    const colorAttr = new THREE.BufferAttribute(buffers.colors, 4);
    const sizeAttr = new THREE.BufferAttribute(buffers.sizes, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", positionAttr);
    g.setAttribute("aColor", colorAttr);
    g.setAttribute("aSize", sizeAttr);
    return { geometry: g, position: positionAttr, color: colorAttr, size: sizeAttr };
  }, [buffers]);
  const uniforms = useMemo(() => ({ uScale: { value: 300 } }), []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    [uniforms],
  );
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);

  const pixelHeight = useThree((s) => s.size.height);
  const dpr = useThree((s) => s.viewport.dpr);
  useEffect(() => {
    // 与 three 内置 PointsMaterial 一致：scale = 绘制缓冲高度 / 2。
    uniforms.uScale.value = pixelHeight * dpr * 0.5;
  }, [uniforms, pixelHeight, dpr]);

  const previous = useRef<NoteGroups>(null);
  const seed = useRef(0x9e37);
  useEffect(() => {
    const sites = sparkSites(focus, audioInstrument, activeNotes, ensembleNotes);
    const groups = sparkGroups(sites);
    const changed = changedNoteGroups(previous.current, groups);
    previous.current = groups;
    for (const key of changed) {
      const site = sites[key];
      seed.current = (Math.imul(seed.current, 1664525) + 1013904223) | 0;
      emitBurst(pool, {
        origin: site.origin,
        count: budget,
        seed: seed.current,
        color: site.color,
        speed: 1.5,
        life: 0.72,
        size: SPARK_POINT_SIZE,
      });
    }
  }, [focus, audioInstrument, activeNotes, ensembleNotes, pool, budget]);

  const active = useRef(false);
  useFrame((_, delta) => {
    stepParticles(pool, delta);
    const alive = writeSparkBuffers(pool, buffers.positions, buffers.colors, buffers.sizes);
    if (alive > 0 || active.current) {
      position.needsUpdate = true;
      color.needsUpdate = true;
      size.needsUpdate = true;
    }
    active.current = alive > 0;
  });

  return <points geometry={geometry} material={material} renderOrder={SPARK_RENDER_ORDER} frustumCulled={false} />;
}