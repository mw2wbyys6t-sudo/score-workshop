import { Suspense, useEffect, useMemo, useRef } from "react";
import { Billboard, useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { BAND_MEMBERS, bandMemberMotion, bandMemberNotes, bandMemberVisible, type BandMember } from "../lib/band";
import type { StageFocus } from "../lib/ensembleLayout";
import type { Instrument } from "../lib/instrument";
import { ModelBoundary } from "./stagePrimitives";
import { getStageGlowTexture } from "./stageGlow";

interface Props {
  member: BandMember;
  index: number;
  audioInstrument: Instrument;
  activeNotes: readonly number[];
  ensembleNotes?: Partial<Record<Instrument, number[]>>;
  showProp: boolean;
  energy?: number;
  onSelectInstrument?: (instrument: Instrument) => void;
}

function CharacterSprite({ member, index, audioInstrument, activeNotes, ensembleNotes, showProp, energy = 0, onSelectInstrument }: Props) {
  const texture = useTexture(member.image);
  const gripTexture = useTexture(member.gripImage);
  const propTexture = useTexture(member.prop.image);
  const sway = useRef<THREE.Group>(null);
  const propMesh = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ringMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const haloMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const rimMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const poolMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const glowTexture = useMemo(getStageGlowTexture, []);
  const pulse = useRef(0);
  const notes = bandMemberNotes(member.role, { instrument: audioInstrument, activeNotes, ensembleNotes });
  const active = notes.length > 0;
  const image = texture.image as HTMLImageElement | ImageBitmap | undefined;
  const ratio = image && "width" in image && image.height > 0 ? image.width / image.height : 0.55;
  const width = member.height * ratio;

  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    gripTexture.colorSpace = THREE.SRGBColorSpace;
    gripTexture.anisotropy = 4;
    propTexture.colorSpace = THREE.SRGBColorSpace;
    propTexture.anisotropy = 4;
  }, [gripTexture, propTexture, texture]);

  useEffect(() => {
    if (notes.length > 0) pulse.current = 1;
  }, [notes]);

  useFrame(({ clock }, delta) => {
    pulse.current = Math.max(0, pulse.current - delta * 2.6);
    const motion = bandMemberMotion(member.role, active, pulse.current, clock.elapsedTime, energy);
    if (sway.current) {
      sway.current.position.x = motion.shift;
      sway.current.position.y = motion.bounce;
      sway.current.rotation.z = motion.tilt;
      sway.current.scale.setScalar(motion.scale * (1 + Math.sin(clock.elapsedTime * 0.9 + index) * 0.004));
    }
    if (ringMaterial.current) {
      ringMaterial.current.opacity = 0.06 + motion.glow * 0.55;
    }
    if (haloMaterial.current) {
      haloMaterial.current.opacity = 0.08 + motion.glow * 0.2;
    }
    if (rimMaterial.current) {
      rimMaterial.current.opacity = 0.12 + motion.glow * 0.24;
    }
    if (poolMaterial.current) {
      poolMaterial.current.opacity = 0.08 + motion.glow * 0.16;
    }
    if (ring.current) {
      ring.current.scale.setScalar(active ? 1.03 + pulse.current * 0.05 : 1);
    }
    if (propMesh.current) {
      const accent = pulse.current * member.persona.motion.propAccent;
      const direction = index % 2 === 0 ? 1 : -1;
      const wave = Math.sin(clock.elapsedTime * member.persona.motion.rhythm + index);
      const idle = active ? 0 : 1;
      propMesh.current.rotation.z = member.prop.rotation + (
        member.prop.motion === "percussion" ? wave * accent * 1.35 : member.prop.motion === "strum" ? wave * accent : wave * accent * 0.45
      ) * direction + Math.sin(clock.elapsedTime * 0.55 + index) * 0.035 * idle * direction;
      propMesh.current.position.y = member.prop.motion === "keys" ? -pulse.current * 0.018 + wave * accent * 0.08 : pulse.current * 0.012;
      propMesh.current.position.z = 0.05 + pulse.current * 0.012;
    }
  });

  const select = () => {
    if (member.instrument && onSelectInstrument) onSelectInstrument(member.instrument);
  };

  return (
    <group position={member.stage}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} scale={[width * 3.2, width * 2.2, 1]} renderOrder={0}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial ref={poolMaterial} map={glowTexture} color={member.accent} transparent opacity={0.12} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} renderOrder={1}>
        <ringGeometry args={[0.82, 1.26, 48]} />
        <meshBasicMaterial ref={ringMaterial} color={member.accent} transparent opacity={0.11} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]}>
        <circleGeometry args={[0.82, 40]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.16} depthWrite={false} />
      </mesh>
      <group ref={sway} onClick={(event) => { event.stopPropagation(); select(); }}>
        <Billboard position={[0, member.height / 2 + 0.04, -0.05]}>
          <mesh scale={[width * 2.6, member.height * 1.45, 1]} renderOrder={0}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial ref={haloMaterial} map={glowTexture} color={member.accent} transparent opacity={0.14} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
        </Billboard>
        <Billboard position={[0, member.height / 2 + 0.04, 0]}>
          <mesh scale={[width, member.height, 1]} renderOrder={1}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial map={texture} transparent alphaTest={0.06} depthWrite toneMapped={false} />
          </mesh>
        </Billboard>
        <Billboard position={[0, member.height / 2 + 0.04, -0.012]}>
          <mesh scale={[width * 1.014, member.height * 1.008, 1]} renderOrder={0}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial ref={rimMaterial} map={texture} color={member.accent} transparent alphaTest={0.04} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} opacity={0.2} />
          </mesh>
        </Billboard>
        {showProp && (
          <>
            <Billboard position={[member.prop.x, member.prop.y, 0.04]}>
              <mesh ref={propMesh} scale={[member.prop.width, member.prop.height, 1]} rotation={[0, 0, member.prop.rotation]} renderOrder={2}>
                <planeGeometry args={[1, 1]} />
                <meshBasicMaterial map={propTexture} transparent alphaTest={0.04} depthTest={false} depthWrite={false} toneMapped={false} />
              </mesh>
            </Billboard>
            <Billboard position={[0, member.height / 2 + 0.04, 0.07]}>
              <mesh scale={[width, member.height, 1]} renderOrder={3}>
                <planeGeometry args={[1, 1]} />
                <meshBasicMaterial map={gripTexture} transparent alphaTest={0.02} depthTest={false} depthWrite={false} toneMapped={false} />
              </mesh>
            </Billboard>
          </>
        )}
      </group>
    </group>
  );
}

interface LayerProps {
  focus: StageFocus;
  audioInstrument: Instrument;
  activeNotes: readonly number[];
  ensembleNotes?: Partial<Record<Instrument, number[]>>;
  energy?: number;
  onSelectInstrument?: (instrument: Instrument) => void;
}

export default function BandCharacterLayer({ focus, audioInstrument, activeNotes, ensembleNotes, energy = 0, onSelectInstrument }: LayerProps) {
  return (
    <>
      {BAND_MEMBERS.map((member, index) => (
        bandMemberVisible(focus, member.role) ? (
          <ModelBoundary key={member.id} fallback={null}>
            <Suspense fallback={null}>
              <CharacterSprite
                member={member}
                index={index}
                audioInstrument={audioInstrument}
                activeNotes={activeNotes}
                ensembleNotes={ensembleNotes}
                showProp={focus === "band" && member.prop.motion !== "voice" && member.prop.motion !== "percussion"}
                energy={energy}
                onSelectInstrument={onSelectInstrument}
              />
            </Suspense>
          </ModelBoundary>
        ) : null
      ))}
    </>
  );
}

export function MicrophoneStand() {
  const vocalist = BAND_MEMBERS.find((member) => member.id === "vocalist");
  if (!vocalist) return null;
  return (
    <group position={[vocalist.stage[0] + 1.8, 0, vocalist.stage[2] - 0.2]} rotation={[0, -0.25, 0]}>
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.3, 0.36, 0.08, 24]} />
        <meshStandardMaterial color="#20292e" roughness={0.55} metalness={0.3} />
      </mesh>
      <mesh position={[0, 1.12, 0]}>
        <cylinderGeometry args={[0.025, 0.032, 2.12, 12]} />
        <meshStandardMaterial color="#D9D6CC" roughness={0.32} metalness={0.72} />
      </mesh>
      <mesh position={[0.26, 2.16, 0]} rotation={[0, 0, -0.7]}>
        <cylinderGeometry args={[0.02, 0.02, 0.58, 10]} />
        <meshStandardMaterial color="#D9D6CC" roughness={0.32} metalness={0.72} />
      </mesh>
      <mesh position={[0.52, 2.38, 0]} rotation={[Math.PI / 2, 0.2, 0]}>
        <capsuleGeometry args={[0.07, 0.22, 8, 16]} />
        <meshStandardMaterial color="#10151a" emissive="#25e6d2" emissiveIntensity={0.18} roughness={0.35} metalness={0.45} />
      </mesh>
    </group>
  );
}
