import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

class NodeFileReader {
  result = null;
  onloadend = null;
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((result) => {
      this.result = result;
      this.onloadend?.({ target: this });
    });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((result) => {
      this.result = `data:${blob.type};base64,${Buffer.from(result).toString("base64")}`;
      this.onloadend?.({ target: this });
    });
  }
}

globalThis.FileReader = NodeFileReader;

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const bones = [];
const boneByName = new Map();
const parts = [];
const restQuaternions = new Map();
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const calibration = JSON.parse(await readFile(new URL("../assets/characters/source/drummer-seated-calibration.json", import.meta.url), "utf8"));
const landmark = new Map(calibration.landmarks.map((point) => [point.name, v(...point.model)]));
const drumTarget = new Map(calibration.drumTargets.map((point) => [point.name, v(...point.model)]));

function addBone(name, parent, worldPosition, direction = Y_AXIS) {
  const bone = new THREE.Bone();
  bone.name = name;
  const worldQuaternion = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, direction.clone().normalize());
  if (parent) {
    parent.updateWorldMatrix(true, false);
    bone.position.copy(parent.worldToLocal(worldPosition.clone()));
    bone.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(worldQuaternion));
    parent.add(bone);
  } else {
    bone.position.copy(worldPosition);
    bone.quaternion.copy(worldQuaternion);
  }
  bone.updateMatrixWorld(true);
  bones.push(bone);
  boneByName.set(name, bone);
  restQuaternions.set(name, bone.quaternion.clone());
  return bone;
}

function smoothstep(min, max, value) {
  const t = THREE.MathUtils.clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
}

function skinGeometry(geometry, color, boneA, boneB = boneA, blend = false, length = 1) {
  const position = geometry.attributes.position;
  const skinIndices = new Uint16Array(position.count * 4);
  const skinWeights = new Float32Array(position.count * 4);
  const colors = new Float32Array(position.count * 3);
  const c = new THREE.Color(color);
  const a = bones.indexOf(boneA);
  const b = bones.indexOf(boneB);
  for (let i = 0; i < position.count; i += 1) {
    const t = blend ? smoothstep(0.58, 1, position.getY(i) / length + 0.5) : 0;
    skinIndices[i * 4] = a;
    skinIndices[i * 4 + 1] = b;
    skinWeights[i * 4] = 1 - t;
    skinWeights[i * 4 + 1] = t;
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.deleteAttribute("uv");
  return geometry;
}

function finishPart(geometry) {
  const result = geometry.index ? geometry.toNonIndexed() : geometry;
  if (result !== geometry) geometry.dispose();
  parts.push(result);
  return result;
}

function ellipsoid(center, scale, color, bone) {
  const geometry = new THREE.SphereGeometry(1, 16, 12);
  geometry.scale(scale.x, scale.y, scale.z);
  geometry.translate(center.x, center.y, center.z);
  finishPart(skinGeometry(geometry, color, bone));
}

function limb(start, end, startRadius, endRadius, color, boneA, boneB = boneA) {
  const direction = end.clone().sub(start);
  const length = direction.length();
  const geometry = new THREE.CylinderGeometry(endRadius, startRadius, length, 12, 1);
  skinGeometry(geometry, color, boneA, boneB, boneA !== boneB, length);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, direction.normalize());
  geometry.applyQuaternion(quaternion);
  geometry.translate((start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2);
  finishPart(geometry);
}

function spike(base, tip, radius, color, bone) {
  const direction = tip.clone().sub(base);
  const length = direction.length();
  const geometry = new THREE.ConeGeometry(radius, length, 7, 1);
  skinGeometry(geometry, color, bone);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y_AXIS, direction.normalize()));
  geometry.translate((base.x + tip.x) / 2, (base.y + tip.y) / 2, (base.z + tip.z) / 2);
  finishPart(geometry);
}

function box(center, size, color, bone) {
  const geometry = new THREE.BoxGeometry(size.x, size.y, size.z);
  geometry.translate(center.x, center.y, center.z);
  finishPart(skinGeometry(geometry, color, bone));
}

const root = addBone("Root", null, v(0, 0, 0));
const pelvis = addBone("Pelvis", root, landmark.get("hip"));
const spine = addBone("Spine", pelvis, v(0, 1.18, 0));
const chest = addBone("Chest", spine, v(0, 1.48, 0));
const neck = addBone("Neck", chest, landmark.get("neck"));
const head = addBone("Head", neck, landmark.get("head"));

const shoulders = {};
const upperArms = {};
const forearms = {};
const hands = {};
const fingerBones = {};
const thighs = {};
const shins = {};
const feet = {};

for (const [side, sign] of [["Left", -1], ["Right", 1]]) {
  const shoulder = landmark.get(`shoulder${side}`).clone();
  const elbow = landmark.get(`elbow${side}`).clone();
  const wrist = landmark.get(`hand${side}`).clone();
  const handCenter = wrist.clone().add(v(sign * 0.015, -0.035, 0.09));
  shoulders[side] = addBone(`${side}Shoulder`, chest, shoulder, elbow.clone().sub(shoulder));
  upperArms[side] = addBone(`${side}UpperArm`, shoulders[side], shoulder, elbow.clone().sub(shoulder));
  forearms[side] = addBone(`${side}Forearm`, upperArms[side], elbow, wrist.clone().sub(elbow));
  hands[side] = addBone(`${side}Hand`, forearms[side], wrist, handCenter.clone().sub(wrist));
  fingerBones[side] = [];
  const fingerNames = ["Thumb", "Index", "Middle", "Ring", "Pinky"];
  const offsets = [-0.052, -0.026, 0, 0.026, 0.05];
  for (let finger = 0; finger < fingerNames.length; finger += 1) {
    let parent = hands[side];
    let position = handCenter.clone().add(v(offsets[finger] * sign, finger === 0 ? 0.018 : -0.005, finger === 0 ? -0.01 : 0));
    const direction = v(offsets[finger] * sign * 0.45, -0.08, 1).normalize();
    const chain = [];
    for (const segment of ["Proximal", "Middle", "Distal"]) {
      const bone = addBone(`${side}${fingerNames[finger]}${segment}`, parent, position, direction);
      chain.push(bone);
      position = position.clone().add(direction.clone().multiplyScalar(segment === "Distal" ? 0.032 : 0.042));
      parent = bone;
    }
    fingerBones[side].push(chain);
  }

  const hip = landmark.get("hip").clone().add(v(sign * 0.23, 0, 0));
  const knee = landmark.get(`knee${side}`).clone();
  const ankle = landmark.get(`ankle${side}`).clone();
  const toe = ankle.clone().add(v(0, -0.035, 0.2));
  thighs[side] = addBone(`${side}Thigh`, pelvis, hip, knee.clone().sub(hip));
  shins[side] = addBone(`${side}Shin`, thighs[side], knee, ankle.clone().sub(knee));
  feet[side] = addBone(`${side}Foot`, shins[side], ankle, toe.clone().sub(ankle));
}

ellipsoid(v(0, 0.95, 0), v(0.29, 0.18, 0.21), 0x25283a, pelvis);
limb(v(0, 1.0, 0), v(0, 1.3, 0), 0.27, 0.23, 0x303348, pelvis, spine);
limb(v(0, 1.28, 0), v(0, 1.58, 0), 0.23, 0.32, 0x3b3f57, spine, chest);
box(v(0, 1.4, 0.225), v(0.18, 0.3, 0.035), 0xe9e7f2, chest);
box(v(0, 1.22, 0.235), v(0.34, 0.045, 0.03), 0x8f78d8, spine);
limb(v(0, 1.62, 0), v(0, 1.76, 0), 0.085, 0.08, 0xf1c7a5, neck);
ellipsoid(v(0, 2.015, 0.015), v(0.19, 0.225, 0.175), 0xf4cfae, head);
ellipsoid(v(0, 2.135, -0.015), v(0.205, 0.16, 0.185), 0xf2f1f7, head);
for (const sign of [-1, 1]) {
  ellipsoid(v(sign * 0.185, 2.025, 0.005), v(0.035, 0.055, 0.03), 0xf1c7a5, head);
  ellipsoid(v(sign * 0.072, 2.035, 0.176), v(0.026, 0.038, 0.012), 0x35304f, head);
  ellipsoid(v(sign * 0.064, 2.047, 0.186), v(0.008, 0.011, 0.005), 0xffffff, head);
  spike(v(sign * 0.12, 2.185, 0.02), v(sign * 0.2, 2.115, 0.08), 0.055, 0xf2f1f7, head);
  spike(v(sign * 0.08, 2.215, -0.02), v(sign * 0.14, 2.295, -0.04), 0.05, 0xffffff, head);
}
box(v(0, 1.94, 0.181), v(0.06, 0.012, 0.01), 0x9d5f62, head);
ellipsoid(v(0, 1.995, 0.188), v(0.022, 0.028, 0.025), 0xe8b894, head);

for (const [side, sign] of [["Left", -1], ["Right", 1]]) {
  const shoulder = shoulders[side].getWorldPosition(new THREE.Vector3());
  const elbow = forearms[side].getWorldPosition(new THREE.Vector3());
  const wrist = hands[side].getWorldPosition(new THREE.Vector3());
  const handCenter = wrist.clone().add(v(sign * 0.015, -0.035, 0.09));
  ellipsoid(shoulder, v(0.105, 0.11, 0.105), 0x3b3f57, upperArms[side]);
  limb(shoulder, elbow, 0.09, 0.075, 0x3b3f57, upperArms[side], forearms[side]);
  ellipsoid(elbow, v(0.078, 0.078, 0.078), 0x3b3f57, forearms[side]);
  limb(elbow, wrist, 0.068, 0.052, 0xf1c7a5, forearms[side], hands[side]);
  ellipsoid(handCenter, v(0.065, 0.045, 0.085), 0xf1c7a5, hands[side]);
  const stickEnd = handCenter.clone().add(v(-sign * 0.08, 0.12, 0.48));
  limb(handCenter.clone().add(v(0, 0.01, -0.08)), stickEnd, 0.011, 0.008, 0xd8b077, hands[side]);
  for (const chain of fingerBones[side]) {
    let start = chain[0].getWorldPosition(new THREE.Vector3());
    for (const bone of chain) {
      const end = bone.getWorldPosition(new THREE.Vector3()).add(v(0, -0.005, 0.038));
      limb(start, end, 0.012, 0.01, 0xf1c7a5, bone);
      start = end;
    }
  }

  const hip = thighs[side].getWorldPosition(new THREE.Vector3());
  const knee = shins[side].getWorldPosition(new THREE.Vector3());
  const ankle = feet[side].getWorldPosition(new THREE.Vector3());
  const toe = ankle.clone().add(v(0, -0.06, 0.2));
  limb(hip, knee, 0.135, 0.105, 0x25283a, thighs[side], shins[side]);
  ellipsoid(knee, v(0.11, 0.11, 0.11), 0x25283a, shins[side]);
  limb(knee, ankle, 0.1, 0.075, 0x25283a, shins[side], feet[side]);
  ellipsoid(toe, v(0.11, 0.075, 0.18), 0x181a26, feet[side]);
}

const geometry = mergeGeometries(parts, false);
if (!geometry) throw new Error("Failed to merge drummer geometry");
geometry.computeBoundingSphere();
const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.03 });
const mesh = new THREE.SkinnedMesh(geometry, material);
mesh.name = "DrummerBody";
mesh.add(root);
mesh.bind(new THREE.Skeleton(bones));
mesh.frustumCulled = false;

const scene = new THREE.Scene();
scene.name = "OriginalDrummerPrototype";
scene.add(mesh);

function quaternionTrack(name, times, offsets) {
  const rest = restQuaternions.get(name);
  const values = [];
  for (const offset of offsets) {
    const quaternion = rest.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...offset)));
    values.push(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values);
}

const idle = new THREE.AnimationClip("Idle", 4, [
  quaternionTrack("Spine", [0, 1, 2, 3, 4], [[0, 0, 0], [0.01, 0, 0.012], [0, 0, 0], [0.01, 0, -0.012], [0, 0, 0]]),
  quaternionTrack("Chest", [0, 2, 4], [[0, 0, 0], [-0.018, 0, 0], [0, 0, 0]]),
  quaternionTrack("Head", [0, 1, 2, 3, 4], [[0, 0, 0], [0, 0.06, 0.01], [0, 0, 0], [0, -0.05, -0.01], [0, 0, 0]]),
]);
const ready = new THREE.AnimationClip("Ready", 1, [
  quaternionTrack("LeftUpperArm", [0, 0.55, 1], [[0, 0, 0], [-0.35, 0, -0.18], [-0.28, 0, -0.12]]),
  quaternionTrack("RightUpperArm", [0, 0.55, 1], [[0, 0, 0], [-0.35, 0, 0.18], [-0.28, 0, 0.12]]),
  quaternionTrack("LeftForearm", [0, 0.55, 1], [[0, 0, 0], [0.25, 0, 0], [0.18, 0, 0]]),
  quaternionTrack("RightForearm", [0, 0.55, 1], [[0, 0, 0], [0.25, 0, 0], [0.18, 0, 0]]),
]);
const playing = new THREE.AnimationClip("Playing", 2, [
  quaternionTrack("Spine", [0, 0.5, 1, 1.5, 2], [[0, 0, 0], [0.015, 0.025, 0.018], [0, 0, 0], [0.015, -0.025, -0.018], [0, 0, 0]]),
  quaternionTrack("Chest", [0, 0.5, 1, 1.5, 2], [[0, 0, 0], [-0.025, 0.02, 0.01], [0, 0, 0], [-0.025, -0.02, -0.01], [0, 0, 0]]),
  quaternionTrack("Head", [0, 0.5, 1, 1.5, 2], [[0, 0, 0], [0.04, 0.03, 0], [-0.02, 0, 0], [0.04, -0.03, 0], [0, 0, 0]]),
]);
const end = new THREE.AnimationClip("End", 1.5, [
  quaternionTrack("Spine", [0, 0.75, 1.5], [[0.015, 0, 0.01], [0.008, 0, 0], [0, 0, 0]]),
  quaternionTrack("Head", [0, 0.75, 1.5], [[0.03, 0.03, 0], [0.015, 0, 0], [0, 0, 0]]),
]);
function strikeClip(side) {
  const sign = side === "Left" ? -1 : 1;
  return new THREE.AnimationClip(`Strike${side}`, 0.36, [
    quaternionTrack(`${side}UpperArm`, [0, 0.08, 0.16, 0.36], [[0, 0, 0], [-0.5, 0, sign * 0.12], [0.18, 0, -sign * 0.05], [0, 0, 0]]),
    quaternionTrack(`${side}Forearm`, [0, 0.08, 0.16, 0.36], [[0, 0, 0], [0.35, 0, 0], [-0.28, 0, 0], [0, 0, 0]]),
    quaternionTrack(`${side}IndexProximal`, [0, 0.16, 0.36], [[0, 0, 0], [0.35, 0, 0], [0, 0, 0]]),
  ]);
}
function kickClip(side) {
  const sign = side === "Left" ? -1 : 1;
  return new THREE.AnimationClip(`Kick${side}`, 0.32, [
    quaternionTrack(`${side}Thigh`, [0, 0.08, 0.32], [[0, 0, 0], [-0.12, 0, sign * 0.03], [0, 0, 0]]),
    quaternionTrack(`${side}Shin`, [0, 0.08, 0.32], [[0, 0, 0], [0.18, 0, 0], [0, 0, 0]]),
    quaternionTrack(`${side}Foot`, [0, 0.08, 0.32], [[0, 0, 0], [-0.16, 0, 0], [0, 0, 0]]),
  ]);
}

const exporter = new GLTFExporter();
const glb = await exporter.parseAsync(scene, { binary: true, onlyVisible: true });
const outputPath = fileURLToPath(new URL("../public/models/drummer_rigged.glb", import.meta.url));
await mkdir(new URL("../public/models/", import.meta.url), { recursive: true });
await writeFile(outputPath, Buffer.from(glb));
console.log(JSON.stringify({ outputPath, bytes: glb.byteLength, bones: bones.length, triangles: geometry.attributes.position.count / 3, clips: ["Idle", "Ready", "Playing", "End", "StrikeLeft", "StrikeRight", "KickLeft", "KickRight"] }, null, 2));
