# M3 前端页面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建可运行、可交互的 Web 页面（白底二次元风格）：3D 吉他指板 + 钢琴键盘（cel-shaded、可点击发声）、五线谱 + 简谱渲染、上传音频对接后端 `/api/score`、Tone.js 示范音播放与高亮同步。浏览器实际验证。

**Architecture:** `web/` 独立 Vite + React 19 + TS 应用。状态集中在 App（score/beat/当前音/乐器/播放）。3D 用 @react-three/fiber + three（MeshToonMaterial 色阶化 + 反向外壳描边，程序化几何，R3F onClick 射线拾取）。五线谱 VexFlow，简谱自研 SVG。Vite dev proxy `/api`→后端 :8080。Tone.js 调度播放并驱动高亮。

**Tech Stack:** Node v26 · Vite 8.3.8 · React 19.3.1 · TypeScript · three 0.187.0 · @react-three/fiber 9.8.2 · @react-three/drei 10.7.9 · vexflow 5.3.0 · tone 15.1.22 · vitest（纯函数单测）

**Spec:** `docs/superpowers/specs/2026-11-18-声音转乐谱与指法教练-design.md`（§6 3D、§7 同屏纪律、§8 视觉）；设计稿 `canvases/score-fingering-ui/index.canvas.tsx`

## Global Constraints

- 前端目录 `web/`，与 Rust workspace 分离（独立 package.json）。
- **React 19.3.1**（R3F peer `>=19 <19.4`）；three 0.187.0；@react-three/fiber 9.8.2。
- **视觉规范（设计稿 §8，固定色值）**：paper `#FBFBFD`、surface `#FFFFFF`、ink `#2B2D42`、ink2 `#6B6F8A`、ink3 `#A3A7BD`、line `#E4E6F0`、primary `#4C8DF6`/soft `#DCE9FF`、accent `#FF6B57`/soft `#FFE4DF`、success `#2FBF9B`/soft `#D6F5EC`、violet `#9B7BFF`/soft `#E9E2FF`、amber `#FFB020`/soft `#FFF0D4`、wood `#DDAE80`/woodDark `#A9763F`、metal `#DCE0EC`/metalDark `#98A0B8`。圆角：卡片 18 / 控件 10 / 药丸 999。
- **3D 二次元**：MeshToonMaterial + 3 阶 gradientMap；反向外壳描边（BackSide 膨胀）；**不用 PBR/HDRI/外部模型**（程序化几何，零资产许可风险）。
- **3D 与谱面同屏纪律（设计 §7）**：3D canvas 父容器给定尺寸；per-frame 数据不进 React state（用 ref/useFrame）；谱面高亮只改 class/style 不重建 SVG；相机默认固定。
- **简谱自研 SVG**（M3 范围：单声部+和弦；jianpurender 集成推迟 M3b）。
- 后端 API：`POST /api/score`（multipart audio + beats_per_bar/subdivision/format）→ `{score, musicxml?, beat?}`；`POST /api/transcribe`；`GET /api/health`。Vite proxy `/api`→`http://127.0.0.1:8080`。
- **验证以浏览器为准**：每个视觉任务起 dev server + 浏览器截图确认；纯函数用 vitest。
- 每任务 commit；`feat:`/`test:`/`chore:` 前缀。
- **推迟**：跟弹判定（M6）、多声部简谱（M3b）、编辑器改谱（M4）、CORS 生产配置（部署时）。

---

### Task 1: Vite + React 19 脚手架 + 设计系统 + 页面骨架

**Files:**
- Create: `web/package.json`, `web/vite.config.ts`, `web/tsconfig.json`, `web/index.html`
- Create: `web/src/main.tsx`, `web/src/App.tsx`, `web/src/theme.ts`, `web/src/styles.css`
- Create: `web/src/components/{Header,InstrumentStage,ScoreWorkspace,Waveform,Toolbar}.tsx`（骨架占位）

**Interfaces:**
- Produces:
  - `theme.ts` 导出 `C`（色彩常量对象，含上述全部色值）
  - `App.tsx` 默认导出，布局：Header / 左 InstrumentStage / 右 ScoreWorkspace / Waveform / Toolbar
  - Vite proxy `/api`→`http://127.0.0.1:8080`
  - dev server `npm run dev`（port 5173）

- [ ] **Step 1: 初始化 web/ 项目**

```bash
cd /f/自动编码器 && mkdir -p web/src/components
```

`web/package.json`：

```json
{
  "name": "score-workshop-web",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "test": "vitest run"
  },
  "dependencies": {
    "react": "19.3.1",
    "react-dom": "19.3.1",
    "three": "0.187.0",
    "@react-three/fiber": "9.8.2",
    "@react-three/drei": "10.7.9",
    "vexflow": "5.3.0",
    "tone": "15.1.22"
  },
  "devDependencies": {
    "@types/react": "19.2.2",
    "@types/react-dom": "19.2.2",
    "@types/three": "0.187.0",
    "@vitejs/plugin-react": "5.1.0",
    "typescript": "5.9.2",
    "vite": "8.3.8",
    "vitest": "3.2.4"
  }
}
```

> @vitejs/plugin-react / vitest 版本以 npm 实际最新兼容为准（执行时 `npm view` 核对，必要时调整）。

- [ ] **Step 2: 配置文件**

`web/vite.config.ts`：

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://127.0.0.1:8080", changeOrigin: true } },
  },
});
```

`web/tsconfig.json`：

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "noEmit": true
  },
  "include": ["src"]
}
```

`web/index.html`：

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>谱面工坊</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 3: 设计系统 theme.ts + styles.css**

`web/src/theme.ts`：

```ts
export const C = {
  paper: "#FBFBFD", surface: "#FFFFFF",
  ink: "#2B2D42", ink2: "#6B6F8A", ink3: "#A3A7BD", line: "#E4E6F0",
  primary: "#4C8DF6", primarySoft: "#DCE9FF",
  accent: "#FF6B57", accentSoft: "#FFE4DF",
  success: "#2FBF9B", successSoft: "#D6F5EC",
  violet: "#9B7BFF", violetSoft: "#E9E2FF",
  amber: "#FFB020", amberSoft: "#FFF0D4",
  wood: "#DDAE80", woodDark: "#A9763F",
  metal: "#DCE0EC", metalDark: "#98A0B8",
} as const;
```

`web/src/styles.css`：全局 reset + body 背景 `C.paper` + 字体（系统无衬线）+ 卡片圆角 18 / 描边 1.5px line / 阴影 `0 3px 0 rgba(43,45,66,.06), 0 16px 40px rgba(43,45,66,.08)`。

- [ ] **Step 4: main.tsx + App.tsx 布局 + 组件骨架**

`web/src/main.tsx`：

```tsx
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode><App /></React.StrictMode>
);
```

`web/src/App.tsx`：CSS Grid 布局——顶栏 Header；主区左 InstrumentStage（42%）右 ScoreWorkspace（58%）；下方 Waveform；底部 Toolbar。各组件先渲染占位卡片（含标题），后续任务填充。App 持有状态骨架：

```tsx
const [instrument, setInstrument] = useState<"guitar" | "piano">("guitar");
const [score, setScore] = useState<MusicalScore | null>(null);
```

> `MusicalScore` 类型从后端 ts-rs 绑定复制（`crates/core/bindings/*.ts`）到 `web/src/types.ts`（Task 4 完善）。Task 1 先用 `any` 占位或最小类型。

- [ ] **Step 5: 安装依赖 + 起 dev server + 浏览器验证**

```bash
cd /f/自动编码器/web && npm install
npm run dev > /f/tmp/vite-dev.log 2>&1 &
sleep 6
curl -s http://127.0.0.1:5173/ | head -c 200
```

用浏览器 MCP（chrome-devtools 或 browser-use）打开 `http://127.0.0.1:5173/`，截图确认：白底页面、Header「谱面工坊」、左右分栏卡片、底部工具条可见，无控制台报错。

- [ ] **Step 6: 提交**

```bash
cd /f/自动编码器
git add web
git commit -m "feat(web): Vite+React19 scaffold, anime design system, page layout shell"
```

---

### Task 2: 3D 场景 + cel-shaded 吉他指板（可交互）

**Files:**
- Create: `web/src/three/toon.ts`（toon 材质 + 描边 helper）
- Create: `web/src/three/Fretboard.tsx`
- Create: `web/src/lib/music.ts`（MIDI→音名、弦品映射纯函数）
- Create: `web/src/lib/music.test.ts`（vitest）
- Modify: `web/src/components/InstrumentStage.tsx`（嵌入 Canvas + Fretboard）

**Interfaces:**
- Consumes: `theme.ts` C
- Produces:
  - `music.ts`: `midiToName(midi:number):string`、`guitarStringFret(midi:number):{string:number,fret:number}|null`（标准调弦 EADGBE，MIDI 40/45/50/55/59/64）、`FRET_COUNT=22`
  - `toon.ts`: `useToonMaterial(color:string)`、`<Outlined>` 描边包装
  - `Fretboard.tsx`: 默认导出，props `{ activeNotes:number[], onPick:(midi:number)=>void }`；程序化指板（面板+22品丝+6弦+品位点），点击弦品→onPick(midi)

- [ ] **Step 1: 写 music.ts 纯函数 + vitest 测试（先失败）**

`web/src/lib/music.ts`：

```ts
export const FRET_COUNT = 22;
export const STRING_MIDI = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4（6→1 弦）
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function midiToName(midi: number): string {
  return NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
}

// 给定 MIDI，返回一个可弹的 (弦,品)；优先低把位。弦号 1..6（1=最细高音E）
export function guitarStringFret(midi: number): { string: number; fret: number } | null {
  for (let s = 0; s < 6; s++) {
    const fret = midi - STRING_MIDI[s];
    if (fret >= 0 && fret <= FRET_COUNT) return { string: 6 - s, fret };
  }
  return null;
}
```

`web/src/lib/music.test.ts`：

```ts
import { describe, it, expect } from "vitest";
import { midiToName, guitarStringFret } from "./music";

describe("midiToName", () => {
  it("names", () => {
    expect(midiToName(60)).toBe("C4");
    expect(midiToName(69)).toBe("A4");
    expect(midiToName(40)).toBe("E2");
  });
});
describe("guitarStringFret", () => {
  it("open strings", () => {
    expect(guitarStringFret(40)).toEqual({ string: 6, fret: 0 });
    expect(guitarStringFret(64)).toEqual({ string: 1, fret: 0 });
  });
  it("fretted", () => {
    expect(guitarStringFret(65)).toEqual({ string: 1, fret: 1 }); // F4 on 1st string fret 1
  });
  it("out of range", () => {
    expect(guitarStringFret(30)).toBeNull();
  });
});
```

- [ ] **Step 2: 跑测试确认失败→实现→通过**

```bash
cd /f/自动编码器/web && npx vitest run src/lib/music.test.ts 2>&1 | tail -6
```

（music.ts 已写，应直接通过；若先写测试后写实现则见红→绿。）

- [ ] **Step 3: toon.ts（色阶化材质 + 描边）**

```tsx
import * as THREE from "three";
import { useMemo } from "react";

// 3 阶色阶 gradientMap（二次元平涂）
export function useToonGradient() {
  return useMemo(() => {
    const colors = new Uint8Array([80, 160, 255]);
    const tex = new THREE.DataTexture(colors, 3, 1, THREE.RedFormat);
    tex.needsUpdate = true;
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    return tex;
  }, []);
}

export function toonMaterial(color: string, gradient: THREE.Texture) {
  return new THREE.MeshToonMaterial({ color, gradientMap: gradient });
}
```

描边用反向外壳：每个 mesh 附加一个 `<mesh scale={1.03}><meshBasicMaterial color={ink} side={THREE.BackSide}/></mesh>`（在 Fretboard 内对关键部件包裹）。

- [ ] **Step 4: Fretboard.tsx（程序化几何 + 拾取）**

R3F `<Canvas>` 内：
- 指板面板：`<mesh>` boxGeometry（长×宽×薄），toon wood 材质 + 描边。
- 22 品丝：循环 `<mesh>` 细 box，toon metal；品距按真实公式 `pos = scale - scale/2^(fret/12)` 递减。
- 6 弦：循环 `<mesh>` cylinder（半径按弦号递减），toon metalLight；每弦 `onClick`→计算最近品→`onPick(STRING_MIDI[s]+fret)`。
- 品位点：3/5/7/9/12/15/17/19/21 品处圆点。
- activeNotes：对每个 active MIDI 调 guitarStringFret，在该弦品位置画高亮圆（accent 色）+ 指号。
- 相机：固定斜俯视（position [0, 6, 10] lookAt 原点），`<OrbitControls enablePan={false} enableZoom={false}>` 或固定。
- 光照：ambient + directional（toon 不需要复杂光）。

> 拾取：R3F 的 onClick 自带射线拾取；弦 mesh 的 onClick 用 `e.point` 转局部坐标算 fret（用预计算品距表二分）。

- [ ] **Step 5: InstrumentStage 嵌入 + 浏览器验证**

InstrumentStage 渲染 `<Canvas>` + `<Fretboard activeNotes={[]} onPick={...}/>`，父容器给定高度（如 360px）。起 dev server，浏览器截图确认：3D 指板渲染（木色面板+金属品丝+弦）、二次元平涂观感、点击弦有响应（onPick 触发，可先 console.log）。

- [ ] **Step 6: 提交**

```bash
git add web/src
git commit -m "feat(web): cel-shaded 3D fretboard (procedural, interactive) + music utils"
```

---

### Task 3: cel-shaded 3D 钢琴键盘（可交互）

**Files:**
- Create: `web/src/three/Keyboard.tsx`
- Modify: `web/src/components/InstrumentStage.tsx`（instrument 切换 guitar/piano）

**Interfaces:**
- Consumes: `toon.ts`、`music.ts` midiToName
- Produces: `Keyboard.tsx` 默认导出，props `{ activeNotes:number[], onPick:(midi:number)=>void }`；程序化 25 键（2 八度，C4–C6，MIDI 60–84），白键/黑键，按下高亮，点击发声

- [ ] **Step 1: Keyboard.tsx**

- 白键：15 个（C D E F G A B ×2 + C），boxGeometry，toon white（#FFFFFF）+ 描边；旋转轴在后端（按下时绕后端 X 轴微转）。
- 黑键：10 个（C# D# F# G# A# ×2），较窄较高较短，toon ink，位于白键间隙。
- 每键 `onClick`→`onPick(midi)`；activeNotes 中的键染 primary/accent 色 + 微按下。
- 键 MIDI 映射：白键序列 [60,62,64,65,67,69,71,72,74,76,77,79,81,83,84]，黑键 [61,63,66,68,70,73,75,78,80,82]。
- 相机固定斜俯视。

- [ ] **Step 2: InstrumentStage 切换 + 浏览器验证**

InstrumentStage 加 guitar/piano 切换按钮（设计稿样式），按 instrument 渲染 Fretboard 或 Keyboard。浏览器截图确认：切换到钢琴渲染 25 键 3D 键盘、黑白键分明、点击键有响应、activeNotes 高亮。

- [ ] **Step 3: 提交**

```bash
git add web/src
git commit -m "feat(web): cel-shaded 3D piano keyboard (25 keys, interactive) + instrument switch"
```

---

### Task 4: 谱面渲染（VexFlow 五线谱 + 自研简谱）

**Files:**
- Create: `web/src/types.ts`（MusicalScore 等类型，从 crates/core/bindings 复制）
- Create: `web/src/score/StaffView.tsx`（VexFlow）
- Create: `web/src/score/JianpuView.tsx`（自研 SVG）
- Create: `web/src/score/jianpu.ts`（MIDI→简谱数字/八度点纯函数）+ `jianpu.test.ts`
- Modify: `web/src/components/ScoreWorkspace.tsx`（tab 切换五线谱/简谱）

**Interfaces:**
- Consumes: `types.ts` MusicalScore/Measure/ScoreElement
- Produces:
  - `jianpu.ts`: `midiToJianpu(midi:number, keyFifths:number):{digit:number, octaveDots:number, accidental:string}`（首调，C 大调基准；1=C4=60）
  - `StaffView.tsx`: props `{ score:MusicalScore, activeElementIds?:string[] }`，VexFlow 渲染五线谱
  - `JianpuView.tsx`: props `{ score:MusicalScore }`，SVG 简谱（数字+八度点+减时线+小节线）

- [ ] **Step 1: types.ts（复制 ts-rs 绑定）**

```bash
cp /f/自动编码器/crates/core/bindings/{MusicalScore,Measure,ScoreElement,Part,TimeSig,Tuplet,NoteEvent,BeatInfo,TranscribeParams,TranscriptionResult}.ts /f/自动编码器/web/src/types/
```

`web/src/types.ts` re-export 这些类型（调整为 TS module）。

- [ ] **Step 2: jianpu.ts + 测试**

```ts
// 首调简谱：以 C 大调为基准，1=C4(60)。octaveDots: 正=高音点（上方），负=低音点（下方）
const DIGIT = [1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6, 7]; // C C# D D# E F F# G G# A A# B
const ACC = ["", "#", "", "#", "", "", "#", "", "#", "", "#", ""];
export function midiToJianpu(midi: number, keyFifths = 0) {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1; // C4=4
  const octaveDots = octave - 4; // C4 基准无点
  return { digit: DIGIT[pc], octaveDots, accidental: ACC[pc] };
}
```

`jianpu.test.ts`：

```ts
import { describe, it, expect } from "vitest";
import { midiToJianpu } from "./jianpu";
describe("midiToJianpu", () => {
  it("C4 is 1 no dots", () => expect(midiToJianpu(60)).toEqual({ digit: 1, octaveDots: 0, accidental: "" }));
  it("C5 is 1 high dot", () => expect(midiToJianpu(72).octaveDots).toBe(1));
  it("C3 is 1 low dot", () => expect(midiToJianpu(48).octaveDots).toBe(-1));
  it("F#4 is 4 sharp", () => expect(midiToJianpu(66)).toEqual({ digit: 4, octaveDots: 0, accidental: "#" }));
});
```

- [ ] **Step 3: StaffView.tsx（VexFlow）**

用 VexFlow `Factory`/`Renderer`：遍历 score.parts[0].measures，每小节建 Stave，按 ScoreElement 建 StaveNote（pitches→keys，duration_divisions→时值，is_rest→RestNote，chord 多音高）。渲染到 div ref。activeElement 高亮用 setStyle。

> VexFlow 5 API：`new Factory({renderer:{elementId, width, height}})`，`factory.Stave(...)`，`factory.StaveNote({keys, duration})`，`factory.Voice(...).addTickables(...)`，`factory.Formatter().joinVoices(...).format(...)`，`factory.draw()`。执行时以 vexflow 5.3 实际 API 核对。

- [ ] **Step 4: JianpuView.tsx（SVG）**

SVG 横向排列每小节的音符：数字（midiToJianpu.digit）+ 上方/下方八度点（octaveDots）+ 左侧升降号 + 下方减时线（按时值）+ 小节线。和弦（多 pitches）纵向叠数字。

- [ ] **Step 5: ScoreWorkspace tab + 浏览器验证（用 mock score）**

ScoreWorkspace 加「五线谱/简谱」tab。先用一个硬编码 mock MusicalScore（C 大调音阶）验证两视图渲染。浏览器截图确认五线谱与简谱正确显示。

- [ ] **Step 6: 提交**

```bash
git add web/src
git commit -m "feat(web): VexFlow staff + custom jianpu SVG rendering from MusicalScore"
```

---

### Task 5: API 对接 + 上传 + 状态 + 波形 + 工具条

**Files:**
- Create: `web/src/lib/api.ts`（fetch /api/score, /api/transcribe, /api/health）
- Create: `web/src/lib/waveform.ts`（音频→peaks 纯函数）+ 测试
- Modify: `web/src/App.tsx`（完整状态 + 上传流程）
- Modify: `web/src/components/{Toolbar,Waveform,InstrumentStage,ScoreWorkspace}.tsx`

**Interfaces:**
- Consumes: 后端 /api/score；types.ts
- Produces:
  - `api.ts`: `fetchScore(file:File, opts:{beatsPerBar?:number, subdivision?:number, format?:string}):Promise<ScoreResponse>`、`fetchHealth()`
  - `ScoreResponse { score:MusicalScore, musicxml:string|null, beat:BeatInfo|null }`
  - App 状态：score/beat/instrument/uploadStatus/currentNoteIds/isPlaying
  - 上传→fetchScore→setScore→渲染谱面+3D；Waveform 显示音频 peaks + 小节线

- [ ] **Step 1: api.ts**

```ts
export async function fetchScore(file: File, opts: { beatsPerBar?: number; subdivision?: number; format?: string } = {}) {
  const fd = new FormData();
  fd.append("audio", file);
  if (opts.beatsPerBar) fd.append("beats_per_bar", String(opts.beatsPerBar));
  if (opts.subdivision) fd.append("subdivision", String(opts.subdivision));
  if (opts.format) fd.append("format", opts.format);
  const res = await fetch("/api/score", { method: "POST", body: fd });
  if (!res.ok) throw new Error(`score failed: ${res.status} ${await res.text()}`);
  return res.json();
}
export async function fetchHealth() {
  const res = await fetch("/api/health");
  return res.json();
}
```

- [ ] **Step 2: waveform.ts + 测试**

`computePeaks(samples:Float32Array, buckets:number):number[]`（每桶取绝对值最大）。vitest 测试：已知数组→正确 peaks。

- [ ] **Step 3: App 上传流程 + Toolbar/Waveform**

Toolbar：上传按钮（`<input type=file accept="audio/*">`）+ BPM/拍号输入 + 量化细分选择 + 播放按钮。上传→setStatus('loading')→fetchScore→setScore/setBeat→解码音频算 peaks→Waveform 渲染。错误→setStatus('error')+提示。

- [ ] **Step 4: 起后端 + 前端 + 浏览器端到端验证**

```bash
cd /f/自动编码器
BEAT_MODELS_DIR="/f/tmp/btprobe/models" PORT=8080 cargo run -p score-api --release > /f/tmp/sw-server.log 2>&1 &
cd web && npm run dev > /f/tmp/vite-dev.log 2>&1 &
sleep 8
curl -s http://127.0.0.1:8080/api/health
```

浏览器打开 :5173，上传 `crates/m0cli/tests/fixtures/chords.wav`，确认：谱面渲染出和弦、3D 指板/键盘高亮对应音、波形显示。截图。

- [ ] **Step 5: 提交**

```bash
git add web/src
git commit -m "feat(web): API integration — upload->score->3D+notation, waveform, toolbar"
```

---

### Task 6: Tone.js 播放 + 高亮同步 + 浏览器终验

**Files:**
- Create: `web/src/lib/player.ts`（Tone.js 调度 score 音符）
- Modify: `web/src/App.tsx`（播放状态 + currentNoteIds 驱动高亮）
- Modify: `web/src/three/{Fretboard,Keyboard}.tsx`、`web/src/score/StaffView.tsx`（接收 activeNotes 高亮）

**Interfaces:**
- Consumes: score、Tone.js
- Produces: `player.ts`: `playScore(score, onNote:(midis:number[])=>void, onEnd:()=>void)`、`stop()`；用 Tone.Transport 调度，每音触发 onNote 更新 currentNoteIds→3D/谱面高亮

- [ ] **Step 1: player.ts（Tone.js）**

```ts
import * as Tone from "tone";
let synth: Tone.PolySynth | null = null;
export async function playScore(score, onNote, onEnd) {
  await Tone.start();
  synth = synth ?? new Tone.PolySynth(Tone.Synth).toDestination();
  const div = score.divisions; const spb = 60 / (score.tempo ?? 120); // 拍秒
  // 遍历 measures/elements，按 duration_divisions 调度
  // 每音 Tone.Transport.scheduleOnce(time=>{ synth.triggerAttackRelease(names, dur, time); onNote(midis); }, offsetSec)
  Tone.Transport.start();
}
export function stop() { Tone.Transport.stop(); Tone.Transport.cancel(); }
```

> tempo 来源：score 无 tempo 字段时用 beat.bpm（App 传入）。执行时按 MusicalScore 实际字段调整。

- [ ] **Step 2: App 播放 + 高亮同步**

播放按钮→playScore，onNote 设 currentNoteIds→InstrumentStage activeNotes + StaffView 高亮。onEnd 复位。停止按钮→stop。

- [ ] **Step 3: 浏览器终验（完整流程）**

浏览器：上传 chords.wav→谱面+3D 渲染→点播放→听示范音+看 3D/谱面高亮随播放移动→点 3D 弦/键单独发声。截图记录关键状态。检查控制台无报错。

- [ ] **Step 4: 纯函数全测 + build + 提交**

```bash
cd /f/自动编码器/web && npx vitest run 2>&1 | tail -5
npm run build 2>&1 | tail -6
cd /f/自动编码器 && git add web/src
git commit -m "feat(web): Tone.js playback + 3D/score highlight sync; browser-verified full flow"
```

---

## Self-Review（写作时自查）

- **Spec 覆盖**：设计 §6 3D（cel-shaded 程序化指板/键盘）→ Task 2/3；§7 同屏纪律（canvas 尺寸/per-frame 不进 state/谱面只改 class）→ Global Constraints + Task 2/4；§8 视觉（白底二次元色值）→ Task 1 theme；§3.3 层③视图（五线谱/简谱/指法）→ Task 4/2/3；M2 /api/score 对接 → Task 5；示范音 → Task 6。**推迟项明示**：跟弹（M6）、多声部简谱（M3b）、编辑器（M4）。
- **占位扫描**：无 TBD/TODO；VexFlow/R3F/Tone 具体 API 注明"执行时以实际版本核对"（这些是运行时核对点，非占位）。
- **类型一致性**：MusicalScore 从 ts-rs 绑定复制（Task 4），与后端 M2 一致；activeNotes:number[] 在 Fretboard/Keyboard/App 一致；onPick:(midi:number)=>void 一致；ScoreResponse 字段与后端 score_handler 一致。
- **已知风险**：① VexFlow 5.3 / R3F 9.8 / Tone 15 的具体 API 需执行时核对（计划已注明）；② 3D cel-shading 观感需浏览器迭代调整；③ 后端需先起（Task 5/6 依赖 sw-server :8080）；④ vitest/@vitejs/plugin-react 版本以 npm 实际兼容为准。
- **验证纪律**：每个视觉任务必须浏览器截图确认（不能只声称渲染成功）；纯函数 vitest；最终 build 通过。