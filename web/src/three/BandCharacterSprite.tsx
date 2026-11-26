import { Suspense, useEffect, useRef } from "react";
import { Billboard, useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { BAND_MEMBERS, bandMemberMotion, bandMemberNotes, bandMemberVisible, type BandMember } from "../lib/band";
import type { StageFocus } from "../lib/ensembleLayout";
import type { Instrument } from "../lib/instrument";
import { ModelBoundary } from "./stagePrimitives";

interface Props {
  member: BandMember;
  index: number;
  audioInstrument: Instrument;
  activeNotes: readonly number[];
  ensembleNotes?: Partial<Record<Instrument, number[]>>;
  showProp: boolean;
  onSelectInstrument?: (instrument: Instrument) => void;
}

function CharacterSprite({ member, index, audioInstrument, activeNotes, ensembleNotes, showProp, onSelectInstrument }: Props) {
  const texture = useTexture(member.image);
  const gripTexture = useTexture(member.gripImage);
  const propTexture = useTexture(member.prop.image);
  const sway = useRef<THREE.Group>(null);
  const propMesh = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ringMaterial = useRef<THREE.MeshBasicMaterial>(null);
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
    const motion = bandMemberMotion(member.role, active, pulse.current, clock.elapsedTime);
    if (sway.current) {
      sway.current.position.y = motion.bounce;
      sway.current.rotation.z = motion.tilt;
      sway.current.scale.setScalar(motion.scale);
    }
    if (ringMaterial.current) {
      ringMaterial.current.opacity = 0.06 + motion.glow * 0.55;
    }
    if (ring.current) {
      ring.current.scale.setScalar(active ? 1.03 + pulse.current * 0.05 : 1);
    }
    if (propMesh.current) {
      const accent = pulse.current * (member.prop.motion === "percussion" ? 0.11 : member.prop.motion === "strum" ? 0.06 : 0.025);
      const direction = index % 2 === 0 ? 1 : -1;
      propMesh.current.rotation.z = member.prop.rotation + Math.sin(clock.elapsedTime * 17 + index) * accent * direction;
      propMesh.current.position.z = 0.05 + pulse.current * 0.012;
    }
  });

  const select = () => {
    if (member.instrument && onSelectInstrument) onSelectInstrument(member.instrument);
  };

  return (
    <group position={member.stage}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} renderOrder={1}>
        <ringGeometry args={[0.82, 1.26, 48]} />
        <meshBasicMaterial ref={ringMaterial} color={member.accent} transparent opacity={0.11} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]}>
        <circleGeometry args={[0.82, 40]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.34} depthWrite={false} />
      </mesh>
      <group ref={sway} onClick={(event) => { event.stopPropagation(); select(); }}>
        <Billboard position={[0, member.height / 2 + 0.04, 0]}>
          <mesh scale={[width, member.height, 1]} renderOrder={1}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial map={texture} transparent alphaTest={0.06} depthWrite toneMapped={false} />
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
  onSelectInstrument?: (instrument: Instrument) => void;
}

export default function BandCharacterLayer({ focus, audioInstrument, activeNotes, ensembleNotes, onSelectInstrument }: LayerProps) {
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
                showProp={focus === "band"}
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
    <group position={[vocalist.stage[0] + 0.72, 0, vocalist.stage[2] - 0.55]} rotation={[0, -0.18, 0]}>
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.3, 0.36, 0.08, 24]} />
        <meshStandardMaterial color="#2b2744" roughness={0.55} metalness={0.3} />
      </mesh>
      <mesh position={[0, 1.12, 0]}>
        <cylinderGeometry args={[0.025, 0.032, 2.12, 12]} />
        <meshStandardMaterial color="#4c466a" roughness={0.4} metalness={0.55} />
      </mesh>
      <mesh position={[0.26, 2.16, 0]} rotation={[0, 0, -0.7]}>
        <cylinderGeometry args={[0.02, 0.02, 0.58, 10]} />
        <meshStandardMaterial color="#4c466a" roughness={0.4} metalness={0.55} />
      </mesh>
      <mesh position={[0.52, 2.38, 0]} rotation={[Math.PI / 2, 0.2, 0]}>
        <capsuleGeometry args={[0.07, 0.22, 8, 16]} />
        <meshStandardMaterial color="#211d36" roughness={0.35} metalness={0.45} />
      </mesh>
    </group>
  );
}
