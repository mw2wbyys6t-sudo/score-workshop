# 四乐器音色保真 Phase A Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在真实采样、既有安全主输出和 Rust API 不变的前提下，为吉他、钢琴、贝斯与架子鼓加入可实时切换的“原声、自然、房间”三种音色，并完成可复现的自动化与真人试听验收。

**Architecture:** 纯 TypeScript 配置定义九条声部路由和固定起始参数；共享 AudioContext 上的常驻 Tone.js 音色图位于 Player 与既有安全主输出之间；采样银行负责路由和生命周期；React 工具栏只修改全局预设，不参与项目保存或转谱。房间混响最多只有一个实例，并在切换或停止时释放旧尾音。

**Tech Stack:** TypeScript 5.9、React 19.3、Tone.js 15.1、Three.js 0.187、Vite 8.3、Vitest 5.1、`react-dom/server`、现有 Python/FFmpeg 资产测试、Chrome DevTools/Computer Use 真实浏览器验收。

**Spec:** `docs/superpowers/specs/2026-11-25-instrument-tone-fidelity-phase-a-design.md`

## Global Constraints

- Phase A 只改音色处理、预设和前端播放链路；不包含贝斯/鼓组 3D、贝斯指法/TAB、鼓事件模型、鼓谱或跟弹评分。
- 不修改 Rust 后端、转谱 API、指法 API 或现有吉他/钢琴乐谱接口。
- 1,297 个 FLAC、SHA-256 清单、PCM 来源、音域、力度层和 round-robin 选择全部保持不变；不逐采样归一化，不重采样或重写音频。
- 不增加合成乐器 fallback；节拍器仍是唯一合成声源。音色图无法建立时必须失败并显示原因。
- 贝斯当前只支持 MIDI 33–79；MIDI 28–32 继续明确报错，不实现 E1，不移调补偿。
- 所有预设最终仍经过现有共享安全链：`Gain(0.9) → Limiter(-1 dB) → WaveShaper(-1 dB, 4×) → WaveShaper(-1 dB, none) → Destination`。
- 预设是全局播放设置，默认 `natural`；不写入项目文件或 localStorage，不影响节拍器。
- 切换预设不重新加载 FLAC、不重置 round-robin、不停止 Transport；现有 voice 与后续 voice 都连接同一常驻输入。
- 所有 EQ 使用 `Q = 0.707`，高通为 `-12`，压缩 knee 为 `12`；校准位于压缩之后。
- 三种预设共享一个 AudioContext；进入或离开房间以及停止时必须释放旧 Freeverb，禁止旧尾音复活。
- 先完整校验预设和九条路由参数，再提交增益目标；非法值不得产生部分更新。
- 不静默调整规格中的任何音色数值。真人试听不通过时先报告听感、修订规格并重新确认。
- 不引入 jsdom、happy-dom、Testing Library、Playwright 或新的运行时依赖；Node 单元测试与真实浏览器验收分开。
- 不创建 Git 提交，不推送，不删除或覆盖用户已有改动；同一工作树同一时间只能有一个实现代理。
- 所有诊断输出保存到 `F:/tmp/`，验收报告保存到 `docs/`；不得截断证据，不得把未测量的结果写成事实。
- 本阶段不宣称逐比特原声、完整 SFZ 引擎等价或未经真人确认的“绝对真实”。

---

## Execution Baseline

在任何生产代码修改前执行一次，保存完整工作树和采样资产状态。后续任务不得清理、重置或覆盖这些基线以外的用户文件。

- [ ] 从仓库根目录运行以下命令，完整保存退出前状态：

```bash
git status --short > F:/tmp/tone-phase-a-git-before.txt 2>&1
git diff > F:/tmp/tone-phase-a-diff-before.patch 2>&1
find web/public/samples -type f -print0 | sort -z | xargs -0 sha256sum > F:/tmp/tone-phase-a-samples-before.sha256
```

- [ ] 读取 `F:/tmp/tone-phase-a-git-before.txt`，确认已有 dirty/untracked 文件；本计划只允许修改下列生产/测试文件，并在最终阶段新增验收报告和截图。
- [ ] 把本计划登记为当前实施任务；按 Task 1→6 顺序执行，每个任务完成后先审查实际 diff，再进入下一任务。

## File Map

| 文件 | 职责 | 任务 |
|---|---|---|
| `web/src/lib/tonePresets.ts` | 预设、九条路由、11 组鼓件映射、固定参数与纯增益目标 | 1 |
| `web/src/lib/tonePresets.test.ts` | 映射、参数、非法输入与三态路由目标测试 | 1 |
| `web/src/lib/audioContext.ts` | 采样解码、Player、主输出和音色图共享的缓存 AudioContext | 2 |
| `web/src/lib/audioContext.test.ts` | 同一模块只获取一次 Tone Context | 2 |
| `web/src/lib/sampleToneGraph.ts` | 九条常驻输入、原声/处理/干燥/房间支路与生命周期 | 2 |
| `web/src/lib/sampleToneGraph.test.ts` | 可观察 Tone mock 下的路由、平滑、原子校验和混响回收测试 | 2 |
| `web/src/lib/sampleBank.ts` | Player 路由、预设 API、Stop 房间重置；保持既有加载与选择逻辑 | 3 |
| `web/src/lib/sampleBank.test.ts` | 乐器/鼓件连接、无重载、失败路径和既有安全链回归 | 3 |
| `web/src/lib/player.ts` | 全局预设控制转发给采样银行，与音量分离 | 4 |
| `web/src/lib/player.test.ts` | 预设转发、失败传播和音量独立性 | 4 |
| `web/src/components/Toolbar.tsx` | 无障碍“音色”选择器 | 4 |
| `web/src/components/Toolbar.test.tsx` | Node SSR 标记、默认值和三个选项测试 | 4 |
| `web/src/App.tsx` | 默认 `natural` 状态、切换错误处理和 Toolbar 接线 | 4 |
| `docs/tone-phase-a-verification.md` | 实测命令、浏览器证据、峰值、听感和限制 | 6 |
| `docs/screenshots/tone-phase-a-{toolbar,narrow,guitar,piano,bass,drums}.png` | 实际桌面/窄屏与四乐器证据 | 6 |

---

### Task 1: 预设配置、九条路由与纯参数模型

**Files:**
- Create: `web/src/lib/tonePresets.ts`
- Test: `web/src/lib/tonePresets.test.ts`

**Interfaces produced for Tasks 2–5:**

```ts
export const TONE_PRESETS = ["raw", "natural", "room"] as const;
export type TonePreset = (typeof TONE_PRESETS)[number];

export const TONE_ROUTES = [
  "guitar", "piano", "bass", "kick", "snare", "tom", "hi-hat", "ride", "crash",
] as const;
export type ToneRoute = (typeof TONE_ROUTES)[number];

export const TONE_PRESET_LABELS: Record<TonePreset, string> = {
  raw: "原声",
  natural: "自然",
  room: "房间",
};

export interface RouteToneSettings {
  trimDb: number;
  highpassHz: number;
  lowDb: number;
  midDb: number;
  highDb: number;
  lowFrequencyHz: number;
  highFrequencyHz: number;
  compressorThresholdDb: number;
  compressorRatio: number;
  attackSeconds: number;
  releaseSeconds: number;
  roomSendDb: number;
}

export interface PresetRouteSettings {
  rawGain: number;
  trimDb: number;
  dryGain: number;
  roomSendDb: number | null;
}

export function assertTonePreset(value: unknown): asserts value is TonePreset;
export function assertToneRoute(value: unknown): asserts value is ToneRoute;
export function getDrumToneRoute(piece: string, technique: string): ToneRoute;
export function getRouteToneSettings(route: ToneRoute): RouteToneSettings;
export function getPresetRouteSettings(preset: TonePreset, route: ToneRoute): PresetRouteSettings;
```

**Why `null` exists:** `roomSendDb: null` 表示该预设不发送房间；图实现必须把它转成线性增益 `0`。`trimDb` 始终是数值，原声为 `0 dB`。

- [ ] **Step 1: 写纯函数失败测试**

创建 `web/src/lib/tonePresets.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import {
  TONE_PRESETS,
  TONE_PRESET_LABELS,
  TONE_ROUTES,
  getDrumToneRoute,
  getPresetRouteSettings,
  getRouteToneSettings,
  type TonePreset,
  type ToneRoute,
} from "./tonePresets";

const DRUM_ARTICULATIONS = [
  ["kick", "center", "kick"],
  ["snare", "center-top", "snare"],
  ["tom", "22-center", "tom"],
  ["tom", "18-center", "tom"],
  ["tom", "15-center", "tom"],
  ["tom", "14-center", "tom"],
  ["hi-hat", "closed", "hi-hat"],
  ["hi-hat", "loose-closed", "hi-hat"],
  ["hi-hat", "open", "hi-hat"],
  ["ride", "bow", "ride"],
  ["crash", "bow", "crash"],
] as const;

const EXPECTED_SETTINGS: Record<ToneRoute, {
  trimDb: number; highpassHz: number; lowDb: number; midDb: number; highDb: number;
  lowFrequencyHz: number; highFrequencyHz: number; compressorThresholdDb: number;
  compressorRatio: number; attackSeconds: number; releaseSeconds: number; roomSendDb: number;
}> = {
  guitar: { trimDb: 2, highpassHz: 40, lowDb: 0, midDb: -1, highDb: 0.75, lowFrequencyHz: 250, highFrequencyHz: 2600, compressorThresholdDb: -24, compressorRatio: 1.5, attackSeconds: 0.01, releaseSeconds: 0.15, roomSendDb: -18 },
  piano: { trimDb: 0.5, highpassHz: 30, lowDb: 0.5, midDb: -0.5, highDb: 0.5, lowFrequencyHz: 180, highFrequencyHz: 3200, compressorThresholdDb: -26, compressorRatio: 1.4, attackSeconds: 0.008, releaseSeconds: 0.18, roomSendDb: -17 },
  bass: { trimDb: 2, highpassHz: 30, lowDb: 0.75, midDb: -1.25, highDb: 0.75, lowFrequencyHz: 180, highFrequencyHz: 1800, compressorThresholdDb: -24, compressorRatio: 1.6, attackSeconds: 0.008, releaseSeconds: 0.12, roomSendDb: -20 },
  kick: { trimDb: 1.5, highpassHz: 28, lowDb: 0.75, midDb: -1, highDb: 0.25, lowFrequencyHz: 150, highFrequencyHz: 2200, compressorThresholdDb: -18, compressorRatio: 1.6, attackSeconds: 0.004, releaseSeconds: 0.1, roomSendDb: -24 },
  snare: { trimDb: 1.5, highpassHz: 110, lowDb: -0.5, midDb: -0.75, highDb: 1, lowFrequencyHz: 250, highFrequencyHz: 4000, compressorThresholdDb: -20, compressorRatio: 1.5, attackSeconds: 0.003, releaseSeconds: 0.09, roomSendDb: -22 },
  tom: { trimDb: 1.5, highpassHz: 35, lowDb: 0.5, midDb: -1, highDb: 0.5, lowFrequencyHz: 160, highFrequencyHz: 2500, compressorThresholdDb: -21, compressorRatio: 1.5, attackSeconds: 0.004, releaseSeconds: 0.1, roomSendDb: -22 },
  "hi-hat": { trimDb: 3, highpassHz: 240, lowDb: -1.5, midDb: 0, highDb: 0.75, lowFrequencyHz: 1200, highFrequencyHz: 6500, compressorThresholdDb: -28, compressorRatio: 1.3, attackSeconds: 0.001, releaseSeconds: 0.06, roomSendDb: -27 },
  ride: { trimDb: 3, highpassHz: 180, lowDb: -1.5, midDb: -0.5, highDb: 0.75, lowFrequencyHz: 1400, highFrequencyHz: 6000, compressorThresholdDb: -28, compressorRatio: 1.3, attackSeconds: 0.001, releaseSeconds: 0.08, roomSendDb: -24 },
  crash: { trimDb: 3, highpassHz: 180, lowDb: -1.5, midDb: -0.5, highDb: 0.75, lowFrequencyHz: 1400, highFrequencyHz: 6000, compressorThresholdDb: -28, compressorRatio: 1.3, attackSeconds: 0.001, releaseSeconds: 0.08, roomSendDb: -24 },
};

describe("tone presets", () => {
  it("exposes stable option values and visible labels", () => {
    expect(TONE_PRESETS).toEqual(["raw", "natural", "room"]);
    expect(TONE_PRESET_LABELS).toEqual({ raw: "原声", natural: "自然", room: "房间" });
    expect(TONE_ROUTES).toEqual(["guitar", "piano", "bass", "kick", "snare", "tom", "hi-hat", "ride", "crash"]);
  });

  it.each(DRUM_ARTICULATIONS)("maps %s/%s to %s", (piece, technique, route) => {
    expect(getDrumToneRoute(piece, technique)).toBe(route);
  });

  it.each(["guitar", "piano", "bass"] as const)("keeps %s on its own melodic route", (route) => {
    expect(getPresetRouteSettings("natural", route).dryGain).toBe(1);
  });

  it("rejects unknown articulations, routes and presets", () => {
    expect(() => getDrumToneRoute("timpani", "center")).toThrow("未知鼓件");
    expect(() => getDrumToneRoute("kick", "rim")).toThrow("未知鼓件");
    expect(() => getRouteToneSettings("strings" as unknown as ToneRoute)).toThrow("未知音色路由");
    expect(() => getPresetRouteSettings("wide" as unknown as TonePreset, "guitar")).toThrow("未知音色预设");
  });

  it.each(TONE_ROUTES)("keeps the approved parameters for %s", (route) => {
    expect(getRouteToneSettings(route)).toEqual(EXPECTED_SETTINGS[route]);
  });

  it.each(TONE_ROUTES)("derives raw, natural and room targets for %s", (route) => {
    const settings = getRouteToneSettings(route);
    expect(getPresetRouteSettings("raw", route)).toEqual({ rawGain: 1, trimDb: 0, dryGain: 0, roomSendDb: null });
    expect(getPresetRouteSettings("natural", route)).toEqual({ rawGain: 0, trimDb: settings.trimDb, dryGain: 1, roomSendDb: null });
    expect(getPresetRouteSettings("room", route)).toEqual({ rawGain: 0, trimDb: settings.trimDb, dryGain: 1, roomSendDb: settings.roomSendDb });
  });

  it("returns a copy so callers cannot mutate approved settings", () => {
    const settings = getRouteToneSettings("bass");
    settings.trimDb = 99;
    expect(getRouteToneSettings("bass").trimDb).toBe(2);
  });
});
```

- [ ] **Step 2: 运行测试并确认失败原因正确**

```bash
npm --prefix web test -- src/lib/tonePresets.test.ts > F:/tmp/tone-phase-a-task1-red.log 2>&1
```

Expected: 退出码非零，日志显示无法解析 `./tonePresets`，不是测试夹具语法错误。

- [ ] **Step 3: 实现纯配置模块**

创建 `web/src/lib/tonePresets.ts`：

```ts
export const TONE_PRESETS = ["raw", "natural", "room"] as const;
export type TonePreset = (typeof TONE_PRESETS)[number];

export const TONE_ROUTES = [
  "guitar", "piano", "bass", "kick", "snare", "tom", "hi-hat", "ride", "crash",
] as const;
export type ToneRoute = (typeof TONE_ROUTES)[number];

export const TONE_PRESET_LABELS: Record<TonePreset, string> = {
  raw: "原声",
  natural: "自然",
  room: "房间",
};

export interface RouteToneSettings {
  trimDb: number;
  highpassHz: number;
  lowDb: number;
  midDb: number;
  highDb: number;
  lowFrequencyHz: number;
  highFrequencyHz: number;
  compressorThresholdDb: number;
  compressorRatio: number;
  attackSeconds: number;
  releaseSeconds: number;
  roomSendDb: number;
}

export interface PresetRouteSettings {
  rawGain: number;
  trimDb: number;
  dryGain: number;
  roomSendDb: number | null;
}

const ROUTE_TONE_SETTINGS: Record<ToneRoute, RouteToneSettings> = {
  guitar: { trimDb: 2, highpassHz: 40, lowDb: 0, midDb: -1, highDb: 0.75, lowFrequencyHz: 250, highFrequencyHz: 2600, compressorThresholdDb: -24, compressorRatio: 1.5, attackSeconds: 0.01, releaseSeconds: 0.15, roomSendDb: -18 },
  piano: { trimDb: 0.5, highpassHz: 30, lowDb: 0.5, midDb: -0.5, highDb: 0.5, lowFrequencyHz: 180, highFrequencyHz: 3200, compressorThresholdDb: -26, compressorRatio: 1.4, attackSeconds: 0.008, releaseSeconds: 0.18, roomSendDb: -17 },
  bass: { trimDb: 2, highpassHz: 30, lowDb: 0.75, midDb: -1.25, highDb: 0.75, lowFrequencyHz: 180, highFrequencyHz: 1800, compressorThresholdDb: -24, compressorRatio: 1.6, attackSeconds: 0.008, releaseSeconds: 0.12, roomSendDb: -20 },
  kick: { trimDb: 1.5, highpassHz: 28, lowDb: 0.75, midDb: -1, highDb: 0.25, lowFrequencyHz: 150, highFrequencyHz: 2200, compressorThresholdDb: -18, compressorRatio: 1.6, attackSeconds: 0.004, releaseSeconds: 0.1, roomSendDb: -24 },
  snare: { trimDb: 1.5, highpassHz: 110, lowDb: -0.5, midDb: -0.75, highDb: 1, lowFrequencyHz: 250, highFrequencyHz: 4000, compressorThresholdDb: -20, compressorRatio: 1.5, attackSeconds: 0.003, releaseSeconds: 0.09, roomSendDb: -22 },
  tom: { trimDb: 1.5, highpassHz: 35, lowDb: 0.5, midDb: -1, highDb: 0.5, lowFrequencyHz: 160, highFrequencyHz: 2500, compressorThresholdDb: -21, compressorRatio: 1.5, attackSeconds: 0.004, releaseSeconds: 0.1, roomSendDb: -22 },
  "hi-hat": { trimDb: 3, highpassHz: 240, lowDb: -1.5, midDb: 0, highDb: 0.75, lowFrequencyHz: 1200, highFrequencyHz: 6500, compressorThresholdDb: -28, compressorRatio: 1.3, attackSeconds: 0.001, releaseSeconds: 0.06, roomSendDb: -27 },
  ride: { trimDb: 3, highpassHz: 180, lowDb: -1.5, midDb: -0.5, highDb: 0.75, lowFrequencyHz: 1400, highFrequencyHz: 6000, compressorThresholdDb: -28, compressorRatio: 1.3, attackSeconds: 0.001, releaseSeconds: 0.08, roomSendDb: -24 },
  crash: { trimDb: 3, highpassHz: 180, lowDb: -1.5, midDb: -0.5, highDb: 0.75, lowFrequencyHz: 1400, highFrequencyHz: 6000, compressorThresholdDb: -28, compressorRatio: 1.3, attackSeconds: 0.001, releaseSeconds: 0.08, roomSendDb: -24 },
};

const DRUM_ROUTES: Record<string, ToneRoute> = {
  "kick/center": "kick",
  "snare/center-top": "snare",
  "tom/22-center": "tom",
  "tom/18-center": "tom",
  "tom/15-center": "tom",
  "tom/14-center": "tom",
  "hi-hat/closed": "hi-hat",
  "hi-hat/loose-closed": "hi-hat",
  "hi-hat/open": "hi-hat",
  "ride/bow": "ride",
  "crash/bow": "crash",
};

export function assertTonePreset(value: unknown): asserts value is TonePreset {
  if (!TONE_PRESETS.includes(value as TonePreset)) throw new Error(`未知音色预设：${String(value)}`);
}

export function assertToneRoute(value: unknown): asserts value is ToneRoute {
  if (!TONE_ROUTES.includes(value as ToneRoute)) throw new Error(`未知音色路由：${String(value)}`);
}

export function getDrumToneRoute(piece: string, technique: string): ToneRoute {
  const route = DRUM_ROUTES[`${piece}/${technique}`];
  if (!route) throw new Error(`未知鼓件：${piece}/${technique}`);
  return route;
}

export function getRouteToneSettings(route: ToneRoute): RouteToneSettings {
  assertToneRoute(route);
  return { ...ROUTE_TONE_SETTINGS[route] };
}

export function getPresetRouteSettings(preset: TonePreset, route: ToneRoute): PresetRouteSettings {
  assertTonePreset(preset);
  const settings = getRouteToneSettings(route);
  if (preset === "raw") return { rawGain: 1, trimDb: 0, dryGain: 0, roomSendDb: null };
  if (preset === "natural") return { rawGain: 0, trimDb: settings.trimDb, dryGain: 1, roomSendDb: null };
  return { rawGain: 0, trimDb: settings.trimDb, dryGain: 1, roomSendDb: settings.roomSendDb };
}
```

- [ ] **Step 4: 运行测试并确认全绿**

```bash
npm --prefix web test -- src/lib/tonePresets.test.ts > F:/tmp/tone-phase-a-task1-green.log 2>&1
```

Expected: 所有参数、11 组鼓件、九条路由、非法值和三态增益目标测试通过。

- [ ] **Step 5: 审查实际 diff**

检查只新增两个预期文件；确认没有 Tone 导入、没有音频文件变更、没有跳过测试。记录本任务完整测试日志后进入 Task 2。

---

### Task 2: 共享 AudioContext 与可实时切换的 Tone.js 音色图

**Files:**
- Create: `web/src/lib/audioContext.ts`
- Test: `web/src/lib/audioContext.test.ts`
- Create: `web/src/lib/sampleToneGraph.ts`
- Test: `web/src/lib/sampleToneGraph.test.ts`

**Interfaces consumed from Task 1:** `TonePreset`、`ToneRoute`、`TONE_ROUTES`、`getPresetRouteSettings`、`getRouteToneSettings`。

**Interfaces produced for Tasks 3–4:**

```ts
export type SampleMaster = Tone.ToneAudioNode & { gain: { value: number } };

export interface SampleToneGraph {
  input(route: ToneRoute): Tone.ToneAudioNode;
  setPreset(preset: TonePreset): void;
  resetRoom(): void;
  dispose(): void;
}

export function getSampleAudioContext(): ReturnType<typeof Tone.getContext>;
export function createSampleToneGraph(master: SampleMaster): SampleToneGraph;
```

- [ ] **Step 1: 写共享 Context 测试**

创建 `web/src/lib/audioContext.test.ts`：

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
  const context = { currentTime: 0 };
  return { context, getContext: vi.fn(() => context) };
});

vi.mock("tone", () => ({ getContext: state.getContext }));

describe("sample audio context", () => {
  beforeEach(() => vi.resetModules());

  it("caches one Tone Context for every audio subsystem", async () => {
    const { getSampleAudioContext } = await import("./audioContext");
    expect(getSampleAudioContext()).toBe(state.context);
    expect(getSampleAudioContext()).toBe(state.context);
  });
});
```

- [ ] **Step 2: 写音色图失败测试与可观察 Tone mock**

创建 `web/src/lib/sampleToneGraph.test.ts`：

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TONE_ROUTES, getRouteToneSettings, type TonePreset, type ToneRoute } from "./tonePresets";

interface MockParam {
  value: number;
  rampTo: ReturnType<typeof vi.fn>;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
}

interface MockNode {
  connections: unknown[];
  connect(target: unknown): MockNode;
  disconnect: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
  toDestination: ReturnType<typeof vi.fn>;
}

interface MockGain extends MockNode {
  gain: MockParam;
  options: Record<string, unknown>;
}

interface MockProcessor extends MockNode {
  options: Record<string, unknown>;
}

interface MockEq extends MockProcessor {
  Q: { value: number };
}

const state = vi.hoisted(() => {
  const context = { currentTime: 12 };
  return {
    context,
    gains: [] as MockGain[],
    filters: [] as MockProcessor[],
    eqs: [] as MockEq[],
    compressors: [] as MockProcessor[],
    freeverbs: [] as MockProcessor[],
    failNextRoom: false,
    getContext: vi.fn(() => context),
  };
});

vi.mock("tone", () => {
  class Param {
    value: number;
    rampTo = vi.fn((value: number, _time: number) => { this.value = value; return this; });
    cancelScheduledValues = vi.fn(() => this);
    constructor(value = 1) { this.value = value; }
  }
  class Node {
    connections: unknown[] = [];
    connect(target: unknown) { this.connections.push(target); return this; }
    disconnect = vi.fn();
    dispose = vi.fn();
    toDestination = vi.fn(() => this);
  }
  class Gain extends Node {
    gain: Param;
    constructor(public options: Record<string, unknown> = {}) {
      super();
      this.gain = new Param(typeof options.gain === "number" ? options.gain : 1);
      state.gains.push(this);
    }
  }
  class Filter extends Node {
    constructor(public options: Record<string, unknown>) { super(); state.filters.push(this); }
  }
  class Eq extends Node {
    Q = { value: 1 };
    constructor(public options: Record<string, unknown>) { super(); state.eqs.push(this); }
  }
  class Compressor extends Node {
    constructor(public options: Record<string, unknown>) { super(); state.compressors.push(this); }
  }
  class Freeverb extends Node {
    constructor(public options: Record<string, unknown>) {
      super();
      if (state.failNextRoom) {
        state.failNextRoom = false;
        throw new Error("room create failed");
      }
      state.freeverbs.push(this);
    }
  }
  return {
    Gain,
    Filter,
    EQ3: Eq,
    Compressor,
    Freeverb,
    getContext: state.getContext,
    dbToGain: (value: number) => 10 ** (value / 20),
  };
});

import { createSampleToneGraph } from "./sampleToneGraph";

function master() {
  return {
    gain: { value: 0.9 },
    connect: vi.fn(),
    disconnect: vi.fn(),
    dispose: vi.fn(),
    toDestination: vi.fn(),
  } as unknown as Parameters<typeof createSampleToneGraph>[0];
}

let currentMaster: ReturnType<typeof master>;

function routeNodes(index: number) {
  const offset = index * 5;
  return {
    input: state.gains[offset],
    raw: state.gains[offset + 1],
    trim: state.gains[offset + 2],
    dry: state.gains[offset + 3],
    send: state.gains[offset + 4],
  };
}

function roomReturn() {
  return state.gains[state.gains.length - 1];
}

describe("sample tone graph", () => {
  beforeEach(() => {
    state.gains.length = 0;
    state.filters.length = 0;
    state.eqs.length = 0;
    state.compressors.length = 0;
    state.freeverbs.length = 0;
    state.failNextRoom = false;
    state.context.currentTime = 12;
    state.getContext.mockClear();
    currentMaster = master();
  });

  it("builds nine independent routed inputs with the approved processors", () => {
    const graph = createSampleToneGraph(currentMaster);
    expect(state.gains).toHaveLength(46);
    expect(state.freeverbs).toHaveLength(0);
    expect(new Set(TONE_ROUTES.map((_, index) => graph.input(TONE_ROUTES[index]))).size).toBe(9);
    TONE_ROUTES.forEach((route, index) => {
      const nodes = routeNodes(index);
      const settings = getRouteToneSettings(route);
      expect(nodes.input.connections).toEqual([nodes.raw, state.filters[index]]);
      expect(nodes.raw.connections).toContain(currentMaster);
      expect(nodes.dry.connections).toContain(currentMaster);
      expect(state.filters[index].options).toMatchObject({ frequency: settings.highpassHz, type: "highpass", rolloff: -12, Q: 0.707 });
      expect(state.eqs[index].options).toMatchObject({ low: settings.lowDb, mid: settings.midDb, high: settings.highDb, lowFrequency: settings.lowFrequencyHz, highFrequency: settings.highFrequencyHz });
      expect(state.eqs[index].Q.value).toBe(0.707);
      expect(state.compressors[index].options).toMatchObject({ threshold: settings.compressorThresholdDb, ratio: settings.compressorRatio, attack: settings.attackSeconds, release: settings.releaseSeconds, knee: 12 });
    });
  });

  it("defaults to natural without allocating a room", () => {
    createSampleToneGraph(currentMaster);
    TONE_ROUTES.forEach((route, index) => {
      const nodes = routeNodes(index);
      expect(nodes.raw.gain.value).toBe(0);
      expect(nodes.dry.gain.value).toBe(1);
      expect(nodes.send.gain.value).toBe(0);
      expect(nodes.trim.gain.value).toBeCloseTo(10 ** (getRouteToneSettings(route).trimDb / 20));
    });
    expect(roomReturn().gain.value).toBe(0);
    expect(state.freeverbs).toHaveLength(0);
  });

  it("raw enables only the raw branch", () => {
    const graph = createSampleToneGraph(currentMaster);
    graph.setPreset("raw");
    TONE_ROUTES.forEach((_, index) => {
      const nodes = routeNodes(index);
      expect(nodes.raw.gain.value).toBe(1);
      expect(nodes.trim.gain.value).toBe(1);
      expect(nodes.dry.gain.value).toBe(0);
      expect(nodes.send.gain.value).toBe(0);
    });
    expect(roomReturn().gain.value).toBe(0);
    expect(state.freeverbs).toHaveLength(0);
  });

  it("room adds one shared effect and per-family sends while keeping the same inputs", () => {
    const graph = createSampleToneGraph(currentMaster);
    const inputs = TONE_ROUTES.map((route) => graph.input(route));
    graph.setPreset("room");
    expect(inputs.map((route, index) => graph.input(TONE_ROUTES[index]))).toEqual(inputs);
    expect(state.gains).toHaveLength(46);
    expect(state.freeverbs).toHaveLength(1);
    expect(state.freeverbs[0].options).toMatchObject({ roomSize: 0.48, dampening: 5200, wet: 1 });
    expect(roomReturn().connections).toContain(currentMaster);
    expect(roomReturn().gain.value).toBe(1);
    TONE_ROUTES.forEach((route, index) => {
      const nodes = routeNodes(index);
      expect(nodes.raw.gain.value).toBe(0);
      expect(nodes.dry.gain.value).toBe(1);
      expect(nodes.send.gain.value).toBeCloseTo(10 ** (getRouteToneSettings(route).roomSendDb / 20));
    });
  });

  it("smooths every route target over 20 ms without rebuilding inputs", () => {
    const graph = createSampleToneGraph(currentMaster);
    const inputs = TONE_ROUTES.map((route) => graph.input(route));
    state.gains.forEach((gain) => gain.gain.rampTo.mockClear());
    graph.setPreset("raw");
    TONE_ROUTES.forEach((_, index) => {
      const nodes = routeNodes(index);
      expect(nodes.raw.gain.rampTo).toHaveBeenCalledWith(1, 12.02);
      expect(nodes.trim.gain.rampTo).toHaveBeenCalledWith(1, 12.02);
      expect(nodes.dry.gain.rampTo).toHaveBeenCalledWith(0, 12.02);
      expect(nodes.send.gain.rampTo).toHaveBeenCalledWith(0, 12.02);
    });
    expect(state.gains).toHaveLength(46);
    expect(inputs.map((_, index) => graph.input(TONE_ROUTES[index]))).toEqual(inputs);
  });

  it("validates every route before mutating any gain or room", () => {
    const graph = createSampleToneGraph(currentMaster);
    graph.setPreset("room");
    state.gains.forEach((gain) => gain.gain.rampTo.mockClear());
    const values = state.gains.map((gain) => gain.gain.value);
    const rooms = state.freeverbs.length;
    expect(() => graph.setPreset("wide" as unknown as TonePreset)).toThrow("未知音色预设");
    expect(state.gains.map((gain) => gain.gain.value)).toEqual(values);
    expect(state.freeverbs).toHaveLength(rooms);
    expect(state.gains.every((gain) => gain.gain.rampTo.mock.calls.length === 0)).toBe(true);
  });

  it("cuts and disposes the old room when leaving the room preset", () => {
    const graph = createSampleToneGraph(currentMaster);
    graph.setPreset("room");
    const oldRoom = state.freeverbs[0];
    graph.setPreset("natural");
    expect(roomReturn().gain.value).toBe(0);
    expect(roomReturn().gain.cancelScheduledValues).toHaveBeenCalledWith(12);
    expect(oldRoom.disconnect).toHaveBeenCalledOnce();
    expect(oldRoom.dispose).toHaveBeenCalledOnce();
    expect(state.freeverbs).toHaveLength(1);
  });

  it("resetRoom is a no-op without a room and replaces the room on stop", () => {
    const graph = createSampleToneGraph(currentMaster);
    graph.resetRoom();
    expect(state.freeverbs).toHaveLength(0);
    graph.setPreset("room");
    const oldRoom = state.freeverbs[0];
    graph.resetRoom();
    expect(oldRoom.dispose).toHaveBeenCalledOnce();
    expect(state.freeverbs).toHaveLength(2);
    expect(state.freeverbs[1]).not.toBe(oldRoom);
    expect(roomReturn().gain.value).toBe(1);
  });

  it("detaches the old room before replacement and fails closed if recreation throws", () => {
    const graph = createSampleToneGraph(currentMaster);
    graph.setPreset("room");
    const oldRoom = state.freeverbs[0];
    state.failNextRoom = true;
    expect(() => graph.resetRoom()).toThrow("room create failed");
    expect(roomReturn().gain.value).toBe(0);
    expect(oldRoom.disconnect).toHaveBeenCalledOnce();
    expect(oldRoom.dispose).toHaveBeenCalledOnce();
    expect(state.freeverbs).toHaveLength(1);
    graph.setPreset("natural");
    expect(state.freeverbs).toHaveLength(1);
    graph.resetRoom();
    expect(state.freeverbs).toHaveLength(1);
  });

  it("disposes every owned node without disposing the shared master", () => {
    const sharedMaster = master();
    const graph = createSampleToneGraph(sharedMaster);
    graph.setPreset("room");
    graph.dispose();
    state.gains.forEach((gain) => expect(gain.dispose).toHaveBeenCalledOnce());
    state.filters.forEach((filter) => expect(filter.dispose).toHaveBeenCalledOnce());
    state.eqs.forEach((eq) => expect(eq.dispose).toHaveBeenCalledOnce());
    state.compressors.forEach((compressor) => expect(compressor.dispose).toHaveBeenCalledOnce());
    expect(state.freeverbs[0].dispose).toHaveBeenCalledOnce();
    expect(currentMaster.dispose).not.toHaveBeenCalled();
  });
});

```

- [ ] **Step 3: 运行测试并确认失败**

```bash
npm --prefix web test -- src/lib/audioContext.test.ts src/lib/sampleToneGraph.test.ts > F:/tmp/tone-phase-a-task2-red.log 2>&1
```

Expected: 退出码非零，日志显示两个生产模块不存在，不是测试夹具自身失败。

- [ ] **Step 4: 实现共享 Context**

创建 `web/src/lib/audioContext.ts`：

```ts
import * as Tone from "tone";

let sharedContext: ReturnType<typeof Tone.getContext> | undefined;

export function getSampleAudioContext(): ReturnType<typeof Tone.getContext> {
  return sharedContext ??= Tone.getContext();
}
```

- [ ] **Step 5: 实现音色图**

创建 `web/src/lib/sampleToneGraph.ts`。Tone 15.1.22 的 `EQ3.Q` 是公开只读 `Signal`，不是构造选项；构造后设置 `eq.Q.value = 0.707`，不得把 `Q` 传进构造参数或访问私有滤波器：

```ts
import * as Tone from "tone";
import { getSampleAudioContext } from "./audioContext";
import {
  TONE_ROUTES,
  assertTonePreset,
  assertToneRoute,
  getPresetRouteSettings,
  getRouteToneSettings,
  type TonePreset,
  type ToneRoute,
} from "./tonePresets";

export type SampleMaster = Tone.ToneAudioNode & { gain: { value: number } };

export interface SampleToneGraph {
  input(route: ToneRoute): Tone.ToneAudioNode;
  setPreset(preset: TonePreset): void;
  resetRoom(): void;
  dispose(): void;
}

interface RouteNodes {
  input: Tone.Gain;
  raw: Tone.Gain;
  highpass: Tone.Filter;
  eq: Tone.EQ3;
  compressor: Tone.Compressor;
  trim: Tone.Gain;
  dry: Tone.Gain;
  send: Tone.Gain;
}

const SMOOTH_SECONDS = 0.02;
const EQ_Q = 0.707;
const COMPRESSOR_KNEE = 12;

export function createSampleToneGraph(master: SampleMaster): SampleToneGraph {
  const context = getSampleAudioContext();
  const routes = new Map<ToneRoute, RouteNodes>();
  let currentPreset: TonePreset = "natural";
  let room: Tone.Freeverb | undefined;

  const gain = (value: number) => new Tone.Gain({ context, gain: value });

  for (const route of TONE_ROUTES) {
    const settings = getRouteToneSettings(route);
    const eq = new Tone.EQ3({ context, low: settings.lowDb, mid: settings.midDb, high: settings.highDb, lowFrequency: settings.lowFrequencyHz, highFrequency: settings.highFrequencyHz });
    eq.Q.value = EQ_Q;
    const nodes: RouteNodes = {
      input: gain(1),
      raw: gain(0),
      highpass: new Tone.Filter({ context, frequency: settings.highpassHz, type: "highpass", rolloff: -12, Q: EQ_Q }),
      eq,
      compressor: new Tone.Compressor({ context, threshold: settings.compressorThresholdDb, ratio: settings.compressorRatio, attack: settings.attackSeconds, release: settings.releaseSeconds, knee: COMPRESSOR_KNEE }),
      trim: gain(Tone.dbToGain(settings.trimDb)),
      dry: gain(1),
      send: gain(0),
    };
    nodes.input.connect(nodes.raw);
    nodes.raw.connect(master);
    nodes.input.connect(nodes.highpass);
    nodes.highpass.connect(nodes.eq);
    nodes.eq.connect(nodes.compressor);
    nodes.compressor.connect(nodes.trim);
    nodes.trim.connect(nodes.dry);
    nodes.dry.connect(master);
    nodes.trim.connect(nodes.send);
    routes.set(route, nodes);
  }

  const roomReturn = gain(0);
  roomReturn.connect(master);

  const writeGain = (target: Tone.Gain["gain"], value: number, smooth: boolean) => {
    if (smooth) target.rampTo(value, context.currentTime + SMOOTH_SECONDS);
    else target.value = value;
  };

  const makeRoom = () => new Tone.Freeverb({ context, roomSize: 0.48, dampening: 5200, wet: 1 }).connect(roomReturn);

  const replaceRoom = (audible: boolean) => {
    const previous = room;
    room = undefined;
    roomReturn.gain.cancelScheduledValues(context.currentTime);
    roomReturn.gain.value = 0;
    if (previous) {
      previous.disconnect();
      previous.dispose();
    }
    const next = makeRoom();
    room = next;
    roomReturn.gain.cancelScheduledValues(context.currentTime);
    roomReturn.gain.value = audible ? 1 : 0;
  };

  const applyPreset = (preset: TonePreset, smooth: boolean) => {
    assertTonePreset(preset);
    const plans = TONE_ROUTES.map((route) => ({ route, target: getPresetRouteSettings(preset, route) }));

    if (preset === "room") {
      if (!room) replaceRoom(false);
    } else if (room) {
      roomReturn.gain.cancelScheduledValues(context.currentTime);
      roomReturn.gain.value = 0;
      const previous = room;
      room = undefined;
      previous.disconnect();
      previous.dispose();
    }

    for (const { route, target } of plans) {
      const nodes = routes.get(route)!;
      writeGain(nodes.raw.gain, target.rawGain, smooth);
      writeGain(nodes.trim.gain, Tone.dbToGain(target.trimDb), smooth);
      writeGain(nodes.dry.gain, target.dryGain, smooth);
      writeGain(nodes.send.gain, target.roomSendDb === null ? 0 : Tone.dbToGain(target.roomSendDb), smooth);
    }

    if (preset === "room") writeGain(roomReturn.gain, 1, smooth);
    currentPreset = preset;
  };

  applyPreset("natural", false);

  return {
    input(route) {
      assertToneRoute(route);
      return routes.get(route)!.input;
    },
    setPreset(preset) {
      applyPreset(preset, true);
    },
    resetRoom() {
      if (room) replaceRoom(currentPreset === "room");
    },
    dispose() {
      for (const nodes of routes.values()) {
        for (const node of [nodes.input, nodes.raw, nodes.highpass, nodes.eq, nodes.compressor, nodes.trim, nodes.dry, nodes.send]) {
          node.disconnect();
          node.dispose();
        }
      }
      roomReturn.disconnect();
      roomReturn.dispose();
      room?.disconnect();
      room?.dispose();
      room = undefined;
    },
  };
}
```

- [ ] **Step 6: 运行音色图测试并确认全绿**

```bash
npm --prefix web test -- src/lib/audioContext.test.ts src/lib/sampleToneGraph.test.ts > F:/tmp/tone-phase-a-task2-green.log 2>&1
```

Expected: 九条输入、默认自然、原声/房间支路、20 ms 平滑、非法值零变更、旧 Freeverb 回收与完整释放全部通过。

- [ ] **Step 7: 做一次类型检查**

```bash
npm --prefix web run build > F:/tmp/tone-phase-a-task2-build.log 2>&1
```

Expected: TypeScript 与 Vite 构建通过。若出现 Tone API 类型错误，以已安装 15.1.22 的 `.d.ts` 为准修正，不得使用 `any` 或未验证属性绕过。

- [ ] **Step 8: 审查生命周期边界**

确认 `room` 只在选择房间时创建；离开房间立即切断返回并释放旧实例；`resetRoom()` 在自然/原声下无操作；图不持有或释放共享 master。记录实际测试与构建日志后进入 Task 3。

---

### Task 3: 采样银行路由、全局预设与 Stop 房间重置

**Files:**
- Modify: `web/src/lib/sampleBank.ts`
- Test: `web/src/lib/sampleBank.test.ts`

**Interfaces consumed from Task 2:** `getSampleAudioContext`、`createSampleToneGraph`、`SampleMaster`、`SampleToneGraph`。
**Interfaces consumed from Task 1:** `TonePreset`、`ToneRoute`、`getDrumToneRoute`。

**Interfaces produced for Task 4:**

```ts
export interface SampleBankDependencies {
  loadManifest(instrument: Instrument): Promise<unknown>;
  loadBuffer(url: string, expectedSha256: string): Promise<Tone.ToneAudioBuffer>;
  createPlayer(buffer: Tone.ToneAudioBuffer): SampleVoice;
  createMaster(): SampleMaster;
  createToneGraph(master: SampleMaster): SampleToneGraph;
  now(): number;
  stopTransport(): void;
}

export interface SampleBank {
  getStatus(instrument: Instrument): SampleBankStatus;
  subscribe(listener: () => void): () => void;
  loadInstrument(instrument: Instrument): Promise<void>;
  validateSample(instrument: Instrument, midi: number, velocity: number): void;
  playSample(instrument: Instrument, midi: number, velocity: number, duration: number, time?: number): Promise<void>;
  playDrumSample(piece: string, technique: string, velocity: number, duration: number, time?: number): Promise<void>;
  setTonePreset(preset: TonePreset): void;
  setVolume(value: number): void;
  stopSamples(): void;
}

export function setSampleTonePreset(preset: TonePreset): void;
```

- [ ] **Step 1: 扩充采样银行失败测试**

在 `web/src/lib/sampleBank.test.ts` 顶部加入：

```ts
import { TONE_ROUTES, type TonePreset, type ToneRoute } from "./tonePresets";
import type { SampleMaster, SampleToneGraph } from "./sampleToneGraph";
```

把 `harness` 替换为以下保持原有返回字段、并增加可观察音色图的版本：

```ts
function harness(value = manifest()) {
  const voices: FakeVoice[] = [];
  const inputs = new Map<ToneRoute, Tone.ToneAudioNode>(
    TONE_ROUTES.map((route) => [route, { route } as unknown as Tone.ToneAudioNode]),
  );
  const tone = {
    input: vi.fn((route: ToneRoute) => inputs.get(route)!),
    setPreset: vi.fn(),
    resetRoom: vi.fn(),
    dispose: vi.fn(),
  } satisfies SampleToneGraph;
  const loadBuffer = vi.fn(async (url: string) => ({ url }) as unknown as Tone.ToneAudioBuffer);
  const loadManifest = vi.fn(async () => value);
  const createPlayer = vi.fn((buffer: Tone.ToneAudioBuffer) => {
    const voice = new FakeVoice();
    voice.buffer = buffer;
    voices.push(voice);
    return voice;
  });
  const stopTransport = vi.fn();
  const createMaster = vi.fn(() => ({ gain: { value: 1 }, disconnect: vi.fn(), dispose: vi.fn() }) as unknown as SampleMaster);
  const createToneGraph = vi.fn((_master: SampleMaster) => tone);
  const dependencies: SampleBankDependencies = {
    loadManifest, loadBuffer, createPlayer, createMaster, createToneGraph,
    now: () => 10, stopTransport,
  };
  const bank = createSampleBank(dependencies);
  return { bank, dependencies, voices, inputs, tone, createMaster, createToneGraph, loadBuffer, loadManifest, createPlayer, stopTransport };
}
```

两条既有 WaveShaper 安全链测试改为 `createSampleBank({ createToneGraph: () => ({
      input: vi.fn(() => ({}) as unknown as Tone.ToneAudioNode),
      setPreset: vi.fn(), resetRoom: vi.fn(), dispose: vi.fn(),
    }) })`，安全链断言本身保持不变。新增以下测试：

```ts
describe("sample tone routing", () => {
  it.each(["guitar", "piano", "bass"] as const)("connects %s voices to their own graph input", async (instrument) => {
    const h = harness(manifest(instrument));
    await h.bank.loadInstrument(instrument);
    await h.bank.playSample(instrument, 37, 100, 0.5);
    expect(h.tone.input).toHaveBeenCalledWith(instrument);
    expect(h.voices[0].connect).toHaveBeenCalledWith(h.inputs.get(instrument));
    expect(h.createToneGraph).toHaveBeenCalledWith(h.createMaster.mock.results[0].value);
  });

  const articulations = [
    ["kick", "center", "kick"], ["snare", "center-top", "snare"],
    ["tom", "22-center", "tom"], ["tom", "18-center", "tom"], ["tom", "15-center", "tom"], ["tom", "14-center", "tom"],
    ["hi-hat", "closed", "hi-hat"], ["hi-hat", "loose-closed", "hi-hat"], ["hi-hat", "open", "hi-hat"],
    ["ride", "bow", "ride"], ["crash", "bow", "crash"],
  ] as const;

  it.each(articulations)("connects %s/%s to %s", async (piece, technique, route) => {
    const value = manifest("drums");
    value.groups[0] = { key: "36:center", piece, technique, layers: value.groups[0].layers };
    const h = harness(value);
    await h.bank.loadInstrument("drums");
    await h.bank.playDrumSample(piece, technique, 100, 0.5);
    expect(h.voices[0].connect).toHaveBeenCalledWith(h.inputs.get(route));
  });

  it("rejects an unknown drum route before creating a Player", async () => {
    const value = manifest("drums");
    value.groups[0] = { key: "99:unknown", piece: "timpani", technique: "center", layers: value.groups[0].layers };
    const h = harness(value);
    await h.bank.loadInstrument("drums");
    await expect(h.bank.playDrumSample("timpani", "center", 100, 0.5)).rejects.toThrow("未知鼓件");
    expect(h.createPlayer).not.toHaveBeenCalled();
  });

  it("resolves the graph input before creating a Player", async () => {
    const h = harness();
    await h.bank.loadInstrument("bass");
    h.tone.input.mockImplementationOnce(() => { throw new Error("route unavailable"); });
    await expect(h.bank.playSample("bass", 37, 100, 0.5)).rejects.toThrow("route unavailable");
    expect(h.createPlayer).not.toHaveBeenCalled();
  });

  it("changes presets without reloading buffers or changing volume", async () => {
    const h = harness();
    await h.bank.loadInstrument("bass");
    const loads = h.loadBuffer.mock.calls.length;
    const master = h.createMaster.mock.results[0].value as SampleMaster;
    h.bank.setVolume(0.4);
    h.bank.setTonePreset("raw");
    h.bank.setTonePreset("room");
    expect(h.tone.setPreset.mock.calls).toEqual([["raw"], ["room"]]);
    expect(h.loadBuffer).toHaveBeenCalledTimes(loads);
    expect(master.gain.value).toBe(0.4);
  });

  it("resets the room after stopping all active voices", async () => {
    const h = harness();
    await h.bank.loadInstrument("bass");
    await h.bank.playSample("bass", 37, 100, 0.5);
    h.bank.stopSamples();
    expect(h.voices[0].stop).toHaveBeenCalledOnce();
    expect(h.voices[0].dispose).toHaveBeenCalledOnce();
    expect(h.tone.resetRoom).toHaveBeenCalledOnce();
    expect(h.voices[0].stop.mock.invocationCallOrder[0]).toBeLessThan(h.tone.resetRoom.mock.invocationCallOrder[0]);
  });

  it("finishes stale-load cleanup even when room reset fails and permits retry", async () => {
    const h = harness();
    let release!: (value: InstrumentManifest) => void;
    h.loadManifest.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const loading = h.bank.loadInstrument("bass");
    await Promise.resolve();
    h.tone.resetRoom.mockImplementationOnce(() => { throw new Error("room reset failed"); });
    expect(() => h.bank.stopSamples()).toThrow("room reset failed");
    expect(h.stopTransport).toHaveBeenCalledOnce();
    expect(h.bank.getStatus("bass").state).toBe("idle");
    const retry = h.bank.loadInstrument("bass");
    release(manifest());
    await Promise.all([loading, retry]);
    expect(h.loadManifest).toHaveBeenCalledTimes(2);
    expect(h.bank.getStatus("bass").state).toBe("ready");
  });

  it("fails bank creation if the tone graph cannot be created", () => {
    expect(() => createSampleBank({ createToneGraph: () => { throw new Error("AudioWorklet unavailable"); } })).toThrow("AudioWorklet unavailable");
  });
});
```

- [ ] **Step 2: 运行扩充后的测试，确认失败**

```bash
npm --prefix web test -- src/lib/sampleBank.test.ts > F:/tmp/tone-phase-a-task3-red.log 2>&1
```

Expected: 退出码非零，新增路由/预设测试失败；原有资产加载、选择、重试与安全链断言继续执行。

- [ ] **Step 3: 接线共享 Context 与音色图**

在 `web/src/lib/sampleBank.ts` 中把现有私有 Context 缓存替换为共享模块：

```ts
import * as Tone from "tone";
import { INSTRUMENTS, type Instrument } from "./instrument";
import { pickSample, validateManifest, validateVelocity, type InstrumentManifest } from "./sampleSelection";
import { getSampleAudioContext } from "./audioContext";
import { createSampleToneGraph, type SampleMaster, type SampleToneGraph } from "./sampleToneGraph";
import { getDrumToneRoute, type TonePreset, type ToneRoute } from "./tonePresets";
```

删除 `sharedContext` 和私有 `getAudioContext`，把 `loadVerifiedBuffer`、`createPlayer`、`createMaster`、`now` 中所有 `getAudioContext()` 改为 `getSampleAudioContext()`。`SampleBankDependencies.createMaster` 返回类型改为 `SampleMaster`，并新增：

```ts
  createToneGraph(master: SampleMaster): SampleToneGraph;
```

在 `defaultDependencies` 的 `createMaster` 后加入：

```ts
  createToneGraph: (master) => createSampleToneGraph(master),
```

`SampleBank` 接口在 `setVolume` 前加入：

```ts
  setTonePreset(preset: TonePreset): void;
```

- [ ] **Step 4: 修改内部 play 签名与连接目标**

把内部 `play` 改为：

```ts
const play = async (
  instrument: Instrument,
  route: ToneRoute,
  midi: number,
  velocity: number,
  duration: number,
  time: number | undefined,
  key?: string,
) => {
  await ensureReady(instrument);
  const manifest = manifests.get(instrument)!;
  const bankBuffers = buffers.get(instrument)!;
  const selection = pickSample(manifest.groups, midi, velocity, cursors.get(instrument)!, key);
  const buffer = bankBuffers.get(selection.variant);
  if (!buffer) throw new Error(`采样缓冲区缺失：${selection.variant}`);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("采样持续时间必须大于 0");
  const input = tone.input(route);
  const voice = dependencies.createPlayer(buffer);
  voice.playbackRate = selection.playbackRate;
  voice.connect(input);
  voices.add(voice);
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    voices.delete(voice);
    voice.dispose();
  };
  voice.onstop(cleanup);
  try {
    voice.start(time ?? dependencies.now(), 0, duration);
  } catch (error) {
    voices.delete(voice);
    cleanup();
    throw error;
  }
};
```

在 `master` 创建后、任何异步加载前建立图，图创建失败时释放 master 并原样抛出：

```ts
  const master = dependencies.createMaster();
  let tone: SampleToneGraph;
  try {
    tone = dependencies.createToneGraph(master);
  } catch (error) {
    master.dispose();
    throw error;
  }
```

- [ ] **Step 5: 修改旋律/鼓件入口、预设与 Stop**

把返回对象的旋律入口改为：

```ts
    playSample: async (instrument, midi, velocity, duration, time) => {
      if (instrument === "drums") throw new Error("架子鼓请使用具体鼓件试听，不能作为旋律声部播放");
      await play(instrument, instrument, midi, velocity, duration, time);
    },
```

鼓件入口改为：

```ts
    async playDrumSample(piece, technique, velocity, duration, time) {
      await ensureReady("drums");
      const group = manifests.get("drums")!.groups.find((candidate) => candidate.piece === piece && candidate.technique === technique);
      if (!group) throw new Error(`架子鼓没有该演奏法：${piece}/${technique}`);
      const route = getDrumToneRoute(piece, technique);
      await play("drums", route, group.layers[0].low, velocity, duration, time, group.key);
    },
    setTonePreset(preset) {
      tone.setPreset(preset);
    },
```

把 `stopSamples()` 完整改为以下实现。Transport、voice、pending 与 stale generation 先完成清理，再重置房间；房间重置异常仍向上传播，但不能回滚已经完成的停止和加载清理：

```ts
    stopSamples() {
      generation += 1;
      dependencies.stopTransport();
      stopVoices();
      pending.clear();
      for (const instrument of INSTRUMENTS) {
        if (status(instrument).state === "loading") update(instrument, idleStatus());
      }
      tone.resetRoom();
    },
```

模块级在 `setSampleVolume` 前加入：

```ts
export function setSampleTonePreset(preset: TonePreset): void {
  getBank().setTonePreset(preset);
}
```

- [ ] **Step 6: 运行采样银行测试**

```bash
npm --prefix web test -- src/lib/sampleBank.test.ts > F:/tmp/tone-phase-a-task3-green.log 2>&1
```

Expected: 新增路由测试与全部既有测试通过；两条安全链测试仍验证 4097 点映射、4×/none 顺序和 -1 dB 上限。

- [ ] **Step 7: 增加停止后 master 释放断言并做类型构建**

把图创建失败测试改为同时捕获 master：

```ts
it("fails bank creation if the tone graph cannot be created", () => {
  const master = { gain: { value: 0.9 }, disconnect: vi.fn(), dispose: vi.fn() } as unknown as SampleMaster;
  expect(() => createSampleBank({ createMaster: () => master, createToneGraph: () => { throw new Error("AudioWorklet unavailable"); } })).toThrow("AudioWorklet unavailable");
  expect(master.dispose).toHaveBeenCalledOnce();
});
```

运行：

```bash
npm --prefix web test -- src/lib/sampleBank.test.ts > F:/tmp/tone-phase-a-task3-final.log 2>&1
npm --prefix web run build > F:/tmp/tone-phase-a-task3-build.log 2>&1
```

Expected: 测试和构建均通过。

- [ ] **Step 8: 审查未变化的播放约束**

确认加载/校验/retry/stale generation/round-robin 代码没有额外重写；贝斯 28–32 仍在创建 Player 前失败；未知鼓件在创建 Player 前失败；音量只写 master；预设不写 master。

---

### Task 4: 播放器全局预设控制与工具栏无障碍选择器

**Files:**
- Modify: `web/src/lib/player.ts`
- Test: `web/src/lib/player.test.ts`
- Modify: `web/src/components/Toolbar.tsx`
- Create: `web/src/components/Toolbar.test.tsx`
- Modify: `web/src/App.tsx`

**Interfaces consumed:** `TonePreset`、`TONE_PRESETS`、`TONE_PRESET_LABELS`、`setSampleTonePreset`。

**Interfaces produced:**

```ts
export interface PlaybackDependencies {
  startAudio(): Promise<void>;
  loadInstrument(instrument: Instrument): Promise<void>;
  validateSample(instrument: Instrument, midi: number, velocity: number): void;
  playSample(instrument: Instrument, midi: number, velocity: number, duration: number, time?: number): Promise<void>;
  setSampleVolume(value: number): void;
  setSampleTonePreset(preset: TonePreset): void;
  stopSamples(): void;
  transport: Transport;
  createClick(): Click;
  gainToDb(value: number): number;
}

interface Props {
  status: Status;
  errorMsg: string;
  bpm: number | null;
  beatsPerBar: number | null;
  isPlaying: boolean;
  onUpload: (file: File) => void;
  onPlay: () => void;
  onStop: () => void;
  onDemo: () => void;
  onMeterChange?: (beatsPerBar: number) => void;
  rate: number;
  onRate: (rate: number) => void;
  volume: number;
  onVolume: (volume: number) => void;
  tonePreset: TonePreset;
  onTonePreset(preset: TonePreset): void;
  metronome: boolean;
  onMetronome: () => void;
  loop: boolean;
  onLoop: () => void;
  playbackDisabled?: boolean;
}

export function setTonePreset(preset: TonePreset): void;
```

- [ ] **Step 1: 写播放器预设转发失败测试**

在 `web/src/lib/player.test.ts` 加入 `import type { TonePreset } from "./tonePresets";`，在 `harness` 中新增：

```ts
  const setSampleTonePreset = vi.fn();
```

并把 dependencies 改为：

```ts
  const dependencies = {
    startAudio, loadInstrument, validateSample, playSample, setSampleVolume, setSampleTonePreset, stopSamples,
    transport, createClick: vi.fn(() => click), gainToDb: (value: number) => value,
  } satisfies PlaybackDependencies;
```

返回对象加入 `setSampleTonePreset`，并新增：

```ts
  it("forwards a global tone preset without touching transport or volume", () => {
    const h = harness();
    h.player.setTonePreset("room");
    expect(h.dependencies.setSampleTonePreset).toHaveBeenCalledWith("room");
    expect(h.dependencies.setSampleVolume).not.toHaveBeenCalled();
    expect(h.transport.start).not.toHaveBeenCalled();
    expect(h.transport.stop).not.toHaveBeenCalled();
  });

  it("keeps volume and tone preset controls independent", () => {
    const h = harness();
    h.player.setVolume(0.35);
    h.player.setTonePreset("raw");
    h.player.setVolume(0.8);
    expect(h.dependencies.setSampleVolume.mock.calls).toEqual([[0.35], [0.8]]);
    expect(h.dependencies.setSampleTonePreset.mock.calls).toEqual([["raw"]]);
  });

  it("propagates an invalid preset error without stopping current audio", () => {
    const h = harness();
    h.dependencies.setSampleTonePreset.mockImplementationOnce(() => { throw new Error("未知音色预设"); });
    expect(() => h.player.setTonePreset("wide" as unknown as TonePreset)).toThrow("未知音色预设");
    expect(h.dependencies.stopSamples).not.toHaveBeenCalled();
    expect(h.transport.stop).not.toHaveBeenCalled();
  });
```

- [ ] **Step 2: 写工具栏 SSR 失败测试**

创建 `web/src/components/Toolbar.test.tsx`：

```tsx
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Toolbar from "./Toolbar";
import type { TonePreset } from "../lib/tonePresets";

const props: ComponentProps<typeof Toolbar> = {
  status: "ready",
  errorMsg: "",
  bpm: 120,
  beatsPerBar: 4,
  isPlaying: false,
  onUpload: vi.fn(),
  onPlay: vi.fn(),
  onStop: vi.fn(),
  onDemo: vi.fn(),
  rate: 1,
  onRate: vi.fn(),
  volume: 0.9,
  onVolume: vi.fn(),
  tonePreset: "natural",
  onTonePreset: vi.fn(),
  metronome: false,
  onMetronome: vi.fn(),
  loop: false,
  onLoop: vi.fn(),
};

function render(preset: TonePreset) {
  return renderToStaticMarkup(<Toolbar {...props} tonePreset={preset} />);
}

describe("toolbar tone preset", () => {
  it.each([
    ["raw", "原声"], ["natural", "自然"], ["room", "房间"],
  ] as const)("renders stable accessible %s option", (value, label) => {
    const html = render(value);
    expect(html).toMatch(/<label[^>]*for="tone-preset"[^>]*>音色<select/);
    expect(html).toContain('id="tone-preset"');
    expect(html).toContain('name="tone-preset"');
    expect(html).toContain(`<option value="${value}" selected="">${label}</option>`);
    expect(html).toContain('<option value="raw">原声</option>');
    expect(html).toContain('<option value="natural">自然</option>');
    expect(html).toContain('<option value="room">房间</option>');
  });

  it("defaults the app-facing natural option and keeps volume separate", () => {
    const html = render("natural");
    expect(html).toContain('<option value="natural" selected="">自然</option>');
    expect(html).toContain('id="playback-volume"');
    expect(html).toContain('value="0.9"');
  });
});
```

- [ ] **Step 3: 运行新增测试并确认失败**

```bash
npm --prefix web test -- src/lib/player.test.ts src/components/Toolbar.test.tsx > F:/tmp/tone-phase-a-task4-red.log 2>&1
```

Expected: `setTonePreset` 不存在、Toolbar 缺 `tone-preset` 标记，导致新增断言失败。

- [ ] **Step 4: 修改 player.ts**

在现有 sampleBank 导入中加入 `setSampleTonePreset`，新增类型导入：

```ts
import type { TonePreset } from "./tonePresets";
```

`PlaybackDependencies` 在 `setSampleVolume` 后加入：

```ts
  setSampleTonePreset(preset: TonePreset): void;
```

默认 dependencies 在 `setSampleVolume` 后加入：

```ts
  setSampleTonePreset,
```

`createPlayback` 返回对象在 `setVolume` 后加入：

```ts
    setTonePreset(preset: TonePreset) {
      deps.setSampleTonePreset(preset);
    },
```

模块级在 `setVolume` 后加入：

```ts
export function setTonePreset(preset: TonePreset) {
  playback.setTonePreset(preset);
}
```

- [ ] **Step 5: 修改 Toolbar.tsx**

加入：

```ts
import { TONE_PRESETS, TONE_PRESET_LABELS, type TonePreset } from "../lib/tonePresets";
```

Props 在 `volume`/`onVolume` 后加入：

```ts
  tonePreset: TonePreset;
  onTonePreset: (preset: TonePreset) => void;
```

在音量 label 后、节拍器按钮前插入：

```tsx
      <label className="chip" htmlFor="tone-preset" title="音色">
        音色
        <select
          id="tone-preset"
          name="tone-preset"
          className="input"
          value={p.tonePreset}
          onChange={(event) => p.onTonePreset(event.target.value as TonePreset)}
          style={{ width: 76 }}
        >
          {TONE_PRESETS.map((preset) => (
            <option key={preset} value={preset}>{TONE_PRESET_LABELS[preset]}</option>
          ))}
        </select>
      </label>
```

- [ ] **Step 6: 修改 App.tsx**

在 player 导入中加入 `setTonePreset`，新增：

```ts
import type { TonePreset } from "./lib/tonePresets";
```

在 volume 状态旁加入：

```ts
  const [tonePreset, setTonePresetState] = useState<TonePreset>("natural");
  const handleTonePreset = (preset: TonePreset) => {
    try {
      setTonePreset(preset);
      setTonePresetState(preset);
    } catch (e) {
      setErrorMsg("音色: " + (e instanceof Error ? e.message : String(e)));
    }
  };
```

Toolbar 调用在 `volume`/`onVolume` 后加入：

```tsx
        tonePreset={tonePreset} onTonePreset={handleTonePreset}
```

不得把 `tonePreset` 加入 `handleSave`、`handleExport`、`refetch` 或任何 localStorage 键。

- [ ] **Step 7: 运行新增测试和完整前端测试**

```bash
npm --prefix web test -- src/lib/player.test.ts src/components/Toolbar.test.tsx > F:/tmp/tone-phase-a-task4-green.log 2>&1
npm --prefix web test > F:/tmp/tone-phase-a-task4-all-tests.log 2>&1
npm --prefix web run build > F:/tmp/tone-phase-a-task4-build.log 2>&1
```

Expected: 新增测试、完整 Vitest 和生产构建全部通过；无新增跳过或弱化断言。

- [ ] **Step 8: 审查持久化与控件边界**

搜索 `sw-project`、`localStorage`、`fetchScore`、`fetchFingering`，确认音色预设不出现在这些调用中；确认选择器位于音量旁、有可见标签和稳定 id/name；确认默认值只在 App 状态中为 `natural`。

---

### Task 5: 全量自动化、资产完整性与构建门

**Files:**
- 不修改生产代码；只读取日志并修复本计划引入的失败。
- 不重写采样清单或音频。

- [ ] **Step 1: 确认采样资产与基线逐文件一致**

```bash
sha256sum -c F:/tmp/tone-phase-a-samples-before.sha256 > F:/tmp/tone-phase-a-samples-after.log 2>&1
find web/public/samples -type f -print0 | sort -z | xargs -0 sha256sum > F:/tmp/tone-phase-a-samples-after.sha256
cmp F:/tmp/tone-phase-a-samples-before.sha256 F:/tmp/tone-phase-a-samples-after.sha256
git diff --name-only -- web/public/samples > F:/tmp/tone-phase-a-sample-diff.txt 2>&1
```

Expected: `sha256sum -c` 退出码为 0，全部文件为 `OK`；完整哈希清单 `cmp` 无差异，能同时发现新增、删除或改动文件；sample diff 为空。若有失败，先定位实际改动，不得更新基线掩盖问题。

- [ ] **Step 2: 运行既有资产测试**

```bash
PYTHONUTF8=1 python scripts/test-sample-assets.py > F:/tmp/tone-phase-a-assets.log 2>&1
```

Expected: 5 项既有资产测试全部通过；日志中的吉他/钢琴数量仍为 375/352，鼓件 MIDI 集合仍为 `{36, 38, 42, 44, 46, 41, 43, 45, 47, 51, 49}`。

- [ ] **Step 3: 运行完整 verify-only 资产链**

```bash
PYTHONUTF8=1 python scripts/build-sample-assets.py --cache F:/tmp/instrument-samples --verify-only > F:/tmp/tone-phase-a-assets-verify.log 2>&1
```

Expected: 命令完整结束且退出码为 0。该步骤不得被中断后当作通过证据；若超时，使用后台任务等待完整退出，不轮询日志尾部。

- [ ] **Step 4: 运行完整前端测试**

```bash
npm --prefix web test > F:/tmp/tone-phase-a-vitest.log 2>&1
```

Expected: 所有 Vitest 测试通过。读取完整日志，记录实际测试数、文件数和耗时；不得把预期数字写成实测数字。若发现新增 skip、仅 mock 断言或弱化断言，回到对应任务修复。

- [ ] **Step 5: 运行生产构建**

```bash
npm --prefix web run build > F:/tmp/tone-phase-a-build.log 2>&1
```

Expected: `tsc -b` 与 `vite build` 均退出 0。检查没有新增 Tone API 类型绕过、运行时依赖或构建警告性回退。

- [ ] **Step 6: 检查实际变更范围与补丁完整性**

```bash
git status --short > F:/tmp/tone-phase-a-git-after-code.txt 2>&1
git diff --check > F:/tmp/tone-phase-a-diff-check.log 2>&1
git diff --name-only > F:/tmp/tone-phase-a-changed-files.txt 2>&1
git diff -- Cargo.toml Cargo.lock crates web/public/samples > F:/tmp/tone-phase-a-forbidden-diff.patch 2>&1
```

Expected: `diff --check` 无输出；forbidden diff 为空；changed files 只包含 File Map 中本阶段代码/测试文件以及用户原有改动。若出现 Rust、API 或采样资产变化，立即停止并查明来源。

- [ ] **Step 7: 做规格覆盖核对并记录自动化结果**

逐项核对以下条目，在 `docs/tone-phase-a-verification.md` 的“自动化验收”章节记录实际命令、退出码和证据路径：

1. 三种预设与九条路由。
2. 11 组鼓件映射及未知鼓件失败。
3. 原声支路绕过新增 HP/EQ/压缩/混响，但仍进入既有安全 master。
4. 自然与房间共享干燥处理，房间只增加分族发送。
5. 20 ms 平滑与非法预设零变更。
6. 进入、离开房间和 Stop 均回收旧 Freeverb。
7. 预设切换不增加 `loadBuffer`，音量与预设互不覆盖。
8. 既有安全链、贝斯音域、力度层、round-robin、stale-load 和失败重试回归。
9. 1,297 个资产哈希、5 项资产测试、完整 Vitest 与生产构建。

任何未执行项写 `not-run` 及原因，不得省略。Task 5 不代替 Task 6 的真人音频与听感验收。

---

### Task 6: 真实浏览器音频、布局与真人试听验收

**Files:**
- Create: `docs/tone-phase-a-verification.md`
- Create: `docs/screenshots/tone-phase-a-toolbar.png`
- Create: `docs/screenshots/tone-phase-a-narrow.png`
- Create: `docs/screenshots/tone-phase-a-guitar.png`
- Create: `docs/screenshots/tone-phase-a-piano.png`
- Create: `docs/screenshots/tone-phase-a-bass.png`
- Create: `docs/screenshots/tone-phase-a-drums.png`

**浏览器策略：** 使用真实页面、真实鼠标/键盘输入和实际 AudioContext。Computer Use/Chrome DevTools 的合成点击只用于观察，不用它宣称解锁音频；每个浏览器会话的第一个乐器加载和首次发声必须由用户可信点击完成。分析器只作为旁路观察者，接在既有安全 master 之后，并在结束时移除。

- [ ] **Step 1: 启动开发服务器并打开真实页面**

```bash
npm --prefix web run dev -- --host 127.0.0.1 > F:/tmp/tone-phase-a-vite.log 2>&1
```

使用浏览器打开 `http://127.0.0.1:5173/`。读取页面快照确认标题“创乐工坊”、底部“音色”选择器默认“自然”，然后执行一次真实鼠标点击解锁 AudioContext。不得用 `page.evaluate(() => element.click())` 代替首次解锁。

- [ ] **Step 2: 安装只读音频观察探针**

首次可信点击后，用 Chrome DevTools `evaluate_script` 执行以下代码。它从当前 Vite 已加载的资源中取得同一个 Tone 模块实例，不另建 AudioContext，不更改增益，只统计 Player 启动/停止并在 Destination 输入端旁路读取安全链后的样本：

```js
globalThis.__tonePhaseA = await (async () => {
  const toneUrl = performance.getEntriesByType("resource")
    .map((entry) => entry.name)
    .find((name) => /\/node_modules\/\.vite\/deps\/tone\.js\?v=/.test(name));
  if (!toneUrl) throw new Error("loaded Tone module URL not found");
  const Tone = await import(toneUrl);
  const context = Tone.getContext();
  if (context.state !== "running") throw new Error(`AudioContext is ${context.state}`);
  const analyser = context.rawContext.createAnalyser();
  analyser.fftSize = 2048;
  Tone.Destination.input.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const bufferIds = new WeakMap();
  let nextBufferId = 1;
  const stats = { playerStarts: 0, playerStops: 0, startedAt: [], lastBufferId: null };
  const originalStart = Tone.Player.prototype.start;
  const originalStop = Tone.Player.prototype.stop;
  Tone.Player.prototype.start = function (...args) {
    stats.playerStarts += 1;
    stats.startedAt.push(performance.now());
    const audioBuffer = this.buffer.get();
    let bufferId = bufferIds.get(audioBuffer);
    if (bufferId === undefined) {
      bufferId = nextBufferId;
      nextBufferId += 1;
      bufferIds.set(audioBuffer, bufferId);
    }
    stats.lastBufferId = bufferId;
    return originalStart.apply(this, args);
  };
  Tone.Player.prototype.stop = function (...args) {
    stats.playerStops += 1;
    return originalStop.apply(this, args);
  };
  const read = () => {
    analyser.getFloatTimeDomainData(samples);
    let peak = 0;
    let sumSquares = 0;
    for (let index = 0; index < samples.length; index += 1) {
      const value = samples[index];
      peak = Math.max(peak, Math.abs(value));
      sumSquares += value * value;
    }
    return { peak, rms: Math.sqrt(sumSquares / samples.length) };
  };
  const collect = async (durationMs = 1200) => {
    const started = performance.now();
    let peak = 0;
    let sumSquares = 0;
    let sampleCount = 0;
    let frames = 0;
    let hash = 2166136261;
    while (performance.now() - started < durationMs) {
      analyser.getFloatTimeDomainData(samples);
      for (let index = 0; index < samples.length; index += 1) {
        const value = samples[index];
        peak = Math.max(peak, Math.abs(value));
        sumSquares += value * value;
        sampleCount += 1;
        hash ^= Math.round((value + 1) * 32767) & 0xffff;
        hash = Math.imul(hash, 16777619);
      }
      frames += 1;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return { peak, rms: Math.sqrt(sumSquares / Math.max(1, sampleCount)), frames, fingerprint: (hash >>> 0).toString(16) };
  };
  return {
    contextState: context.state,
    stats,
    read,
    collect,
    flacUrls: () => [...new Set(performance.getEntriesByType("resource").map((entry) => entry.name).filter((name) => /\.flac(?:\?|$)/.test(name)))],
    flacResourceCount: () => performance.getEntriesByType("resource").filter((entry) => /\.flac(?:\?|$)/.test(entry.name)).length,
    dispose() {
      Tone.Player.prototype.start = originalStart;
      Tone.Player.prototype.stop = originalStop;
      Tone.Destination.input.disconnect(analyser);
      analyser.disconnect();
    },
  };
})();
```

Expected: `contextState` 为 `running`，初始静音读数为 0 或接近 0。把探针返回对象、控制台错误和网络失败完整写入 `F:/tmp/tone-phase-a-browser-probe.json`/日志。

- [ ] **Step 3: 加载并试听四类乐器**

使用真实 UI 依次选择吉他、钢琴、贝斯、架子鼓并点击实际音符/鼓件。每类记录：

- 状态从 loading 到 ready，无错误横幅。
- 记录加载前后的 `.flac` resource 增量、去重 URL 集合和网络响应；新增 URL 数与该乐器清单引用的唯一文件数一致，全部响应为 200。不得拿跨乐器的累计 resource 数直接比较。
- 至少一个 `__tonePhaseA.stats.playerStarts` 增量和非零 `collect()` 输出。
- 当前预设、触发声部、观察到的峰值/RMS/指纹与截图路径。

分别保存 `tone-phase-a-guitar.png`、`tone-phase-a-piano.png`、`tone-phase-a-bass.png`、`tone-phase-a-drums.png`。不得用静态模型或合成声源代替这些证据。

- [ ] **Step 4: 逐一验证 11 个鼓件与分族路由**

通过真实 UI 点击：底鼓 `kick/center`、军鼓 `snare/center-top`、四个通鼓、闭/松闭/开镲、叮叮镲 `ride/bow`、吊镲 `crash/bow`。每次记录网络 URL、Player 启动增量、`collect(400)` 的非零输出和 Unit Task 3 对应路由测试结果。浏览器端不需要暴露内部私有路由对象；以真实 URL + 非零输出与单元路由测试共同证明，不把仅听到声音当作路由证明。

- [ ] **Step 5: 对四类乐器做三预设对照**

每次切换预设必须通过真实 UI 键盘或鼠标操作 `#tone-preset`，使 React 状态与音频图保持同步；不得直接调用 `player.setTonePreset`。首次 AudioContext 解锁仍必须来自可信点击。为固定 MIDI/鼓件、力度、duration 和 round-robin 样本，解锁后可用同一已加载的真实 `sampleBank.ts` 模块触发声音，并在报告中披露这一测量方式。

先用 UI 选中 `raw`，在浏览器执行下面函数；再依次用 UI 选中 `natural`、`room` 并各执行一次。每个参数组测量前先用 UI 选中对应乐器，使界面乐器状态与实际触发声部一致。函数会在最多一个完整 RR 周期内重试，直到解码缓冲区 ID 与原声组相同，避免把不同 RR 样本误判为音色处理差异：

```js
globalThis.measureTonePreset = async ({ instrument, midi, piece, technique, velocity = 90, duration = 1.2 }) => {
  const bank = await import("/src/lib/sampleBank.ts");
  const manifest = await fetch(`/samples/${instrument}.json`).then((response) => response.json());
  const group = instrument === "drums"
    ? manifest.groups.find((candidate) => candidate.piece === piece && candidate.technique === technique)
    : manifest.groups.find((candidate) => candidate.layers.some((layer) => midi >= layer.low && midi <= layer.high && velocity >= layer.velocityLow && velocity <= layer.velocityHigh));
  if (!group) throw new Error("A/B native group not found");
  const maxAttempts = group.layers.flatMap((layer) => layer.variants).length;
  const key = JSON.stringify({ instrument, midi, piece, technique, velocity, duration });
  globalThis.__tonePhaseATargets ??= new Map();
  const preset = document.querySelector("#tone-preset").value;
  await bank.loadInstrument(instrument);
  await bank.stopSamples();
  await new Promise((resolve) => setTimeout(resolve, 80));
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (instrument === "drums") await bank.playDrumSample(piece, technique, velocity, duration);
    else await bank.playSample(instrument, midi, velocity, duration);
    const bufferId = globalThis.__tonePhaseA.stats.lastBufferId;
    if (!globalThis.__tonePhaseATargets.has(key)) globalThis.__tonePhaseATargets.set(key, bufferId);
    if (bufferId !== globalThis.__tonePhaseATargets.get(key)) {
      await bank.stopSamples();
      await new Promise((resolve) => setTimeout(resolve, 80));
      continue;
    }
    return { preset, bufferId, output: await globalThis.__tonePhaseA.collect(preset === "room" ? 1800 : 1400) };
  }
  throw new Error(`same RR buffer not found for ${preset}`);
};
```

每个预设使用同一组参数调用：吉他 `{ instrument: "guitar", midi: 60 }`、钢琴 `{ instrument: "piano", midi: 64 }`、贝斯 `{ instrument: "bass", midi: 45 }`、贝斯最低 `{ instrument: "bass", midi: 33 }`、贝斯最高 `{ instrument: "bass", midi: 79 }`、底鼓 `{ instrument: "drums", piece: "kick", technique: "center" }`。三种输出必须非零且指纹不同；若完全相同，判为失败并检查增益、旁路和路由，不把“代码已接线”当作通过。记录每次实际 bufferId、RMS、peak 和指纹。

- [ ] **Step 6: 验证播放中切换预设不重载、不停 Transport**

1. 点击“茉莉花”加载示例，选择吉他并真实点击播放。
2. 记录播放前 FLAC resource 增量、去重 URL 集合、`Transport.seconds`、Player starts/stops。
3. 在播放中用键盘真实操作音色选择器：自然→房间→原声→自然，每次间隔至少 1 秒。
4. 再次记录相同指标，并收集非零输出。

Expected: FLAC resource 增量与去重 URL 集合均不变；Transport 秒数持续增长；没有停止/重载错误；选择器保持可用；`stops` 不因切换预设而异常增加。把四次切换的实测值写入报告。

- [ ] **Step 7: 三预设各做 14 voice 实际重叠峰值测试**

先用真实 UI 选中贝斯和一个预设，再执行以下代码；对 `raw`、`natural`、`room` 各执行一次。14 次调用在同一微任务批次发起，每次 duration 为 1.2 秒，以启动时间跨度和零停止调用证明它们确实重叠，而不是连续点击后被短声音自然结束：

```js
const bank = await import("/src/lib/sampleBank.ts");
const probe = globalThis.__tonePhaseA;
const preset = document.querySelector("#tone-preset").value;
await bank.loadInstrument("bass");
await bank.stopSamples();
await new Promise((resolve) => setTimeout(resolve, 80));
const before = { ...probe.stats, startedAt: [...probe.stats.startedAt] };
await Promise.all(Array.from({ length: 14 }, () => bank.playSample("bass", 33, 100, 1.2)));
const startRecords = probe.stats.startedAt.slice(before.startedAt.length);
const starts = probe.stats.playerStarts - before.playerStarts;
const stopsBeforeCollection = probe.stats.playerStops - before.playerStops;
const startSpreadMs = startRecords[startRecords.length - 1] - startRecords[0];
const measured = await probe.collect(1600);
const ceiling = 10 ** (-1 / 20);
({ preset, starts, stopsBeforeCollection, startSpreadMs, ceiling, measured });
await bank.stopSamples();
```

Expected: 每次 `starts === 14`、`stopsBeforeCollection === 0`、`startSpreadMs < 1200` 且 `measured.peak <= 0.8912509381337456`，无控制台错误。若超出，保留完整样本并停止交付；不得提高上限或忽略越限样本。

- [ ] **Step 8: 验证房间 Stop 后无残留尾音**

1. 选择房间，真实触发吊镲并让其尾音进入混响。
2. 在仍有非零输出时点击停止。
3. 立即读取一次作为分析器上帧诊断，再收集停止后的 120 ms 新样本，随后在 100 ms 和至少 2 秒后读取：

```js
const immediate = globalThis.__tonePhaseA.read();
const postStop = await globalThis.__tonePhaseA.collect(120);
const after100 = await new Promise((resolve) => setTimeout(() => resolve(globalThis.__tonePhaseA.read()), 100));
const after2s = await new Promise((resolve) => setTimeout(() => resolve(globalThis.__tonePhaseA.read()), 2000));
({ immediate, postStop, after100, after2s });
```

Expected: 停止后的 120 ms 新样本以及后两次读取的 `peak` 与 `rms` 都为 0；立即读取若仍含分析器上一帧，只记录为诊断，不用它冒充持续输出。再次发声时房间仍有非零混响输出。若旧尾音复活，检查 `stopSamples → resetRoom → replaceRoom` 的实际调用顺序。

- [ ] **Step 9: 覆盖力度与贝斯边界**

真实点击解锁并加载后，通过同一实际采样模块分别触发 velocity 30、64、100，检查对应 FLAC 请求、非零输出和无削波；触发贝斯 MIDI 33 与 79，确认非零输出；触发 MIDI 28，确认报错且 Player starts 不增加。将结果写入报告，不把力度按钮不存在当作已测。

- [ ] **Step 10: 验证桌面与窄屏工具栏**

- 桌面截图包含完整播放、停止、上传、示例、速度、音量、音色、节拍器、循环、BPM、拍号和状态。
- 使用键盘 Tab 聚焦 `tone-preset`，方向键切换三项，确认可见焦点与选中值。
- 缩窄到约 390 px 宽，确认选择器换行且不遮挡播放/停止；截图保存为 `tone-phase-a-toolbar.png` 与 `tone-phase-a-narrow.png`。
- 若固定工具栏在窄屏遮挡内容，记录为缺陷并修复后重跑，不在报告中省略。

- [ ] **Step 11: 移除探针并完成报告**

```js
globalThis.__tonePhaseA.dispose();
delete globalThis.__tonePhaseA;
```

`docs/tone-phase-a-verification.md` 必须包含：

1. **发现**：全量资产测量结论、当前音色差异、实际缺陷及根因。
2. **改进**：三预设、九路由、11 鼓件、共享房间、Stop 回收和 UI 控件的实际实现。
3. **自动化验收**：每个命令、真实退出码、测试数/耗时、资产数量和截图/日志路径。
4. **浏览器验收**：四乐器、11 鼓件、三预设指纹与 RMS/peak、14 voice 峰值、播放中切换、Stop 后三次静音读数、力度与音域结果。
5. **桌面/窄屏布局**：可访问性、键盘操作和遮挡检查。
6. **真人试听表**：吉他、钢琴、贝斯及 11 个鼓件逐行列出原声/自然/房间的反馈；未试听写 `not-run`。
7. **限制**：浏览器输出不是逐比特原声；贝斯无 E1 原生采样；未实现完整 SFZ 引擎等价。
8. **结论**：只有在用户明确确认默认“自然”足够真实后，才写 Phase A 验收通过并允许进入 3D。

- [ ] **Step 12: 交付前最终核对**

```bash
git diff --check > F:/tmp/tone-phase-a-final-diff-check.log 2>&1
sha256sum -c F:/tmp/tone-phase-a-samples-before.sha256 > F:/tmp/tone-phase-a-final-samples.log 2>&1
find web/public/samples -type f -print0 | sort -z | xargs -0 sha256sum > F:/tmp/tone-phase-a-final-samples.sha256
cmp F:/tmp/tone-phase-a-samples-before.sha256 F:/tmp/tone-phase-a-final-samples.sha256
git status --short > F:/tmp/tone-phase-a-final-status.txt 2>&1
```

Expected: 补丁检查、全部资产哈希和完整清单比较通过；工作树只包含本计划文件、验收文档/截图和用户原有改动；没有 Git 提交或远端操作。若用户试听未完成或未通过，Phase A 状态保持“待听感确认/需修订”，不得进入 Phase B。

---

## Plan Self-Review

- **Spec coverage:** Task 1 覆盖 §6–§7.1；Task 2 覆盖 §5、§7.2、§8、§9.1 音色图；Task 3 覆盖 §7.3、§8、§9.1 采样银行；Task 4 覆盖 §4、§7.4、§9.1 UI/player；Task 5 覆盖 §9.2；Task 6 覆盖 §9.3 与 §10。
- **Safety chain:** 既有 `Gain(0.9) → Limiter(-1) → WaveShaper(-1, 4×) → WaveShaper(-1, none)` 不改；原声支路仍进入同一 master；浏览器分析器接在 Destination 输入端，即安全链之后。
- **Atomic preset update:** Task 2 在房间或增益变更前通过 `TONE_ROUTES.map(getPresetRouteSettings)` 完整计算九条目标；非法预设在首个副作用前抛错。
- **Room lifecycle:** 仅房间创建 Freeverb；离开立即静音并释放；Stop 先断开并释放旧实例，再尝试重建，创建失败时保持无旧尾音的失败关闭状态；原声/自然无实例时 no-op。
- **Types:** `TonePreset`、`ToneRoute`、`SampleMaster`、`SampleToneGraph`、`SampleBankDependencies`、`PlaybackDependencies` 和 Toolbar props 在任务间使用一致签名；实际 TypeScript 配置为 `web/tsconfig.json`，`jsx` 为 `react-jsx`。
- **Test honesty:** Node 测试使用真实纯函数与可观察音频图；Toolbar 使用已安装的 `react-dom/server`，不假装存在 DOM 环境；音频、真实交互、布局和听感必须在 Task 6 实测。
- **Plan fragment verification:** Task 1–2 的生产片段与测试已原样提取到临时目录，Vitest 3 个文件/46 项通过，真实 Tone 15.1.22 类型检查无诊断；该结果只验证计划片段，不是生产实现或浏览器验收。
- **No placeholders:** 所有生产接口、参数、测试命令、浏览器探针、通过判据和报告字段均已给出；没有 TODO/TBD 或“稍后实现”。
- **Scope:** 无 Rust、API、采样资产、3D、贝斯 TAB、鼓事件模型或后端改动；无新依赖、无提交、无推送。

## Execution Handoff

计划完成后提供两种执行方式：

1. **Subagent-Driven（推荐）**：每个任务派发新实现代理，任务间由控制者审查实际 diff 与日志；同一工作树不并行实现。
2. **Inline Execution**：在当前会话按 Task 1→6 执行，在每个任务完成后暂停检查点。

无论选择哪种方式，Task 6 的真人听感确认仍是 Phase A 交付的硬门；未确认前不进入 Phase B。
