# 02 · 五线谱渲染技术选型调研

调研日期：2026-11-18。只读调研，未安装任何东西、未修改已有工程文件。
产品背景：录音 → 自动转录 → **五线谱 + 简谱双谱面** → 极简谱面编辑器（改音高/时值/删音）→ 逐音指法（吉他指板 / 钢琴键位）。
首发吉他 + 钢琴，复调输入。转录内核 Rust（已定），渲染层语言待选（本文要回答的问题）。

**证据分级标注约定**（全文遵守）：
- `[读]` = 本轮实际读到一手文件/官方文档原文（附 URL）
- `[二手]` = 他人转述、搜索结果摘要，未核对一手原文
- `[推测]` = 我的推断，无直接证据
- `[查无]` = 主动查证但未找到，明确写"查无此事"

> 状态：**进行中**。每查完一条即追加更新，不攒到最后。

---

## 0. 核心结论（待填，随调研滚动更新）

_待填_

## 1. 推荐方案与备选取舍（待填）

_待填_

## 2. 逐条证据

### 2.1 Verovio（线索 1）—— 线索基本证实，且比预期更强

仓库：`rism-digital/verovio`，**默认分支是 `develop` 不是 `main`**（本轮实测；用 `main` 取 raw 会 404）。
C++20，979 stars，`pushed_at = 2026-11-18T08:44:33Z`（调研当天仍在推送），未 archived。`[读]`
来源：https://api.github.com/repos/rism-digital/verovio

#### 2.1.1 许可证：LGPL-3.0，**已读原文** `[读]`

- `COPYING.LESSER` = **GNU LESSER GENERAL PUBLIC LICENSE Version 3, 29 June 2007**，7651 字节，全文读到。
  https://raw.githubusercontent.com/rism-digital/verovio/develop/COPYING.LESSER
- `COPYING` = **GNU GENERAL PUBLIC LICENSE Version 3**，35148 字节。
  https://raw.githubusercontent.com/rism-digital/verovio/develop/COPYING
  这是 LGPLv3 的标准双文件布局：LGPLv3 本身是「GPLv3 + 额外许可」，所以必须同时附 GPL 正文。
  **不是「GPL 与 LGPL 二选一」，也不是双许可。**
- README 明写：「Verovio is available under the LGPL license (see COPYING and COPYING.LESSER)」。`[读]`
  https://raw.githubusercontent.com/rism-digital/verovio/develop/README.md
- npm 包 `license` 字段 = **`LGPL-3.0-only`**（注意 `-only`，不是 `LGPL-3.0-or-later`）。`[读]`
  https://registry.npmjs.org/verovio

**对商用的含义**（LGPLv3 原文第 4 节「Combined Works」）：
- **可以闭源商用**。把 Verovio 当库链接/调用，你自己的应用代码不必开源。这是 LGPL 与 GPL 的关键差别。
- 代价是三条义务：(a) 显著声明用了 Verovio 且它受 LGPL 保护；(b) 随产品附上 LGPLv3 + GPLv3 正文；
  (c) **必须让用户能替换/修改 Verovio 本身并重新组合运行**（LGPLv3 §4(d)(0) 提供「Minimal Corresponding Source」+ 允许反向工程以调试修改）。
- **WASM 场景是本轮最需要法务确认的点**：`.wasm` 是静态链接进你的 JS bundle 的产物。
  LGPLv3 §4 要求「允许用户重新链接/替换库」。对 WASM 而言，通行做法是
  **把 verovio 的 wasm + 其 JS 胶水层作为独立可替换文件发布（不要 rollup 进单一不可分割 bundle），并公开对应版本的 Verovio 源码获取途径**。
  `[推测]` —— 这是我对 LGPLv3 条文适用于 WASM 的解读，**不是 Verovio 官方的书面立场，本轮未找到官方 WASM-LGPL 指引**。
- 另需注意：Verovio 内嵌了 humlib / MidiFile / pugixml / jsonxx / miniz-cpp / tuning-library（README 表格 `[读]`），
  仓库有 `THIRD_PARTY_NOTICES.md`。**这些内嵌库各自的许可证尚未逐个核对**，列入未解问题。

#### 2.1.2 WASM 是官方维护的，npm 包名就是 `verovio` `[读]`

仓库内有 **`emscripten/` 一级目录**，含 `buildToolkit`、`buildNpmPackage`、`exports.txt`、`npm/`（完整 npm 工程：
`package.json`、`rollup.config.mjs`、`src/verovio-toolkit.js`、`src/types/*.d.ts`、`test/`）。
即 **WASM 构建与 npm 发布脚本都在主仓库里，不是第三方打包**。
来源：https://api.github.com/repos/rism-digital/verovio/git/trees/develop?recursive=1

npm 实测（https://registry.npmjs.org/verovio）：

| 项 | 值 |
|---|---|
| 包名 | **`verovio`** |
| latest | **6.4.1**，发布于 **2026-11-03** |
| 版本总数 | 69（近期序列 5.7.0 → 6.0.0 → 6.0.1 → 6.1.0 → 6.2.0 → 6.3.0 → 6.4.0 → 6.4.1） |
| 首次发布 | 2019-01-21 |
| license | `LGPL-3.0-only` |
| 运行时依赖 | **无**（`dependencies = null`） |
| main | `dist/verovio-toolkit-wasm.js` |
| types | `dist/types/index.d.ts`（**自带 TS 类型**） |

exports 子路径（**同一包内提供多种构建**）：
- `"."` → `dist/verovio-toolkit-wasm.js`（默认 WASM 版）
- `"./esm"` → `dist/verovio.mjs` / `verovio.cjs`
- `"./wasm"` → `dist/verovio-module.mjs`
- `"./wasm-hum"` → `dist/verovio-module-hum.mjs`（**启用 Humdrum 的构建**）

官方 book 也直接引用 `https://www.verovio.org/javascript/develop/verovio-toolkit-wasm.js`。`[读]`

#### 2.1.3 输入格式：MEI 原生，MusicXML/ABC/Humdrum/PAE/MuseData/EsAC/CMME 为转换 `[读]`

来源：https://book.verovio.org/toolkit-reference/input-formats.html

- **MEI 是唯一原生格式**，支持 MEI 2013 起的所有版本（旧版自动 upgrade）。
- MusicXML：**两个导入器**——① 直接 MusicXML→MEI（默认，`-f xml`）；② MusicXML→Humdrum→MEI（`-f musicxml-hum`）。
  **② 只在构建时启用 Humdrum 才有；JS 默认构建不含**，须用 `wasm-hum` 变体。命令行与 Python 默认启用 Humdrum。
- 支持压缩 MXL，但 JS 侧必须用 `loadZipDataBuffer()` / `loadZipDataBase64()`，不能用 `loadData()`。
- **ABC 导入器官方列出的已知限制（原文）**：
  > * Tuplets are not supported
  > * User defined symbols are not supported
  > * **Multi-voice music is not supported**

  → **ABC 路线对本产品（复调输入）直接出局**。这是本轮推翻的一条隐含假设。
- **MEI 往返会丢数据（原文）**：
  > When loading MEI data into Verovio and outputting MEI, elements that are not supported by Verovio will be ignored.
  > This means that they are not loaded into memory and will not be preserved in the MEI output.
  > This includes the element themselves, but also any descendant they might have.

  → **不能把 Verovio 的 `getMEI()` 当作无损持久化格式**。自定义 IR 必须独立保存，见 §4。

#### 2.1.4 输出 SVG，且**逐音符可定位/可高亮——刚需完全满足** `[读]`

来源：https://book.verovio.org/interactive-notation/css-and-svg.html

官方原文：「One key feature of Verovio is that it **preserves the structure of the MEI in the SVG output**」。
MEI `<chord xml:id="c1"><note/><note/></chord>` → SVG：

```
<g class="chord" id="c1">
  <g class="note"/>
  <g class="note"/>
</g>
```

即 **MEI 元素名 → SVG `@class`，MEI `@xml:id` → SVG `@id`**。三条可直接用的能力：

1. **CSS/DOM 高亮单个音**：`document.querySelectorAll('g.rest')`、`el.style.fill = "dodgerblue"`；
   官方教程还给了 `@keyframes pulse` 脉冲动画示例。
2. **`svgAdditionalAttribute` 把 MEI 属性投影成 `data-*`**（官方示例）：
   ```js
   { svgAdditionalAttribute: ["note@pname", "note@oct"] }
   ```
   → `<g class="note" data-pname="c" data-oct="5"/>`，于是可以
   `document.querySelectorAll('g[data-pname="c"][data-oct="5"]')`。
   **这对「按音高亮指板/键位」是现成通路**：DOM 里直接按音高选中，不必自己维护 id↔pitch 映射。
3. **`getElementAttr(xmlId)`** 返回该元素**全部 MEI 属性的 JSON**（含 Verovio 不支持/不使用的属性）。
   注意：**它返回的是 MEI 属性，不是屏幕包围盒**（本轮读了 d.ts 与官方文档，两处一致）。
   屏幕坐标要走 DOM `getBBox()`（标准 SVG API），或 `getPageWithElement(xmlId)` 定位页号。

官方默认注入的 CSS 里已含 **`g.cursor {fill:dodgerblue}`、`g.cursor.chord {fill:limegreen}`、`g.fing {font-weight:bold}`**
（在 input-formats 页每个动态示例的 SVG 里都能看到）→ **播放光标与指法字形是一等公民**。`[读]`

#### 2.1.5 **意外强证据：Verovio 自带完整的 MEI 编辑器 API**（原任务未提及）`[读]`

`emscripten/npm/src/types/EditorTypes.d.ts`（8578 字节，全文读到）定义了 `EditorAction` 联合类型，
`verovio-toolkit.d.ts` 暴露 `edit(editorAction: EditorAction): boolean` / `editInfo()` / `editStatus()` / `editResponse()`。
**且这些符号确实在 WASM 导出表里**（`emscripten/exports.txt`）：
`_vrvToolkit_edit`、`_vrvToolkit_editResponse`、`_vrvToolkit_editStatus`、`_vrvToolkit_select`、`_vrvToolkit_getElementAttr`。
C++ 侧实现文件：`src/editortoolkit.cpp`、`src/editortoolkit_cmn.cpp`（CMN = Common Music Notation，即五线谱）、
`src/editortoolkit_neume.cpp`、`src/editortoolkit_shared.cpp`。

**与本产品「极简编辑器」需求逐项对上**：

| 产品需求 | Verovio 现成 EditorAction |
|---|---|
| **改音高** | `updatePitch { elementId, pname?, oct?, accid?, midi? }` |
| **改时值** | `set { elementId, attribute, value }`（改 `@dur`/`@dots`）；插入侧有 `insertCursorByDur { dur, dots? }` |
| **删音** | `delete { elementId, backspace? }` |
| 加音/加休止 | `insertNote { elementId, pname, oct?, accid?, dots?, dur \| chordMode }`、`insertRest` |
| 撤销重做 | **`undo` / `redo` / `commit` / `chain`**（`editInfo()` 返回 `canUndo`/`canRedo`） |
| 选中/拖动/键盘 | `select`、`drag {elementId,x,y}`、`keyDown`、`navigate` |
| 光标输入模式 | `setCursor { inputMode: "pitchFirst" \| "durationFirst", chordMode }` |
| 小节/谱表操作 | `insertMeasure`、`updateScoreDef`（含 `deleteStaff`） |
| 和弦（复调刚需） | `chordMode`、`insertCursorContainer { container: "tuplet" \| "graceGrp" }` |

→ **「极简谱面编辑器」这一层几乎不用自己写**，Verovio 已提供带 undo/redo 的 MEI 级编辑原语。
这显著改变了选型天平（原任务把「可编辑性」当作待查风险，实测是 Verovio 的强项）。

#### 2.1.6 播放/时间轴 API（指法教练与光标跟随用）`[读]`

来自 `verovio-toolkit.d.ts` 与 `exports.txt`：
`renderToTimemap()`、`getElementsAtTime(millisec) → {notes: string[], page: number}`、
`getTimeForElement(xmlId)`、`getTimesForElement(xmlId)`、`getMIDIValuesForElement(xmlId)`、
`renderToMIDI()`、`getPageWithElement(xmlId)`、`getNotatedIdForElement(xmlId)`、`getExpansionIdsForElement(xmlId)`。
→ **「当前时刻正在响哪些音」是官方 API 直接给的**，不必自己做时间对齐。

#### 2.1.7 移调与吉他 TAB（与线索 8 相关）`[读]`

`emscripten/npm/src/types/VerovioOptions.d.ts`（38760 字节）中实测存在：
- `transpose?: string` —— 注释「Transpose the entire content」
- **`transposeToSoundingPitch?: boolean` —— 注释「Transpose to sounding pitch by evaluating `@trans.semi`」**
- `transposeMdiv?: TransposeMdiv`（按 mdiv 分别移调）、`transposeSelectedOnly?: boolean`
- **`fingeringScale?: number`** —— 注释「The scale of fingering font compared to default font size」→ **Verovio 渲染指法**
- `leftMarginTabDurSym` / `rightMarginTabDurSym`；源码有 **`src/tabgrp.cpp`、`src/tabdursym.cpp`、`src/view_tab.cpp`、`include/vrv/tabgrp.h`**
  → **Verovio 支持 MEI 吉他六线谱（tablature）渲染**
- 另有 `breaks?: "none"|"auto"|"line"|"smart"|"encoded"`、`scale`、`svgViewBox`、`pageHeight/pageWidth` 等排版控制

→ `@trans.semi` 正是 MEI 表达移调乐器的属性，**吉他 −12 半音有现成机制**，详见 §2.8。

#### 2.1.8 渲染质量与速度

- 质量：使用 **SMuFL**（Standard Music Font Layout）标准，字体可换（`registerMusicFont`）。`[读]` README
- 速度：README 自述「fast, portable and lightweight」「No dependencies」；npm 零运行时依赖。`[读]`
- **具体毫秒级延迟本轮未实测**（只读调研，未安装未运行）。列入未解问题。
- 官方定位是学术/数字图书馆级 engraving（RISM 出品，ISMIR 2014 论文），排版质量属专业级。`[二手]`（论文存在性读到，质量评价为推断）

#### 2.1.9 WASM 已知限制

- **默认 JS/WASM 构建不含 Humdrum**，需要 `verovio/wasm-hum` 子路径；连带 MuseData/EsAC 与 MusicXML-via-Humdrum 都受影响。`[读]`
- **MEI 往返丢不支持元素**（见 2.1.3）。`[读]`
- 浏览器侧需 `verovio.module.onRuntimeInitialized` 回调后才能 `new verovio.toolkit()`（官方示例）→ **异步初始化，首屏要处理加载态**。`[读]`
- WASM 体积/内存上限/移动端表现：**本轮未实测，查无官方数字**。`[查无]`

### 2.2 VexFlow（线索 2）—— 证实，但**仓库已迁移**，且输入格式是自有 API

#### 2.2.0 重要更正：活跃仓库是 `vexflow/vexflow`，不是 `0xfe/vexflow` `[读]`

| 仓库 | 分支 | stars | pushed_at | GitHub 识别的 license |
|---|---|---|---|---|
| `0xfe/vexflow`（旧） | `master` | 4405 | **2025-03-05**（停滞） | **`NOASSERTION` / Other** |
| **`vexflow/vexflow`（新，活跃）** | **`main`** | 260 | **2026-11-17** | **`MIT`** |

npm `vexflow@5.2.0` 的 `repository.url` = `git+https://github.com/vexflow/vexflow.git`，`homepage` = `https://vexflow.com/`。
→ **原任务给的 `0xfe/vexflow` 已是旧地址**。查 GitHub 许可证时若只看旧仓库会得到 `NOASSERTION` 而误判，
本轮已读新旧两处 LICENSE 原文，**都是 MIT**（见下）。
维护者：README 明写「currently maintained by **Ron Yeh** and **Rodrigo Vilar**」。`[读]`

#### 2.2.1 许可证：MIT，**已读原文** `[读]`

- 新仓库 https://raw.githubusercontent.com/vexflow/vexflow/main/LICENSE （1153 字节）开头：
  > The MIT License
  > Copyright (c) 2023-2026 VexFlow contributors (see AUTHORS.md)
  > Copyright (c) 2010-2022 Mohit Muthanna Cheppudira
  >
  > Permission is hereby granted, free of charge, ... to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies ...
- 旧仓库 https://raw.githubusercontent.com/0xfe/vexflow/master/LICENSE （1131 字节）是**逐字 MIT 文本**，
  仅因文件首行多了标题「Vex Flow - A JavaScript library...」导致 GitHub 自动识别失败 → **`NOASSERTION` 是识别问题，不是许可证问题**。
- README 末尾亦全文重申 MIT。npm `license` 字段 = `MIT`。
- **商用结论：无任何 copyleft 义务，只需保留版权与许可声明。这是本次候选中最干净的许可证。**

#### 2.2.2 npm 与维护活跃度 `[读]`

https://registry.npmjs.org/vexflow

| 项 | 值 |
|---|---|
| latest | **5.2.0**，发布 **2026-11-17**（调研前一天） |
| 版本总数 | 129 |
| 近期节奏 | 5.0.0 (2025-03-05) → 5.1.0 (2026-11-16) → 5.1.1 (2026-11-16) → 5.1.2 (2026-11-16) → 5.2.0 (2026-11-17) |
| 语言 | **TypeScript**（仓库 `language` 字段 = TypeScript） |
| types | `./build/types/entry/vexflow.d.ts`（**自带完整 TS 类型**） |
| module / main | `./build/esm/entry/vexflow.js` / `./build/cjs/vexflow.js`（**ESM + CJS 双产物**） |
| 运行时依赖 | 仅 `structured-clone-es@^1.0.0`（1 个） |

→ **维护非常活跃**（一天内连发三个版本），TS 一等公民。原任务的「TS 支持」猜测证实。

#### 2.2.3 输入：**只有自有 API，没有 MusicXML / MEI 导入器** `[读]`

读 `src/index.ts`（2902 字节，**全部导出清单**）：导出 `easyscore`、`parser`、`factory`、`stavenote`、`voice`、`formatter`…
**清单中不存在任何 musicxml / mei / importer 模块**。
→ **VexFlow 不吃 MusicXML，也不吃 MEI**。输入是两层自有 API：
- **EasyScore**（高层，字符串记谱）：`score.notes('C#5/q, B4, A4, G#4', { stem: 'up' })`
- **Native API**（低层）：`new StaveNote({ keys:['c/4'], duration:'q' })`、`new Voice('4/4').addTickables(...)`

README 原文：「VexFlow is an open-source library for rendering sheet music. It is written in TypeScript,
and **outputs scores to HTML Canvas and SVG**. It works in browsers and in Node.js projects」。`[读]`
→ 输出 **Canvas 或 SVG 可选**（Verovio 只有 SVG）。

**对本产品的含义**：Rust 转录内核 → 必须自己写一层「IR → VexFlow 对象」的映射。
工作量可控（音高/时值/声部都是直接字段），但**五线谱与简谱要各自写一遍映射**，且排版规则要自己兜。

#### 2.2.4 逐音符坐标与高亮：**能力比 Verovio 更直接** `[读]`

读 `src/element.ts`（23772 字节）实测 API：

| API | 作用 |
|---|---|
| **`getBoundingBox(): BoundingBox`** | 返回 `new BoundingBox(this.x + this.xShift, this.y + this.yShift - textMetrics.actualBoundingBoxAscent, this.width, this.height)` —— **JS 对象直接给 x/y/w/h，不必查 DOM** |
| **`setStyle({fillStyle:'red', strokeStyle:'red'})` + `drawWithStyle()`** | 逐元素改色（官方注释含完整示例） |
| `setGroupStyle(style)` | 连同子元素（符头/符干）一起改色 |
| **`addClass(className)` / `removeClass` / `hasClass`** | 给元素打 CSS 类，且会触发 `registry.onUpdate` |
| **`getSVGElement(suffix?)`** | `document.getElementById(prefix(attrs.id + suffix))` → 拿到真实 SVGElement |
| `setAttribute('id'|'class'|'type', v)` | 可自定义 id，带 id 变更监听器 |
| **`drawPointerRect()`** | 注释原文：「**Draw pointer rect. This allows mouse interaction with the element**」→ **内建鼠标命中区** |
| `getAttributes()` / `getAttribute(name)` | 读回属性 |

`docs/score-layout.md` 关键原文（**对编辑器极重要**）：
> `GraceNoteGroup.getBoundingBox()` works after formatting the parent note.
> The parent must have a stave and tick context. **No render context is required for measurement.**
> ...
> **Reformat after changing note sizes or moving the score.**
> ...
> Voice totals, shortest duration, resolution, and spacing weights refresh after duration edits.
> **Reformat after editing durations.**

→ **格式化后、绘制前就能量坐标**（可离屏/无头计算）；**改时值后必须重新 format**，这是官方明说的编辑流程。
→ 结论：**VexFlow 的「按音符拿坐标/高亮」完全满足，且是 JS 原生对象级，比 Verovio 走 DOM 更省事。**

#### 2.2.5 复调多声部：支持 `[读]`

- README 官方示例即为**同一谱表两个声部**（`stem:'up'` 与 `stem:'down'`）。
- `docs/score-layout.md`：`new Formatter().joinVoices([upperVoice, lowerVoice]).formatToStave([upperVoice, lowerVoice], stave)`
  原文「Join voices that share a stave before formatting them」，并说明「Rest placement clears the other voice's chord and stem for simultaneous notes」。
- 导出含 `voice`、`tickcontext`、`formatter`、`notesubgroup`、`tuplet`、`beam`、`stavetie`、`ghostnote`。
- **但官方也明说局限**：「It does not add collision detection across different tick positions」、
  「**This is not a general collision solver for every modifier or unrelated voice**」。
  → **VexFlow 是「排版原语库」而非「自动排版引擎」**，复杂复调的碰撞避让要自己兜。这是与 Verovio 的核心差距。

#### 2.2.6 吉他 TAB：**一等公民，且自带指法元素** `[读]`

`src/index.ts` 导出清单中与吉他直接相关的模块：
`tabnote`、`tabstave`、`tabslide`、`tabtie`、`gracetabnote`、`bend`、`vibrato`、`vibratobracket`、
**`frethandfinger`**、**`stringnumber`**、`strokes`、`tuning`、`ghostnote`、`hammeron`（经 `tabtie`）。

- **`src/frethandfinger.ts`（5286 字节，已读）**：`export class FretHandFinger extends Modifier`，
  含 `static format(nums, state)` 做指法数字的排版避让（按 line 排序、左右 shift、ABOVE/BELOW 文本行）。
  → **吉他左手按弦指法（1/2/3/4）是内建渲染元素，不是自己画文本。**
- **`src/stringnumber.ts`（8914 字节）**：弦号（带圈数字）渲染。
- **EasyScore 内建指法语法**：`src/easyscore.ts` 中 `BuilderOptions` 含 **`fingerings?: string`**、`articulations?: string`、
  **`id?: string`**、**`class?: string`**；默认 commitHooks = `[setId, setClass, Articulation.easyScoreHook, FretHandFinger.easyScoreHook]`。
  → **可在记谱字符串里直接写指法，并给每个音指定 id/class** —— 对「逐音指法 + 点击编辑」是现成通路。
- `docs/score-layout.md` 有 `GraceTabNote({ positions:[{str:2, fret:12}], duration:'8' })` 示例 → **TAB 用 `{str, fret}` 直接表达**。

→ **吉他指板高亮所需的数据（弦号 + 品位 + 左手指法）VexFlow 全部原生支持。**
`[推测]` 钢琴指法（1-5）可用 `Articulation` 或 `Annotation` 承载，本轮未逐一验证钢琴指法专用类。

#### 2.2.7 VexFlow 的短板（相对本产品）

- **无 MusicXML/MEI 导入** → 双向互操作（导出给用户拿去 MuseScore 用）要自己写序列化。`[读]`（导出清单 absence）
- **无内建编辑原语**（对比 Verovio 的 `EditorAction`）：改音高/删音要自己改对象 + 重新 `format` + 重绘。
  官方文档确认「Reformat after editing durations」是必须步骤，但**没有 undo/redo**。`[读]`
- **无自动断行/分页引擎**（`sheet`/`system` 是 v5 新增布局辅助，但本轮未确认其自动断行能力）→ 列入未解问题。
- **无内建播放时钟/timemap**（对比 Verovio `renderToTimemap`/`getElementsAtTime`）→ 光标跟随要自己做时间映射。`[读]`（导出清单 absence）

### 2.3 OpenSheetMusicDisplay / OSMD（线索 3）—— 许可证干净，但**官方自述「不是编辑器」**

仓库 `opensheetmusicdisplay/opensheetmusicdisplay`，`develop` 与 `master` 分支均存在（`main` 404）。

#### 2.3.1 许可证：BSD-3-Clause，**已读原文** `[读]`

https://raw.githubusercontent.com/opensheetmusicdisplay/opensheetmusicdisplay/develop/LICENSE （1456 字节，全文读到）：
> Copyright 2019 PhonicScore
>
> Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:
> 1. Redistributions of source code must retain the above copyright notice...
> 2. Redistributions in binary form must reproduce the above copyright notice...
> 3. **Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.**
>
> THIS SOFTWARE IS PROVIDED ... "AS IS" ...

npm `license` 字段 = `BSD-3-Clause`，一致。
→ **可闭源商用，无 copyleft。唯一额外注意：不得用 PhonicScore/贡献者名义为产品背书（第 3 条）。**

#### 2.3.2 **决定性发现：OSMD 底层是 VexFlow 1.2.93（极旧）** `[读]`

npm `opensheetmusicdisplay@2.3.1` 的 `dependencies`（https://registry.npmjs.org/opensheetmusicdisplay）：
```json
{ "jszip": "3.10.2", "vexflow": "1.2.93", "loglevel": "^1.8.0",
  "@types/vexflow": "^1.2.38", "typescript-collections": "^1.3.3" }
```
→ **OSMD 钉在 VexFlow 1.2.93**，而 VexFlow 当前是 **5.2.0**。跨了 4 个大版本。
含义：(a) VexFlow 5 的新布局引擎/`Sheet`/`System`/`FretHandFinger` 改进 OSMD 都吃不到；
(b) 想同时用 OSMD 和现代 VexFlow 会在 bundle 里出现**两份不同大版本的 VexFlow**；
(c) OSMD 的排版质量上限受限于 1.x 时代的 VexFlow。
`[推测]` 这是 OSMD 维护策略（稳定优先）的结果，非缺陷；但对本产品「要自己控编辑与指法」是实质约束。

#### 2.3.3 npm 与活跃度 `[读]`

| 项 | 值 |
|---|---|
| latest | **2.3.1**，发布 **2026-11-12** |
| 版本总数 | 104（近期 2.1.2 → 2.1.3 → 2.2.0 → 2.2.1 → 2.3.0 → 2.3.1） |
| types | `build/dist/src/index.d.ts`（**TS 编写，完整类型**） |
| main | `build/opensheetmusicdisplay.min.js`（**无 ESM `module` 字段**） |
| 定位 | 「An open source JavaScript engine for displaying **MusicXML** based on **VexFlow**」 |

维护活跃（wiki 由 sschmidTU 于 2026-11-14 更新，Transposing 页 2026-11-12 更新）。`[读]`

#### 2.3.4 输入/输出 `[读]`（README）

- **输入：MusicXML**（含压缩 MXL，靠 jszip）。README：「Parses most MusicXML tags and integrates it into an
  **accessible and modifiable data model** (e.g. to change a note's color)」。
- **输出：SVG 或 PNG**，且**可完全无头/无浏览器**（NodeJS 命令行 `generateImages` 脚本）→ **可做服务端渲染**。
- README 明写局限：「Not all MusicXML tags and attributes are (fully) supported, e.g. some attributes like special drums noteheads/glyphs」。

#### 2.3.5 交互能力：**点击与光标有，编辑没有** `[读]`

README Key Features 原文：
- 「**A cursor to step through the notes** (e.g. for playback or practice apps), and **finding the note at a click position**」
- 「**SVG elements with classes naming what they show** (e.g. **`vf-stavenote`**, `osmd-lyrics`, `osmd-title`), so they can be styled with CSS」
- 「Allows modification of the displayed score, like hiding parts, instruments or voices, ... or **coloring notes**」
- 「**Fast rendering, and incremental rendering for large scores**: draws the first systems right away and the rest as the user scrolls (**`renderNext()`**)」
- 「Can display **tablature (guitar tabs) from MusicXML**, including effects like **bends and glissandi**, optionally with the rhythm (stems, beams). **Can be combined with treble clef.**」
- 「Music Braille output」（盲文乐谱插件，本产品不需要）

**README「Limitations」节原文（这是回答「适不适合可编辑场景」的一手决定性证据）**：
> Also, **OSMD is a renderer, not a full interactive sheet music editor.** Rendering takes some time for long scores
> (incremental rendering shows the first systems quickly), and **you can't easily/quickly move notes, place new notes, etc.**
> There are however **limited editing features** like making notes invisible, coloring, hiding some instruments/staffs,
> not showing key or time signatures, and so on, see IOSMDOptions and EngravingRules
> (You can **manipulate the SVG nodes for instant changes like note re-coloring**)

→ **结论：OSMD 适合「只读展示 + 光标跟随 + 点击选中 + 改色」，不适合本产品的「改音高/改时值/删音」编辑器。**
改音高/时值需要改 MusicXML 源再整体 `load()+render()`，**长谱会慢**（官方自述）。

**播放**：README 图片 title 原文「**Mockup, OSMD on its own does not support playback**」；
Audio Player 是 **GitHub sponsors 专属 early access**（「available in early access for Github sponsors」）。
→ **OSMD 本体不含播放，音频播放器是赞助者福利（非开源默认能力）**。这点对商用是坑。`[读]`
另有 wiki「Tutorial - Extracting note timing for playing」——可导出每音秒数（含变速与反复），自己做播放对齐。`[读]`（wiki 目录条目）

#### 2.3.6 移调能力（与线索 8 相关）：**很完整，但是手动设定** `[读]`

来源：https://github.com/opensheetmusicdisplay/opensheetmusicdisplay/wiki/Transposing （2026-11-12 更新）

```js
osmd.TransposeCalculator = new opensheetmusicdisplay.TransposeCalculator();
osmd.Sheet.Transpose = -2;              // 全谱降 2 半音
osmd.Sheet.Instruments[0].Transpose = 2; // 单乐器移调（OSMD 1.3.2+）
osmd.render();
```
- **`note.Pitch` 是未移调音高，`note.TransposedPitch` 是移调后音高**（1.3.2+）→ **两者都可读，对「记谱音高 vs 实听音高」双轨需求正好**。
- `IntervalTransposeCalculator`（2.2.0+）：按音程移调保留音名拼写（类似 MuseScore「Transpose chromatically」），
  含 `SimpleChordSymbolSpelling`（默认 true）、`AvoidDoubleAccidentals`（默认 false）选项。
- 2.3.0 起 `render()` 自动应用 Transpose 变更**并保持光标位置**；2.3.0 之前须先 `osmd.updateGraphic()`（会把光标重置到开头）。
- `osmd.Sheet.Transpose` 始终相对原始音符，设 0 即还原。
- **查无此事**：wiki 与 README **均未提及自动读取 MusicXML `<transpose>` 元素来判定移调乐器**。
   documented 的是「按半音数手动设定全谱或单乐器」。→ **吉他 −12 需自己设 `Instruments[i].Transpose`**，不是自动的。`[查无]`

#### 2.3.7 性能

- 官方自述「Fast rendering」+ **增量渲染 `renderNext()`**（先画前几个 system，滚动时再画）→ 长谱有现成缓解手段。`[读]`
- 同时官方自述「Rendering takes some time for long scores」→ **长谱整体渲染确实慢**。`[读]`
- **具体毫秒数本轮未实测**。`[查无]`

### 2.4 abcjs（线索 4）—— 许可证干净，**交互/playback/cursor 全部证实，且意外自带拖拽改音高**

仓库 `paulrosen/abcjs`，默认分支 **`main`**（README 有「Rename the default branch to `main`」公告）。
许可证文件是 **`LICENSE.md`**（不是 `LICENSE`，后者 404）。

#### 2.4.1 许可证：MIT，**已读原文** `[读]`

https://raw.githubusercontent.com/paulrosen/abcjs/main/LICENSE.md （1135 字节，全文读到）：
> Copyright (c) 2009-2026 Paul Rosen and Gregory Dyke
>
> Permission is hereby granted, free of charge, ... to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies ...
>
> **This text is from: http://opensource.org/licenses/MIT**

逐字 MIT。npm `license` = `MIT`，一致。→ **可闭源商用，无 copyleft 义务。**

#### 2.4.2 npm 与维护 `[读]`

https://registry.npmjs.org/abcjs

| 项 | 值 |
|---|---|
| latest | **6.7.2**，发布 **2026-10-16** |
| 版本总数 | 127（近期 6.6.2 → 6.6.3 → 6.6.4 → 6.7.0 → 6.7.1 → 6.7.2） |
| 运行时依赖 | **无**（`dependencies = null`） |
| types | `types/index.d.ts`（37940 字节，本轮全文 grep） |
| homepage | https://abcjs.net ，文档 https://docs.abcjs.net |

**维护风险（README 原文）**：
> This is **not a full time project**, though, so I can't promise a quick turn around on the issues.
> I am going to attempt to be caught up on responding once a week at least.

→ **单一维护者（Paul Rosen）的业余项目**，bus factor = 1。相比 Verovio（RISM 机构）与 VexFlow（双维护者 + 组织化仓库）是明显弱点。`[读]`

**TS 支持的真实情况**：npm 提供 `types/index.d.ts`（手写声明，很完整），
但 **v7 路线图原文写着「Change the build to use typescript」** → **当前源码不是 TypeScript，是 JS + 手写 .d.ts**。
原任务若假设「abcjs 是 TS 库」则**不准确**。`[读]`

#### 2.4.3 输入：**只有 ABC**；输出 SVG；**自带合成器/播放** `[读]`

README 原文：「This library makes it easy to incorporate **sheet music** into your **websites**...
You can also generate **MIDI files** or **play them directly in your browser**.」

`types/index.d.ts` 实测导出：
- `renderAbc(target, code: string, params?: AbcVisualParams): TuneObjectArray`
- `parseOnly(abc, params)`、`tuneMetrics(code, params)`（**可只量尺寸不渲染**）
- `synth.CreateSynth` / `synth.SynthController` / **`synth.CreateSynthControl(element, options)`（内建播放控件）**
- `synth.getMidiFile(source, options)`、**`synth.playEvent(pitches, graceNotes, msPerMeasure, soundFontUrl)`**、`synth.sequence(...)`
- `synth.supportsAudio()` / `registerAudioContext(ac)` / `activeAudioContext()`
- `strTranspose(originalAbc, visualObj, steps): string`（**ABC → 移调后的 ABC**，6.1.0 新增）
- `TuneBook`、`numberOfTunes`、`extractMeasures`、`setGlyph`

→ **abcjs 是本次候选中唯一「渲染 + 播放 + 播放控件」开箱即用的**（OSMD 的 Audio Player 要赞助者权限，Verovio 只给 MIDI/timemap 不给音频）。

#### 2.4.4 cursor / playback 能力：**完整，且逐音给坐标 + DOM + MIDI 音高** `[读]`

```ts
export class TimingCallbacks {
  constructor(visualObj: TuneObject, options?: AnimationOptions);
  start(position?, units?): void; pause(); reset(); stop();
  setProgress(position, units?); currentMillisecond(): number;
  replaceTarget(visualObj): void;
  noteTimings: Array<NoteTimingEvent>;   // ← 整条时间轴可直接读
}
export interface AnimationOptions {
  qpm?: number; extraMeasuresAtBeginning?: number; lineEndAnticipation?: number;
  beatSubdivisions?: number;
  beatCallback?: BeatCallback; eventCallback?: EventCallback; lineEndCallback?: LineEndCallback;
}
export interface CursorControl {
  beatSubDivision?: number;
  onReady?(); onStart?(); onFinished?();
  onBeat?(beatNumber, totalBeats, totalTime): void;
  onEvent?(event: NoteTimingEvent): void;
}
```

**`NoteTimingEvent` 是本轮见到的信息最密的逐音事件结构**（原文字段）：
```ts
{ milliseconds, millisecondsPerMeasure, type,
  elements?: Array<Array<HTMLElement>>,   // ← 直接给 DOM 元素
  left?, top?, width?, height?,           // ← 直接给屏幕坐标
  midiPitches?, midiGraceNotePitches?,    // ← 直接给 MIDI 音高
  startChar?, endChar?, startCharArray?, endCharArray?,  // ← 回指 ABC 源字符位置
  line?, measureNumber?, measureStart? }
```
→ **「当前时刻高亮哪些音 + 它们的坐标 + 它们的音高」一个结构全给**，指法教练与光标跟随几乎零胶水。
另有 `getElementFromChar(charPos): VoiceItem | null`（ABC 字符位置 → 元素）。

#### 2.4.5 点击与**拖拽改音高**（原任务未提及，实测存在）`[读]`

```ts
clickListener?: ClickListener;
type ClickListener = (abcElem: AbcElem, tuneNumber: number, classes: string,
                      analysis: ClickListenerAnalysis, drag: ClickListenerDrag) => void;
interface ClickListenerAnalysis {
  staffPos: number; name: string; clickedName: string;
  parentClasses: Array<string>; clickedClasses: Array<string>;
  voice: number; line: number; measure: number;
  selectableElement: HTMLElement;      // ← 被点中的 DOM
}
interface ClickListenerDrag { step: number; max: number; index: number; setSelection(index): void; }
```
`AbcVisualParams` 中与编辑/选择相关的选项：
**`dragging?: boolean`**、`dragColor?: string`、**`selectTypes?: boolean | Array<DragTypes>`**、
`selectionColor?: string`、`add_classes?: boolean`、`foregroundColor?: string`。

**`DragTypes` 联合类型实测包含 `"note"`**（完整列表）：
`"author" | "bar" | "brace" | "clef" | "composer" | "dynamicDecoration" | "ending" | "extraText" | "freeText" | "keySignature" | **"note"** | "part" | "partOrder" | "rhythm" | "slur" | "subtitle" | "tempo" | "timeSignature" | "title" | "unalignedWords" | "voiceName"`

`TuneObject` 内部字段：`selectables: Array<Selectable>`、`selected: Array<any>`、`rangeHighlight`、
`dragging`、`dragIndex`、`dragYStep`、`dragMouseStart`、`dragTarget`、`listeners: [ClickListener]`。
```ts
interface Selectable { absEl: AbsoluteElement; isDraggable: boolean;
                       staffPos: { height: number; top: number; zero: number }; svgEl: SVGElement; }
```
→ **`selectTypes: ["note"]` + `dragging: true` 即可拖拽音符改音高**（`staffPos` + `dragYStep` 是纵向步长机制）。
**这是 abcjs 相对 VexFlow 的实质优势：VexFlow 无内建拖拽编辑。**
`[推测]` 拖拽只改音高（纵向），**改时值/删音仍需改 ABC 文本重渲染**——本轮未找到 abcjs 的时值拖拽或删除 API。`[查无]`

#### 2.4.6 吉他 TAB 与移调（与线索 8 相关）`[读]`

- **TAB**：README「**String tablature is now available** by adding an option to the `renderAbc` parameters」（6.0.0-beta.36+）。
  ```ts
  interface Tablature { instrument?: 'guitar'|'mandolin'|'fiddle'|'violin'|'';
                        capo?: number; label?: string; tuning?: Array<string>; highestNote?: string; }
  // AbcVisualParams.tablature?: Array<Tablature>
  ```
  → **支持变调夹 capo、自定义 tuning、最高音限制**，吉他需求覆盖度好。
- **移调三件套（关键）**：`SynthVisualOptions` 同时有 **`midiTranspose?: number`** 与 **`visualTranspose?: number`**，
  另有 **`detuneOctave?: boolean`**；`AbcVisualParams.visualTranspose?: number`。
  → **显示移调与发声移调可分别设定** —— 这正是「吉他记谱比实听高八度」需要的双轨机制。
- **八度谱号**：README 6.0.0-beta.31 公告原文：
  > If you are using an **octave clef** (for instance **`K:C clef=treble-8`**) it will now **sound an octave different**.
  > The octave calculation was happening twice.

  → **abcjs 原生支持 `treble-8`（低八度谱号）并正确处理发声音高**，吉他惯例有现成表达。
- `strTranspose(originalAbc, visualObj, steps)` 做 ABC 文本级移调。

#### 2.4.7 abcjs 的短板

- **输入只有 ABC**。ABC 是单旋律/民谣传统的文本格式，**复杂复调（钢琴多声部、跨谱表、复杂连音/装饰音）表达力弱**。
  `[推测]` abcjs 支持 `V:` 多声部与 `%%score`，但本轮未实测其复调排版质量。
  **注意区分**：§2.1.3 里「ABC 不支持多声部」是 **Verovio 的 ABC 导入器**的限制，**不是 abcjs 本身的限制**，两者不可混为一谈。
- **无 MusicXML/MEI 互操作** → 与外部打谱软件交换要自己转换。`[读]`（导出清单 absence）
- **SVG 结构曾 breaking change**：README 6.3.0「there was some changes to the underlying SVG structure ...
  if your code depends on particular classes then this might be a breaking change」；6.1.2 每行包 `<g>`。
  → **依赖 CSS 类名的代码有升级风险**。`[读]`
- **无专业自动排版引擎**：v7 路线图才计划「Control the spacing of the elements on the line better: support equal size measures」
  → **当前 spacing 控制较弱**。`[读]`
- 单一业余维护者（见 2.4.2）。

### 2.5 Rust 原生记谱库（线索 5）—— **原猜测需修正：不是「基本没有」，而是「有若干尝试，但无一成熟」**

调研方式：crates.io 官方搜索 API（`q=notation / engraving / musicxml / score`，带 UA）
+ GitHub `search/repositories?q=music+notation+language:rust&sort=stars`（total_count = **37**）+ 逐个读 README/docs.rs。

#### 2.5.1 结论先行

**不存在可用于生产的成熟 Rust 原生五线谱排版/渲染库。** `[读]`（多源交叉）
但**「Rust 基本没有」这个说法不准确**，需要分成三类讲：

| 类别 | 代表 | 是否原生 Rust 排版 | 成熟度 |
|---|---|---|---|
| **A. C++ Verovio 的 Rust 绑定** | `verovio`/`verovio-sys`/`verovio-data`（ro-ag）、`verovioxide`（oxur）、`rustovio`（mockersf） | **否**（FFI 包 C++） | 一个活跃、一个半活跃、一个已死 |
| **B. 原生 Rust 谱面引擎（新）** | **`acorde`**（kent-tokyo）、`staveloom`（amoriya）、`cecilia`（kjmcnamara1）、`cadenzier`、`rslily` | **是** | **全部 0.x / 数月龄 / 下载量极低** |
| **C. 只做数据/解析，不做排版** | **`musicxml`**（hedgetechllc，22403 dl）、`muxml`、`music21-rs`、`amm_sdk`、`score-tab`、`mnx-rs` | 否（无渲染） | 解析层可用 |
| **D. 名字像但其实是别的东西** | **`notation-fun/notation`**（`notation_guitar` 18863 dl） | — | **不是五线谱**，见 2.5.5 |

#### 2.5.2 A 类：Verovio 的 Rust 绑定（**对本产品最实际的 Rust 路线**）

**三个互相竞争的绑定 crate**，本轮全部核到 crates.io 元数据：

| crate | 仓库 | 许可证 | 最新版 / 发布日 | 总下载 / 近期下载 | 状态 |
|---|---|---|---|---|---|
| **`verovio` + `verovio-sys` + `verovio-data`** | `ro-ag/verovio-rs` | **LGPL-3.0-or-later** | 0.3.6 / **2026-07-08** | 638 / **525**；929 / 654 | **活跃，首选** |
| `verovioxide` + `verovioxide-sys` | `oxur/verovioxide` | **Apache-2.0**（见下方警告） | 0.3.0 / 2026-02-07 | 447 / 239；567 | 半活跃 |
| `rustovio` | `mockersf/rustovio` | MIT OR Apache-2.0 | **0.1.0 / 2021-06-26** | 1961 / **2** | **已死（5 年未更新）** |

来源：https://crates.io/api/v1/crates/verovio 、/verovio-sys 、/verovioxide 、/rustovio （逐个读取）

**`ro-ag/verovio-rs` README 全文读到（11187 字节），要点** `[读]`：
https://raw.githubusercontent.com/ro-ag/verovio-rs/main/README.md

- 包装 **Verovio 6.2.1**（README badge；上游已到 6.4.1，**略滞后**）。
- 能力：「Loads MusicXML / MEI / Humdrum / ABC / PAE; renders **SVG / PNG / single- and multi-page PDF**;
  produces SMF MIDI with full multi-track playback control; **synthesizes offline WAV via SoundFont**;
  exposes the **timemap, tempo map, measure timeline, bbox map**, and score metadata for syncing UI to playback.」
- **`tk.bbox_map()`** —— README 原文注释：「**Pixel-rect map for click-to-seek and highlight overlays**」。
  → **这补上了 JS 版 `getElementAttr()` 不给屏幕包围盒的缺口**（见 §2.1.4）：Rust 侧直接拿到逐元素像素矩形。
- 逐元素内省：`page_with_element`、`time_for_element`、`times_for_element`、`midi_values_for_element`、
  `element_attr`、`notated_id_for_element`、`expansion_ids_for_element`
- 播放：`timemap`、`timemap_exact`、`elements_at_time`、**`PlaybackCursor`（monotonic, amortized O(1)）**、`LoopCursor`、
  `sounding_at`、`chord_at`、`note_duration`、`events_in_range`、`next_event_after`、`prev_event_before`
- 样式：**`styling::stripe_tracks_by_id`、`styling::fade_others`（CSS class generators）**
- 转换：`to_mei`、`to_mei_with_options`、`render_to_pae`、`validate_pae`
- **明确的非目标（原文）**：
  > **MEI editing is the deliberate non-goal for the 0.x line**; v1.0 will follow real-world consumer feedback.

  → **Rust 绑定不暴露 Verovio 的 `edit()` 编辑器 API**。要用编辑原语必须走 JS/WASM 版（§2.1.5）。**这是关键取舍。**
- **线程模型**：`Toolkit: Send + !Sync`。原文：「Verovio's render and layout methods mutate internal state even when
  shaped as `const`」→ **每线程一个 Toolkit，或单 worker 线程 + channel**。
  为保 `Send` 故意省略了 Humdrum 方法、`SetLocale`、无锁 log 开关。
- **平台**：「Linux (x86_64, aarch64), macOS (Apple Silicon, Intel), and **Windows (MSVC x86_64)**. **All three are tested in CI.**」
  → **Windows MSVC 有 CI 覆盖**，与本机环境（`x86_64-pc-windows-msvc`）匹配。
- **构建要求**：C++20（clang 14+ / gcc 11+）、Rust 1.85+；Verovio C++ 源码**以 git submodule vendored**，
  经 **`cc::Build`** 编译，**不需要 cmake、不需要系统 verovio**。
  **首次干净构建约 6 分钟（295 个 C++ 文件，-O0 + debug info）**，增量构建数秒。
- **`cargo add --git` 不可用**（原文）：Cargo 的 git 依赖解析器默认不初始化 submodule
  （rust-lang/cargo#4247），会导致 `crates/verovio-sys/vendor/verovio/` 为空并构建失败。
  须 `[net] git-fetch-with-cli = true` + `git config --global fetch.recurseSubmodules true`，或用 path 依赖。
- **许可证与内嵌依赖（重要，回答了 §2.1.1 留的未解问题）**，README 原文：
  > `verovio-rs` is licensed under **LGPL-3.0-or-later**, matching the upstream Verovio library.
  > The vendored Verovio source tree is a mix of LGPL-3.0 (Verovio itself) and permissive licenses for individual
  > dependencies (**pugixml MIT, jsonxx MIT, humlib BSD-2-Clause, midifile BSD-2-Clause, miniz-cpp MIT, crc public domain**).
  > **All are compatible with LGPL-3.0 downstream.**

  `[读]`（这是 verovio-rs 作者对其 vendored 树的声明；**对 Verovio 上游本身属二手转述**，
  但上游 README 的内嵌库清单与之一致，且 Verovio 仓库有 `THIRD_PARTY_NOTICES.md` 可进一步核对——本轮未逐字读该文件）。
- **无 WASM 目标声明**：README 只列 Linux/macOS/Windows 原生平台，**未提 wasm32**。
  → **verovio-rs 是服务端原生路线，不是浏览器 WASM 路线**。`[读]`（absence）

**`verovioxide` 的许可证警告** `[读]` + `[推测]`：
crates.io 上 `verovioxide` 声明 **Apache-2.0**，但它包装的 Verovio 是 **LGPL-3.0**。
`[推测]` 绑定自身代码可以是 Apache-2.0，**但分发包含 Verovio 的组合作品时仍须满足 LGPL-3.0 义务**——
Apache-2.0 标签**不能**被理解为「整个渲染栈是宽松许可」。选型时不可只看 crate 的 license 字段。
另注：GitHub 搜索显示 `music-comp/verovioxide`（2 stars, Apache-2.0）与 crates.io 的 `oxur/verovioxide` 仓库地址不同，
**可能存在迁移或镜像，本轮未澄清**。

#### 2.5.3 B 类：原生 Rust 谱面引擎 —— **`acorde` 是最认真的一个，但仍未达生产可用**

**`acorde`（`kent-tokyo/acorde`）** `[读]`
- crates.io：`acorde-core` **3952 总下载 / 3874 近期下载**，创建 **2026-07-26**，更新 **2026-11-18（调研当天）**，
  最新 **1.3.14**，**MIT OR Apache-2.0**。https://crates.io/api/v1/crates/acorde-core
- README（6645 字节，全文读到）https://raw.githubusercontent.com/kent-tokyo/acorde/main/README.md
  自述：「**Platform-neutral Rust and WebAssembly score infrastructure**」，
  「acorde provides a serializable score model, **undoable edits**, bounded notation I/O, logical layout,
  **deterministic SVG**, playback-event projection, analysis primitives, and **WASM bindings**.
  Library crates are **synchronous, UI-free**, and do not read or write files.」MSRV **Rust 1.89**。
- **crate 分工（README 表格）**：
  `acorde-core`（Score model / commands / validation / playback / theory）、
  `acorde-io`（**MusicXML/MXL + MIDI**；可选 **ABC / MEI / MSCZ-MSCX / Guitar Pro 3–8 / Humdrum kern / PAE**）、
  `acorde-layout`（pixel-free logical layout）、**`acorde-render-svg`（Deterministic Rust/WASM SVG renderer）**、
  `acorde-pdf`（Harumi）、`acorde-omr`、`acorde-analysis`、`acorde-soundfont`（SF2/SF3）、
  **`acorde-wasm`（JavaScript bindings）**、`acorde-cli`（含 **local MCP server**）
- **可撤销编辑是真的**：README 代码示例 `engine.apply(Command::SetTempo(...))?; engine.undo()?;`；
  scorecard 原文「reviewed in-memory editing of **ten `Command` types with undo/redo**」。
- **逐音定位**：coverage 文档原文「**The SVG renderer retains typed source addresses and deterministic geometry**」。
- 有 **简体中文 README**（`README_zh.md`）、CI、Codecov、fuzz/WASM/browser 测试、threat-model、migration notes。
- **工程纪律罕见地诚实**：明确「documented subsets, **not lossless-compatibility promises**」，
  提供 `ImportReport`/`ExportReport`/`compatibility-report` 让调用方机器可读地看到丢失边界。

**但 acorde 自己承认的硬伤（`docs/scorecard.md` 与 `docs/notation-coverage.md` 原文）** `[读]`：
> a conservative inventory of the current contracts, **not a claim of parity with MuseScore, music21, OSMD, or Verovio**.

> **Font shaping**, publication typography, OS printing, and audio synthesis **belong to a host**.

> Native Rust/CLI/WASM tests passed; **browser WASM execution remains unverified locally**.

> `evidence.security_checks` mirrors local release gates. **Browser E2E, raster fidelity, latency, publication,
> and downstream adoption need their own evidence.**

覆盖矩阵中对本产品关键的行（Model / SVG / export）：
| 能力 | MusicXML | Model / SVG / export |
|---|---|---|
| Parts, staves, measures, voices | yes | yes / **yes** / yes |
| Pitch, rests, chords, standard durations | yes | yes / **yes** / yes |
| Tempo, meter, key, clef | yes | yes / **yes** / MusicXML |
| **Ties, slurs, tuplets, grace/cue notes** | yes | **partial / partial** / MusicXML |
| Dynamics, articulations, ornaments | yes | yes / yes / MusicXML |
| Barline, repeat, navigation, volta | partial | yes / **partial** / MusicXML |
| Hairpin, pedal, ottava, trill, glissando | yes | yes / **partial** / MusicXML |
| **TAB staff, tuning, string/fret positions** | **partial** | **partial / partial** / MusicXML, MSCX |
| Lyrics and expression text | partial | partial / partial |

已知限制原文 also：「**ABC does not yet preserve octave-clef variants**」（与吉他八度相关，见 §2.8）、
「Guitar Pro right-hand fingering, slap/pop, whammy, ... need model work」、
「Irregular/cadenza bars and rests shorter than a 128th note require a single model ... before support is claimed」。

→ **判定：acorde 是本次调研中最接近「Rust 原生 + WASM + 可编辑 + 宽松许可」理想形态的项目，
但 (a) 浏览器 WASM 执行作者自述未验证、(b) 无字体整形/出版级排版、(c) 连音线/装饰音/TAB 仅 partial、
(d) 无下游采用证据、(e) 仅 4 个月龄。作为首发产品的渲染底座风险过高。**
`[推测]` 值得持续跟踪（更新极频繁、工程纪律好），可在 M2/M3 复评。

**其余 B 类，逐个核到元数据** `[读]`：

| 项目 | crate / 下载 | 版本与时间 | 许可证 | 判定 |
|---|---|---|---|---|
| **`staveloom`**（amoriya/staveloom） | `staveloom-core` **149**、`staveloom-wasm` **63**、`staveloom-cli` 64 | 0.1.4 / **2026-10-28**；创建 2026-09-10 | MIT OR Apache-2.0 | **原生 Rust MusicXML/MIDI→SVG，且有 WASM crate**，但**仓库无 README**（main/master 各大小写变体均 404，`Cargo.toml` 存在），docs.rs 显示「**8.72% of the crate is documented**」。模块：`auto_beam`/`instrument_maps`/`midi_engine`/`midi_parser`/`models`/`parser`/`renderer`/`timeline`；依赖 midly/roxmltree/serde/svg/thiserror/walkdir/zip。**不可用。** |
| **`cecilia`**（kjmcnamara1/cecilia） | `cecilia` 66、`cecilia-engrave` 130、`cecilia-core` 204、`cecilia-convert` 163、`cecilia-gui` 88、`cecilia-tui` 90 | `cecilia-engrave` **0.49.1 / 2026-11-14**；**创建 2026-11-12（6 天前）** | MIT OR Apache-2.0 | 「Tablature, notation and chant editor and player」；`cecilia-engrave` = 「score to display list, plus SVG/PNG/PDF output」；`cecilia-convert` 含 **fingering, retuning**；GUI 用 winit+wgpu+vello。**极新、极小，不可用。** |
| `cadenzier` | 21（+ `cdnz` 56） | — | — | 「A keyboard-driven music notation editor」，下载量 21。**不可用。** |
| `rslily` | 61 | — | — | 「Rust lilypond version」。**不可用。** |
| `scorefall/scorefall-ink` | GitHub 9 stars | — | **GPL-3.0** | 「Music composition, arrangement, engraving, and notation」。**GPL + 9 stars，不可用。** |
| `adryzz/rustsheet` | GitHub 7 stars | — | 无 | 描述原文「Music notation (**renderer WIP**) in pure Rust」。**WIP。** |
| `crbulakites/hum` | GitHub 44 stars | — | **GPL-3.0** | 「A music notation language and synthesizer」——是**语言+合成器**，非五线谱排版。 |
| `PietPtr/Rytmos` | GitHub 0 stars | — | 无 | 「Embedded Graphics Music Notation Engraver」。**0 stars。** |
| `webern/mnx-rs` | GitHub 0 stars | — | MIT | MNX 规范的 Rust 表示（**数据层，非渲染**）。 |

来源：https://api.github.com/search/repositories?q=music+notation+language:rust&sort=stars&order=desc&per_page=30
（total_count 37，本轮取前 30 全列）；crates.io 各 crate API；https://docs.rs/staveloom-core/latest/staveloom_core/

#### 2.5.4 C 类：Rust 数据/解析层（**可用，且对本产品有实际价值**）

| crate | 下载 / 近期 | 最新版 | 许可证 | 用途 |
|---|---|---|---|---|
| **`musicxml`**（hedgetechllc/musicxml） | **22403 / 1763** | 1.1.2 / **2024-11-05** | **MIT** | 「MusicXML parsing, manipulation, and export library」。**Rust 侧 MusicXML 读写的最成熟选择**，但**已经 2 年未更新**。配套 `musicxml_macros`、`musicxml_internal`。 |
| `muxml` | 5261 | — | — | 「serializing and deserializing MusicXML files to an **intermediate representation**」——**IR 思路与本产品自定义 IR 契合** |
| `music21-rs` | 2867 | — | — | 「A Rust port of music21: pitches, chords, keys, scores and streams, analysis, and file formats」 |
| `amm_sdk` | 13778 | — | — | Abstract Music Manipulation Rust SDK |
| `score-tab` | 394 | — | — | 「Library to read **Guitar Pro and MuseScore** files」 |
| `acorde-io` | 2532 | 1.3.14 | MIT OR Apache-2.0 | MusicXML/MIDI/ABC/MSCZ 解析与序列化（属 acorde 家族，可单独用） |
| `croma-core` | 753 | — | Apache-2.0 | 「Library-first **ABC to MusicXML** exporter」 |
| `fermata` | 53 | — | — | 「An S-expression DSL for working with MusicXML」 |

→ **Rust 转录内核输出 MusicXML/MEI 是有现成 crate 支撑的**（`musicxml` MIT 最成熟），
**但渲染仍须交给 Verovio（FFI 或 WASM）或 JS 库**。**「Rust 全栈自研五线谱排版」在当前生态下不成立。**

#### 2.5.5 D 类陷阱：`notation_guitar` / `notation_fretted` 下载量高，但**不是五线谱**

`notation-fun/notation`（GitHub **303 stars**，是该搜索里 star 最高的 Rust「notation」仓库；
crates `notation_guitar` **18863 dl**、`notation_fretted` 19145、`notation_core` 18611、`notation_proto` 20077、`notation_dsl` 17920）。
**若只按下载量排序会误判它是成熟方案。** 实际读 README（8635 字节）`[读]`：
> # Fun Notation
> ## What's the idea?
> **This is my experimentation on musical notations.**
> ... Colors are based on the relative notation ... I'm using the **Moveable Do Solfège** ...
> | 1 | Do | C | Red | ... | 5 | So | G | Orange | ...

→ 它是**实验性的「彩色 + 首调唱名 + 吉他指型」替代记谱法**，**不是标准五线谱排版引擎**。
且 **最后版本 0.6.0 发布于 2023-02-22（3 年 9 个月前），近期下载仅 243** → **已停滞**。
GitHub license 显示 `NOASSERTION`（crates 声明 MIT OR Apache-2.0，**不一致，未澄清**）。
`[推测]` 其「数字唱名 + 颜色」思路对**简谱** UI 有参考价值，但不可作为依赖。

#### 2.5.6 线索 5 的最终回答

- **「有没有成熟的 Rust 五线谱排版/渲染库？」→ 没有。** `[读]`（crates.io 四组查询 + GitHub 37 个仓库排序 + 逐个 README/docs.rs 核对）
- **「是不是基本没有？」→ 不完全是。** 有 **acorde（最认真，MIT/Apache，含 WASM 与 undo/redo）**、
  staveloom（含 WASM crate）、cecilia 等**原生尝试**，以及 **3 个 Verovio FFI 绑定**。
  但它们**全部处于 0.x / 数月龄 / 无下游采用 / 作者自述未验证浏览器执行**的状态。
- **对本产品的可执行结论**：Rust 侧要渲染五线谱，**现实路线是 `verovio` crate（FFI，服务端原生）**，
  而不是等一个原生 Rust 排版库成熟。**浏览器侧仍应用官方 `verovio` npm（WASM）或 JS 库。**

### 2.6 LilyPond（线索 6）

_待查_

### 2.7 数据格式：MusicXML / MEI / 自定义 IR（线索 7）

_待查_

### 2.8 吉他八度惯例与移调支持（线索 8）

_待查_

## 3. 许可证对照表（待填）

_待填_

## 4. 数据格式抉择（待填）

_待填_

## 5. 风险与未解问题（待填）

_待填_

## 6. 推测清单（待填）

_待填_