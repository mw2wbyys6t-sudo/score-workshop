# Phase B 贝斯与架子鼓可演奏 3D Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付自建贝斯与架子鼓 GLB，并在现有 React Three Fiber 舞台中通过真实采样实现可演奏 3D 交互。

**Architecture:** Blender 脚本生成带稳定节点名的 GLB；纯 TypeScript 模块统一弦品、鼓件与采样映射；R3F 组件负责命名节点拾取、程序化降级和逐次视觉反馈；现有 `sampleBank` 与 Phase A 音色链保持不变。

**Tech Stack:** Blender 4.2.0、Python 3、React 19.3.1、TypeScript 5.9.2、Three.js 0.187.0、React Three Fiber 9.8.2、drei 10.7.9、Tone.js 15.1.22、Vitest 5.1.1。

**Spec:** `F:/自动编码器/docs/superpowers/specs/2026-11-25-instrument-playable-3d-phase-b-design.md`

## Global Constraints

- Keep Rust backend and existing guitar/piano transcription/fingering APIs unchanged.
- Preserve all unrelated dirty and untracked files.
- No Git commit, push, reset, clean, stash, branch deletion, or destructive overwrite.
- One implementation agent per worktree at a time.
- Only claim results measured in the current run.
- Preserve complete diagnostic output under `F:/tmp/`.
- Precisely revert diagnostic side effects.
- Use explicit Windows paths or `cygpath -w` between Git Bash and Python.
- Prefer script files for CJK-containing rewrites.
- Fix defects discovered during a task as part of that task.
- Use only self-created or explicitly commercially licensed models.
- Do not claim complete SFZ-engine equivalence or unmeasured “absolutely identical” audio.
- Real-user listening confirmation is a hard Phase A gate.
- The unrelated old task #20, “Task 7: 自采录音评测”, remains in progress and must not be started.
- Phase B is explicitly authorized early; Phase A remains “待听感确认 / 需修订”.
- No bass TAB, bass fingering algorithm, drum event model, drum notation, follow-playing scoring, Rust/API changes, or sample asset changes.
- Bass 3D range is MIDI 33–67. MIDI 28–32 must fail before Player creation. MIDI 68–79 remains limited to existing HTML audition buttons.
- Drums have 9 physical nodes and 11 articulations. Hi-hat closed/loose-closed/open share `cymbal_hi_hat`.
- GLB failure falls back to playable procedural geometry. Audio failure never falls back to synthesis.

---

## File Structure

### Created

- `tools/model_common.py` — shared Blender materials, geometry helpers, and GLB export.
- `tools/model_bass.py` — four-string 24-fret Jazz Bass geometry and node names.
- `tools/model_drum_kit.py` — complete drum-kit geometry and physical node names.
- `tools/validate_phase_b_models.py` — Blender-side re-import contract validation.
- `web/public/models/bass.glb` — generated bass asset.
- `web/public/models/drum_kit.glb` — generated drum-kit asset.
- `web/src/lib/bass.ts` — bass tuning, fretboard, range, and vibration helpers.
- `web/src/lib/drumKit.ts` — drum articulation, physical node, and hit-amplitude helpers.
- `web/src/lib/bass.test.ts` — bass pure-logic tests.
- `web/src/lib/drumKit.test.ts` — drum mapping and overlapping-hit tests.
- `web/src/three/BassModel.tsx` — bass GLB scene, fallback, picking, highlights, and vibration.
- `web/src/three/DrumKitModel.tsx` — drum GLB scene, fallback, picking, and hit animation.

### Modified

- `web/src/components/InstrumentStage.tsx` — bass/drum Canvas branches, technique selector, audition strips, and callback types.
- `web/src/App.tsx` — success booleans and unsupported-bass rejection.
- `web/src/styles.css` — responsive 3D shell, audition strips, and hi-hat selector.

---

### Task 1: Bass and drum pure contracts

**Files:**
- Create: `web/src/lib/bass.ts`
- Create: `web/src/lib/drumKit.ts`
- Create: `web/src/lib/bass.test.ts`
- Create: `web/src/lib/drumKit.test.ts`

**Interfaces:**
- Consumes: `getDrumToneRoute` from `web/src/lib/tonePresets.ts` in tests only.
- Produces:
  - `BASS_SCALE`, `BASS_FRET_COUNT`, `BASS_STRING_MIDI`, `BASS_STRING_SPACING`
  - `bassFretPosition(fret: number): number`
  - `bassStringZ(stringIndex: number): number`
  - `bassStringAtZ(z: number): number | null`
  - `bassFretAtX(x: number): number | null`
  - `bassStringFret(midi: number): { string: number; fret: number } | null`
  - `bassMidiAt(stringIndex: number, fret: number): number | null`
  - `canPlayBassMidi(midi: number): boolean`
  - `bassUnsupportedMessage(): string`
  - `StringHit`, `bassStringDisplacement(hits, stringIndex, now): number`
  - `DrumPhysicalId`, `DrumTechnique`, `DrumPiece`, `HI_HAT_TECHNIQUES`
  - `DrumArticulation`, `DrumPhysical`, `DRUM_ARTICULATIONS`, `DRUM_PHYSICALS`
  - `getDrumArticulation(piece, technique): DrumArticulation`
  - `getDrumPhysical(nodeName): DrumPhysical`
  - `DrumHit`, `drumHitAmplitude(hits, physicalId, now): number`

- [ ] **Step 1: Write the bass tests**

Create `web/src/lib/bass.test.ts` with:

```ts
import { describe, expect, it } from "vitest";
import {
  BASS_FRET_COUNT,
  BASS_SCALE,
  BASS_STRING_MIDI,
  bassFretAtX,
  bassFretPosition,
  bassMidiAt,
  bassStringAtZ,
  bassStringDisplacement,
  bassStringFret,
  bassStringZ,
  canPlayBassMidi,
  bassUnsupportedMessage,
  type StringHit,
} from "./bass";

describe("bass fretboard", () => {
  it("uses four standard-tuning open strings", () => {
    expect(BASS_STRING_MIDI).toEqual([28, 33, 38, 43]);
    expect([0, 1, 2, 3].map((s) => bassMidiAt(s, 0))).toEqual([28, 33, 38, 43]);
  });

  it("has 24 monotonic frets and the correct half-scale octave", () => {
    expect(BASS_FRET_COUNT).toBe(24);
    expect(bassFretPosition(0)).toBe(0);
    expect(bassFretPosition(12)).toBeCloseTo(BASS_SCALE / 2, 8);
    for (let fret = 1; fret <= 24; fret++) {
      expect(bassFretPosition(fret)).toBeGreaterThan(bassFretPosition(fret - 1));
    }
  });

  it("maps every physically playable MIDI 28–67 to a string and fret", () => {
    for (let midi = 28; midi <= 67; midi++) {
      const position = bassStringFret(midi);
      expect(position, `MIDI ${midi}`).not.toBeNull();
      expect(position!.string).toBeGreaterThanOrEqual(1);
      expect(position!.string).toBeLessThanOrEqual(4);
      expect(position!.fret).toBeGreaterThanOrEqual(0);
      expect(position!.fret).toBeLessThanOrEqual(24);
      expect(bassMidiAt(4 - position!.string, position!.fret)).toBe(midi);
    }
  });

  it("prefers the highest string and therefore the lowest fret", () => {
    expect(bassStringFret(40)).toEqual({ string: 2, fret: 2 });
    expect(bassStringFret(45)).toEqual({ string: 1, fret: 2 });
  });

  it("rejects non-integers and out-of-range notes", () => {
    for (const midi of [27, 68, 28.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(bassStringFret(midi)).toBeNull();
    }
  });

  it("uses nut-only open-string picking and left-closed fret cells", () => {
    expect(bassFretAtX(-0.001)).toBeNull();
    expect(bassFretAtX(0)).toBe(0);
    expect(bassFretAtX(0.001)).toBe(1);
    expect(bassFretAtX(bassFretPosition(1))).toBe(2);
    expect(bassFretAtX(bassFretPosition(24))).toBeNull();
  });

  it("maps string Z coordinates symmetrically and rejects gaps", () => {
    const positions = [0, 1, 2, 3].map(bassStringZ);
    expect(positions[0]).toBeCloseTo(-0.9, 8);
    expect(positions[1]).toBeCloseTo(-0.3, 8);
    expect(positions[2]).toBeCloseTo(0.3, 8);
    expect(positions[3]).toBeCloseTo(0.9, 8);
    expect(bassStringAtZ(-0.9)).toBe(0);
    expect(bassStringAtZ(-0.6)).toBe(0);
    expect(bassStringAtZ(0.3)).toBe(2);
    expect(bassStringAtZ(1.4)).toBeNull();
  });

  it("allows only sampled 3D notes MIDI 33–67", () => {
    for (let midi = 28; midi <= 32; midi++) expect(canPlayBassMidi(midi)).toBe(false);
    for (let midi = 33; midi <= 67; midi++) expect(canPlayBassMidi(midi)).toBe(true);
    for (const midi of [28.5, 32.5, 68, Number.NaN]) expect(canPlayBassMidi(midi)).toBe(false);
    expect(bassUnsupportedMessage()).toContain("MIDI 33");
  });
});

describe("bass vibration events", () => {
  it("adds overlapping hits without overwriting them", () => {
    const hits: StringHit[] = [
      { id: 1, stringIndex: 0, startedAt: 0 },
      { id: 2, stringIndex: 0, startedAt: 0.1 },
    ];
    const one = bassStringDisplacement(hits.slice(0, 1), 0, 0.2);
    const two = bassStringDisplacement(hits, 0, 0.2);
    expect(Math.abs(two)).toBeGreaterThan(Math.abs(one));
  });

  it("returns to zero after all hits expire", () => {
    const hits: StringHit[] = [{ id: 1, stringIndex: 0, startedAt: 0 }];
    expect(bassStringDisplacement(hits, 0, 1)).toBe(0);
    expect(bassStringDisplacement(hits, 1, 0.2)).toBe(0);
  });
});
```

- [ ] **Step 2: Write the drum tests**

Create `web/src/lib/drumKit.test.ts` with:

```ts
import { describe, expect, it } from "vitest";
import {
  DRUM_ARTICULATIONS,
  DRUM_PHYSICALS,
  HI_HAT_TECHNIQUES,
  drumHitAmplitude,
  getDrumArticulation,
  getDrumPhysical,
  type DrumHit,
} from "./drumKit";
import { getDrumToneRoute } from "./tonePresets";

const EXPECTED_ARTICULATIONS = [
  ["kick", "center", "pad_kick"],
  ["snare", "center-top", "pad_snare"],
  ["tom", "22-center", "pad_tom_22"],
  ["tom", "18-center", "pad_tom_18"],
  ["tom", "15-center", "pad_tom_15"],
  ["tom", "14-center", "pad_tom_14"],
  ["hi-hat", "closed", "cymbal_hi_hat"],
  ["hi-hat", "loose-closed", "cymbal_hi_hat"],
  ["hi-hat", "open", "cymbal_hi_hat"],
  ["ride", "bow", "cymbal_ride"],
  ["crash", "bow", "cymbal_crash"],
] as const;

describe("drum kit contract", () => {
  it("contains exactly 11 articulations and 9 physical nodes", () => {
    expect(DRUM_ARTICULATIONS).toHaveLength(11);
    expect(DRUM_PHYSICALS).toHaveLength(9);
    expect(DRUM_ARTICULATIONS.map((a) => [a.piece, a.technique, a.physicalId])).toEqual(EXPECTED_ARTICULATIONS);
  });

  it("shares one hi-hat physical node across exactly three techniques", () => {
    expect(HI_HAT_TECHNIQUES).toEqual(["closed", "loose-closed", "open"]);
    const hiHat = DRUM_ARTICULATIONS.filter((a) => a.physicalId === "cymbal_hi_hat");
    expect(hiHat.map((a) => a.technique)).toEqual(HI_HAT_TECHNIQUES);
    for (const physical of DRUM_PHYSICALS.filter((p) => p.id !== "cymbal_hi_hat")) {
      expect(DRUM_ARTICULATIONS.filter((a) => a.physicalId === physical.id)).toHaveLength(1);
    }
  });

  it("maps every articulation to an existing tone route", () => {
    for (const articulation of DRUM_ARTICULATIONS) {
      expect(getDrumToneRoute(articulation.piece, articulation.technique)).toBeTruthy();
    }
  });

  it("returns the exact articulation and physical node", () => {
    expect(getDrumArticulation("hi-hat", "open")).toMatchObject({
      piece: "hi-hat",
      technique: "open",
      physicalId: "cymbal_hi_hat",
    });
    expect(getDrumPhysical("pad_tom_14")).toMatchObject({ id: "pad_tom_14", kind: "drum" });
    expect(getDrumPhysical("cymbal_crash")).toMatchObject({ id: "cymbal_crash", kind: "cymbal" });
  });

  it("rejects unknown articulations and nodes", () => {
    expect(() => getDrumArticulation("kick", "rim")).toThrow("未知鼓件演奏法");
    expect(() => getDrumPhysical("pad_missing")).toThrow("未知鼓件节点");
  });
});

describe("drum hit events", () => {
  it("adds overlapping retriggers on the same physical node", () => {
    const hits: DrumHit[] = [
      { id: 1, physicalId: "pad_kick", startedAt: 0, duration: 0.35 },
      { id: 2, physicalId: "pad_kick", startedAt: 0.1, duration: 0.35 },
    ];
    expect(drumHitAmplitude(hits, "pad_kick", 0.2)).toBeGreaterThan(drumHitAmplitude(hits.slice(0, 1), "pad_kick", 0.2));
  });

  it("expires each event independently", () => {
    const hits: DrumHit[] = [
      { id: 1, physicalId: "pad_kick", startedAt: 0, duration: 0.35 },
      { id: 2, physicalId: "pad_kick", startedAt: 0.3, duration: 0.35 },
    ];
    expect(drumHitAmplitude(hits, "pad_kick", 0.4)).toBeGreaterThan(0);
    expect(drumHitAmplitude(hits, "pad_kick", 0.7)).toBe(0);
    expect(drumHitAmplitude(hits, "pad_snare", 0.4)).toBe(0);
  });
});
```

- [ ] **Step 3: Run the new tests and verify RED**

Run from `F:/自动编码器/web`:

```bash
npm test -- src/lib/bass.test.ts src/lib/drumKit.test.ts > "F:/tmp/phase-b-task1-red.log" 2>&1
```

Expected: exit code non-zero; failures report missing `./bass` and `./drumKit` modules.

- [ ] **Step 4: Implement `web/src/lib/bass.ts`**

```ts
export const BASS_SCALE = 16;
export const BASS_FRET_COUNT = 24;
export const BASS_STRING_MIDI = [28, 33, 38, 43] as const;
export const BASS_STRING_SPACING = 0.6;
export const BASS_FRETBOARD_WIDTH = 2.2;

export function bassFretPosition(fret: number): number {
  if (!Number.isInteger(fret) || fret < 0 || fret > BASS_FRET_COUNT) throw new Error("贝斯品位必须在 0 到 24 之间");
  return BASS_SCALE - BASS_SCALE / 2 ** (fret / 12);
}

export function bassStringZ(stringIndex: number): number {
  if (!Number.isInteger(stringIndex) || stringIndex < 0 || stringIndex > 3) throw new Error("贝斯弦索引必须在 0 到 3 之间");
  return (stringIndex - 1.5) * BASS_STRING_SPACING;
}

export function bassStringAtZ(z: number): number | null {
  if (!Number.isFinite(z)) return null;
  let closest = 0;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < BASS_STRING_MIDI.length; index++) {
    const distance = Math.abs(z - bassStringZ(index));
    if (distance < closestDistance) {
      closest = index;
      closestDistance = distance;
    }
  }
  return closestDistance <= BASS_STRING_SPACING / 2 + Number.EPSILON ? closest : null;
}

export function bassFretAtX(x: number): number | null {
  if (!Number.isFinite(x) || x < 0 || x >= bassFretPosition(BASS_FRET_COUNT)) return null;
  if (x === 0) return 0;
  for (let fret = 1; fret <= BASS_FRET_COUNT; fret++) {
    if (bassFretPosition(fret) > x) return fret;
  }
  return null;
}

export function bassStringFret(midi: number): { string: number; fret: number } | null {
  if (!Number.isInteger(midi) || midi < 28 || midi > 67) return null;
  for (let stringIndex = 3; stringIndex >= 0; stringIndex--) {
    const fret = midi - BASS_STRING_MIDI[stringIndex];
    if (fret >= 0 && fret <= BASS_FRET_COUNT) return { string: 4 - stringIndex, fret };
  }
  return null;
}

export function bassMidiAt(stringIndex: number, fret: number): number | null {
  if (!Number.isInteger(stringIndex) || stringIndex < 0 || stringIndex > 3) return null;
  if (!Number.isInteger(fret) || fret < 0 || fret > BASS_FRET_COUNT) return null;
  return BASS_STRING_MIDI[stringIndex] + fret;
}

export function canPlayBassMidi(midi: number): boolean {
  return Number.isInteger(midi) && midi >= 33 && midi <= 67;
}

export function bassUnsupportedMessage(): string {
  return "该音在 3D 指板上存在，但贝斯采样从 MIDI 33 开始，暂不发声。";
}

export interface StringHit {
  id: number;
  stringIndex: number;
  startedAt: number;
}

export function bassStringDisplacement(hits: StringHit[], stringIndex: number, now: number): number {
  let displacement = 0;
  for (const hit of hits) {
    if (hit.stringIndex !== stringIndex) continue;
    const age = now - hit.startedAt;
    if (age < 0 || age >= 0.5) continue;
    displacement += Math.sin(age * 70) * 0.025 * Math.exp(-age * 8);
  }
  return displacement;
}
```

- [ ] **Step 5: Implement `web/src/lib/drumKit.ts`**

```ts
export type DrumPiece = "kick" | "snare" | "tom" | "hi-hat" | "ride" | "crash";
export type DrumTechnique = "center" | "center-top" | "22-center" | "18-center" | "15-center" | "14-center" | "closed" | "loose-closed" | "open" | "bow";
export type DrumPhysicalId = "pad_kick" | "pad_snare" | "pad_tom_22" | "pad_tom_18" | "pad_tom_15" | "pad_tom_14" | "cymbal_hi_hat" | "cymbal_ride" | "cymbal_crash";
export const HI_HAT_TECHNIQUES = ["closed", "loose-closed", "open"] as const;
export type HiHatTechnique = (typeof HI_HAT_TECHNIQUES)[number];

export interface DrumArticulation {
  id: string;
  label: string;
  piece: DrumPiece;
  technique: DrumTechnique;
  physicalId: DrumPhysicalId;
}

export interface DrumPhysical {
  id: DrumPhysicalId;
  nodeName: DrumPhysicalId;
  label: string;
  kind: "drum" | "cymbal";
}

export const DRUM_ARTICULATIONS: readonly DrumArticulation[] = [
  { id: "kick-center", label: "底鼓", piece: "kick", technique: "center", physicalId: "pad_kick" },
  { id: "snare-center-top", label: "军鼓", piece: "snare", technique: "center-top", physicalId: "pad_snare" },
  { id: "tom-22-center", label: "高通鼓", piece: "tom", technique: "22-center", physicalId: "pad_tom_22" },
  { id: "tom-18-center", label: "中通鼓", piece: "tom", technique: "18-center", physicalId: "pad_tom_18" },
  { id: "tom-15-center", label: "低通鼓", piece: "tom", technique: "15-center", physicalId: "pad_tom_15" },
  { id: "tom-14-center", label: "落地通鼓", piece: "tom", technique: "14-center", physicalId: "pad_tom_14" },
  { id: "hi-hat-closed", label: "闭镲", piece: "hi-hat", technique: "closed", physicalId: "cymbal_hi_hat" },
  { id: "hi-hat-loose-closed", label: "松闭镲", piece: "hi-hat", technique: "loose-closed", physicalId: "cymbal_hi_hat" },
  { id: "hi-hat-open", label: "开镲", piece: "hi-hat", technique: "open", physicalId: "cymbal_hi_hat" },
  { id: "ride-bow", label: "叮叮镲", piece: "ride", technique: "bow", physicalId: "cymbal_ride" },
  { id: "crash-bow", label: "吊镲", piece: "crash", technique: "bow", physicalId: "cymbal_crash" },
] as const;

export const DRUM_PHYSICALS: readonly DrumPhysical[] = [
  { id: "pad_kick", nodeName: "pad_kick", label: "底鼓", kind: "drum" },
  { id: "pad_snare", nodeName: "pad_snare", label: "军鼓", kind: "drum" },
  { id: "pad_tom_22", nodeName: "pad_tom_22", label: "高通鼓", kind: "drum" },
  { id: "pad_tom_18", nodeName: "pad_tom_18", label: "中通鼓", kind: "drum" },
  { id: "pad_tom_15", nodeName: "pad_tom_15", label: "低通鼓", kind: "drum" },
  { id: "pad_tom_14", nodeName: "pad_tom_14", label: "落地通鼓", kind: "drum" },
  { id: "cymbal_hi_hat", nodeName: "cymbal_hi_hat", label: "踩镲", kind: "cymbal" },
  { id: "cymbal_ride", nodeName: "cymbal_ride", label: "叮叮镲", kind: "cymbal" },
  { id: "cymbal_crash", nodeName: "cymbal_crash", label: "吊镲", kind: "cymbal" },
] as const;

export function getDrumArticulation(piece: string, technique: string): DrumArticulation {
  const articulation = DRUM_ARTICULATIONS.find((candidate) => candidate.piece === piece && candidate.technique === technique);
  if (!articulation) throw new Error(`未知鼓件演奏法：${piece}/${technique}`);
  return articulation;
}

export function getDrumPhysical(nodeName: string): DrumPhysical {
  const physical = DRUM_PHYSICALS.find((candidate) => candidate.nodeName === nodeName);
  if (!physical) throw new Error(`未知鼓件节点：${nodeName}`);
  return physical;
}

export interface DrumHit {
  id: number;
  physicalId: DrumPhysicalId;
  startedAt: number;
  duration: number;
}

export function drumHitAmplitude(hits: DrumHit[], physicalId: DrumPhysicalId, now: number): number {
  let amplitude = 0;
  for (const hit of hits) {
    if (hit.physicalId !== physicalId) continue;
    const age = now - hit.startedAt;
    if (age < 0 || age >= hit.duration) continue;
    amplitude += Math.exp(-age * (physicalId.startsWith("cymbal_") ? 5 : 12));
  }
  return Math.min(1, amplitude);
}
```

- [ ] **Step 6: Run the new tests and verify GREEN**

```bash
npm test -- src/lib/bass.test.ts src/lib/drumKit.test.ts > "F:/tmp/phase-b-task1-green.log" 2>&1
```

Expected: exit code 0; both files pass.

- [ ] **Step 7: Run the full suite for regression**

```bash
npm test > "F:/tmp/phase-b-task1-full.log" 2>&1
```

Expected: exit code 0; no existing test fails.

- [ ] **Step 8: Do not commit**

Confirm no `git add` or `git commit` command was run. Record the changed paths only.

---

### Task 2: Blender shared helpers and bass GLB

**Files:**
- Create: `tools/model_common.py`
- Create: `tools/model_bass.py`
- Create: `web/public/models/bass.glb`

**Interfaces:**
- Consumes: portable Blender executable at `F:/tmp/blender/blender-4.2.0-windows-x64/blender.exe`.
- Produces: GLB containing `string_0..3`, `fret_1..24`, and the marker names required by the spec.

- [ ] **Step 1: Create `tools/model_common.py`**

```python
import math
from pathlib import Path

import bpy


def reset_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for material in list(bpy.data.materials):
        bpy.data.materials.remove(material)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for image in list(bpy.data.images):
        if image.users == 0:
            bpy.data.images.remove(image)


def material(name, color, roughness=0.4, metallic=0.0, coat=0.0):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    shader = result.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    if coat:
        shader.inputs["Coat Weight"].default_value = coat
    return result


def box(name, location, dimensions, surface, rotation=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(size=2, location=location, rotation=rotation)
    result = bpy.context.active_object
    result.name = name
    result.scale = tuple(dimension / 2 for dimension in dimensions)
    result.data.materials.append(surface)
    return result


def cylinder(name, location, radius, depth, surface, rotation=(0.0, 0.0, 0.0), vertices=32):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=location, rotation=rotation, vertices=vertices)
    result = bpy.context.active_object
    result.name = name
    result.data.materials.append(surface)
    return result


def cone(name, location, radius_top, radius_bottom, depth, surface, vertices=64):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius_top, radius2=radius_bottom, depth=depth, location=location)
    result = bpy.context.active_object
    result.name = name
    result.data.materials.append(surface)
    return result


def sphere(name, location, radius, surface, segments=24, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=location, segments=segments, ring_count=rings)
    result = bpy.context.active_object
    result.name = name
    result.data.materials.append(surface)
    return result


def torus(name, location, major_radius, minor_radius, surface, rotation=(0.0, 0.0, 0.0), major_segments=64, minor_segments=12):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_radius,
        minor_radius=minor_radius,
        location=location,
        rotation=rotation,
        major_segments=major_segments,
        minor_segments=minor_segments,
    )
    result = bpy.context.active_object
    result.name = name
    result.data.materials.append(surface)
    return result


def outline_solid(name, points, thickness, bevel, surface):
    curve = bpy.data.curves.new(f"{name}_curve", "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for point, (x, y, z) in zip(spline.bezier_points, points):
        point.co = (x, y, z)
        point.handle_left_type = "AUTO"
        point.handle_right_type = "AUTO"
    spline.use_cyclic_u = True
    body = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(body)
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.convert(target="MESH")
    solidify = body.modifiers.new("solidify", "SOLIDIFY")
    solidify.thickness = thickness
    solidify.offset = -1
    bevel_modifier = body.modifiers.new("bevel", "BEVEL")
    bevel_modifier.width = bevel
    bevel_modifier.segments = 3
    body.data.materials.append(surface)
    return body


def export_glb(path):
    output = Path(path)
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB", export_apply=True, export_yup=True)
    print("EXPORTED", output)


def fret_position(fret, scale):
    return scale - scale / (2 ** (fret / 12))
```

- [ ] **Step 2: Create `tools/model_bass.py`**

```python
import math
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_common import box, cylinder, export_glb, fret_position, material, outline_solid, reset_scene, sphere

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "public" / "models" / "bass.glb"
SCALE = 16.0
FRET_COUNT = 24
LEN = fret_position(FRET_COUNT, SCALE) + 0.6
BX = LEN + 2.4


def string_z(index):
    return (index - 1.5) * 0.6


reset_scene()
M = {
    "sunburst": material("bass_sunburst", (0.42, 0.16, 0.055), 0.24, coat=0.85),
    "rosewood": material("bass_rosewood", (0.25, 0.11, 0.055), 0.38, coat=0.35),
    "ebony": material("bass_ebony", (0.035, 0.03, 0.028), 0.32, coat=0.25),
    "pickguard": material("bass_pickguard", (0.025, 0.03, 0.045), 0.22, coat=0.7),
    "metal": material("bass_metal", (0.78, 0.80, 0.84), 0.22, metallic=1.0),
    "string": material("bass_string", (0.82, 0.84, 0.88), 0.26, metallic=1.0),
    "bone": material("bass_bone", (0.92, 0.89, 0.80), 0.38),
    "black": material("bass_black", (0.018, 0.02, 0.026), 0.28, coat=0.4),
    "amber": material("bass_amber", (0.85, 0.32, 0.06), 0.25, coat=0.6),
}

points = [
    (-2.8, 0.0), (-2.5, 0.95), (-1.65, 1.35), (-0.75, 1.45),
    (0.05, 1.05), (0.65, 1.65), (1.65, 1.85), (2.55, 1.45),
    (2.95, 0.75), (3.10, 0.0), (2.95, -0.75), (2.55, -1.45),
    (1.65, -1.85), (0.65, -1.65), (0.05, -1.05), (-0.75, -1.45),
    (-1.65, -1.35), (-2.5, -0.95),
]
outline_solid("Body", [(BX + x, y, 0.02) for x, y in points], 0.5, 0.07, M["sunburst"])
box("Pickguard", (BX - 0.1, -0.55, 0.10), (1.35, 0.85, 0.035), M["pickguard"], rotation=(0.0, 0.0, -0.08))
box("Neck", (LEN / 2, 0.0, -0.08), (LEN / 2, 0.62, 0.10), M["rosewood"])
box("Fretboard", (LEN / 2, 0.0, 0.02), (LEN / 2, 1.1, 0.05), M["ebony"])

for fret in range(1, FRET_COUNT + 1):
    cylinder(f"fret_{fret}", (fret_position(fret, SCALE), 0.0, 0.075), 0.018, 2.2, M["metal"], rotation=(math.pi / 2, 0.0, 0.0), vertices=12)

box("Nut", (0.0, 0.0, 0.09), (0.07, 2.2, 0.07), M["bone"])
for fret in [3, 5, 7, 9, 12, 15, 17, 19, 21, 24]:
    x = (fret_position(fret - 1, SCALE) + fret_position(fret, SCALE)) / 2
    if fret in (12, 24):
        cylinder(f"marker_{fret}a", (x, -0.5, 0.075), 0.075, 0.018, M["bone"], vertices=24)
        cylinder(f"marker_{fret}b", (x, 0.5, 0.075), 0.075, 0.018, M["bone"], vertices=24)
    else:
        cylinder(f"marker_{fret}", (x, 0.0, 0.075), 0.075, 0.018, M["bone"], vertices=24)

box("Bridge", (BX + 0.85, 0.0, 0.10), (0.26, 1.55, 0.08), M["metal"])
box("Saddle", (BX + 0.78, 0.0, 0.15), (0.045, 1.45, 0.035), M["bone"])
for pickup, x in [("NeckPickup", BX - 1.15), ("BridgePickup", BX + 0.25)]:
    box(pickup, (x, 0.0, 0.13), (0.18, 1.25, 0.07), M["black"])
    for pole in range(4):
        cylinder(f"{pickup}_pole_{pole}", (x, string_z(pole), 0.18), 0.035, 0.025, M["metal"], vertices=16)

for index, (x, y) in enumerate([(BX + 0.65, 0.85), (BX + 0.65, 1.25), (BX + 1.25, 0.85), (BX + 1.25, 1.25)]):
    cylinder(f"control_{index}", (x, y, 0.14), 0.10, 0.10, M["metal"], vertices=24)
    cylinder(f"control_cap_{index}", (x, y, 0.20), 0.075, 0.02, M["amber"], vertices=24)

box("Headstock", (-1.25, 0.0, -0.01), (1.15, 0.95, 0.08), M["sunburst"], rotation=(0.0, -0.16, 0.0))
for index in range(4):
    x = -0.65 - (index % 2) * 0.75
    y = 0.60 if index < 2 else -0.60
    cylinder(f"peg_{index}", (x, y, 0.08), 0.055, 0.18, M["metal"], vertices=20)
    sphere(f"pegbtn_{index}", (x, y * 1.18, 0.08), 0.105, M["metal"], segments=20, rings=12)

x0, x1 = -1.9, BX + 0.85
for index in range(4):
    cylinder(
        f"string_{index}",
        ((x0 + x1) / 2, -string_z(index), 0.16),
        0.048 - index * 0.005,
        x1 - x0,
        M["string"],
        rotation=(0.0, math.pi / 2, 0.0),
        vertices=12,
    )

export_glb(OUT)
```

- [ ] **Step 3: Generate the bass GLB**

```bash
"F:/tmp/blender/blender-4.2.0-windows-x64/blender.exe" --background --python "F:/自动编码器/tools/model_bass.py" > "F:/tmp/phase-b-bass-export.log" 2>&1
```

Expected: exit code 0; log ends with `EXPORTED .../bass.glb`.

- [ ] **Step 4: Confirm the GLB is non-empty**

```bash
PYTHONUTF8=1 python -c "from pathlib import Path; p=Path(r'F:/自动编码器/web/public/models/bass.glb'); assert p.is_file() and p.stat().st_size > 10000; print(p, p.stat().st_size)"
```

Expected: a file size greater than 10,000 bytes.

---

### Task 3: Drum-kit GLB

**Files:**
- Create: `tools/model_drum_kit.py`
- Create: `web/public/models/drum_kit.glb`

**Interfaces:**
- Consumes: helpers from `tools/model_common.py`.
- Produces: GLB containing `pad_kick`, `pad_snare`, `pad_tom_22`, `pad_tom_18`, `pad_tom_15`, `pad_tom_14`, `cymbal_hi_hat`, `cymbal_ride`, and `cymbal_crash`.

- [ ] **Step 1: Create `tools/model_drum_kit.py`**

```python
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_common import box, cone, cylinder, export_glb, material, reset_scene, sphere, torus

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "public" / "models" / "drum_kit.glb"

reset_scene()
M = {
    "shell": material("drum_shell", (0.20, 0.055, 0.035), 0.24, coat=0.8),
    "shell_blue": material("drum_shell_blue", (0.035, 0.12, 0.22), 0.22, coat=0.8),
    "head": material("drum_head", (0.88, 0.87, 0.82), 0.48),
    "chrome": material("drum_chrome", (0.72, 0.76, 0.82), 0.18, metallic=1.0),
    "bronze": material("cymbal_bronze", (0.72, 0.46, 0.12), 0.28, metallic=0.92),
    "bronze_dark": material("cymbal_dark", (0.52, 0.30, 0.07), 0.32, metallic=0.9),
    "black": material("drum_black", (0.025, 0.028, 0.035), 0.3, coat=0.35),
    "wood": material("stick_wood", (0.62, 0.38, 0.16), 0.4),
}


def vertical_drum(node_name, label, x, y, z, radius, depth, shell="shell"):
    cylinder(f"shell_{node_name}", (x, y, z), radius, depth, M[shell], vertices=64)
    cylinder(f"head_{node_name}", (x, y, z + depth / 2 + 0.025), radius * 0.97, 0.045, M["head"], vertices=64)
    torus(f"hoop_{node_name}", (x, y, z + depth / 2 + 0.055), radius, 0.035, M["chrome"], major_segments=64)
    head = cylinder(node_name, (x, y, z + depth / 2 + 0.055), radius * 0.94, 0.025, M["head"], vertices=64)
    for index in range(8):
        angle = index * math.tau / 8
        lx = x + math.cos(angle) * radius
        ly = y + math.sin(angle) * radius
        cylinder(f"lug_{node_name}_{index}", (lx, ly, z), 0.035, depth * 0.75, M["chrome"], vertices=12)
    return head


def cymbal(node_name, x, y, z, radius, surface="bronze"):
    cone(node_name, (x, y, z), radius * 0.20, radius, 0.11, M[surface], vertices=96)
    sphere(f"bell_{node_name}", (x, y, z + 0.09), radius * 0.17, M[surface], segments=32, rings=16)
    cylinder(f"stand_{node_name}", (x, y, z / 2), 0.035, z, M["chrome"], vertices=16)
    for angle in [0.0, math.tau / 3, 2 * math.tau / 3]:
        start = Vector((x, y, 0.08))
        end = Vector((x + math.cos(angle) * 0.55, y + math.sin(angle) * 0.55, 0.08))
        direction = end - start
        cylinder(f"standleg_{node_name}_{angle:.2f}", (start + end) / 2, 0.025, direction.length, M["chrome"], rotation=direction.to_track_quat("Z", "Y").to_euler(), vertices=12)


# Kick: cylinder axis points toward Three.js +Z after export_yup.
kick_x, kick_y, kick_z = -1.4, 0.0, 1.25
cylinder("shell_pad_kick", (kick_x, kick_y, kick_z), 1.25, 1.55, M["shell_blue"], rotation=(math.pi / 2, 0.0, 0.0), vertices=96)
cylinder("head_pad_kick_back", (kick_x, kick_y + 0.79, kick_z), 1.20, 0.05, M["head"], rotation=(math.pi / 2, 0.0, 0.0), vertices=96)
cylinder("pad_kick", (kick_x, kick_y - 0.80, kick_z), 1.20, 0.055, M["head"], rotation=(math.pi / 2, 0.0, 0.0), vertices=96)
torus("hoop_pad_kick", (kick_x, kick_y - 0.84, kick_z), 1.25, 0.045, M["chrome"], rotation=(math.pi / 2, 0.0, 0.0), major_segments=96)
for index in range(10):
    angle = index * math.tau / 10
    x = kick_x + math.cos(angle) * 1.27
    z = kick_z + math.sin(angle) * 1.27
    cylinder(f"kick_lug_{index}", (x, kick_y, z), 0.045, 1.25, M["chrome"], rotation=(math.pi / 2, 0.0, 0.0), vertices=12)
box("kick_pedal", (kick_x, -1.05, 0.18), (0.16, 0.55, 0.05), M["chrome"], rotation=(0.15, 0.0, 0.0))

vertical_drum("pad_snare", "军鼓", 0.55, -0.15, 1.25, 0.68, 0.38, "shell_blue")
vertical_drum("pad_tom_22", "高通鼓", -1.85, 0.05, 2.65, 0.52, 0.55, "shell")
vertical_drum("pad_tom_18", "中通鼓", -0.85, 0.05, 2.75, 0.57, 0.62, "shell")
vertical_drum("pad_tom_15", "低通鼓", 0.25, 0.05, 2.60, 0.63, 0.68, "shell")
vertical_drum("pad_tom_14", "落地通鼓", 1.45, 0.25, 1.75, 0.72, 0.78, "shell_blue")

cymbal("cymbal_hi_hat", -2.25, -0.95, 1.75, 0.72, "bronze_dark")
cylinder("hi_hat_lower", (-2.25, -0.95, 1.67), 0.69, 0.04, M["bronze_dark"], vertices=96)
cymbal("cymbal_ride", 2.15, -0.25, 2.20, 1.02, "bronze")
cymbal("cymbal_crash", 2.75, 0.90, 2.55, 1.15, "bronze")

# Stool and sticks complete the silhouette without adding interactive nodes.
cylinder("stool_seat", (0.7, 2.25, 1.05), 0.48, 0.16, M["black"], vertices=48)
cylinder("stool_stem", (0.7, 2.25, 0.53), 0.055, 1.0, M["chrome"], vertices=16)
for index, (x, y, angle) in enumerate([(1.15, 0.95, -0.55), (1.55, 1.05, -0.35)]):
    cylinder(f"stick_{index}", (x, y, 2.95), 0.025, 1.45, M["wood"], rotation=(0.0, angle, 0.0), vertices=12)
    sphere(f"stick_tip_{index}", (x - math.sin(angle) * 0.725, y, 2.95 + math.cos(angle) * 0.725), 0.04, M["wood"], segments=16, rings=8)

export_glb(OUT)
```

- [ ] **Step 2: Generate the drum-kit GLB**

```bash
"F:/tmp/blender/blender-4.2.0-windows-x64/blender.exe" --background --python "F:/自动编码器/tools/model_drum_kit.py" > "F:/tmp/phase-b-drums-export.log" 2>&1
```

Expected: exit code 0; log ends with `EXPORTED .../drum_kit.glb`.

- [ ] **Step 3: Confirm the GLB is non-empty**

```bash
PYTHONUTF8=1 python -c "from pathlib import Path; p=Path(r'F:/自动编码器/web/public/models/drum_kit.glb'); assert p.is_file() and p.stat().st_size > 10000; print(p, p.stat().st_size)"
```

Expected: a file size greater than 10,000 bytes.

---

### Task 4: Blender re-import validation

**Files:**
- Create: `tools/validate_phase_b_models.py`

**Interfaces:**
- Consumes: `web/public/models/bass.glb` and `web/public/models/drum_kit.glb`.
- Produces: JSON report on stdout and non-zero exit on any contract failure.

- [ ] **Step 1: Create `tools/validate_phase_b_models.py`**

```python
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "web" / "public" / "models"

REQUIRED = {
    "bass": [
        *[f"string_{index}" for index in range(4)],
        *[f"fret_{fret}" for fret in range(1, 25)],
        "marker_3",
        "marker_5",
        "marker_7",
        "marker_9",
        "marker_12a",
        "marker_12b",
        "marker_15",
        "marker_17",
        "marker_19",
        "marker_21",
        "marker_24a",
        "marker_24b",
    ],
    "drums": [
        "pad_kick",
        "pad_snare",
        "pad_tom_22",
        "pad_tom_18",
        "pad_tom_15",
        "pad_tom_14",
        "cymbal_hi_hat",
        "cymbal_ride",
        "cymbal_crash",
    ],
}


def validate(name):
    path = MODELS / ("bass.glb" if name == "bass" else "drum_kit.glb")
    errors = []
    if not path.is_file():
        return {"model": name, "path": str(path), "errors": ["missing GLB"]}

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    objects = {obj.name: obj for obj in bpy.context.scene.objects}
    meshes = [obj for obj in objects.values() if obj.type == "MESH"]

    for node in REQUIRED[name]:
        if node not in objects:
            errors.append(f"missing node: {node}")

    for mesh in meshes:
        if not mesh.data.materials:
            errors.append(f"mesh without material: {mesh.name}")
            continue
        for surface in mesh.data.materials:
            if not surface or not surface.use_nodes:
                errors.append(f"non-node material: {mesh.name}")
                continue
            if not any(node.type == "BSDF_PRINCIPLED" for node in surface.node_tree.nodes):
                errors.append(f"non-PBR material: {mesh.name}/{surface.name}")

    coordinates = [mesh.matrix_world @ Vector(corner) for mesh in meshes for corner in mesh.bound_box]
    if not coordinates:
        errors.append("no mesh bounds")
    elif not all(math.isfinite(value) for coordinate in coordinates for value in coordinate):
        errors.append("non-finite bounds")
    else:
        minimum = [min(coordinate[axis] for coordinate in coordinates) for axis in range(3)]
        maximum = [max(coordinate[axis] for coordinate in coordinates) for axis in range(3)]
        extent = [maximum[axis] - minimum[axis] for axis in range(3)]
        if any(value <= 0 for value in extent):
            errors.append(f"zero extent: {extent}")
    if name == "bass" and all(node in objects for node in ["fret_1", "fret_24", "string_0"]):
        if objects["fret_24"].matrix_world.translation.x <= objects["fret_1"].matrix_world.translation.x:
            errors.append("bass frets do not advance along +X")
        dimensions = objects["string_0"].dimensions
        if not (dimensions.x > dimensions.y and dimensions.x > dimensions.z):
            errors.append(f"bass string is not X-aligned: {tuple(dimensions)}")
    if name == "drums" and all(node in objects for node in ["pad_kick", "cymbal_hi_hat"]):
        kick = objects["pad_kick"].dimensions
        if not (kick.y < kick.x * 0.2 and kick.y < kick.z * 0.2):
            errors.append(f"kick head is not front-facing: {tuple(kick)}")
        cymbal = objects["cymbal_hi_hat"].dimensions
        if not (cymbal.z < cymbal.x * 0.1):
            errors.append(f"hi-hat is not horizontal: {tuple(cymbal)}")

    return {
        "model": name,
        "path": str(path),
        "object_count": len(objects),
        "mesh_count": len(meshes),
        "required_nodes": REQUIRED[name],
        "errors": errors,
    }


arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
selected = "both"
if len(arguments) == 1 and arguments[0] in (*REQUIRED, "both"):
    selected = arguments[0]
elif len(arguments) == 2 and arguments[0] == "--only" and arguments[1] in REQUIRED:
    selected = arguments[1]
elif arguments:
    raise ValueError(f"invalid model selector: {arguments}")
reports = []
for name in (["bass", "drums"] if selected == "both" else [selected]):
    reports.append(validate(name))
print(json.dumps(reports, ensure_ascii=False, indent=2))
if any(report["errors"] for report in reports):
    raise RuntimeError("Phase B model contract validation failed")
```

- [ ] **Step 2: Validate bass only**

```bash
"F:/tmp/blender/blender-4.2.0-windows-x64/blender.exe" --background --python-exit-code 1 --python "F:/自动编码器/tools/validate_phase_b_models.py" -- --only bass > "F:/tmp/phase-b-bass-contract.log" 2>&1
```

Expected: exit code 0; JSON `errors` array is empty.

- [ ] **Step 3: Validate drums only**

```bash
"F:/tmp/blender/blender-4.2.0-windows-x64/blender.exe" --background --python-exit-code 1 --python "F:/自动编码器/tools/validate_phase_b_models.py" -- --only drums > "F:/tmp/phase-b-drums-contract.log" 2>&1
```

Expected: exit code 0; JSON `errors` array is empty.

- [ ] **Step 4: Validate both models**

```bash
"F:/tmp/blender/blender-4.2.0-windows-x64/blender.exe" --background --python-exit-code 1 --python "F:/自动编码器/tools/validate_phase_b_models.py" -- both > "F:/tmp/phase-b-models-contract.log" 2>&1
```

Expected: exit code 0; both JSON reports have empty `errors` arrays.

---

### Task 5: Playable bass React model

**Files:**
- Create: `web/src/three/BassModel.tsx`

**Interfaces:**
- Consumes: `bass.ts`, `C` from `theme.ts`, R3F `ThreeEvent` and `useFrame`, drei `useGLTF`.
- Produces:
  - default `BassModel({ activeNotes, onPick })`
  - named export `BassFallback({ activeNotes, onPick })`
  - `onPick(midi: number): Promise<boolean>`

- [ ] **Step 1: Create `web/src/three/BassModel.tsx`**

```tsx
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { C } from "../theme";
import {
  BASS_FRETBOARD_WIDTH,
  BASS_FRET_COUNT,
  BASS_STRING_MIDI,
  bassFretAtX,
  bassFretPosition,
  bassMidiAt,
  bassStringAtZ,
  bassStringDisplacement,
  bassStringFret,
  bassStringZ,
  canPlayBassMidi,
  type StringHit,
} from "../lib/bass";

const LEN = bassFretPosition(BASS_FRET_COUNT) + 0.6;
const STRING_Y = 0.16;

interface Props {
  activeNotes: number[];
  onPick: (midi: number) => Promise<boolean>;
}

function ActiveMarkers({ activeNotes }: { activeNotes: number[] }) {
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: C.primary, roughness: 0.3, metalness: 0.1 }), []);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <>
      {activeNotes.map((midi, index) => {
        const position = bassStringFret(midi);
        if (!position || !canPlayBassMidi(midi)) return null;
        const stringIndex = 4 - position.string;
        const x = position.fret === 0
          ? 0.15
          : (bassFretPosition(position.fret - 1) + bassFretPosition(position.fret)) / 2;
        return (
          <mesh key={`${midi}-${index}`} position={[x, 0.24, bassStringZ(stringIndex)]} material={material}>
            <sphereGeometry args={[0.14, 20, 20]} />
          </mesh>
        );
      })}
    </>
  );
}

function BassScene({ scene, activeNotes, onPick }: Props & { scene: THREE.Group }) {
  const model = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && object.name.startsWith("string_")) {
        mesh.material = (mesh.material as THREE.Material).clone();
      }
    });
    return clone;
  }, [scene]);
  const stringRefs = useRef(new Map<number, THREE.Mesh>());
  const hits = useRef<StringHit[]>([]);
  const serial = useRef(0);
  const active = useMemo(() => new Set(activeNotes), [activeNotes]);

  useEffect(() => {
    model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !object.name.startsWith("string_")) return;
      const index = Number(object.name.slice(7));
      stringRefs.current.set(index, mesh);
      mesh.userData.baseY = mesh.position.y;
    });
    return () => stringRefs.current.clear();
  }, [model]);

  const trigger = async (midi: number) => {
    if (!canPlayBassMidi(midi)) {
      await onPick(midi);
      return;
    }
    const position = bassStringFret(midi);
    const started = await onPick(midi);
    if (started && position) {
      hits.current.push({ id: ++serial.current, stringIndex: 4 - position.string, startedAt: performance.now() / 1000 });
    }
  };

  const handleString = (stringIndex: number) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const fret = bassFretAtX(event.point.x);
    const midi = fret == null ? null : bassMidiAt(stringIndex, fret);
    if (midi != null) void trigger(midi);
  };

  const handleProxy = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const stringIndex = bassStringAtZ(event.point.z);
    const fret = bassFretAtX(event.point.x);
    if (stringIndex == null || fret == null) return;
    const midi = bassMidiAt(stringIndex, fret);
    if (midi != null) void trigger(midi);
  };

  const handleNode = (event: ThreeEvent<MouseEvent>) => {
    if (!event.object.name.startsWith("string_")) return;
    handleString(Number(event.object.name.slice(7)))(event);
  };

  useFrame(() => {
    const now = performance.now() / 1000;
    hits.current = hits.current.filter((hit) => now - hit.startedAt < 0.5);
    stringRefs.current.forEach((mesh, stringIndex) => {
      const baseY = mesh.userData.baseY as number;
      mesh.position.y = baseY + bassStringDisplacement(hits.current, stringIndex, now);
      const stringMidi = BASS_STRING_MIDI[stringIndex];
      const lit = [...active].some((midi) => bassStringFret(midi)?.string === 4 - stringIndex && midi >= stringMidi);
      const material = mesh.material as THREE.MeshStandardMaterial;
      material.emissive.set(lit ? C.primary : "#000000");
      material.emissiveIntensity = lit ? 0.65 : 0;
    });
  });

  return (
    <group>
      <primitive object={model} onClick={handleNode} />
      <mesh position={[LEN / 2, 0.22, 0]} rotation={[-Math.PI / 2, 0, 0]} onClick={handleProxy}>
        <planeGeometry args={[LEN, BASS_FRETBOARD_WIDTH]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <ActiveMarkers activeNotes={activeNotes} />
    </group>
  );
}

export function BassFallback({ activeNotes, onPick }: Props) {
  const stringRefs = useRef(new Map<number, THREE.Mesh>());
  const hits = useRef<StringHit[]>([]);
  const serial = useRef(0);
  const active = useMemo(() => new Set(activeNotes), [activeNotes]);

  const trigger = async (midi: number) => {
    const position = bassStringFret(midi);
    const started = await onPick(midi);
    if (started && position && canPlayBassMidi(midi)) {
      hits.current.push({ id: ++serial.current, stringIndex: 4 - position.string, startedAt: performance.now() / 1000 });
    }
  };

  const handleString = (stringIndex: number) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const fret = bassFretAtX(event.point.x);
    const midi = fret == null ? null : bassMidiAt(stringIndex, fret);
    if (midi != null) void trigger(midi);
  };

  const handleProxy = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const stringIndex = bassStringAtZ(event.point.z);
    const fret = bassFretAtX(event.point.x);
    if (stringIndex == null || fret == null) return;
    const midi = bassMidiAt(stringIndex, fret);
    if (midi != null) void trigger(midi);
  };

  useFrame(() => {
    const now = performance.now() / 1000;
    hits.current = hits.current.filter((hit) => now - hit.startedAt < 0.5);
    stringRefs.current.forEach((mesh, stringIndex) => {
      mesh.position.y = STRING_Y + bassStringDisplacement(hits.current, stringIndex, now);
    });
  });

  return (
    <group>
      <mesh position={[LEN / 2, -0.04, 0]}>
        <boxGeometry args={[LEN, 0.12, BASS_FRETBOARD_WIDTH]} />
        <meshStandardMaterial color="#2A211B" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.02, 0]}>
        <boxGeometry args={[0.12, 0.10, BASS_FRETBOARD_WIDTH]} />
        <meshStandardMaterial color="#E8E0CD" roughness={0.4} />
      </mesh>
      {Array.from({ length: BASS_FRET_COUNT }, (_, index) => index + 1).map((fret) => (
        <mesh key={fret} position={[bassFretPosition(fret), 0.02, 0]}>
          <boxGeometry args={[0.055, 0.06, BASS_FRETBOARD_WIDTH]} />
          <meshStandardMaterial color="#C7CDD8" metalness={0.9} roughness={0.25} />
        </mesh>
      ))}
      {BASS_STRING_MIDI.map((openMidi, stringIndex) => {
        const lit = [...active].some((midi) => bassStringFret(midi)?.string === 4 - stringIndex && midi >= openMidi);
        return (
          <mesh
            key={stringIndex}
            name={`string_${stringIndex}`}
            ref={(mesh) => {
              if (mesh) stringRefs.current.set(stringIndex, mesh);
              else stringRefs.current.delete(stringIndex);
            }}
            position={[LEN / 2, STRING_Y, bassStringZ(stringIndex)]}
            rotation={[0, 0, Math.PI / 2]}
            onClick={handleString(stringIndex)}
          >
            <cylinderGeometry args={[0.045 - stringIndex * 0.005, 0.045 - stringIndex * 0.005, LEN, 12]} />
            <meshStandardMaterial color={lit ? C.primary : "#D9DEE8"} emissive={lit ? C.primary : "#000000"} emissiveIntensity={lit ? 0.65 : 0} metalness={0.9} roughness={0.25} />
          </mesh>
        );
      })}
      <mesh position={[LEN / 2, 0.22, 0]} rotation={[-Math.PI / 2, 0, 0]} onClick={handleProxy}>
        <planeGeometry args={[LEN, BASS_FRETBOARD_WIDTH]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <ActiveMarkers activeNotes={activeNotes} />
    </group>
  );
}

export default function BassModel(props: Props) {
  const { scene } = useGLTF("/models/bass.glb");
  return <BassScene {...props} scene={scene} />;
}
```

- [ ] **Step 2: Run TypeScript build**

```bash
npm run build > "F:/tmp/phase-b-task5-build.log" 2>&1
```

Expected: exit code 0.

---

### Task 6: Playable drum-kit React model

**Files:**
- Create: `web/src/three/DrumKitModel.tsx`

**Interfaces:**
- Consumes: `drumKit.ts`, `C` from `theme.ts`, R3F `ThreeEvent` and `useFrame`, drei `useGLTF`.
- Produces:
  - default `DrumKitModel({ hiHatTechnique, onDrum })`
  - named export `DrumKitFallback({ hiHatTechnique, onDrum })`
  - `onDrum(piece: string, technique: string): Promise<boolean>`

- [ ] **Step 1: Create `web/src/three/DrumKitModel.tsx`**

```tsx
import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { C } from "../theme";
import {
  DRUM_ARTICULATIONS,
  DRUM_PHYSICALS,
  drumHitAmplitude,
  getDrumArticulation,
  getDrumPhysical,
  type DrumHit,
  type DrumPhysicalId,
  type HiHatTechnique,
} from "../lib/drumKit";

interface Props {
  hiHatTechnique: HiHatTechnique;
  onDrum: (piece: string, technique: string) => Promise<boolean>;
}

function useHitController(props: Props) {
  const hits = useRef<DrumHit[]>([]);
  const serial = useRef(0);
  const trigger = async (physicalId: DrumPhysicalId) => {
    const physical = getDrumPhysical(physicalId);
    const articulation = physicalId === "cymbal_hi_hat"
      ? getDrumArticulation("hi-hat", props.hiHatTechnique)
      : DRUM_ARTICULATIONS.find((candidate) => candidate.physicalId === physicalId)!;
    const started = await props.onDrum(articulation.piece, articulation.technique);
    if (started) {
      hits.current.push({
        id: ++serial.current,
        physicalId,
        startedAt: performance.now() / 1000,
        duration: physical.kind === "cymbal" ? 0.8 : 0.35,
      });
    }
  };
  return { hits, trigger };
}

function animateNodes(refs: MutableRefObject<Map<DrumPhysicalId, THREE.Mesh>>, hits: DrumHit[]) {
  const now = performance.now() / 1000;
  for (let index = hits.length - 1; index >= 0; index--) {
    if (now - hits[index].startedAt >= hits[index].duration) hits.splice(index, 1);
  }
  refs.current.forEach((mesh, physicalId) => {
    const amplitude = drumHitAmplitude(hits, physicalId, now);
    const physical = getDrumPhysical(physicalId);
    const baseScale = mesh.userData.baseScale as THREE.Vector3;
    const baseRotation = mesh.userData.baseRotation as THREE.Euler;
    const basePosition = mesh.userData.basePosition as THREE.Vector3;
    mesh.scale.copy(baseScale).multiplyScalar(1 + amplitude * (physical.kind === "cymbal" ? 0.015 : 0.035));
    mesh.position.copy(basePosition);
    if (physical.kind === "drum" && physicalId !== "pad_kick") {
      mesh.position.y += amplitude * 0.045;
    }
    mesh.rotation.set(
      baseRotation.x,
      baseRotation.y,
      baseRotation.z + (physical.kind === "cymbal" ? Math.sin(now * 35) * 0.04 * amplitude : 0),
    );
    const material = mesh.material as THREE.MeshStandardMaterial;
    material.emissive.set(amplitude > 0 ? C.accent : "#000000");
    material.emissiveIntensity = amplitude * 0.45;
  });
}

function DrumScene({ scene, hiHatTechnique, onDrum }: Props & { scene: THREE.Group }) {
  const model = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && DRUM_PHYSICALS.some((physical) => physical.nodeName === object.name)) {
        mesh.material = (mesh.material as THREE.Material).clone();
        mesh.userData.baseScale = mesh.scale.clone();
        mesh.userData.baseRotation = mesh.rotation.clone();
        mesh.userData.basePosition = mesh.position.clone();
      }
    });
    return clone;
  }, [scene]);
  const refs = useRef(new Map<DrumPhysicalId, THREE.Mesh>());
  const { hits, trigger } = useHitController({ hiHatTechnique, onDrum });

  useEffect(() => {
    model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && DRUM_PHYSICALS.some((physical) => physical.nodeName === object.name)) {
        refs.current.set(object.name as DrumPhysicalId, mesh);
      }
    });
    return () => refs.current.clear();
  }, [model]);

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (!DRUM_PHYSICALS.some((physical) => physical.nodeName === event.object.name)) return;
    event.stopPropagation();
    void trigger(event.object.name as DrumPhysicalId);
  };

  useFrame(() => {
    animateNodes(refs, hits.current);
  });

  return <primitive object={model} onClick={handleClick} />;
}

export function DrumKitFallback({ hiHatTechnique, onDrum }: Props) {
  const refs = useRef(new Map<DrumPhysicalId, THREE.Mesh>());
  const { hits, trigger } = useHitController({ hiHatTechnique, onDrum });
  const physicalNodes: { id: DrumPhysicalId; position: [number, number, number]; radius: number }[] = [
    { id: "pad_kick", position: [-1.4, 0.75, 1.25], radius: 1.2 },
    { id: "pad_snare", position: [0.55, 1.3, -0.15], radius: 0.68 },
    { id: "pad_tom_22", position: [-1.85, 2.7, 0.05], radius: 0.52 },
    { id: "pad_tom_18", position: [-0.85, 2.8, 0.05], radius: 0.57 },
    { id: "pad_tom_15", position: [0.25, 2.65, 0.05], radius: 0.63 },
    { id: "pad_tom_14", position: [1.45, 1.8, 0.25], radius: 0.72 },
    { id: "cymbal_hi_hat", position: [-2.25, 1.75, -0.95], radius: 0.72 },
    { id: "cymbal_ride", position: [2.15, 2.2, -0.25], radius: 1.02 },
    { id: "cymbal_crash", position: [2.75, 2.55, 0.9], radius: 1.15 },
  ];

  useFrame(() => {
    animateNodes(refs, hits.current);
  });

  return (
    <group>
      {physicalNodes.map(({ id, position, radius }) => {
        const physical = getDrumPhysical(id);
        return (
          <mesh
            key={id}
            name={id}
            ref={(mesh) => {
              if (!mesh) {
                refs.current.delete(id);
                return;
              }
              mesh.userData.baseScale = mesh.scale.clone();
              mesh.userData.baseRotation = mesh.rotation.clone();
              mesh.userData.basePosition = mesh.position.clone();
              refs.current.set(id, mesh);
            }}
            position={position}
            rotation={id === "pad_kick" ? [Math.PI / 2, 0, 0] : physical.kind === "cymbal" ? [-Math.PI / 2, 0, 0] : [0, 0, 0]}
            onClick={(event) => { event.stopPropagation(); void trigger(id); }}
          >
            {physical.kind === "cymbal"
              ? <coneGeometry args={[radius * 0.2, radius, 0.11, 64]} />
              : <cylinderGeometry args={[radius * 0.94, radius * 0.94, id === "pad_kick" ? 0.055 : 0.18, 48]} />}
            <meshStandardMaterial color={physical.kind === "cymbal" ? "#B8862F" : "#EAE5D8"} metalness={physical.kind === "cymbal" ? 0.9 : 0.05} roughness={physical.kind === "cymbal" ? 0.3 : 0.5} />
          </mesh>
        );
      })}
    </group>
  );
}

export default function DrumKitModel(props: Props) {
  const { scene } = useGLTF("/models/drum_kit.glb");
  return <DrumScene {...props} scene={scene} />;
}
```

- [ ] **Step 2: Run the drum mapping tests and TypeScript build**

```bash
npm test -- src/lib/drumKit.test.ts > "F:/tmp/phase-b-task6-tests.log" 2>&1
npm run build > "F:/tmp/phase-b-task6-build.log" 2>&1
```

Expected: both exit code 0. If React types do not expose `MutableRefObject`, use `RefObject<Map<DrumPhysicalId, THREE.Mesh>>` only after confirming its `.current` mutability in the installed types.

---

### Task 7: Stage, app, and responsive integration

**Files:**
- Modify: `web/src/components/InstrumentStage.tsx`
- Modify: `web/src/App.tsx`
- Modify: `web/src/styles.css`

**Interfaces:**
- Consumes: `BassModel`, `BassFallback`, `DrumKitModel`, `DrumKitFallback`, `HI_HAT_TECHNIQUES`, `HiHatTechnique`, `canPlayBassMidi`, `bassUnsupportedMessage`.
- Produces: `InstrumentStage` props `onPick: (midi: number) => Promise<boolean>` and `onDrum: (piece: string, technique: string) => Promise<boolean>`.

- [ ] **Step 1: Update imports and props in `InstrumentStage.tsx`**

Add:

```tsx
import BassModel, { BassFallback } from "../three/BassModel";
import DrumKitModel, { DrumKitFallback } from "../three/DrumKitModel";
import { DRUM_ARTICULATIONS, HI_HAT_TECHNIQUES, type HiHatTechnique } from "../lib/drumKit";
```

Replace the `DRUM_PADS` constant with the imported `DRUM_ARTICULATIONS` mapping at render time. Keep `BASS_NOTES` unchanged.

Change callback types:

```ts
onPick: (midi: number) => Promise<boolean>;
onDrum: (piece: string, technique: string) => Promise<boolean>;
```

Add state inside `InstrumentStage`:

```tsx
const [hiHatTechnique, setHiHatTechnique] = useState<HiHatTechnique>("closed");
```

- [ ] **Step 2: Replace the bass HTML branch with Canvas plus audition strip**

Use this exact structure:

```tsx
) : instrument === "bass" ? (
  <div className="instrument-3d-shell">
    <div className="instrument-3d-canvas">
      <Canvas camera={{ position: [9, 10, 12], fov: 45 }}>
        <StudioEnv />
        <ambientLight intensity={0.5} />
        <directionalLight position={[5, 10, 5]} intensity={1.4} />
        <directionalLight position={[-6, 4, -6]} intensity={0.5} color={C.primarySoft} />
        <ModelBoundary fallback={<BassFallback activeNotes={activeNotes} onPick={onPick} />}>
          <Suspense fallback={<BassFallback activeNotes={activeNotes} onPick={onPick} />}>
            <BassModel activeNotes={activeNotes} onPick={onPick} />
          </Suspense>
        </ModelBoundary>
        <OrbitControls target={[7.5, 0, 0]} enablePan={false} enableZoom={false} minPolarAngle={0.3} maxPolarAngle={1.2} />
      </Canvas>
    </div>
    <div className="instrument-audition-strip bass-audition" aria-label="贝斯采样试听">
      {BASS_NOTES.map((midi) => (
        <button key={midi} className="btn" onClick={() => onPick(midi)} style={{ borderRadius: 12, background: activeNotes.includes(midi) ? C.primarySoft : C.surface }}>
          {midi === 28 ? "E1 未采样" : ["E1", "A1", "D2", "G2", "A2", "C3", "D3", "E3", "G3", "A3", "C4", "E4", "G4", "B4", "E5", "G5"][BASS_NOTES.indexOf(midi)]}
        </button>
      ))}
    </div>
  </div>
```

- [ ] **Step 3: Replace the drum HTML branch with Canvas, technique selector, and audition strip**

```tsx
) : (
  <div className="instrument-3d-shell">
    <div className="instrument-3d-canvas">
      <Canvas camera={{ position: [6, 5.5, 9], fov: 45 }}>
        <StudioEnv />
        <ambientLight intensity={0.55} />
        <directionalLight position={[4, 9, 5]} intensity={1.5} />
        <directionalLight position={[-5, 4, -4]} intensity={0.45} color={C.primarySoft} />
        <ModelBoundary fallback={<DrumKitFallback hiHatTechnique={hiHatTechnique} onDrum={onDrum} />}>
          <Suspense fallback={<DrumKitFallback hiHatTechnique={hiHatTechnique} onDrum={onDrum} />}>
            <DrumKitModel hiHatTechnique={hiHatTechnique} onDrum={onDrum} />
          </Suspense>
        </ModelBoundary>
        <OrbitControls target={[0, 1.2, 0]} enablePan={false} enableZoom={false} minPolarAngle={0.3} maxPolarAngle={1.35} />
      </Canvas>
    </div>
    <div className="hi-hat-techniques" aria-label="踩镲演奏法">
      <span className="micro">踩镲</span>
      {HI_HAT_TECHNIQUES.map((technique) => (
        <button
          key={technique}
          className={`btn ${hiHatTechnique === technique ? "on-grad" : ""}`}
          aria-pressed={hiHatTechnique === technique}
          onClick={() => setHiHatTechnique(technique)}
        >
          {technique === "closed" ? "闭" : technique === "loose-closed" ? "松闭" : "开"}
        </button>
      ))}
    </div>
    <div className="instrument-audition-strip drum-audition" aria-label="架子鼓采样试听">
      {DRUM_ARTICULATIONS.map((articulation) => (
        <button
          key={articulation.id}
          className="btn"
          onClick={() => onDrum(articulation.piece, articulation.technique)}
          style={{ borderRadius: 12, minHeight: 38 }}
        >
          {articulation.label}
        </button>
      ))}
    </div>
  </div>
)}
```

- [ ] **Step 4: Update stage helper text**

Replace the old hint expression with:

```tsx
<span>点击模型发声 · 拖动旋转视角</span>
```

Replace the outdated bottom disclaimer with:

```tsx
{(instrument === "bass" || instrument === "drums") && <div style={{ marginTop: 4, fontSize: 11, color: C.ink3 }}>3D 模型可点击试听；贝斯 TAB、鼓谱和教学联动将在后续阶段提供。</div>}
```

- [ ] **Step 5: Update `App.tsx` handlers**

Add import:

```ts
import { bassUnsupportedMessage, canPlayBassMidi } from "./lib/bass";
```

Replace `handlePick` with:

```ts
async function handlePick(midi: number): Promise<boolean> {
  if (instrument === "bass" && !canPlayBassMidi(midi)) {
    setErrorMsg(bassUnsupportedMessage());
    return false;
  }
  setActiveNotes([midi]);
  setErrorMsg("");
  try {
    await playNote(midi, instrument);
    return true;
  } catch (e) {
    stopPlayback();
    setErrorMsg(e instanceof Error ? e.message : String(e));
    return false;
  }
}
```

Replace `handleDrum` with:

```ts
async function handleDrum(piece: string, technique: string): Promise<boolean> {
  setErrorMsg("");
  try {
    await preloadInstrument("drums");
    await playDrumSample(piece, technique, 100, 0.7);
    return true;
  } catch (e) {
    stopPlayback();
    setErrorMsg(e instanceof Error ? e.message : String(e));
    return false;
  }
}
```

- [ ] **Step 6: Add responsive styles to `web/src/styles.css`**

```css
.instrument-3d-shell {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.instrument-3d-canvas {
  flex: 1;
  min-height: 280px;
}

.instrument-audition-strip {
  display: grid;
  gap: 6px;
  padding-top: 8px;
}

.bass-audition {
  grid-template-columns: repeat(8, minmax(0, 1fr));
}

.drum-audition {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.hi-hat-techniques {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-top: 8px;
}

.hi-hat-techniques .btn {
  min-height: 30px;
  padding: 3px 12px;
}

@media (max-width: 600px) {
  .instrument-3d-canvas {
    min-height: 250px;
  }

  .bass-audition {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .drum-audition {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
```

- [ ] **Step 7: Run build and full tests**

```bash
npm run build > "F:/tmp/phase-b-task7-build.log" 2>&1
npm test > "F:/tmp/phase-b-task7-tests.log" 2>&1
```

Expected: both exit code 0.

---

### Task 8: Automated evidence, browser checks, and human gate

**Files:**
- No source changes unless a defect is found.
- Evidence: `F:/tmp/phase-b-*` and `docs/screenshots/phase-b-*`.

**Interfaces:**
- Consumes: completed Tasks 1–7.
- Produces: final automated ledger and a precise list of human checks still pending.

- [ ] **Step 1: Capture sample inventory hashes before browser work**

```bash
sha256sum web/public/samples/* > "F:/tmp/phase-b-samples-before.sha256"
```

- [ ] **Step 2: Re-run model contracts, tests, and build**

```bash
"F:/tmp/blender/blender-4.2.0-windows-x64/blender.exe" --background --python "F:/自动编码器/tools/validate_phase_b_models.py" -- both > "F:/tmp/phase-b-final-model-contract.log" 2>&1
npm test > "F:/tmp/phase-b-final-vitest.log" 2>&1
npm run build > "F:/tmp/phase-b-final-build.log" 2>&1
git diff --check > "F:/tmp/phase-b-final-diff-check.log" 2>&1
```

Expected: all exit code 0. Existing line-ending warnings are allowed; new whitespace errors are not.

- [ ] **Step 3: Reopen the application in a fresh page**

Use Chrome DevTools MCP:

1. `mcp__chrome-devtools__list_pages`
2. `mcp__chrome-devtools__new_page` with `http://127.0.0.1:5173/`
3. `mcp__chrome-devtools__wait_for` for `创乐工坊`
4. `mcp__chrome-devtools__take_snapshot`

Expected: page title is `创乐工坊 · 声音转乐谱 3D 指法教练`; instrument buttons include `贝斯` and `架子鼓`.

- [ ] **Step 4: Verify bass browser behavior**

1. Select `贝斯` through the accessibility snapshot button.
2. Wait for the 3D stage and audition strip.
3. Inspect network requests for `/models/bass.glb`; expected HTTP 200.
4. Save `F:/tmp/phase-b-bass-page.txt` and `docs/screenshots/phase-b-bass.png`.
5. Resize to 390 px and save `docs/screenshots/phase-b-bass-390.png`.
6. Check `scrollWidth <= 390`, Canvas is visible, and audition controls do not overlap.
7. Use automated DOM/canvas interaction only for layout and error-state checks; do not claim trusted audio activation.

- [ ] **Step 5: Verify drum browser behavior**

1. Select `架子鼓`.
2. Inspect network requests for `/models/drum_kit.glb`; expected HTTP 200.
3. Verify three hi-hat buttons expose `aria-pressed`, with `闭` selected by default.
4. Save `F:/tmp/phase-b-drums-page.txt` and `docs/screenshots/phase-b-drums.png`.
5. Resize to 390 px and save `docs/screenshots/phase-b-drums-390.png`.
6. Check no horizontal overflow and no overlap between Canvas, technique selector, and audition strip.
7. Verify the 11 HTML audition buttons remain present.

- [ ] **Step 6: Verify GLB failure fallback**

1. Use Chrome DevTools request interception or a temporary local route block for `/models/bass.glb`.
2. Reload the bass stage; verify a playable fretboard renders.
3. Repeat for `/models/drum_kit.glb`; verify nine physical pads render.
4. Remove the temporary route block immediately.
5. Record the before/after network state to prove cleanup.

- [ ] **Step 7: Verify no sample changes**

```bash
sha256sum web/public/samples/* > "F:/tmp/phase-b-samples-after.sha256"
cmp "F:/tmp/phase-b-samples-before.sha256" "F:/tmp/phase-b-samples-after.sha256" > "F:/tmp/phase-b-samples-cmp.log" 2>&1
```

Expected: exit code 0 and empty comparison log.

- [ ] **Step 8: Human activation and interaction gate**

Ask the user to perform one real click on a valid bass fret and one real click on a drum pad in the same page session. Do not use `element.click()`, synthetic CDP input, or autoplay bypass to claim trusted activation.

After the real click, use a probe to verify:

- Bass MIDI 33–67 starts sampled Players.
- Bass MIDI 28–32 starts no Player and shows the explicit unsupported message.
- All 11 drum articulations start sampled Players.
- Hi-hat closed/loose-closed/open select distinct articulation keys.
- Rapid retriggers do not stop earlier voices.
- Stop clears voices and old tails do not reappear.

If the user has not performed the real click, record these checks as `not-run` and leave Phase B interaction acceptance blocked.

- [ ] **Step 9: Human listening and visual confirmation**

Ask the user to confirm:

- The bass and drum-kit models look acceptable.
- Each physical pad triggers the intended articulation.
- The default `自然` preset is sufficiently realistic.

Until explicit confirmation, record human listening as `not-run`. Do not mark Phase A accepted from Phase B evidence.

- [ ] **Step 10: Final integrity report**

Record:

- Created and modified paths.
- Exact test counts from `F:/tmp/phase-b-final-vitest.log`.
- Build exit code and any existing chunk warning.
- Model contract JSON and errors.
- Browser screenshots and layout measurements.
- Sample hash comparison result.
- Human checks completed versus `not-run`.
- Confirmation that no Git commit was created and task #20 was untouched.

Only mark Phase B complete when every spec acceptance criterion is satisfied. Otherwise leave task #107 in progress with the exact blocker.
