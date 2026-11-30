import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const assetPath = new URL("../public/models/drummer_rigged.glb", import.meta.url);
const calibrationPath = new URL("../assets/characters/source/drummer-seated-calibration.json", import.meta.url);
const overlayPath = new URL("../assets/characters/source/drummer-seated-calibration.png", import.meta.url);
const hasDrummerGlb = await access(assetPath).then(() => true, () => false);

async function readGlb() {
  const buffer = await readFile(assetPath);
  assert.equal(buffer.toString("ascii", 0, 4), "glTF");
  assert.equal(buffer.readUInt32LE(4), 2);
  assert.equal(buffer.readUInt32LE(8), buffer.byteLength);
  const jsonLength = buffer.readUInt32LE(12);
  assert.equal(buffer.toString("ascii", 16, 20), "JSON");
  return { buffer, gltf: JSON.parse(buffer.toString("utf8", 20, 20 + jsonLength).trim()) };
}

test("seated drummer calibration preserves anatomy and drum contact layout", async () => {
  const calibration = JSON.parse(await readFile(calibrationPath, "utf8"));
  const overlay = await readFile(overlayPath);
  assert.equal(overlay.toString("ascii", 1, 4), "PNG");
  assert.deepEqual(calibration.imageSize, [558, 695]);
  assert.equal(calibration.pose, "seated");
  assert.equal(calibration.imageSha256, "e5cd4edcd985745d474515fcbda49dd1d3b9f12fbfe8cfc4d81b80981556534d");
  const { landmarks, drumTargets } = calibration;
  assert.deepEqual(landmarks.map((point) => point.name), [
    "head", "neck", "shoulderLeft", "shoulderRight", "elbowLeft", "elbowRight",
    "handLeft", "handRight", "hip", "kneeLeft", "kneeRight", "ankleLeft", "ankleRight",
  ]);
  for (const point of [...landmarks, ...drumTargets]) {
    assert.deepEqual(point.pixel.length, 2);
    assert.deepEqual(point.normalized.length, 2);
    assert.deepEqual(point.model.length, 3);
    assert.ok(point.pixel[0] >= 0 && point.pixel[0] < 558);
    assert.ok(point.pixel[1] >= 0 && point.pixel[1] < 695);
    assert.ok(Math.abs(point.normalized[0] - point.pixel[0] / 558) < 1e-6);
    assert.ok(Math.abs(point.normalized[1] - point.pixel[1] / 695) < 1e-6);
  }
  const pixel = Object.fromEntries(landmarks.map((point) => [point.name, point.pixel]));
  assert.ok(pixel.elbowLeft[0] < pixel.handLeft[0] && pixel.handLeft[0] < pixel.shoulderLeft[0]);
  assert.ok(pixel.shoulderLeft[0] < pixel.hip[0] && pixel.hip[0] < pixel.shoulderRight[0]);
  assert.ok(pixel.shoulderRight[0] < pixel.handRight[0] && pixel.handRight[0] < pixel.elbowRight[0]);
  assert.ok(pixel.kneeLeft[1] > pixel.hip[1] && pixel.ankleLeft[1] > pixel.kneeLeft[1]);
  assert.ok(pixel.ankleLeft[1] > 570 && pixel.ankleRight[1] > 570);
  const target = Object.fromEntries(drumTargets.map((point) => [point.name, point.pixel]));
  assert.ok(Math.hypot(...target.snare.map((value, index) => value - pixel.handLeft[index])) < 85);
  assert.ok(Math.hypot(...target.tom.map((value, index) => value - pixel.handRight[index])) < 70);
  assert.ok(target.hiHat[0] < target.snare[0] && target.snare[0] < target.tom[0]);
  assert.ok(target.tom[0] < target.floorTom[0] && target.kick[1] > target.snare[1]);
});

test("drummer prototype is a self-contained skinned GLB with performance clips", { skip: !hasDrummerGlb && "3D prototype deferred; 2.5D is the active renderer" }, async () => {
  const { buffer, gltf } = await readGlb();
  assert.ok(buffer.byteLength < 2 * 1024 * 1024);
  assert.equal(gltf.asset.version, "2.0");
  assert.equal(gltf.skins?.length, 1);
  assert.ok(gltf.skins[0].joints.length >= 50);
  assert.equal(gltf.buffers?.length, 1);
  assert.equal(gltf.buffers[0].uri, undefined);
  assert.equal(gltf.images?.length ?? 0, 0);

  const skinAttributes = gltf.meshes.flatMap((mesh) => mesh.primitives.flatMap((primitive) => Object.keys(primitive.attributes)));
  assert.ok(skinAttributes.includes("JOINTS_0"));
  assert.ok(skinAttributes.includes("WEIGHTS_0"));

  const nodeNames = new Set(gltf.nodes.map((node) => node.name).filter(Boolean));
  for (const name of ["Root", "Pelvis", "Spine", "Chest", "Neck", "Head", "LeftUpperArm", "LeftForearm", "LeftHand", "RightUpperArm", "RightForearm", "RightHand", "LeftThigh", "LeftShin", "LeftFoot"]) {
    assert.ok(nodeNames.has(name), `missing bone ${name}`);
  }
  for (const name of ["SnareTarget", "HiHatTarget", "TomTarget", "FloorTomTarget", "KickTarget", "HiHatPedalTarget"]) {
    assert.ok(nodeNames.has(name), `missing contact target ${name}`);
  }
  for (const side of ["Left", "Right"]) {
    for (const finger of ["Thumb", "Index", "Middle", "Ring", "Pinky"]) {
      for (const segment of ["Proximal", "Middle", "Distal"]) {
        assert.ok(nodeNames.has(`${side}${finger}${segment}`), `missing finger bone ${side}${finger}${segment}`);
      }
    }
  }

  const clips = new Set(gltf.animations.map((animation) => animation.name));
  for (const name of ["Idle", "Ready", "Playing", "End", "StrikeLeft", "StrikeRight", "KickLeft", "KickRight"]) {
    assert.ok(clips.has(name), `missing animation ${name}`);
  }
});
