import { describe, expect, it } from "vitest";
import { BAND_MEMBERS } from "./band";
import { BODY_RATIO_2D, HAND_RIGS_2D, PROP_SLOTS_2D, drumstickAngle2d, handMotion2d, memberLayout2d, memberPose2d, noteGripTarget2d, posedBodyUrl, posedHandUrl, propGripTarget, stageCamera2d, transformedGripTarget2d } from "./stageRig2d";

const amplitude = (values: number[]) => Math.max(...values.map((value) => Math.abs(value)));

describe("memberLayout2d", () => {
  it("keeps the whole band on stage with the vocalist up front", () => {
    for (const member of BAND_MEMBERS) {
      const layout = memberLayout2d("band", member.role);
      expect(layout.opacity).toBe(1);
      expect(layout.height).toBeGreaterThan(30);
      expect(layout.x).toBeGreaterThan(0);
      expect(layout.x).toBeLessThan(100);
      expect(layout.bottom).toBeGreaterThanOrEqual(0);
    }
    expect(memberLayout2d("band", "vocalist").height).toBeGreaterThan(memberLayout2d("band", "guitarist").height);
  });

  it("spotlights the focused instrument and dims the rest", () => {
    const guitar = memberLayout2d("guitar", "guitarist");
    const others = BAND_MEMBERS.filter((member) => member.role !== "guitarist").map((member) => memberLayout2d("guitar", member.role));
    expect(guitar.height).toBeGreaterThanOrEqual(80);
    expect(guitar.opacity).toBe(1);
    expect(guitar.x).toBeCloseTo(50);
    expect(others.every((layout) => layout.opacity < 0.3 && layout.blur > 0)).toBe(true);
  });

  it("stays finite for an unknown focus", () => {
    const layout = memberLayout2d("band", "drummer");
    expect(Number.isFinite(layout.x + layout.bottom + layout.height + layout.opacity)).toBe(true);
  });
});

describe("memberPose2d", () => {
  it("moves hand and prop further while performing than while idle", () => {
    const samples = [0, 0.27, 0.55, 0.83];
    const idle = samples.map((time) => memberPose2d("guitarist", false, 0, time, 0));
    const active = samples.map((time) => memberPose2d("guitarist", true, 1, time, 1));
    const handTravel = (poses: typeof idle) => amplitude(poses.map((pose) => pose.hand.rot * 100 + pose.hand.dy));
    const propTravel = (poses: typeof idle) => amplitude(poses.map((pose) => pose.prop.rot * 100));
    expect(handTravel(active)).toBeGreaterThan(handTravel(idle));
    expect(propTravel(active)).toBeGreaterThan(propTravel(idle));
  });

  it("centres the active body groove around the neutral pose", () => {
    const samples = Array.from({ length: 97 }, (_, index) => memberPose2d("guitarist", true, 0, index * 0.13, 0.5));
    const meanBounce = samples.reduce((sum, pose) => sum + pose.body.bouncePx, 0) / samples.length;
    expect(Math.abs(meanBounce)).toBeLessThan(0.75);
  });

  it("keeps body glow brighter for active members", () => {
    const idle = memberPose2d("vocalist", false, 0, 0.4, 0);
    const active = memberPose2d("vocalist", true, 0.6, 0.4, 0.8);
    expect(active.glow).toBeGreaterThan(idle.glow);
  });

  it("gives drummers and keyboardists distinct prop motion", () => {
    const drums = memberPose2d("drummer", true, 1, 0.33, 1);
    const keys = memberPose2d("keyboardist", true, 1, 0.33, 1);
    expect(Math.abs(drums.prop.rot - keys.prop.rot)).toBeGreaterThan(0.1);
    expect(drums.prop.rot).not.toBe(keys.prop.rot);
  });

  it("stays finite for non-finite input", () => {
    const pose = memberPose2d("bassist", true, Number.NaN, Number.NaN, Number.NaN);
    expect(Number.isFinite(pose.body.bouncePx + pose.body.tiltRad + pose.hand.rot + pose.prop.rot)).toBe(true);
  });
});

describe("stageCamera2d", () => {
  it("drifts gently and stays bounded", () => {
    for (let time = 0; time < 60; time += 2.5) {
      const camera = stageCamera2d(time, 1, true, null);
      expect(Math.abs(camera.x)).toBeLessThan(2.5);
      expect(Math.abs(camera.y)).toBeLessThan(1.5);
      expect(camera.scale).toBeGreaterThan(1);
      expect(camera.scale).toBeLessThan(1.12);
    }
  });

  it("pushes in and pans toward a followed member", () => {
    const free = stageCamera2d(12, 0.2, true, null);
    const followed = stageCamera2d(12, 0.2, true, 77);
    expect(followed.scale).toBeGreaterThan(free.scale);
    expect(followed.x).toBeGreaterThan(free.x);
  });
});

describe("hand rig", () => {
  it("keeps every hand target on the body and connects a sleeve anchor", () => {
    for (const member of BAND_MEMBERS) {
      const rig = HAND_RIGS_2D[member.role];
      for (const hand of [rig.left, rig.right]) {
        expect(hand.target[0]).toBeGreaterThan(0);
        expect(hand.target[0]).toBeLessThan(100);
        expect(hand.target[1]).toBeGreaterThan(0);
        expect(hand.target[1]).toBeLessThan(100);
        expect(hand.width).toBeGreaterThan(10);
        expect(hand.width).toBeLessThan(30);
        expect(Array.isArray(hand.anchor)).toBe(true);
      }
    }
  });

  it("raises the fretting hand above the strumming hand for guitars", () => {
    for (const role of ["guitarist", "bassist"] as const) {
      expect(HAND_RIGS_2D[role].left.target[1]).toBeLessThan(HAND_RIGS_2D[role].right.target[1]);
    }
    expect(HAND_RIGS_2D.keyboardist.left.target[1]).toBeCloseTo(HAND_RIGS_2D.keyboardist.right.target[1], 1);
  });

  it("aims the drummer sticks outward toward separate cymbals", () => {
    const left = HAND_RIGS_2D.drummer.left.rotation + drumstickAngle2d("left");
    const right = HAND_RIGS_2D.drummer.right.rotation + drumstickAngle2d("right");
    expect(left).toBeGreaterThan(90);
    expect(right).toBeGreaterThan(0);
    expect(right).toBeLessThan(90);
  });

  it("points the hand sprites at the posed assets", () => {
    expect(posedBodyUrl("guitarist")).toBe("/characters/posed/guitarist-body.png");
    expect(posedBodyUrl("drummer")).toBe("/characters/posed/drummer-seated-body.png");
    expect(posedHandUrl("vocalist", "right")).toBe("/characters/posed/vocalist-hand-r.png");
    expect(PROP_SLOTS_2D.guitarist.baseRotation).toBeGreaterThan(0);
    expect(PROP_SLOTS_2D.guitarist.width).toBeGreaterThan(100);
    expect(Number.isFinite(PROP_SLOTS_2D.drummer.top)).toBe(true);
  });
});

describe("instrument grip geometry", () => {
  it("preserves the body aspect ratio when projecting a rotated guitar grip", () => {
    const grip = propGripTarget("guitarist", "right");
    expect(grip.x).toBeCloseTo(76.0528, 3);
    expect(grip.y).toBeCloseTo(48.292, 3);
  });

  it("keeps transformed grips attached to the moving instrument", () => {
    const base = propGripTarget("guitarist", "right");
    const moved = transformedGripTarget2d("guitarist", "right", { dx: 4, dy: -3, rotation: 0 }, 200);
    expect(moved.x).toBeCloseTo(base.x + 2, 5);
    expect(moved.y).toBeCloseTo(base.y - 3 * BODY_RATIO_2D.guitarist / 2, 5);
    const rotated = transformedGripTarget2d("guitarist", "right", { dx: 4, dy: -3, rotation: 0.12 }, 200);
    const pivotX = PROP_SLOTS_2D.guitarist.left;
    const pivotY = PROP_SLOTS_2D.guitarist.top;
    const before = Math.hypot((base.x - pivotX) * 200, ((base.y - pivotY) / BODY_RATIO_2D.guitarist) * 200);
    const after = Math.hypot((rotated.x - pivotX - 2) * 200, ((rotated.y - pivotY + 3 * BODY_RATIO_2D.guitarist / 2) / BODY_RATIO_2D.guitarist) * 200);
    expect(after).toBeCloseTo(before, 5);
    expect(rotated.rotation - base.rotation).toBeCloseTo((0.12 * 180) / Math.PI, 5);
  });

  it("gives each hand bounded role-specific performance motion", () => {
    const samples = [0, 0.2, 0.45, 0.7];
    for (const role of BAND_MEMBERS.map((member) => member.role)) {
      for (const side of ["left", "right"] as const) {
        const motion = samples.map((time) => handMotion2d(role, side, true, 0.5, time, 0.8));
        expect(motion.every((pose) => Number.isFinite(pose.x + pose.y + pose.rotation))).toBe(true);
        expect(amplitude(motion.map((pose) => pose.x))).toBeLessThan(6);
        expect(amplitude(motion.map((pose) => pose.y))).toBeLessThan(6);
      }
    }
    const drums = samples.map((time) => handMotion2d("drummer", "left", true, 1, time, 1));
    const drumRight = samples.map((time) => handMotion2d("drummer", "right", true, 1, time, 1));
    expect(drums.some((pose, index) => Math.abs(pose.y - drumRight[index].y) > 1)).toBe(true);
    expect(handMotion2d("guitarist", "right", false, 0, 0.4, 0).rotation).not.toBe(handMotion2d("guitarist", "left", false, 0, 0.4, 0).rotation);
  });

  it("keeps grip-holding hands centred on their instrument grips", () => {
    for (const role of ["guitarist", "bassist", "keyboardist", "vocalist"] as const) {
      for (const time of [0, 0.2, 0.45, 0.7]) {
        const motion = handMotion2d(role, "right", true, 0.5, time, 0.8);
        expect(motion.x).toBeCloseTo(0, 8);
        expect(motion.y).toBeCloseTo(0, 8);
      }
    }
  });

  it("derives both guitar hands from the fretboard and body grip points", () => {
    const left = propGripTarget("guitarist", "left");
    const right = propGripTarget("guitarist", "right");
    expect(left.x).toBeLessThan(right.x - 20);
    expect(left.y).toBeLessThan(right.y);
    expect(left.x).toBeGreaterThan(20);
    expect(right.x).toBeLessThan(88);
    expect(HAND_RIGS_2D.guitarist.left.target[0]).toBeCloseTo(left.x, 5);
    expect(HAND_RIGS_2D.guitarist.left.target[1]).toBeCloseTo(left.y, 5);
    expect(HAND_RIGS_2D.guitarist.right.target[0]).toBeCloseTo(right.x, 5);
    expect(HAND_RIGS_2D.guitarist.right.target[1]).toBeCloseTo(right.y, 5);
  });

  it("keeps guitar and bass grips on the instrument inside the character bounds", () => {
    for (const role of ["guitarist", "bassist"] as const) {
      for (const side of ["left", "right"] as const) {
        const grip = propGripTarget(role, side);
        expect(grip.x).toBeGreaterThan(15);
        expect(grip.x).toBeLessThan(88);
        expect(grip.y).toBeGreaterThan(25);
        expect(grip.y).toBeLessThan(65);
        expect(Number.isFinite(grip.rotation)).toBe(true);
      }
      expect(HAND_RIGS_2D[role].right.target[0]).toBeCloseTo(propGripTarget(role, "right").x, 5);
    }
  });

  it("puts both keytar hands on the same keybed and the mic hand at mouth height", () => {
    const left = propGripTarget("keyboardist", "left");
    const right = propGripTarget("keyboardist", "right");
    expect(Math.abs(left.y - right.y)).toBeLessThan(1.5);
    expect(right.x - left.x).toBeGreaterThan(30);
    const mic = propGripTarget("vocalist", "right");
    expect(mic.y).toBeLessThan(30);
    expect(mic.x).toBeGreaterThan(55);
  });

  it("spreads the drummer hands wide enough to hold one stick each", () => {
    const left = HAND_RIGS_2D.drummer.left.target;
    const right = HAND_RIGS_2D.drummer.right.target;
    expect(right[0] - left[0]).toBeGreaterThan(25);
    expect(Math.abs(left[1] - right[1])).toBeLessThan(3);
    expect(left[1]).toBeGreaterThan(45);
    expect(left[1]).toBeLessThan(62);
  });

  it("moves the fretting hand along the neck as pitch changes without leaving the instrument", () => {
    const low = noteGripTarget2d("guitarist", "left", [40]);
    const high = noteGripTarget2d("guitarist", "left", [76]);
    expect(high.x).toBeGreaterThan(low.x + 4);
    expect(high.x).toBeLessThan(PROP_SLOTS_2D.guitarist.left);
    expect(low.x).toBeGreaterThan(15);
    expect(noteGripTarget2d("guitarist", "left", [])).toEqual(propGripTarget("guitarist", "left"));
  });

  it("maps keyboard pitches to bounded keys under the correct hand", () => {
    const low = noteGripTarget2d("keyboardist", "left", [48, 60]);
    const high = noteGripTarget2d("keyboardist", "right", [48, 72]);
    expect(low.x).toBeLessThan(propGripTarget("keyboardist", "left").x);
    expect(high.x).toBeGreaterThan(propGripTarget("keyboardist", "right").x);
    expect(low.y).toBeCloseTo(propGripTarget("keyboardist", "left").y, 5);
    expect(high.y).toBeCloseTo(propGripTarget("keyboardist", "right").y, 5);
    expect(noteGripTarget2d("keyboardist", "left", [Number.NaN])).toEqual(propGripTarget("keyboardist", "left"));
  });

  it("covers low bass strings and the keyboard middle-C hand boundary", () => {
    const bassLow = noteGripTarget2d("bassist", "left", [28]);
    const bassHigh = noteGripTarget2d("bassist", "left", [43]);
    expect(bassHigh.x).toBeGreaterThan(bassLow.x + 2);
    const middleC = noteGripTarget2d("keyboardist", "left", [60]);
    expect(middleC.x).not.toBe(propGripTarget("keyboardist", "left").x);
    const upperC = noteGripTarget2d("keyboardist", "right", [64]);
    expect(upperC.x).not.toBe(propGripTarget("keyboardist", "right").x);
  });

  it("ignores invalid and out-of-range pitches instead of clamping them to an endpoint", () => {
    for (const role of ["guitarist", "bassist"] as const) {
      expect(noteGripTarget2d(role, "left", [-3, 1000, 60.5, Number.NaN])).toEqual(propGripTarget(role, "left"));
    }
    expect(noteGripTarget2d("keyboardist", "left", [72])).toEqual(propGripTarget("keyboardist", "left"));
    expect(noteGripTarget2d("keyboardist", "right", [60])).toEqual(propGripTarget("keyboardist", "right"));
  });

  it("keeps pitch-aware grips attached through instrument rotation and translation", () => {
    const role = "bassist" as const;
    const side = "left" as const;
    const grip = noteGripTarget2d(role, side, [45]);
    const moved = transformedGripTarget2d(role, side, { dx: 4, dy: -3, rotation: 0.12 }, 200, grip);
    const base = propGripTarget(role, side);
    const movedBase = transformedGripTarget2d(role, side, { dx: 4, dy: -3, rotation: 0.12 }, 200);
    const ratio = BODY_RATIO_2D[role];
    const before = Math.hypot((grip.x - base.x) * 200, (grip.y - base.y) / ratio * 200);
    const after = Math.hypot((moved.x - movedBase.x) * 200, (moved.y - movedBase.y) / ratio * 200);
    expect(after).toBeCloseTo(before, 5);
  });

  it("measures props in the same normalized space as the body", () => {
    for (const member of BAND_MEMBERS) {
      expect(BODY_RATIO_2D[member.role]).toBeGreaterThan(0.3);
      expect(BODY_RATIO_2D[member.role]).toBeLessThan(0.8);
      expect(PROP_SLOTS_2D[member.role].image.width).toBeGreaterThan(0);
      expect(PROP_SLOTS_2D[member.role].image.height).toBeGreaterThan(0);
    }
  });
});
