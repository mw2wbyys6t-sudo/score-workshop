# 创乐工坊 UI 重设计 + Phase 2 统一舞台 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **用户约束优先：** 本计划不包含 Git commit/push/reset/clean/stash/branch deletion。进度用 TaskList 与 `F:/tmp/chuangyue-redesign-ledger.md` 跟踪。开工/收工各做 untracked 快照对比。

**Goal:** 整 UI 换肤为浅色动漫工作台（AppShell + 玻璃卡片 + 舞台灯光 + 原创 SVG accent），随后把四条件 Canvas 合并为单一 EnsembleStage（共享舞台 + 单一时钟 + 聚焦控制）。

**Architecture:** Token 驱动换肤 + 纯布局 AppShell 插槽，组件行为/props 不变；Phase 2 抽取共享舞台 primitives 与纯 ensembleLayout，单 Canvas 承载四 rig（group 偏移补偿），聚焦控制相机，复用 player 的 Tone.Transport 单例作为唯一时钟。

**Tech Stack:** React 19.3.1、TypeScript 5.9.2、Vite 8.3.8、Vitest 5.1.1、Three 0.187 / R3F 9.8.2 / drei 10.7.9、Tone 15.1.22、Rust/Axum（不变）。

**Spec:** `docs/superpowers/specs/2026-11-26-ui-redesign-phase2-design.md`

## Global Constraints

- 保留 Rust 后端与 `/api/transcribe`、`/api/score`、`/api/fingering`、`/api/musicxml` 请求/响应不变。
- 保留全部无关 dirty/untracked；仅允许可再生构建产物（web/dist）变化。
- 不做 Git commit/push/reset/clean/stash/branch deletion/destructive overwrite。
- 同一工作区同一时间一个实现代理；顺序 A→B。
- 浅色主题；谱面白底无装饰；必需小字 ink2；小字白字按钮纯色 primary；focus-visible 全覆盖；prefers-reduced-motion 关闭非必要动效；触控 ≥44px。
- 不用循环动画冒充真实演奏；不合并出“假统一舞台”（必须真单 Canvas + 真实事件驱动）。
- 只声明当场测量结果；诊断输出存 `F:/tmp/`。
- 测试命令前端：`npm --prefix "F:/自动编码器/web" test -- <file>`；Rust 回归见 Task B4。

---

### Task A1：设计 tokens 扩展 + CSS 守卫

**Files:**
- Modify: `web/src/theme.ts`
- Modify: `web/src/styles.css`
- Test: `web/src/lib/designCss.test.ts`（追加断言）

**Interfaces:**
- Produces: `C.glass`、`C.stageBackdrop`、`C.brandBand`（string）；CSS vars `--glass-bg`、`--stage-backdrop`、`--space-1..5`、`--type-1..6`。

- [ ] **Step 1: 追加失败测试**（designCss.test.ts 新增 it）

```ts
it("defines glass card and stage backdrop tokens", () => {
  expect(css).toContain("--glass-bg:");
  expect(css).toContain("--stage-backdrop:");
  expect(css).toContain(".glass-card");
});
it("defines spacing and type scale vars", () => {
  for (const v of ["--space-1:", "--space-3:", "--space-4:", "--type-2:", "--type-4:", "--type-6:"]) expect(css).toContain(v);
});
```

- [ ] **Step 2: 运行 RED**：`npm --prefix "F:/自动编码器/web" test -- src/lib/designCss.test.ts`，预期新断言 FAIL。
- [ ] **Step 3: 实现**：theme.ts `C` 追加：

```ts
glass: "rgba(255,255,255,.72)",
stageBackdrop:
  "radial-gradient(70% 60% at 18% 0%, rgba(99,102,241,.10) 0%, transparent 60%), radial-gradient(60% 50% at 85% 10%, rgba(139,92,246,.08) 0%, transparent 60%), #F8F9FF",
brandBand: "linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)",
```

styles.css `:root` 追加 `--glass-bg: rgba(255,255,255,.72); --stage-backdrop: radial-gradient(...同上...); --space-1:4px; --space-2:8px; --space-3:12px; --space-4:16px; --space-5:24px; --type-1:12px; --type-2:13px; --type-3:14px; --type-4:16px; --type-5:20px; --type-6:28px;` 并新增：

```css
.glass-card {
  background: var(--glass-bg);
  backdrop-filter: blur(14px);
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  box-shadow: var(--shadow-card);
}
```

- [ ] **Step 4: 运行 GREEN**：同命令，预期 PASS（含 Phase 1 既有守卫）。

### Task A2：AppShell 布局外壳 + App 接入

**Files:**
- Create: `web/src/components/AppShell.tsx`
- Create: `web/src/components/AppShell.test.tsx`
- Modify: `web/src/App.tsx`（仅布局包裹，handlers 不变）

**Interfaces:**
- Consumes: A1 tokens。
- Produces: `AppShell({ header, stage, score, panels, waveform, transport, overlay }: { 各为 ReactNode })`。

- [ ] **Step 1: 失败测试**

```tsx
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AppShell from "./AppShell";
const html = renderToStaticMarkup(
  <AppShell header={<div>H</div>} stage={<div>S</div>} score={<div>C</div>} panels={<div>P</div>} waveform={<div>W</div>} transport={<div>T</div>} overlay={null} />
);
describe("AppShell", () => {
  it("renders landmark regions and all slots", () => {
    expect(html).toContain("<header");
    expect(html).toContain("<main");
    for (const s of ["H", "S", "C", "P", "W", "T"]) expect(html).toContain(`>${s}</div>`);
  });
  it("uses responsive two-column grid class", () => {
    expect(html).toContain("shell-grid");
  });
});
```

- [ ] **Step 2: RED**：`npm --prefix "F:/自动编码器/web" test -- src/components/AppShell.test.tsx`，预期模块不存在 FAIL。
- [ ] **Step 3: 实现 AppShell.tsx**

```tsx
import type { ReactNode } from "react";
interface Props { header: ReactNode; stage: ReactNode; score: ReactNode; panels: ReactNode; waveform: ReactNode; transport: ReactNode; overlay?: ReactNode; }
export default function AppShell({ header, stage, score, panels, waveform, transport, overlay }: Props) {
  return (
    <div style={{ minHeight: "100%", display: "flex", flexDirection: "column", background: "var(--paper)", position: "relative", overflowY: "auto", paddingBottom: 96 }}>
      {header}
      <main className="shell-grid" style={{ flex: "0 0 auto", display: "grid", gap: "var(--space-4)", padding: "var(--space-4)", height: 560 }}>
        <section style={{ minWidth: 0, minHeight: 0 }}>{stage}</section>
        <section style={{ minWidth: 0, minHeight: 0 }}>{score}</section>
      </main>
      <div style={{ padding: "0 var(--space-4) var(--space-2)", display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>{panels}</div>
      <div style={{ padding: "0 var(--space-4) var(--space-4)" }}>{waveform}</div>
      {transport}
      {overlay}
    </div>
  );
}
```

styles.css 追加：`.shell-grid { grid-template-columns: 50% 50%; } @media (max-width: 980px) { .shell-grid { grid-template-columns: minmax(0,1fr) !important; height: auto !important; } .shell-grid > * { min-height: 380px; } }`
- [ ] **Step 4: GREEN**：同命令 PASS。
- [ ] **Step 5: App 接入**：把 App return 的最外 div 替换为 `<AppShell header={<Header …/>} stage={<InstrumentStage …/>} score={<ScoreWorkspace …/>} panels={<>…EditPanel/FingeringPanel/FollowPanel…</>} waveform={<Waveform …/>} transport={<Toolbar …/>} overlay={…drag/loading…} />`；**所有 props/state/handlers 原样保留**；删除旧最外 div 与 ws-grid 包裹。运行全量 `npm --prefix "F:/自动编码器/web" test` 保持绿。

### Task A3：组件换肤（玻璃卡 / 停靠播放条 / 试听不裁切）

**Files:**
- Modify: `web/src/styles.css`、`Header.tsx`、`Toolbar.tsx`、`InstrumentStage.tsx`、`ScoreWorkspace.tsx`、`EditPanel.tsx`、`FingeringPanel.tsx`、`FollowPanel.tsx`、`Waveform.tsx`（仅 className/样式，逻辑不变）
- Test: `web/src/lib/designCss.test.ts`（追加）+ 既有组件测试保持绿

**Interfaces:** Consumes A1/A2；Produces `.glass-card` 应用于卡片、`.transport-dock` 玻璃播放条。

- [ ] **Step 1: 追加失败测试**

```ts
it("docks transport as glass bar and wraps audition strips", () => {
  expect(css).toContain(".transport-dock");
  expect(ruleBody(".transport-dock")).toContain("backdrop-filter");
  expect(ruleBody(".instrument-audition-strip")).toContain("flex-wrap: wrap");
});
```

- [ ] **Step 2: RED** 运行 designCss。
- [ ] **Step 3: 实现**：styles.css 追加 `.transport-dock { background: var(--glass-bg); backdrop-filter: blur(14px); border-top: 1px solid var(--line); }`；把 `.instrument-audition-strip` 改 `display:flex; flex-wrap:wrap;`（保留 gap/padding），`.bass-audition .btn`/`.drum-audition .btn` 设 `flex: 1 1 120px;`（不再固定列裁切）。组件：卡片根 `className="card"`→`"glass-card"`；Toolbar 根加 `transport-dock`；Header 背景改玻璃；其余 panel 根加 glass-card。**不改任何 handler/props/aria**。
- [ ] **Step 4: GREEN** designCss + 全量前端测试保持绿。

### Task A4：原创 accent SVG motif + 应用

**Files:**
- Create: `web/src/components/AccentMotifs.tsx`（Sparkle / SoundRings / StageBeams）
- Create: `web/src/components/AccentMotifs.test.tsx`
- Modify: `App.tsx`（空/加载 overlay）、`InstrumentStage.tsx`（舞台背景层）

**Interfaces:** Produces 三个组件 `({ size?, title? })` 渲染 `<svg role="img">` + `<title>`，无外部资源。

- [ ] **Step 1: 失败测试**

```tsx
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Sparkle, SoundRings, StageBeams } from "./AccentMotifs";
describe("AccentMotifs", () => {
  it.each([[Sparkle], [SoundRings], [StageBeams]])("renders accessible inline svg without external refs", (M) => {
    const html = renderToStaticMarkup(<M title="装饰" />);
    expect(html).toContain("<svg");
    expect(html).toContain('role="img"');
    expect(html).toContain("<title>装饰</title>");
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/url\(/);
  });
});
```

- [ ] **Step 2: RED** 运行。
- [ ] **Step 3: 实现** 三个纯 SVG（inline path/circle，fill 用 C.primary/accent 低饱和 opacity），签名同 NoteSprite。应用到：舞台卡背景绝对定位 `<StageBeams/>`（pointer-events none、z-index 0、Canvas z-index 1）、空/加载 overlay 用 `<Sparkle/>`/`<SoundRings/>`。**谱面区不加**。
- [ ] **Step 4: GREEN** + 全量绿。

### Task B1：共享舞台 primitives + 纯 ensembleLayout

**Files:**
- Create: `web/src/three/stagePrimitives.tsx`（移入 StudioEnv、ModelBoundary）
- Create: `web/src/lib/ensembleLayout.ts`
- Create: `web/src/lib/ensembleLayout.test.ts`
- Modify: `InstrumentStage.tsx`（改 import 自 stagePrimitives，删除本地定义）

**Interfaces:**
- Produces: `STAGE_SLOTS: Record<Instrument,{position:[n,n,n]}>`、`LOCAL_CENTERS: Record<Instrument,[n,n,n]>`、`groupOffset(i):[n,n,n]`、`focusPose(i):{position:[n,n,n];target:[n,n,n]}`、`routePick(i):boolean`、`routeDrum(i):boolean`；`StudioEnv`、`ModelBoundary`。

- [ ] **Step 1: 失败测试**

```ts
import { describe, expect, it } from "vitest";
import { STAGE_SLOTS, LOCAL_CENTERS, groupOffset, focusPose, routePick, routeDrum } from "./ensembleLayout";
import { INSTRUMENTS } from "./instrument";
describe("ensembleLayout", () => {
  it("gives four distinct stage slots", () => {
    const keys = INSTRUMENTS.map((i) => STAGE_SLOTS[i].position.join(","));
    expect(new Set(keys).size).toBe(4);
  });
  it("groupOffset compensates local center so rig centers at slot", () => {
    for (const i of INSTRUMENTS) {
      const o = groupOffset(i); const s = STAGE_SLOTS[i].position; const c = LOCAL_CENTERS[i];
      expect(o).toEqual([s[0] - c[0], s[1] - c[1], s[2] - c[2]]);
    }
  });
  it("focusPose targets the slot center", () => {
    for (const i of INSTRUMENTS) expect(focusPose(i).target).toEqual(STAGE_SLOTS[i].position);
  });
  it("routes pick to pitched and drum to drums only", () => {
    expect(routePick("drums")).toBe(false);
    expect(routePick("guitar")).toBe(true);
    expect(routeDrum("drums")).toBe(true);
    expect(routeDrum("piano")).toBe(false);
  });
});
```

- [ ] **Step 2: RED** 运行。
- [ ] **Step 3: 实现 ensembleLayout.ts**

```ts
import type { Instrument } from "./instrument";
export const STAGE_SLOTS: Record<Instrument, { position: [number, number, number] }> = {
  guitar: { position: [-7, 0, 0] },
  piano: { position: [0, 0, -5] },
  bass: { position: [7, 0, 0] },
  drums: { position: [0, 0, 5] },
};
export const LOCAL_CENTERS: Record<Instrument, [number, number, number]> = {
  guitar: [6.5, 0, 0], piano: [0, 0, 0], bass: [7.5, 0, 0], drums: [0, 1.2, 0],
};
export function groupOffset(i: Instrument): [number, number, number] {
  const s = STAGE_SLOTS[i].position; const c = LOCAL_CENTERS[i];
  return [s[0] - c[0], s[1] - c[1], s[2] - c[2]];
}
export function focusPose(i: Instrument): { position: [number, number, number]; target: [number, number, number] } {
  const t = STAGE_SLOTS[i].position;
  return { position: [t[0] + 5, t[1] + 7, t[2] + 9], target: t };
}
export function routePick(i: Instrument): boolean { return i !== "drums"; }
export function routeDrum(i: Instrument): boolean { return i === "drums"; }
```

stagePrimitives.tsx：把 InstrumentStage 的 StudioEnv 与 ModelBoundary 原样移入并 export；InstrumentStage 改 import。
- [ ] **Step 4: GREEN** + 全量绿。

### Task B2：EnsembleStage 单 Canvas + 聚焦 + 单一时钟

**Files:**
- Create: `web/src/components/EnsembleStage.tsx`
- Modify: `web/src/components/InstrumentStage.tsx`（条件 Canvas 替换为 `<EnsembleStage focus={instrument} …/>`；保留 audition/hi-hat/bank 状态条）

**Interfaces:**
- Consumes: B1 ensembleLayout/stagePrimitives；现有 three 模型组件；`player.transportSeconds`。
- Produces: `EnsembleStage({ focus, activeNotes, onPick, onDrum, fingering, low, high })`（与 InstrumentStage 对外兼容）。

- [ ] **Step 1: 失败测试**（浏览器断言前置：先加纯路由守卫到 ensembleLayout.test 已覆盖；本任务组件以浏览器验证，先写一个 DOM 守卫测试断言 InstrumentStage 不再含四个条件 Canvas 的标记）——改为：在 `InstrumentStage` 渲染测试不可 SSR（R3F），故本任务 RED 用浏览器：运行当前页面记录 canvases（应为 1 因条件渲染），替换后仍 1 但含四 rig。为 TDD 形式，新增 `web/src/lib/ensembleRouting.test.ts` 断言“非聚焦乐器不接收 activeNotes”的纯函数 `notesFor(focus, i, activeNotes)`：

```ts
import { describe, expect, it } from "vitest";
import { notesFor } from "./ensembleLayout";
describe("notesFor", () => {
  it("only focused instrument receives active notes", () => {
    expect(notesFor("guitar", "guitar", [60])).toEqual([60]);
    expect(notesFor("guitar", "piano", [60])).toEqual([]);
  });
});
```

（在 ensembleLayout.ts 追加 `export function notesFor(focus: Instrument, i: Instrument, active: number[]): number[] { return focus === i ? active : []; }`）
- [ ] **Step 2: RED** 运行 ensembleRouting.test（notesFor 未定义 FAIL）。
- [ ] **Step 3: 实现** notesFor + EnsembleStage.tsx：

```tsx
import { Suspense } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useEffect, useRef } from "react";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { INSTRUMENTS, type Instrument } from "../lib/instrument";
import { groupOffset, focusPose, notesFor, routePick, routeDrum } from "../lib/ensembleLayout";
import { StudioEnv, ModelBoundary } from "../three/stagePrimitives";
import Fretboard from "../three/Fretboard";
import Keyboard from "../three/Keyboard";
import GuitarModel from "../three/GuitarModel";
import PianoModel from "../three/PianoModel";
import BassModel, { BassFallback } from "../three/BassModel";
import DrumKitModel, { DrumKitFallback } from "../three/DrumKitModel";
import type { ElementFingering } from "../types";
import { C } from "../theme";

interface Props { focus: Instrument; activeNotes: number[]; onPick: (m: number) => Promise<boolean>; onDrum: (p: string, t: string) => Promise<boolean>; fingering: ElementFingering[]; low?: number; high?: number; }
const noopPick = async () => false;
const noopDrum = async () => false;

function FocusControls({ focus }: { focus: Instrument }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    const pose = focusPose(focus);
    camera.position.set(...pose.position);
    if (controls.current) { controls.current.target.set(...pose.target); controls.current.update(); }
  }, [focus, camera]);
  return <OrbitControls ref={controls} enablePan={false} enableZoom={false} minPolarAngle={0.3} maxPolarAngle={1.35} />;
}

export default function EnsembleStage({ focus, activeNotes, onPick, onDrum, fingering, low, high }: Props) {
  const rig = (i: Instrument) => {
    const notes = notesFor(focus, i, activeNotes);
    const pick = routePick(i) && focus === i ? onPick : noopPick;
    const drum = routeDrum(i) && focus === i ? onDrum : noopDrum;
    switch (i) {
      case "guitar": return <ModelBoundary fallback={<Fretboard activeNotes={notes} onPick={pick} fingering={fingering} />}><Suspense fallback={<Fretboard activeNotes={notes} onPick={pick} fingering={fingering} />}><GuitarModel activeNotes={notes} onPick={pick} fingering={fingering} /></Suspense></ModelBoundary>;
      case "piano": return <ModelBoundary fallback={<Keyboard activeNotes={notes} onPick={pick} fingering={fingering} low={low} high={high} />}><Suspense fallback={<Keyboard activeNotes={notes} onPick={pick} fingering={fingering} low={low} high={high} />}><PianoModel activeNotes={notes} onPick={pick} fingering={fingering} /></Suspense></ModelBoundary>;
      case "bass": return <ModelBoundary fallback={<BassFallback activeNotes={notes} onPick={pick} />}><Suspense fallback={<BassFallback activeNotes={notes} onPick={pick} />}><BassModel activeNotes={notes} onPick={pick} /></Suspense></ModelBoundary>;
      default: return <ModelBoundary fallback={<DrumKitFallback hiHatTechnique="closed" onDrum={drum} />}><Suspense fallback={<DrumKitFallback hiHatTechnique="closed" onDrum={drum} />}><DrumKitModel hiHatTechnique="closed" onDrum={drum} /></Suspense></ModelBoundary>;
    }
  };
  return (
    <Canvas camera={{ position: focusPose(focus).position, fov: 45 }}>
      <StudioEnv />
      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 10, 5]} intensity={1.4} />
      <directionalLight position={[-6, 4, -6]} intensity={0.5} color={C.primarySoft} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}><circleGeometry args={[16, 48]} /><meshStandardMaterial color="#EEF0FF" /></mesh>
      {INSTRUMENTS.map((i) => (<group key={i} position={groupOffset(i)}>{rig(i)}</group>))}
      <FocusControls focus={focus} />
    </Canvas>
  );
}
```

单一时钟：rig 内现有动画已读 `player.transportSeconds()`（Tone.Transport 单例），不新建 Transport；EnsembleStage 不引入第二时钟。
InstrumentStage：把 `{instrument === "guitar" ? <Canvas…> : …}` 整块替换为 `<EnsembleStage focus={instrument} activeNotes={activeNotes} onPick={onPick} onDrum={onDrum} fingering={fingering} low={low} high={high} />`；hi-hat technique state 提升为 prop 传入 EnsembleStage（给 DrumKitModel 用真实 hiHatTechnique 而非硬编码 closed）——为此 EnsembleStage Props 增加 `hiHatTechnique: HiHatTechnique` 并在 drums rig 使用；InstrumentStage 传 `hiHatTechnique={hiHatTechnique}`。
- [ ] **Step 4: GREEN** ensembleRouting.test + 全量绿；浏览器实测 canvases=1 且四 rig 同屏（截图）。

### Task B3：聚焦控制语义 + App  wiring 回归

**Files:**
- Modify: `web/src/App.tsx`（changeInstrument 保持 playback/sample 路由；语义注释为聚焦）、`InstrumentStage.tsx`（pill 标签 aria 说明“聚焦”）
- Test: 既有 Header/Toolbar/组件测试保持绿

- [ ] **Step 1:** 确认 changeInstrument 仍 setInstrument + preload + refetch（不变）；仅把 InstrumentStage 切换器 aria-label 改为“聚焦乐器”。无行为变更，故以既有测试 + 浏览器为门。
- [ ] **Step 2:** 浏览器金路径：切换四乐器＝聚焦（相机移动、单 Canvas）；播放/暂停/停止；贝斯拒绝消息；鼓试听；保存恢复；导出。记录证据。
- [ ] **Step 3:** 全量前端测试绿。

### Task B4：全量回归 + 三档截图 + 报告 + 收工快照

**Files:**
- Create: `docs/UI_REDESIGN_PHASE2_REPORT.md`
- Output: `F:/tmp/chuangyue-redesign-*`

- [ ] **Step 1:** `npm --prefix "F:/自动编码器/web" test > F:/tmp/chuangyue-redesign-vitest.log 2>&1`；`npm --prefix "F:/自动编码器/web" run build > F:/tmp/chuangyue-redesign-build.log 2>&1`。
- [ ] **Step 2:** `cargo test --workspace --exclude m0cli > F:/tmp/chuangyue-redesign-rust-libraries.log 2>&1`；`M0_BEAT_MODELS="F:/tmp/btprobe/models" cargo test --workspace > F:/tmp/chuangyue-redesign-cargo-with-models.log 2>&1`；`python scripts/test-sample-assets.py > F:/tmp/chuangyue-redesign-sample.log 2>&1`。
- [ ] **Step 3:** 浏览器 390/768/1440 截图 + canvases=1 + 无横向溢出 + 对比度/reduced-motion/focus 守卫；存 `F:/tmp/chuangyue-redesign-{mobile-390,tablet-768,desktop-1440,golden-path}.png` 与 `-browser-evidence.json`。
- [ ] **Step 4:** 收工 `git status --short`/`git ls-files --others` 快照对比开工；仅允许 web/dist 产物变化。
- [ ] **Step 5:** 写报告（发现/改进/验收），区分已自动验证与待真人；声明未做 Git 提交/清理；Phase A/B 真人门与 #20 保持开放。

---

## Self-Review 结论

- Spec 覆盖：tokens(A1)/shell(A2)/换肤(A3)/accent(A4)/primitives+layout(B1)/单Canvas+聚焦+单时钟(B2)/语义回归(B3)/回归报告(B4) 全对应。
- 无 placeholder；类型/签名一致（ensembleLayout 的 notesFor/groupOffset/focusPose 在 B1/B2 一致；EnsembleStage Props 含 hiHatTechnique 在 B2 明确）。
- 无 Git commit 步骤（用户约束）。