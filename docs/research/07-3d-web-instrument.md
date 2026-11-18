# 浏览器端实时 3D 乐器渲染：技术路线与可行边界调研

> 日期：2026-11-18。调研代理：只读调研，未安装任何依赖、未修改任何已有文件、未编写产品代码。
> 证据分级：**[读到]** = 一手原文/源码/许可证；**[二手]** = 他人转述；**[推测]** = 本人推断。上下文：产品为「Web 录音转乐谱 + 指法教练」，首发吉他 + 钢琴；Rust(axum) 后端 + React/TS 前端。
> 本次新增硬需求：**网页中的乐器必须是实时渲染的 3D 物体，可交互，且视觉上足够仿真**（不能用 2D SVG 冒充）。
## §0 核心结论
### 0.1 一句话回答「这个 3D 要求能不能做到」

**能做到，但不是"接一个库"的事，而是一个 3D 子系统。** 技术上没有阻碍（浏览器 GPU + three.js 已足够），真正的成本在**资产**（没有现成可商用的仿真 3D 乐器）和**手感**（手指落位 IK、拾取精度、音画同步）。
### 0.2 引擎选型（结论）

**Three.js 0.187.0（MIT）+ WebGL2 渲染器（`WebGLRenderer`），不引入 Babylon.js / TresJS / PlayCanvas / Oasis / 裸 WebGPU。**

- three：npm 周下载 **3714 万**（Babylon 38 万，差 98 倍），MIT 许可，生态、addon、教程、资产数量压倒性领先。**[读到]**
- **WebGPU 不作为首发**：`WebGPURenderer` 虽自带自动 WebGL2 回退 **[读到]**，但 three 的 WebGPU 后处理生态（TSL 节点）明显弱于 WebGL 路径（26 个官方 WebGL 后处理示例 vs 一批 TSL 示例），且 NodeMaterial **只能**用于 WebGPURenderer（两套材质不能共用）**[读到]**。核显上 WebGPU 的性能优势尚不明确。→ **WebGPU 留作 v2。**
- **Oasis 3D 事实死亡**（最后发版 2019-09-17，周下载 5 次）；**TresJS 是 Vue 专用**（peer `vue >=3.4`），本项目 React，不适用。**[读到]**
- **建议**：React 19 + R3F 9.8.2 / drei 10.7.9（若走声明式）或裸 three.js（若走命令式）——见 §6.2，本报告倾向**裸 three.js + troika-three-text**。
### 0.3 「足够仿真」要投入哪些关键工作（按重要性排序）

| # | 工作项 | 关键点 | 难度 |
|---|---|---|---|
| 1 | **造 3D 资产** | 官方生态**没有**任何乐器模型（three.js examples 的 51 个 glTF 里 0 个是乐器，623 个 example 里 0 个是乐器）**[读到]**。必须自建/采购/或用「照片透视校正贴图」trick | **最高（美术成本）** |
| 2 | **手指落位 IK** | MIT 的 Amazon `generic-hand` 骨骼（25 关节/手）**[读到]** + 接触求解（从腕逐节裁剪弯曲、拇指单独偏移、指序不交叉） | **最高（算法）** |
| 3 | **PBR + clearcoat + IBL** | `MeshPhysicalMaterial` 的 clearcoat（漆面）、anisotropy（金属弦）、sheen（毛毡）、iridescence、transmission **[读到]**；IBL 用 three 自带 `RoomEnvironment`（**零下载、零许可风险**）**[读到]** | 中 |
| 4 | **6 根弦的独立振动** | 合并成 1 个 geometry + per-vertex `aStringIndex`/`aU` + shader 位移 → **1 个 draw call** 表达 6 弦的振动/相位/发光 | 中 |
| 5 | **★ Nyquist 处理** | **60fps 画不出 330 Hz 的弦振动**（超可渲染上限 11 倍）→ 视觉必须表达「包络 + 模糊」而非真实正弦，否则比不动更像假的 | 中（但极易被忽略） |
| 6 | **拾取代理 + 变品距查表** | 不对高模 raycast，改用不可见平面代理 + fret→x 查找表 | 低-中 |
| 7 | **音画同步** | 用 `getOutputTimestamp().contextTime`（不是 `currentTime`），补偿 `outputLatency` **[读到]** | 低（但踩坑率高） |
| 8 | **画质分档降级** | 三档（L1/L2/L3）+ 运行时 FPS 自适应；drei 的 `PerformanceMonitor`/`AdaptiveDpr` 可用 **[读到]** | 低 |
### 0.4 可行性判定与最大风险

| 维度 | 判定 | 依据 / 风险 |
|---|---|---|
| 技术可行性 | **✅ 高** | three 0.187 + WebGL2 足以覆盖全部需求；本场景最终只有 **~10 draw call / ~55k 三角形**，远低于任何预算（§5.3）**[推测]** |
| 性能可行性 | **✅ 高** | draw call 不是瓶颈；瓶颈是**像素比与后处理 pass 数**，可精确控制 |
| 资产可行性 | **⚠️ 中** | **没有任何现成的可商用仿真 3D 乐器**；干净资产只有手骨骼（MIT）和 CC0 材质/HDRI → **3D 吉他/钢琴本体必须自建或外包** |
| 许可可行性 | **✅ 高**（有雷） | 引擎/库全 MIT/Apache-2.0；**雷区是 Sketchfab editorial/标准许可、PolyForm Shield 的 Noncompete（本产品直接命中）、AGPL/GPL 项目** |
| 交互可行性 | **✅ 中高** | 核心交互路径清晰；但**手指 IK 与拾取精度是体验成败点** |
| 移动端可行性 | **⚠️ 低** | 建议**首发只做桌面端 3D**，移动端保留 2D 降级 **[推测]** |

**Top 3 风险**（按严重度）：
1. **【成本】没有现成资产。** 「足够仿真」的吉他/钢琴 3D 模型是**纯美术工作量**，不写代码，因此不受本项目技术栈与人力结构影响 —— 最大不确定性，最可能拖垮排期。**缓解**：先做**「3D 指板 + 3D 键盘」**（不需要整把琴/整台钢琴的造型）把美术范围压到最小；或用「用户自己拍的照片 → 4 点透视校正 → 贴到 3D 琴颈」的 trick（`ibrahimmdef/Guitar3D` 公开思路）。
2. **【范围】「乐器 3D」到底指什么？** 整把吉他 + 整台钢琴的造型，还是**只要指板和键位是 3D 的**？前者美术量 ×5 以上。**必须先和用户敲定**；建议默认取后者（指板/键位 3D + 简化琴体/琴壳）。
3. **【体验】手指落位与拾取精度。** 「看到手指落在正确的位置」是用户明确的硬要求，也是最难、最容易穿帮的一环。**缓解**：分两期——一期「发光品丝 + 指号数字 + 引导线」（成本极低、效果已可接受），二期再上真手 IK。
### 0.5 建议的推进顺序（里程碑）

```
M1  可交互 3D 指板/键位（裸 three.js + 基础 PBR + 拾取 + 发声）   ← 验证核心交互
M2  仿真度提升（clearcoat + IBL + 阴影 + Bloom + 6 弦独立振动 + Nyquist 视觉方案）+ 音画同步（getOutputTimestamp）+ 与 VexFlow 谱面同页联动
M3  手指落位（一期：标记；二期：真手 IK）
M4  画质分档 + 移动端降级
```
**[推测] 粗略工作量**：M1–M2 约 **3–5 人周**（一名熟悉 three.js 的前端）；M3 二期约 **2–4 人周**；**3D 资产制作单独计**（自建 1–3 人月 / 外包按件计价）。未含产品设计、音频内容与测试。
## §1 3D 引擎选型逐条证据
### 1.1 许可证与元数据总表（npm registry 一手数据，2026-11-18 抓取）

| 引擎 | 最新版 | 发布日 | 许可证 | npm 周下载 | 一年版本数 | 备注 |
|---|---|---|---|---|---|---|
| **three** | 0.187.0 | 2026-10-30 | MIT | **37,314,532** | — | 生态绝对头部 |
| **@babylonjs/core** | 9.37.1 | 2026-11-18 | Apache-2.0 | 380,228 | **141** | 发布节奏最密 |
| **playcanvas** | 2.24.2 | 2026-11-18 | MIT | 217,410 | — | 「built on WebGPU and WebGL2」 |
| **@react-three/fiber** | 9.8.2 | 2026-10-14 | MIT | **9,269,499** | 133 | React 绑定层 |
| **@react-three/drei** | 10.7.9 | 2026-09-25 | MIT | 6,054,298 | 9 | R3F 附件库 |
| **@tresjs/core** | 5.12.0 | 2026-11-17 | MIT | 68,373 | 24 | **Vue 专用，本项目不适用** |
| **oasis3d** | 0.1.26 | **2019-09-17** | ISC | **5** | 0 | **已死项目，排除** |

来源：`https://registry.npmjs.org/<pkg>`（versions/dist-tags/time/license）+ `https://api.npmjs.org/downloads/point/last-week/<pkg>`。**[读到]**

许可证原文核实：
- three.js `LICENSE`：`The MIT License / Copyright © 2010-2026 three.js authors` — https://raw.githubusercontent.com/mrdoob/three.js/dev/LICENSE **[读到]**
- Babylon.js `license.md`：`# Apache License 2.0 (Apache)` — https://raw.githubusercontent.com/BabylonJS/Babylon.js/master/license.md **[读到]**
- 两者均为宽松许可证，商用无附加义务，**不会污染产品 license**。
### 1.2 Three.js 逐条核实

**[读到] 版本节奏**：`three` 最新 0.187.0（2026-10-30）；npm 上 `@types/three` 同版本号 0.187.0 同日发布 → **本体与类型包版本严格同步**。**[推测]** 约每月一个小版本。

**[读到] WebGPU 状态（源码级）**，`src/renderers/webgpu/WebGPURenderer.js` 构造函数：**[读到]**
```js
if ( parameters.forceWebGL ) { BackendClass = WebGLBackend; }
else {
    BackendClass = WebGPUBackend;
    parameters.getFallback = () => {
        warn( 'WebGPURenderer: WebGPU is not available, running under WebGL2 backend.' );
        return new WebGLBackend( parameters );
    };
}
```
（https://raw.githubusercontent.com/mrdoob/three.js/dev/src/renderers/webgpu/WebGPURenderer.js）
- **WebGPU 不是 `import * as THREE from 'three'` 的默认渲染器**：默认仍是 `WebGLRenderer`；WebGPU 构建走独立导出 `three/webgpu`，TSL 走 `three/tsl`（Migration-Guide："Use `three/webgpu` to import modules related to `WebGPURenderer` and `NodeMaterial`"）。**[读到]**
- **但 WebGPU 渲染器自带自动 WebGL2 回退**，并暴露 `forceWebGL` 开关 → 「优先 WebGPU、不支持自动降到 WebGL2」只需一行代码，无兼容性负担。**[读到]**
- 代价：NodeMaterial **只能**配合 WebGPURenderer（WebGLNodeBuilder 已移除）→ WebGL 与 WebGPU 的材质代码不通用；`PCFSoftShadowMap` 在 WebGPU 下已移除，改用 `PCFShadowMap`。**[读到]**

**[读到] TypeScript 支持**：`three` 包本身**不带**类型（`types`/`typings` 为 null）；类型来自 DefinitelyTyped 的 `@types/three`，版本号与 three 本体**完全一致**（0.187.0 ↔ 0.187.0）→ 属社区维护但同步度高。**[推测]** 实践上锁定同版本号即可。

**[读到] 后处理生态**：`three/addons/postprocessing/*`（EffectComposer / UnrealBloomPass / SSAOPass / OutputPass / SMAA / GTAO 等），WebGPU 侧为 `webgpu_postprocessing_*`（Migration-Guide 提到 `DepthOfFieldNode`、`TRAANode` 等 TSL 节点）→ **WebGL 路径的后处理生态显著成熟于 WebGPU 路径**。

**[读到] 导出结构**（npm `exports` 键）：`.`, `./tsl`, `./src/*`, `./addons`, `./webgpu`, `./addons/*`, `./examples/jsm/*`, `./examples/fonts/*` → **addons 是独立子路径，tree-shaking 友好**；但 `sideEffects: ['./src/nodes/**/*']` 说明 nodes 模块被标记为有副作用，**tree-shaking 时摇不掉**（对 bundle 体积有实际影响）。

**[读到] bundle 体积**（bundlephobia API，`size`/`gzip` 字段单位为字节）：`three@0.187.0` minified **742 KB** / gzip **186 KB**；`@react-three/fiber@9.8.2` 183 KB / **58 KB**；`@react-three/drei@10.7.9` 1.68 MB / **521 KB**；`@babylonjs/core@9.37.1` 8.3 MB / **1.85 MB**（整个 index，Babylon 支持按需 import 单模块，实际可大幅裁剪）；`playcanvas@2.24.2` 2.83 MB / **730 KB**。
**[推测]** three 的 gzip 186 KB 是"全量不裁剪"数字；按需引入后实际约 150–180 KB。可接受，但不是零成本。
### 1.3 Babylon.js 逐条核实

**[读到]** `@babylonjs/core` 9.37.1，Apache-2.0，发布于 2026-11-18（**当天就有版本**），一年 141 个版本 → 维护活跃度在候选中最高；npm 周下载 38 万，是 three 的 1/98。
**[读到]** 具备完整 PBR（`PBRMaterial`）、ShadowGenerator、IBL/HDRI、后处理（DefaultRenderingPipeline：bloom/DOF/FXAA/SSAO2/grain）、GUI（`@babylonjs/gui`）、拾取（`PickingInfo`/`ActionManager`）。
**[推测]** 强项是「引擎自带全套、不需要外挂 addon」；弱项是 API 面积大、资料量远小于 three；其 GUI 是 2D overlay，**不适合做 3D 场景内的 3D 标注**，指法标记仍需自己做 3D 几何或 sprite。
### 1.4 其他候选

- **TresJS**：**[读到]** `@tresjs/core` 5.12.0，MIT，peerDependencies 明确为 `vue: '>=3.4'` → **本项目是 React，不适用**。
- **Oasis 3D**：**[读到]** 最新 0.1.26，发布于 **2019-09-17**，ISC，npm 周下载 **5 次** → **事实死亡，排除**。
- **PlayCanvas**：**[读到]** 2.24.2，MIT，2026-11-18，周下载 21.7 万，自述 "Open-source web graphics engine built on WebGPU and WebGL2"。**[推测]** 引擎能力完整，但社区规模与资料量远小于 three，且是「编辑器驱动」范式，与自研 3D 乐器组件不匹配 → 排除。
- **Raw WebGPU / wgpu**：**[推测]** 需自建数学库/材质/阴影/IBL/拾取/后处理 → **无商业理由**。唯一用途：作为性能上限参照。
### 1.5 引擎选型结论

**推荐 Three.js（0.187.0，MIT）作为唯一 3D 引擎。** 理由按权重：① **生态**（37M 周下载 = 事实标准，资产/tutorial/addon 数量碾压）→ ② **React 集成路径成熟**（R3F 9.8.2 + drei 10.7.9 均 MIT 且匹配 React 19，见 §6）→ ③ **WebGPU 自动回退**（一行代码）→ ④ **许可干净**（无 copyleft 传染）。

**代价（必须承认）**：后处理生态 **WebGL 路径远比 WebGPU 成熟** → **建议首发固定用 `WebGLRenderer`**，WebGPU 留作 v2 增强（不为了「新」冒兼容坑）；three 无内置 TS 类型，需 `@types/three` 并**锁死同版本号**；后处理链（bloom + AO + SMAA）在大分辨率下是 fragment-heavy 的主要开销，须按 §5 控制。
## §2 已有 3D 乐器项目盘点
### 2.0 三条最重要的结论
1. **three.js 官方 examples 里没有任何乐器模型。** 全量解析 `examples/files.json`：共 **623 个 example**，按 `guitar|piano|fret|instrument|music|note|sound|audio|midi|keyboard|player|pick` 过滤只命中 6 个，**全是音频工具类**（`webaudio_visualizer`/`_timing`/`_orientation`/`_sandbox`、`webgpu_compute_audio`、`webgpu_animation_retargeting_readyplayer`）；另 `examples/models/gltf` 的 **51 个模型里 0 个是乐器**。→ **「拿现成 3D 乐器模型」这条路在官方生态里是断的，必须自建或采购。** **[读到]**（https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/files.json）
2. **高星（≥100★）的 web 3D 乐器项目几乎不存在，且全是"音符下落轨道（note highway）"而不是"仿真乐器本体"。** 吉他侧最高星 `orhun/tuitar`（★534）是 Rust 写的桌面/硬件训练器，不是 web 3D；web 3D 侧最高 `reality3d/3d-piano-player`（★270，2024 年后停更）。→ **「足够仿真」业界没有现成轮子可抄，必须自己做。** **[读到]**
3. **许可证陷阱集中在"最像我们需求"的项目上**：最贴近的两个（`notefall`、`fretboard-companion`）都是 **PolyForm Shield 1.0.0**（含 **Noncompete**，见 §2.2）→ **不可复制代码**；技术含量最高的手指 IK 项目 `piano-simulator` **根本没有 LICENSE 文件**（默认全版权保留）。→ **全部只能"读懂后自己重写"。**
### 2.1 3D 钢琴 / 吉他 / 指板类项目（GitHub Search API 实测，2026-11-18）

| 仓库 | ★ | 许可证 | 最后 push | 技术栈 | 可否复用 |
|---|---|---|---|---|---|
| `reality3d/3d-piano-player` | 270 | **MIT** | 2024-06-01 | three.js + MIDI.js | **许可最干净**；几何/拾取思路可借鉴，但停更于 2024，且是播放 demo 非教学 |
| `ekkx/notefall` | 33 | **PolyForm Shield 1.0.0** | 2026-11-09 | React 18.3 + R3F 8.17 + drei 9.114 + `@react-three/postprocessing` + three 0.169 + tone 15 | **技术上最像我们**（真实反射材质、按键发光、粒子、bloom、4K60 导出、可编辑 velocity/hand/finger），但 **Shield Noncompete 禁止复制** |
| `fuleinist/piano-simulator` | 0 | **无 LICENSE**（默认全版权保留） | **2026-11-18** | three.js 原生 + Vite | **技术含量最高**：88 键、按下深度、双手 25 关节骨骼、接触求解让指尖落到正确琴键、beam search 指法分配引擎。**无许可证 → 一行不能抄** |
| `rodydavis/lit-3d-piano` | 21 | **Apache-2.0** | 2026-05-23 | Lit + three.js + Tone.js | 许可可商用；但仓库已 **archived**（迁至 lit-examples monorepo），且是 Lit 而非 React |
| `ibrahimmdef/Guitar3D` | 0 | **无** | 2026-11-13 | **react-three-fiber** + alphaTab + Vite monorepo | **最贴近"吉他 3D 教学"**：逐弦独立颜色、**被按的弦会振动**、相机跟随音符、**Guitar Pro tab（.gp/.gp5/.gpx/.gp7/MusicXML）驱动**；另有神技：**用户在自己吉他的指板照片上点 4 点 → 自动校正透视 → 照片贴到 3D 琴颈**（`scripts/build-veston-textures.py`）。无许可证 → 只读思路 |
| `maikereis/fretboard-companion` | 0 | **PolyForm Shield 1.0.0** | 2026-11-16 | 纯 vanilla，零依赖零构建 | 3D 可倾斜指板、音亮起带涟漪、**Karplus-Strong 拨弦合成**、CAGED 五形、规则化生成指法并用 `tools/validate-more-voicings.js` 校验。**Noncompete 禁止复制** |
| `Harshit975shukla/guitar-studio` | 0 | **无** | 2026-10-24 | vanilla + AudioWorklet | 「真实」吉他：物理指板、**弦规**、**琴枕/琴桥几何**、高分辨率渲染、**AudioWorklet 里的 Karplus-Strong**、完整采样库。**README 自述是 "reconstructed web target"（反编译重建）→ 双重法律风险** |
| `cheap-glitch/fretboarder` | 117 | **MPL-2.0** | 2023-06-15 | JS | 2D 音阶/和弦指板可视化；MPL-2.0 文件级 copyleft。**参考指板几何/音名映射算法** |
| `radzionc/guitar` | 59 | **MIT** | 2025-06-27 | TS | 2D 交互指板看音阶；MIT 干净，可借鉴数据层 |
| `moonwave99/fretboard.js` / `0xfe/fretboard` | 107 / 65 | 均**无** | 2021–2023 | TS / CoffeeScript | 只做 2D 指板图（后者基于 VexFlow，与本项目谱面同源）；无许可 |
| `fretfall/player` | 2 | **MIT** | 2026-11-11 | JS | 3D 音符轨道，解析 **Guitar Pro 与 MusicXML tabs**；MIT → **可安全借鉴"GP 文件→音符事件"链路** |
| `razeltech/virtual-music-studio` | 1 | "MIT + 强制署名"（自定义） | 2026-10-27 | 纯 vanilla，零依赖 | 含 "Polyphonic Grand Piano" 与 "Physics Guitar & Fretboard"；**自定义条款需法务确认** |
| `slophighwaydev/slophighway` | 7 | **AGPL-3.0** | 2026-10-07 | TS | 3D 吉他/贝斯音符轨道；**AGPL-3.0 最强 copyleft → 禁止** |
| `Chmodpuppets/pianoflow` | 0 | **GPL-3.0** | 2026-11-16 | Synthesia 式下落音符 | **GPL-3.0 传染 → 禁止链入闭源产品**，只可读 |
| 其余（★≤6：`HypnosNova/WebGL_Piano`、`rafaelmdcarneiro/3d-piano-js`(MIT)、`kevrmnd/annoying-piano`、`kndxiu/virtual-piano`、`mohammad-anash/3D_Piano`、`merx666/gryf-guitar`、`lwahonen/quickrs`(MIT)、`yashwathr/Fretlight`(**Java 桌面项目**)、`rlancer/guitar-teacher`(README 仍是 Vite 模板)） | ≤6 | 混杂 | 2026 | — | 技术参考价值低；`mohammad-anash/3D_Piano` 的 **Raycaster 拾取**思路可参考 |
### 2.2 许可证关键条款原文（PolyForm Shield 1.0.0）
两个最像我们需求的项目都是这个许可证，条款必须逐字核实。我从 `ekkx/notefall` 的 `LICENSE.md` 读到**完整一手原文**（https://raw.githubusercontent.com/ekkx/notefall/master/LICENSE.md）：**[读到]**
> ## Noncompete
> Any purpose is a permitted purpose, **except for providing to others any product that competes with the software.**
> If you use this software to market a product as a substitute for the functionality or value of the software, it competes with the software. A product may compete regardless how it is designed or deployed. For example, a product may compete even if it provides its functionality via any kind of interface (including services, libraries or plug-ins), even if it is ported to a different platforms or programming languages, and even if it is provided free of charge.
>
> ## Notices
> You must ensure that anyone who gets a copy of any part of the software from you also gets a copy of these terms or the URL for them above, as well as copies of any plain-text lines beginning with `Required Notice:` that the licensor provided with the software.

**[推测] 适用结论**：Shield **允许商业使用**（不同于 PolyForm Noncommercial 1.0.0），但 ① **禁止复制分发**（Distribution License 要求下游仍按同许可证分发）；② **禁止做"与该软件竞争的产品"** —— 我们的"3D 乐器指法教练"与 `notefall`（3D 钢琴 + finger 编辑）、`fretboard-companion`（3D 指板 + 指法）**功能高度重叠 → 极可能被认定为竞争产品**。→ **这两套代码一行都不能抄、不能 vendor。** 唯一合法用法：**读懂原理后独立重写**（算法思路本身不受版权保护，界面表达受保护）。**[推测，条款适用性建议法务确认]**
### 2.3 一份可直接复用的 MIT 资产（重要）
`fuleinist/piano-simulator` 的 `docs/hands-assets.md` 记录了一份**来源清晰、许可证干净**的骨骼手模型：**[读到]**

| 字段 | 值 |
|---|---|
| 包 | `@webxr-input-profiles/assets` v1.0，profile `generic-hand` |
| 仓库 / CDN | https://github.com/immersive-web/webxr-input-profiles · `cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0/dist/profiles/generic-hand/` |
| 许可证 | **MIT, Copyright (c) 2019 Amazon** |
| 内容 | 每手一个 skinned mesh：**1360 顶点 / 2314 三角形 / 25 关节**，单位为米 |
| 关节名 | 与 `three/addons/webxr/XRHandMeshModel.js` 一致（`wrist`、`thumb-metacarpal`、`index-finger-phalanx-proximal` …） |
| 缩放 | 1 场景单位 = 1 个白键 = 真实钢琴 23.5 mm；换算 `SCALE = 1/0.0235 ≈ 42.553` |
| 校验 | left.glb SHA-256 `bc677831…c2b87`（92.4 KB）、right.glb SHA-256 `291790c1…f2b96`（91.8 KB） |

→ **这是"用户能看到手指落位"的最短路径：直接拿 Amazon 的 MIT 手骨骼，在 three.js 里做骨骼动画 + 接触求解。** 与自研指板/键盘贴图无关，是纯 3D 资产。**[推测]** 3D 手模不需要自建，这是最大的成本节省点。
### 2.4 盘点总表：可复用性分级
- **可以直接拿来用（许可允许 + 定位不冲突）**：`@webxr-input-profiles` MIT 手骨骼；three.js MIT 本体与 addons；`reality3d/3d-piano-player`（MIT）几何/拾取思路；`fretfall/player`（MIT）的 GP/MusicXML 解析；`cheap-glitch/fretboarder`（MPL-2.0）与 `radzionc/guitar`（MIT）的指板音名/音阶算法；`rodydavis/lit-3d-piano`（Apache-2.0）。
- **可以读、不可以抄**：`notefall`、`fretboard-companion`（PolyForm Shield + Noncompete）；`fuleinist/piano-simulator`（无 LICENSE）；`ibrahimmdef/Guitar3D`（无 LICENSE）；`Harshit975shukla/guitar-studio`（无 LICENSE + 反编译重建）。
- **绝对不能链入**：`slophighwaydev/slophighway`（AGPL-3.0）、`Chmodpuppets/pianoflow`（GPL-3.0）。
- **不存在的东西**：**没有找到任何「可直接下载、CC0/可商用、真实外形 + 真实琴弦 + 可弹奏」的 3D 吉他或钢琴 web 资产**。这是本项目必须自建的部分（见 §3）。 **[读到]**（GitHub Search API 多轮检索，§2.1 全表）
## §3 「足够仿真」技术清单（几何 / 材质光照 / 动态）+ 降级方案

> 总纲：**「足够仿真」不是「高精模型」，而是「正确的光学行为 + 正确的音画映射 + 可信的手指落位」。**
> 一把 15k 面的低模吉他，配 clearcoat 漆面高光、IBL 环境反射、真实品丝几何、真实弦径与张紧度，
> 在 3D 层面完全可以骗过普通用户。反之，一个 200k 面的扫描模型、没有 clearcoat、没有环境反射、
> 弦是同色圆柱、按键是方块 —— 用户一眼就看出是玩具。**[推测]**
### 3.1 几何层
#### 3.1.1 总决策：glTF mesh + PBR 贴图，**不用 SDF / raymarching**

| 方案 | 判断 |
|---|---|
| **glTF 2.0 mesh（推荐）** | 硬表面刚体；glTF→three 是成熟管线（`GLTFLoader` + `DRACOLoader` + `KTX2Loader` 全在 `three/addons` 内）；可 Draco 压缩、KTX2/Basis 转 GPU 压缩纹理；**能被 Raycaster 精确拾取** |
| SDF / raymarching | **不推荐**：优点（软融合、有机形态）对硬表面乐器**毫无价值**；代价是每像素求交（成本随分辨率线性涨）、**难以精确判定"点在第几品"**、要自写离屏 raymarch，且 three 的 TSL 路线要绑 WebGPU。**[推测]** |
#### 3.1.2 吉他部件与几何策略

| 部件 | 几何策略 | 独立几何体？ | 理由 |
|---|---|---|---|
| 琴体 body / 琴颈 neck | 自建或采购低模 mesh（15k–40k tri 足够） | 否 | 刚体 |
| 指板 fretboard | 独立 mesh + 独立**贴图**（品丝标记、品位点） | 否 | 刚体 |
| **品丝 frets（22–24 根）** | **`InstancedMesh`**（一根装全部） | **是（实例级）** | 需逐品高亮；draw call = 1。**[读到]** `InstancedMesh` 提供 `setMatrixAt`/`setColorAt`/`instanceColor`（src/objects/InstancedMesh.js） |
| 弦枕 nut / 琴桥 bridge / 弦钮 tuners ×6 | 并入 mesh；弦钮用 `InstancedMesh` | 弦钮是 | 静态 |
| **琴弦 strings ×6** | **合并成 1 个 BufferGeometry**，每顶点带 `aStringIndex`(0–5) + `aU`(沿弦 0–1) | **逻辑上独立（per-vertex 索引）** | 见下 |
| 指法标记（圆点/数字） | 3D sprite 或薄片 mesh（每帧 billboard） | — | 需始终面向相机 |

**琴弦的关键设计（本题最核心的渲染技巧）**：**[推测]**
- 6 根弦**不能**用「1 个 InstancedMesh + instanceMatrix」做振动（实例矩阵只能表达刚体变换，各弦波形不同）；「6 个独立 Mesh + 6 套材质」则每帧要改 6 套 uniform，很啰嗦。**推荐**：6 根弦合并成**一个 geometry**，每顶点带 `aStringIndex` 与 `aU`；在 `onBeforeCompile` 注入的 vertex shader 里读 `uniform float uVibAmp[6]; uVibPhase[6]; uVibShape[6]; uHighlight[6];`，按 `aStringIndex` 取值做位移与发光 → **1 个 draw call 表达 6 根弦各自的振动、相位、驻波形状与发光强度，不需要 6 个材质。**
- 三角面预算：每根弦 8 边 × 48 段 ≈ 768 tri → 6 根 ≈ **4.6k tri**；可放心加到 16 边 × 64 段（≈12k tri）做圆润截面。**完全不是瓶颈。**
#### 3.1.3 钢琴部件与几何策略

| 部件 | 几何策略 | draw call |
|---|---|---|
| **白键 ×52** / **黑键 ×36** | 各一个 **`InstancedMesh`** | 2 |
| 琴体/侧板/谱架 | 独立 mesh（立式琴可先省略） | 1–3 |
| 键按下动画 | 每帧 `setMatrixAt` 更新旋转（88 次矩阵写入，开销可忽略）；或用 per-instance `pressed` attribute 在 vertex shader 里算旋转 | — |

- **首发只做 2 个八度（25 键）**，可配置扩到 88 键（88 键在 1080p 下单键仅 ~20 px 宽，指法标注会挤成一团）**[推测]**；键的**旋转轴在键的后端**（真实钢琴的 pivot）而不是中心 —— 这是"仿真"与"玩具"的分界线。**[推测]**
#### 3.1.4 拾取代理（Proxy）—— 交互正确性的关键

**[推测]** ① **不要直接对高模指板/键盘做 Raycaster**（品丝圆柱面与贴图凹凸会让命中点抖动，点"第 3 品"命中第 2 品）；② 正确做法是放一个**不可见的低模平面代理**（指板 = 1 plane；键盘 = 整体平面 + 局部坐标查表），对代理 raycast 得**稳定局部坐标**，再用**几何数学**换算 `(弦序号, 品序号)`；③ 变品距：标准吉他 12 品后品距变化，**必须预计算 fret→x 查找表**（22–24 项）并二分/查表，**不要用线性公式**。
### 3.2 材质与光照层
#### 3.2.1 PBR 能力清单（已从 three.js 源码逐项核实）

**[读到]** `src/materials/MeshPhysicalMaterial.js` 实际支持的扩展通道：`clearcoat` + `clearcoatRoughness` + `clearcoatMap` + `clearcoatNormalMap` → **吉他的漆面高光（"足够仿真"单项收益最大）**；`anisotropy` + `anisotropyRotation` + `anisotropyMap` → **金属弦的各向异性拉丝高光**；`sheen` + `sheenColor` + `sheenRoughness` → 毛毡/织物；`iridescence` + `iridescenceThickness*` → 虹彩/珠光；`transmission` + `thickness` + `ior` + `attenuationDistance` → 玻璃/树脂；`specularIntensity` + `specularColor` → 非金属高光强度；`reflectivity` ↔ `ior` 互转。
示例对照：官方 example `webgl_materials_physical_clearcoat` / `_transmission` / `webgl_materials_bumpmap` / `_normalmap` / `_envmaps`。**[读到]**
#### 3.2.2 光照

- **IBL 环境光（必做且零成本）**：three 自带 **`RoomEnvironment`**（`three/addons/environments/RoomEnvironment.js`），源码注释写明用途是喂给 `PMREMGenerator.fromScene()` 生成 IBL（同目录还有 `ColorEnvironment.js`、`DebugEnvironment.js`）：
  ```js
  const environment = new RoomEnvironment();
  const envMap = new THREE.PMREMGenerator( renderer ).fromScene( environment ).texture;
  scene.environment = envMap;
  ```
  **[读到]**（https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/jsm/environments/RoomEnvironment.js）
  → **PBR 的环境反射可以完全不下载任何 HDRI**：零网络请求、零许可证风险、瞬时加载。**这是本项目最容易拿到的"仿真感"来源。** 需要更真实的环境（暖色木吉他室 / 冷色钢琴厅）时再换 Poly Haven HDRI（CC0）。
- **直接光 + 阴影**：1 盏方向光（唯一投影源）+ 1–2 盏无阴影补光，场景只有一件乐器，**不需要 CSM**；three 提供 `BasicShadowMap`/`PCFShadowMap`/`PCFSoftShadowMap`/`VSMShadowMap`，官方 example 有 `webgl_shadowmap_csm`/`_pcss`/`_vsm`/`_progressive` → **建议单张 1024–2048 shadow map + `PCFSoftShadowMap`**（注意 `PCFSoftShadowMap` 在 WebGPURenderer 下已移除，WebGPU 路径用 `PCFShadowMap`）。**[读到]**
#### 3.2.3 后处理

官方 example `webgl / postprocessing` 分类共 26 个，关键项：**[读到]** `webgl_postprocessing_unreal_bloom`(+`_selective`)、`_gtao`、`_ssao`、`_sao`、`_ssaa`、`_smaa`、`_fxaa`、`_dof`、`_outline`、`_ssr`。
→ **推荐最小链**：`RenderPass` →（可选 `GTAOPass`）→ `UnrealBloomPass` → `OutputPass`（tone mapping + 色彩空间）。抗锯齿优先用渲染器自带 `antialias: true`（MSAA），只有上了后处理才补 SMAA/FXAA。`postprocessing`（pmndrs）比 three addon 更现代但多一个依赖；**首发用 three 自带 addon**。**[推测]**
#### 3.2.4 ★ 资产许可证陷阱清单（全文最重要的表）

| 资产来源 | 许可证 | 可商用 | 署名 | 陷阱 / 结论 |
|---|---|---|---|---|
| **Poly Haven**（HDRI/贴图/3D 模型） | **CC0** | ✅ | 不需要 | 官方原文："Our assets are all licensed as **CC0**, which is effectively Public Domain... You can use our assets for any purpose, including commercial work." **[读到]** https://polyhaven.com/license |
| **ambientCG** | **CC0** | ✅ | 不需要 | 官方 FAQ 原文："All assets are released under the Creative Commons **CC0** license, making them free to use without attribution - even in commercial circumstances." **[读到]** https://ambientcg.com/ |
| **Kenney** | **CC0 1.0** | ✅ | 不需要 | 许可干净，但**风格是低多边形卡通风 → 不满足"足够仿真"**。**[二手]** |
| **Quaternius / Open HDRI** | CC0 | ✅ | 不需要 | 低多边形为主 **[二手]** |
| **three.js examples/models/gltf** / **glTF-Sample-Assets**（Khronos，★1166） | 仓库 MIT / **仓库无 license 字段**，但**每个模型自带授权** | 逐个查 | 逐个查 | **51 个模型里 0 个是乐器**；Khronos 样本亦无乐器模型 **[读到]** |
| **Sketchfab 付费标准许可** | 专有 | ✅（需购买） | **强制** | 原文要求署名形如 "[Imagery] supplied by [Licensor]"；**不得作为独立文件再分发**；**衍生品"主要价值在于该素材本身"时也不允许**（原文 2.2(c)）→ 把吉他模型做成产品核心展示**有法律风险**。**[读到]** https://sketchfab.com/licenses |
| **Sketchfab Editorial 素材** | 专有 | ❌ **禁止任何商业或推广用途** | — | 原文："cannot be used for any commercial or promotional use" → **直接出局** **[读到]** |
| **Sketchfab 上的 CC-BY / CC-BY-NC 素材** | 各自不同 | CC-BY ✅ / **CC-BY-NC ❌** | CC-BY 需署名 | 混合商店**必须逐个看 license 字段**；CC-BY-NC 是最常见踩雷点 **[推测]** |
| **PolyForm Shield 1.0.0**（notefall / fretboard-companion） | 非 OSI 开源 | ⚠️ 可商用，但**禁止分发 + 禁止做竞争产品** | 必须带 `Required Notice:` | **本产品直接命中 Noncompete**（§2.2）**[读到]** |
| **AGPL-3.0**（slophighway）/ **GPL-3.0**（pianoflow） | copyleft | 闭源 SaaS 会触发源码开放义务 | — | **禁止链入** **[读到]** |
| **无 LICENSE 文件**（piano-simulator / Guitar3D / guitar-studio / moonwave99/fretboard.js …） | 默认全版权保留 | ❌ | — | **默认无授权，任何复制都是侵权** **[读到]** |
| **用户自己拍的吉他照片贴图** | 用户所有 | ✅ | — | `ibrahimmdef/Guitar3D` 的「指板照片 → 4 点透视校正 → 贴到 3D 琴颈」是很好的低成本拟真思路，但**必须有用户授权** **[二手]** |
### 3.3 动态层
#### 3.3.1 音高 ↔ 弦振动频率映射

- 吉他（标准调弦 E–A–D–G–B–E）空弦基频：**E2 = 82.41、A2 = 110.00、D3 = 146.83、G3 = 196.00、B3 = 246.94、E4 = 329.63 Hz**；按 n 品后 `f = f_open × 2^(n/12)`（十二平均律）。**[推测]** 物理模型：把弦离散成 N 段，用**质量-弹簧链**求解一维波动方程；模态叠加 `y(x,t) = Σ_k A_k · sin(kπx/L) · e^(−t/τ_k) · cos(2π f_k t + φ_k)`，`f_k = k·f_0`。
#### 3.3.2 ★ 最容易忽略的硬约束：Nyquist —— 视觉上**不能**用真实频率摆弦

**[推测，但基于算术必然]** 60 fps 的采样率上限是 30 Hz。**E4 空弦基频 329.63 Hz 是可渲染上限的 11 倍**；最低的 E2（82.41 Hz）也超出 2.7 倍。若让弦按真实频率做像素级摆动，**看到的是时域混叠**（表现为缓慢、随机的乱晃），**比不动更像假的**。这是 3D 吉他最容易穿帮的地方。
**正确解法：把"音频真实振动"与"视觉振动"彻底解耦**—— ① **音频侧**：真实频率在 AudioWorklet 里做（Karplus-Strong 物理建模或采样合成），与视觉无关；② **视觉侧**只表达用户真正能感知的两件事：**振幅包络**（按弦给视觉阻尼 τ，E2 弦明显抖得久、E4 弦一碰就停，τ 与真实 τ 单调相关即可）+ **振动"模糊"**（把振幅映射到 6–12 Hz 的**视觉抖动频率**，远低于 30 Hz Nyquist 不混叠，配一个随时间衰减的高斯模糊/双影）+ **驻波形状**（混合第 1/2/3 泛音的 `sin(kπx/L)` 并随时间缓慢切换）；③ 结论：**用户看到"高频振动的模糊"而不是"可分辨的正弦"—— 这本身就是真实的视觉。**
钢琴同理：击弦的"琴槌回弹"是低频动作可真实模拟；琴弦振动（440–4186 Hz）在 88 键上完全不可见，**不要试图画**。
#### 3.3.3 按弦形变
**[推测]** 弦在品位处被手指下压 → 弦长由 `L` 变为 `L − d`（d = 该品位到弦枕的距离），并在品位处形成**折点**。实现上把弦几何按折点切成两段（或在 shader 里用"折点参数 u_break"对 x 做分段线性映射），折点处叠加**横向压入量**（正比于按压力度）。这个"折角"是玩家判断指法对错的最强视觉线索，**值得单独做**。
#### 3.3.4 手指落位

- 资产：`@webxr-input-profiles/assets` 的 `generic-hand` profile（MIT, Amazon 2019），25 关节/手，1360 顶点 / 2314 三角形，关节名与 `three/addons/webxr/XRHandMeshModel.js` 一致（§2.3）。**[读到]**。求解思路（参考 `piano-simulator` 的公开做法，**算法思路可借鉴、代码不可抄**）：**[二手]** ① 从腕到指尖**逐节裁剪弯曲量**直到指尖触到目标键/品格面；② 按**掌骨旋转**张开虎口；③ 指序不交叉（量手指长度用**腕为原点**而非世界坐标）；④ 拇指触达范围比其余手指短约 80 mm，需**单独目标偏移**；⑤ 音符超出舒适跨度时**抬腕**。
- **这是全项目最难的一块**（见 §7），建议分两期：一期用「抽象指示器」（发光圆点 + 指号数字 + 从弦到点的引导线），二期再做真手。
### 3.4 降级方案（低端机 / 移动端）

| 档 | 触发条件 | 材质与光照 | 几何 | 后处理 | 分辨率 |
|---|---|---|---|---|---|
| **L1 高** | 桌面独显 / M 系列 | PBR + clearcoat + anisotropy + RoomEnvironment IBL + 2048 阴影 | 全模型 + 6 根 16 边弦 + 25 键 + 手骨骼 | Bloom + GTAO + SMAA | 1080p, DPR ≤ 2 |
| **L2 中** | Iris Xe / M1 核显 | PBR（无 clearcoat）+ IBL + 1024 阴影 | 全模型 + 6 根 8 边弦 + 25 键 + 手骨骼 | Bloom（半分辨率）+ 无 AO + FXAA | 1080p, DPR = 1 |
| **L3 低** | 移动端 / 低端集显 / `hardwareConcurrency ≤ 4` | **`MeshLambertMaterial` 单张 albedo**、无 IBL、无阴影 | 6 弦降到**只渲染近侧 3 根**；25 键；**手改简化手型/静态图** | **全关**（直接 `renderer.render`） | 720p, DPR 0.75 |

- **运行时自适应**：开局测 2 秒 FPS（用 `three/addons/libs/stats.module.js` 或自研），低于 45 fps 自动降一档；另提供手动画质开关（低/中/高）。**降级顺序**（先降最不影响观感的）：AO → 阴影分辨率 → Bloom → 贴图分辨率 → 弦数/键数 → 材质复杂度 → 分辨率；**不要先砍 clearcoat**（它是"仿真感"的核心）。**[推测]** 移动端建议直接锁 L3 + 提示"桌面端体验更佳"。
## §4 交互与音频耦合
### 4.1 唯一时间源：`AudioContext`，且必须用 `getOutputTimestamp()`
**[读到]** MDN `AudioContext.getOutputTimestamp()` 原文：
> The **`getOutputTimestamp()`** method … returns a new `AudioTimestamp` object containing two audio timestamp values relating to the current audio context.
> - `contextTime`: The time of the sample frame currently being rendered by the audio output device (i.e., output audio stream position) …
> - `performanceTime`: An estimation of the moment when the sample frame corresponding to the stored `contextTime` value was rendered by the audio output device, in the same units and origin as `performance.now()`.
（https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/getOutputTimestamp，2021-04 起全浏览器可用，B Baseline）

**[读到]** MDN `AudioContext.outputLatency` 原文：
> provides an estimation of the output latency of the current audio context. This is the time, in seconds, between the browser passing an audio buffer out of an audio graph over to the host system's audio subsystem to play, and the time at which the first sample in the buffer is actually processed by the audio output device. **It varies depending on the platform and the available hardware.**

**[推测] 同步模型（可直接照抄）**：
```
每帧（rAF）：
  ts = audioCtx.getOutputTimestamp();            // {contextTime, performanceTime}
  songTime = ts.contextTime - startContextTime;  // 「用户此刻听到的声音」对应的谱面秒数
  leadMs  = performance.now() - ts.performanceTime;  // 当前渲染帧相对「已听到声音」的领先量
```
- **关键点**：`audioCtx.currentTime` 表示**已被调度到的位置**，比"听到的"超前一个 `outputLatency`（几十到几百毫秒）。**只看 `currentTime` 驱动 3D 动画 → 视觉会系统性早于听觉**，用户会觉得"手指没跟上声音"。→ **必须用 `getOutputTimestamp().contextTime`**；若视觉仍偏晚，用 `leadMs` 提前触发视觉事件。**[推测，基于上面两段一手定义直接推出]**
- **抖动处理**：帧间 `contextTime` 有亚毫秒抖动，**不要**重度低通（会引入漂移）；建议中值 + 轻微 lerp（α≈0.3）。
### 4.2 AudioWorklet 报时：需要，但**不是**驱动渲染的正确工具
**[读到]** MDN `AudioWorkletGlobalScope`：
> `currentFrame` — Returns an integer that represents the ever-increasing current sample-frame of the audio block being processed. **It is incremented by 128 (the size of a render quantum) after the processing of each audio block.**
> `currentTime` — Returns a double that represents the ever-increasing context time of the audio block being processed. It is equal to the `currentTime` property of the `BaseAudioContext` the worklet belongs to.

**[推测] 结论**：Worklet 侧能拿到**采样帧级**精度（每 quantum = 128 帧 @48 kHz ≈ **2.67 ms**）；但渲染循环在主线程，主线程用 `getOutputTimestamp()` 能拿到**同样精度**且**无跨线程消息延迟、无每 quantum 一次 postMessage 的开销**。→ **渲染同步用主线程 `getOutputTimestamp()`；Worklet 报时只在"需由音频侧精确触发 UI 事件"时用**，且**每 4 个 quantum 发一次**（≈10.7 ms @48 kHz）。**Worklet 的真正价值在别处**：Karplus-Strong 拨弦物理建模（真实琴弦音频）、实时输入电平分析（录音转录的输入端）。
### 4.3 延迟控制清单
| 手段 | 做法 | 效果 |
|---|---|---|
| `latencyHint` | `new AudioContext({ latencyHint: 'interactive' })`（默认） | 浏览器选最小延迟缓冲；`'playback'` 更稳但延迟大 |
| `outputLatency` / `baseLatency` | 读出来做首帧校准与补偿（§4.1） | 消除系统性偏移；`baseLatency` 用于诊断处理链自身缓冲 |
| 避免长 DSP 链 | 示范音走 `AudioBufferSourceNode` 直放，不串 5 个 `BiquadFilter` | 每级节点都加延迟 |
| 预调度 | 所有音符用 `source.start(t)` 精确排到时间轴，**不要** `setTimeout` | 消除 JS 定时器抖动 |
| 视觉提前量 | 视觉事件按 `leadMs` 提前触发 | 消除"画面对、声音慢"的错位 |
### 4.4 ★「点击 3D 指板上的某个位置 → 产生一个音」的实现路径
这是本产品的核心交互，完整链路 6 步：
1. **拾取**：`pointerdown` → `Raycaster.setFromCamera(ndc, camera)` → 与**不可见的指板平面代理**求交（**不要**对高模指板直接 raycast，见 §3.1.4）。
2. **坐标换算**：交点转到指板局部坐标 → `stringIndex = clamp(round((z - z0) / stringSpacing), 0, 5)`（垂直于琴弦方向）；`fretIndex = lookupFretByX(x)`（**变品距**，用预计算表二分，**不要**线性公式）；加 ±半品宽的**吸附容差**并对"按在品丝上"归一化。
3. **语义与判定**：`(stringIndex, fretIndex)` → 查谱面**目标指法表**得期望 MIDI 音高。**练习模式**：命中 → 发声 + 绿色高亮 + 进度推进；未命中 → 红色抖动 + 错误提示音（**不发目标音**，否则用户学会"乱点"）。**自由模式**：直接发声。
4. **发声**：优先**采样播放**（SoundFont / 自有采样库，既有调研已列 `soundfont-player` / `webaudiofont`）；无采样时用 **Karplus-Strong**（AudioWorklet，参考 `fretboard-companion` 的公开做法）或 `tone.js`。
5. **同时驱动 3D**：不等音频真正响，**立即**让该弦进入「振动 + 发光 + 折点形变」状态（用户主动触发，几十毫秒延迟无感）。
6. **表现层**：若目标音被相机裁掉，需**自动调整相机**（drei 的 `<Bounds>` / `camera-controls`）保证目标可见。
### 4.5 示范音播放时的音画统一（最省事的架构）
**[推测] 强烈推荐：不要写"播放器 → 事件通知 3D"的双向同步，而是"一份事件表 + 一个时间基准"。**
```
MusicalScore（既有 IR）→ { midi, onset, duration, string, fret, finger }
                          ↓ 同一个数组喂给两处
        ┌─────────────────┴─────────────────┐
   音频侧                            3D 侧
   AudioBufferSourceNode             每帧用 songTime 查询
   .start(t0 + onset)                「当前有哪些音在响」
                                     → 查表得当前振动集合 → 更新 uVibAmp[6] / 键的按下矩阵
```
- **好处**：天然音画同步（同一个 `songTime`），无需任何补偿逻辑；支持 seek / 变速（改 `t0` 与 `playbackRate`）而不必重新实现 3D 时间轴。
- **代价**：3D 侧需要"当前时间 → 应发声集合"的查询（用**按 onset 排序的数组 + 双指针游标**，O(1) 摊还）。
### 4.6 手指落位的实时反馈
**[推测]** 用户点击后，3D 侧要同时表达**该按哪根弦的第几品、用哪根手指**：① 该品丝发光；② 该弦上出现一个**指号标记**（1–5 或 p/i/m/a/c）；③（高级）MIT 手骨骼从当前位置平滑移到该位置（IK 用 §3.3.4 的接触求解）。「手移到目标位」用 **0.15–0.25 s 的 ease-out** 补间，不要瞬移（瞬移会显得是贴图而非 3D）。
## §5 性能预算
### 5.1 预算总账（1080p @ 60fps）**[推测，基于算术与公开渲染成本模型，非实测]**
```
60 fps → 16.7 ms/帧
  − React/VexFlow 重绘 + 音频调度 + GC 预留      4.0 ms
  ────────────────────────────────────────────
  = three.js 可用                                12.7 ms
```
**填充率是瓶颈，不是 draw call。** 1080p = 2.07 Mpixel；「PBR + IBL + 1 盏投影平行光 + normal map」的片元着色器成本约是简单 Lambert 的 **4–6 倍**；必然有 overdraw（琴身自遮挡 + 阴影贴图 + 半透明标记），按 **2× overdraw** 估 → 4.1 Mfragment/帧 → 推算 Iris Xe 级核显 ≈ **6–10 ms**，M1 ≈ **3–5 ms**。
→ **结论 1**：1080p 下基础 pass 已吃掉大半预算，**后处理最多 1–2 个全屏 pass**；**结论 2**：必须 `setPixelRatio(1)`（L1 桌面可 1.5–2），否则 2× DPR 让像素数 ×4 → 掉到 30fps。
### 5.2 明确的「够用 / 超标」分界表
| 指标（用 `renderer.info` 实时读） | 够用(1080p60) | 舒适 | 超标（开始掉帧） |
|---|---|---|---|
| `info.render.calls` | ≤ 60 | ≤ 25 | > 150 |
| `info.render.triangles` | ≤ 400 k | ≤ 150 k | > 1.5 M |
| `info.memory.textures` / `geometries` | ≤ 24 / ≤ 40 | ≤ 12 / ≤ 20 | > 64 / > 100 |
| 纹理显存（估算） | ≤ 128 MB | ≤ 64 MB | > 256 MB |
| 全屏后处理 pass 数 | ≤ 2 | 1 | ≥ 4 |
| 阴影贴图 | 1 张 1024²–2048² | 1 张 1024² | 多张 / 级联 |
| Render target（MRT） | 1 | 1 | ≥ 2 |
| JS 每帧耗时（主线程） | ≤ 6 ms | ≤ 3 ms | > 10 ms |
| 实际像素数 | ≤ 2.07 M（1080p, DPR1） | 1.5 M | > 3 M |

**[读到]** 上述字段确实存在：`info.render.calls/.triangles/.points/.lines`、`info.memory.geometries/.textures`、`info.programs`（src/renderers/webgl/WebGLInfo.js）；`three/addons/libs/stats.module.js` 提供 FPS/DrawCall 面板。**[读到]**
### 5.3 本项目的实际资产账
| 对象 | 三角面 | draw call |
|---|---|---|
| 琴体 + 琴颈 + 指板 mesh | 30 k | 1–2 |
| 品丝 ×24 + 弦钉/旋钮 ×6（各一个 InstancedMesh） | 5.8 k | **2** |
| **琴弦 ×6（合并 1 geometry，shader 位移）** | 4.6 k | **1** |
| 钢琴白键 ×25 / 黑键 ×17（各一个 InstancedMesh） | 5 k | **2** |
| 手骨骼 ×2（MIT `generic-hand`）+ 指法标记（InstancedMesh）+ 地面 | 7.6 k | **4** |
| **合计** | **≈ 55 k 三角形** | **≈ 10 draw calls** |
| 阴影 pass（1 张 2048²）+ 后处理（Bloom + Output） | 重复一次 | +1–2 / +1–2 |

→ 相对 §5.2 的预算，这是一份**"轻到不能再轻"的场景**。**[推测]** **性能风险 100% 不在几何，而在：① 分辨率/像素比；② 后处理 pass 数；③ 贴图显存；④ 阴影贴图分辨率。** → **省下的预算应该花在 clearcoat / anisotropy / 2K 贴图 / 2048 阴影上，比多几万三角形值得多。**
### 5.4 实现约束（可直接写进代码规范）
- `renderer.setPixelRatio(Math.min(devicePixelRatio, tier==='high' ? 2 : 1))`；`new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })`
- 阴影：单张 2048²（高中档）/1024²（低档），`PCFSoftShadowMap`；贴图 albedo/normal/ORM 各 ≤ 1024²（低档 512²），用 `KTX2Loader` + Basis（GPU 压缩，显存 ~1/4 且免运行时解压）
- 几何压缩：`DRACOLoader` 或 `MeshoptDecoder`（`three/addons/libs/meshopt_decoder.module.js` 存在）**[读到]**
- 后处理上限：**Bloom（半分辨率）+ OutputPass**，**AO 只在 L1 开**且优先 `GTAOPass`；自适应可用 drei 的 **`PerformanceMonitor`** 与 **`AdaptiveDpr`**（10.7.9 core index 中确有导出 **[读到]**），或自研 2 秒滑窗测 FPS 分档
- **不要** `powerPreference: 'low-power'`；**L2/L3 不要**开 MSAA（改 FXAA，MSAA 4× 让带宽 ×4）**[推测]**
### 5.5 移动端
**[推测]** 移动 GPU（Adreno 6xx / A15+）在 1080p 全 PBR 下通常只有 **30–45 fps**（热控更低）。建议**默认 720p 画布 + DPR ≤ 1.5 + L3 材质 + 无后处理**，3D 画布高度限制在页面 60%（像素量砍到 1/3）。→ **建议首发不做移动端 3D**，只做桌面；移动端保留谱面 + 2D 指法（既有 SVG 指板）。这与"用户要 3D"不冲突（3D 版面只在桌面呈现）。**[推测，需与用户确认]**
### 5.6 WebGPU 的位置
**[推测]** WebGPU 理论上有更好的 fill rate，但：three 的 **WebGPU 后处理生态明显弱于 WebGL**（`webgpu_postprocessing_*` 是 TSL 节点，示例与成熟度都低于 WebGL 的 26 个后处理示例 **[读到]**）；核显（尤其 Intel Xe）上 WebGPU 的成熟度与性能优势尚不明确；NodeMaterial **只能**用于 WebGPURenderer **[读到]** → WebGL 与 WebGPU 材质代码不能共用。→ **首发锁定 `WebGLRenderer`（WebGL2），WebGPU 放 v2 再评估。**
## §6 与 React + 既有谱面视图的融合
### 6.1 React 版本 ↔ R3F 版本矩阵（npm peerDependencies 一手核实）
| React | @react-three/fiber | @react-three/drei | @react-three/postprocessing | three | 状态 |
|---|---|---|---|---|---|
| **18.x** | **8.18.0**（peer `react: >=18 <19`，2025-02-19） | **9.122.0**（peer `react: ^18`, `r3f: ^8`，2025-02-19） | **2.19.1**（peer `react: ^18`, `r3f: ^8`，2025-01-23） | `>=0.137` | **v8 线自 2025-02 起冻结**（21 个月无发版） |
| **19.x** | **9.8.2**（peer `react: >=19 <19.4`，2026-10-14） | **10.7.9**（peer `react: ^19`, `r3f: ^9`，2026-09-25） | **3.2.2**（peer `react: ^19`, `r3f: >=9.7.0`） | `>=0.159` | **活跃**：fiber 一年 133 版、drei 一年 9 版 |

三者均 **MIT**。**[读到]** → **建议选 React 19 + R3F v9 线**；代价是**必须把 React 锁在 `19.0–19.3`**（peer 上界 `<19.4`），升 React 要同步升 R3F。
### 6.2 到底要不要用 `@react-three/fiber`？
| | **A. R3F（声明式）** | **B. 裸 three.js（命令式）** |
|---|---|---|
| 依赖 | fiber 58 KB gzip + drei（整包 521 KB gzip，tree-shaking 后远小于此 **[推测]**） | **0**（只加 three 本体 186 KB gzip） |
| 场景组织 | JSX 声明场景图 | 手动 `scene.add` / **必须自己写 `dispose`**（否则 Vite HMR 泄漏显存） |
| 每帧动画 | 必须走 `useFrame` + ref（**不能** setState） | 直接在 rAF 循环里写 |
| 现成能力 | drei 的 `Environment`、`Text`（troika SDF 文字，**指法数字**）、`Html`、`ContactShadows`、`Bounds`、`Center`、`Stats`、`PerformanceMonitor`/`AdaptiveDpr`（**画质自适应**）、`CameraControls`、`GizmoHelper`、`Lightformer`、`Preload`、`Instances` —— **[读到]** 全部存在于 drei 10.7.9 core index | 要自己实现上述每一项 |
| 版本耦合 | R3F v9 ↔ React 19 ↔ three ≥0.159 三方锁定 | three 独立升级 |
| 适合 | 场景会长大（多乐器、编辑器交互） | 场景固定（就是一台琴 + 一副键盘） |

**[推测] 本报告倾向 B（裸 three.js），只借 A 的两个零件**：① **3D 文字（指法数字 1–5 / p·i·m·a）** → 直接用 **`troika-three-text`**（drei 的依赖，MIT；SDF 文字任意缩放不糊，是 3D 指法标记的关键）；② **HDRI/IBL** → 用 three 自带 `RoomEnvironment`（§3.2.2），连 drei 的 `<Environment>` 都不需要；③ **画质自适应** → 自写 20 行（`performance.now()` 滑窗测 FPS）比引入 drei 更可控。**理由**：本项目 3D 场景**结构固定**，核心逻辑是 **per-frame 命令式更新**（弦 uniform、按键矩阵、IK），这些在 R3F 里**同样要绕到 `useFrame` + ref**，declarative 收益接近零，却要背上 React 版本耦合与 drei 依赖树。
**[推测] 若最终采用 R3F**，两条纪律：① **per-frame 数据绝不进 React state**（`songTime`、振幅、按键矩阵一律走 ref / zustand transient update）；② React 只负责"结构"，每帧的东西全在 `useFrame` 里原地改。
### 6.3 谱面（VexFlow SVG）与 3D 乐器在同一页面的布局
推荐桌面布局（CSS Grid，无框架依赖）：顶栏（曲名/调号/速度/播放控制/画质档位）→ 左侧**谱面区**（可滚动；五线谱 VexFlow SVG + 简谱 + 播放光标跟随滚动）｜ 右侧**3D 乐器区**（固定尺寸 canvas；吉他指板或钢琴键盘 + 当前音符高亮 + 手指落位）→ 底部判定条（答对/答错 / 连击 / 段落进度）。

**实现要点**：① **3D 画布尺寸必须有确定值**（父容器给明确 `width/height` 或 `aspect-ratio`，3D 侧用 `ResizeObserver` 同步）→ 否则画布在 grid 里塌成 0 高；② **指针事件不打架**：SVG 列与 canvas 列**并列不重叠**天然不冲突，若做"3D 悬浮在谱面上"的叠加模式则 canvas 必须 `pointer-events: none`，否则吃掉谱面点击；③ **滚动同步**：谱面自动滚动到播放位置，**3D 相机保持不动**（乐器是固定视角的教具，相机乱动会让人晕），只有"点击谱上的音 → 3D 定位"时才做一次**短促的相机聚焦**；④ **状态总线**：轻量 store（zustand，MIT，drei 也依赖它；或 Context + `useSyncExternalStore`）承载 `{songTime, currentNoteIds, targetFingering, lastHit, qualityTier}`，**3D 侧不订阅 `songTime`**（自己在 rAF 里读 `getOutputTimestamp()`），**谱面侧用 10–20 Hz 定时器**读时间触发高亮；⑤ **★ 谱面高亮必须"只改 class / style，绝不重建 SVG"**（VexFlow 重建整页 SVG 是既有调研 `02-staff-notation-rendering.md` 已确认的性能热点）→ 用 `element.addClass()` / 改 `style`，播放光标用绝对定位的独立 DOM 元素；⑥ SVG 是矢量、canvas 用 `setPixelRatio` → **混排无清晰度落差**（意外的好处）；⑦ 谱面与 3D 共用同一套颜色语言（当前音=琥珀、正确=绿、错误=红）。
### 6.4 构建与类型
- **three 的 `exports` 已支持子路径**（`./addons/*`、`./webgpu`、`./tsl`、`./examples/jsm/*`）→ Vite 直接 `import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'`，无需 `?url` hack。**[读到]**
- **TypeScript**：three 本体**不带类型**；`@types/three` **0.187.0 与 three 0.187.0 同日同版本**，其 `exports` 映射与 three 一致（`./addons/* → ./examples/jsm/*`），包内 **430 个 `examples/jsm` 类型文件**已覆盖 `RoomEnvironment`/`WebGPURenderer`/`postprocessing/*`/`GLTFLoader`/`DRACOLoader`/`KTX2Loader`/`InstancedMesh`/`MeshPhysicalMaterial`/`XRHandMeshModel`/`SkeletonUtils`。**[读到]** → **规则：`three` 与 `@types/three` 锁同一版本号**，CI 加一致性检查；`tsconfig.moduleResolution` 需为 `"bundler"` 或 `"node16"`（否则 `three/addons/*` 类型解析不到）**[推测]**
- **Draco / KTX2 解码器**在 `three/addons/libs/draco/`、`three/addons/libs/basis/`、`meshopt_decoder.module.js` 包内 **[读到]**，但**解码器 wasm/js 要复制到 `public/`** 并 `DRACOLoader.setDecoderPath('/draco/')`（生产环境不要从 CDN 取）；**模型放 `public/models/`**（`GLTFLoader` 需要 URL；`import url from './x.glb?url'` 亦可，但 `public/` 更省事、利于 CDN 分发与缓存）。
### 6.5 与既有调研的衔接（不重复）
- 既有 `04-web-stack-and-fingering.md` 已定：钢琴键位用 **react-piano**（2D SVG）、吉他指板**自研 SVG** → **本次 3D 需求是对该结论的替换/升级**：钢琴键位改为 **3D 键盘**（react-piano 降级为移动端/低端机 fallback）；吉他指板保留自研 SVG 作为**2D 降级版**，新增 3D 指板为主视图。因用户要求"乐器必须是 3D 实时渲染"，**2D SVG 版不能作主视图**，只能是降级路径。**[推测]**
- 既有 `02-staff-notation-rendering.md` 已定 VexFlow 5.2.0；§6.3 第 ⑤ 条与该报告的"逐音符 `getBoundingBox()` / `drawPointerRect()` / `addClass`"能力一致，可直接复用。**[二手，指向上述本地报告]**
## §7 风险与未解问题
### 7.1 风险登记表
| ID | 风险 | 等级 | 触发条件 | 缓解 |
|---|---|---|---|---|
| R1 | **没有可商用的仿真 3D 乐器资产** | **高** | 需要真实造型的吉他/钢琴 | 缩小范围到"指板/键位 3D"；用照片透视校正 trick；外包 |
| R2 | **PolyForm Shield Noncompete 命中** | **高（法律）** | 复制 `notefall` / `fretboard-companion` 代码 | **只读不抄**；功能等价则独立重写 |
| R3 | **Sketchfab 素材许可不允许做产品核心展示** | 中（法律） | 用付费素材做主视觉 | 只用 CC0（Poly Haven / ambientCG / Quaternius）或自建 |
| R4 | **AGPL/GPL 项目被误链入** | 中（法律） | 抄 `slophighway`(AGPL-3.0) / `pianoflow`(GPL-3.0) | 建依赖许可白名单 + CI 检查 |
| R5 | **手指 IK 做不出"像手"的效果** | 高 | 用户要求"看到手指落位" | 两期交付（一期标记，二期真手）；真手失败时降级为"发光品丝 + 指号 + 引导线" |
| R6 | **音画不同步**（视觉早/晚于听觉几十毫秒） | 中 | 只用 `currentTime` 驱动动画 | 用 `getOutputTimestamp().contextTime` + `outputLatency` 补偿（§4.1） |
| R7 | **拾取不准**（点第 2 品却判为第 3 品） | 中 | 直接 raycast 高模 | 平面代理 + 变品距查找表 + 半品宽吸附容差 |
| R8 | **VexFlow 重绘与 3D 抢主线程** | 中 | 谱面每帧重建 SVG | 谱面高亮降频到 10–20 Hz 且只改 class；3D 侧不订阅 React state |
| R9 | **移动端掉帧/发热** | 中 | 在手机上跑 PBR+后处理 | 首发不做移动端 3D；提供 2D 降级 |
| R10 | **iOS Safari 的 AudioContext 需用户手势解锁** | 低-中 | iOS 上首次播放无声音 | 播放按钮即用户手势；处理 `state === 'suspended'` |
| R11 | **three 与 @types/three 版本漂移** | 低 | 依赖自动升级 | 锁同版本 + CI 校验（§6.4） |
| R12 | **「足够仿真」无客观验收标准** | 中 | 交付时用户说"不够真" | 早期让用户看 2–3 个风格样片（A/B 定调）；把"清晰度/金属感/漆面反光/弦的粗细"列为可勾选验收项 |
### 7.2 未解问题（必须由需求方或后续调研回答）
1. **【范围，最高优先】「乐器 3D」= 整把吉他/整台钢琴，还是只有指板/键位？** 决定美术工作量相差 5 倍以上。默认建议：**只做 3D 指板 + 3D 键盘（带简化的琴体/琴壳轮廓）**。
2. **吉他的具体型号？**（古典 / dreadnought / 缺角 / 电吉他）→ 决定琴体几何、弦距、品位宽度、音高对应（**电吉他还涉及降半音/降全音调弦**）。
3. **3D 模型的来源？** 自建（Blender）/ 外包 / 开源采购 / 用户上传照片贴图？→ 决定成本与排期。
4. **「示范音」的音色来源？** 既有调研已定 `soundfont-player` / `webaudiofont`（SoundFont）；但**吉他的音色**（钢弦/尼龙/电吉他）需额外采样库，或用 Karplus-Strong 实时合成（成本/音质取舍）。
5. **指法是"给答案"还是"练判断"？** 若要求用户自己判断按哪根弦哪一品 → 需要**首调/固定调**、**调弦**、**变调夹**等设置 UI，且判定逻辑要接受"多个正确答案"（同一音高多种按法），会显著影响 §3.1.4 拾取与 §4.4 判定设计。
6. **3D 里要不要出现"人"？**（手 + 手臂？还是只有手？）影响资产量与 IK 复杂度。
7. **是否需要支持 VR/WebXR？** 本报告按"不需要"处理。
8. **移动端是否必须有 3D？**（§5.5 建议首发不做，需产品确认。）
9. **是否需要"真实"物理的拨弦音频与视觉严格一致**（同一套物理模型同时产出声音与图像）？若需要 → 音频与视觉共用一个 AudioWorklet 物理模型，工作量显著上升但一致性最好。**[推测]**
## §8 推测清单（本报告中所有非一手证据的判断）

> 以下条目**没有**一手来源支撑，是本人的推断，读时请按"待验证"对待。

**§1 引擎**：① three 约每月一个小版本（由 0.17x→0.18x 节奏与 `@types/three` 同步发版推断）；② three gzip 186 KB 是"全量不裁剪"数字，按需引入后约 150–180 KB；③ Babylon API 面更大、资料量远小于 three，其 GUI 是 2D overlay 不适合做 3D 场景内标注；④ PlayCanvas 是"编辑器驱动"范式，与自研 3D 乐器组件不匹配。

**§2 项目**：⑤ 我们的产品与 `notefall` / `fretboard-companion` 会被认定为"竞争产品"（Shield Noncompete 适用性）—— **需法务确认**；⑥ Kenney / Quaternius 均为 CC0 且风格为低多边形。

**§3 仿真清单**：⑦ SDF/raymarching 对硬表面乐器无收益且难以精确拾取；⑧ 6 根弦合并成 1 geometry + per-vertex 属性 + shader 位移，是兼顾 draw call 与独立振动/高亮的最佳解；⑨ 钢琴键的 pivot 在后端而非中心，白键/黑键各一个 InstancedMesh 即可；⑩ 必须用不可见平面代理做拾取；⑪ `f = f_open × 2^(n/12)`，标准调弦 EADGBE 空弦基频 82.41/110/146.83/196/246.94/329.63 Hz；⑫ **Nyquist 结论：60 fps 无法表现 82–330 Hz 的弦振动，视觉必须用"包络 + 模糊 + 驻波形状"表达** —— **全文最关键的一条推断，建议实现前用小 demo 验证观感**；⑬ 按弦形变 = 弦长缩短 + 品位处折点 + 横向压入量；⑭ 手指 IK 的五步接触求解（逐节裁剪、掌骨旋转、指序不交叉、拇指单独偏移、超距抬腕）来自 `piano-simulator` 公开 README 描述，**思路可借鉴、代码不可抄**；⑮ 三档画质参数与降级顺序（AO → 阴影 → Bloom → 贴图 → 弦数/键数 → 材质 → 分辨率），**不先砍 clearcoat**；⑯ Sketchfab 上 CC-BY-NC 是最常见踩雷点。

**§4 音频耦合**：⑰ 必须用 `getOutputTimestamp().contextTime` 而非 `currentTime`，否则系统性偏差 = `outputLatency`（几十到几百 ms）；⑱ 视觉时间不做重度低通，建议中值 + 轻微 lerp(α≈0.3)；⑲ Worklet 报时每 4 个 quantum 发一次（≈10.7 ms @48 kHz）足够；⑳ 拾取时对弦做"点到线段距离"判定 + 阈值兜底以解决弦间歧义；㉑ "一份事件表 + 一个时间基准"优于事件通知式同步；㉒ 手部移动用 0.15–0.25 s ease-out 补间。

**§5 性能**：㉓ 1080p 全 PBR + 2× overdraw 在 Iris Xe 上 ≈ 6–10 ms、M1 ≈ 3–5 ms；㉔ 本场景最终 ≈ 10 draw call / ≈ 55k 三角形（按 §3.1 方案估算）；㉕ L2/L3 关 MSAA 改 FXAA，KTX2 显存约 1/4；㉖ 移动 GPU 在 1080p 全 PBR 下通常 30–45 fps；㉗ 核显上 WebGPU 的性能优势尚不明确。

**§6 融合**：㉘ 本项目 3D 场景结构固定 → 裸 three.js 比 R3F 更合适，drei 经 tree-shaking 后实际体积远小于 bundlephobia 的 521 KB；㉙ `tsconfig.moduleResolution` 需为 `bundler`/`node16` 才能解析 `three/addons/*` 的类型（依据是 `@types/three` 与 `three` 的 `exports` 映射完全一致）；㉚ 建议把既有"钢琴键位用 react-piano、吉他指板自研 SVG"的结论降级为移动端 fallback。

**§0 计划**：㉛ M1–M4 的人周估算（M1–M3 约 3–5 人周，M4 二期约 2–4 人周）与 3D 资产 1–3 人月估算。
### 附：本文引用的主要来源

- three.js 仓库（https://github.com/mrdoob/three.js）：`README.md` / `LICENSE` / `examples/files.json` / `examples/jsm/environments/RoomEnvironment.js` / `src/renderers/webgpu/WebGPURenderer.js` / `src/materials/MeshPhysicalMaterial.js` / `src/objects/InstancedMesh.js` / `src/renderers/webgl/WebGLInfo.js` / wiki `Migration-Guide.md`
- npm registry：`three` / `@babylonjs/core` / `playcanvas` / `oasis3d` / `@tresjs/core` / `@react-three/fiber` / `@react-three/drei` / `@react-three/postprocessing` / `@types/three`；MDN：`getOutputTimestamp()` / `outputLatency` / `AudioWorkletGlobalScope`
- 资产许可：https://polyhaven.com/license · https://ambientcg.com/ · https://sketchfab.com/licenses · https://polyformproject.org/licenses/shield/1.0.0/（本次网络不可达，条款原文取自 `ekkx/notefall` 的 `LICENSE.md` 一手副本）；项目盘点：GitHub Search API + 各仓库 `README.md` / `LICENSE` / `package.json` 一手文件
