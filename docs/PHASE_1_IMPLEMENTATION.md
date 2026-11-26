# Phase 1 实施计划：二次元 Web UI 改造 + 保护性正确性修复

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **用户约束优先：** 本计划不包含 Git commit、push、reset、clean、stash、branch deletion 或 destructive overwrite。进度用 TaskList 与 `F:/tmp/chuangyue-phase1-ledger.md` 跟踪，不用 Git 提交跟踪。

**Goal:** 在保持浅色专业工作台和现有业务不破坏的前提下，完成附件 Phase 1 的二次元 Web UI 改造，并修复审查发现的保存/导出/可访问性保护性缺陷。

**Architecture:** 设计 Token 与原创 SVG 氛围层只增强舞台/空状态/反馈；谱面区保持白底高可读。保存/导出修复使用现有 `MusicalScore`，不引入 Music IR；新增 additive `/api/musicxml` 导出当前编辑后的谱面，现有 `/api/transcribe`、`/api/score`、`/api/fingering` 不变。统一 Canvas 与多轨播放不在本阶段。

**Tech Stack:** React 19.3.1、TypeScript 5.9.2、Vite 8.3.8、Vitest 5.1.1、Rust/Axum 0.8、score-core/score-quantize/score-api。

**Spec:** `docs/ANIME_VISUAL_DESIGN.md`、`docs/VIRTUAL_BAND_ARCHITECTURE.md`、`docs/UPGRADE_ROADMAP.md`、`docs/WEB_ARCHITECTURE_AUDIT.md`。

**审核门:** 用户批准本计划后才开始编码。当前文档状态为“计划，尚未实现”。

**已实现基线:** 现有 Rust API、三谱、编辑/undo/redo、指法、真实 FLAC 采样、四乐器 3D 与浅色设计系统已实现，并通过本轮自动验证；本计划只在其上做 Phase 1 改造，不重写这些能力。

## 0. 全局约束

1. 保留所有无关 dirty/untracked 文件；开工前与收工后各做一次状态快照。
2. 禁止 `git reset --hard`、`git clean -fd`、`git checkout -- .`；禁止未经批准删除/覆盖/提交/合并。
3. 一个 worktree 同一时间只有一个实现代理；只读审查可并行，但不得跑整套同源测试干扰实现。
4. 只声明当场量出来的结果；完整诊断输出保存 `F:/tmp/`。
5. 跨 Git Bash/Python 使用显式 Windows 路径或 `cygpath -w`；含中文改写优先脚本文件。
6. 任务中发现的缺陷当批修掉；报告使用“发现、改进、验收”。
7. 不编造性能/成本/音质数字；不声称完整 SFZ 等价。
8. 不静默切换暗色主题；不在谱面上叠加角色/粒子/渐变。
9. 不用循环动画冒充真实演奏；本阶段不合并四个 Canvas。
10. Phase A/B 真人门与旧任务 #20 状态不被本计划自动改变。

## 1. 文件结构

### 新增

| 文件 | 责任 |
|---|---|
| `web/src/lib/contrast.ts` | 纯色彩对比度计算 |
| `web/src/lib/contrast.test.ts` | Token 对比度回归测试 |
| `web/src/lib/designCss.test.ts` | CSS 可访问性静态守卫 |
| `web/src/lib/projectStorage.ts` | 项目保存/恢复序列化与校验 |
| `web/src/lib/projectStorage.test.ts` | 保存/恢复/旧数据迁移测试 |
| `web/src/lib/api.test.ts` | `fetchMusicXml` 请求/错误测试 |
| `web/src/components/NoteSprite.tsx` | 原创音符精灵 SVG |
| `web/src/components/NoteSprite.test.tsx` | SVG 可访问性渲染测试 |
| `web/src/components/Header.test.tsx` | 导航/保存/导出状态测试 |
| `crates/api/tests/musicxml_export_test.rs` | additive 导出端点测试 |
| `docs/PHASE1_REPORT.md` | 实施报告（收工时创建） |

### 修改

| 文件 | 改动 |
|---|---|
| `web/src/theme.ts` | 增加 `successText`、`accentText`；保留现有浅色 Token |
| `web/src/styles.css` | micro 对比度、focus-visible、reduced-motion、小字按钮纯色底、触控目标 |
| `web/src/App.tsx` | 挂载恢复项目；保存完整 envelope；导出当前 score；loading/empty 使用原创 SVG |
| `web/src/lib/api.ts` | 新增 `fetchMusicXml(score)` |
| `web/src/components/Header.tsx` | 导航状态、保存状态、导出可用性、键盘可达 |
| `web/src/components/Toolbar.tsx` | 状态芯片图标+文字+高对比文本色 |
| `web/src/components/InstrumentStage.tsx` | 舞台氛围/说明文本对比度/触控目标；不合并 Canvas |
| `web/src/components/ScoreWorkspace.tsx` | 示例/已加载状态说明对比度；谱面区不加装饰 |
| `crates/api/src/lib.rs` | 新增 `POST /api/musicxml` |
| `crates/quantize/src/musicxml.rs` | XML 转义 part id/name |
| `crates/quantize/tests/musicxml_test.rs` | 转义回归测试 |

## 2. 任务

### Task 1：保护性快照与禁操作确认

**Files:** 无生产代码；输出到 `F:/tmp/`。

- [ ] 运行并保存开工快照：

```bash
git status --short > F:/tmp/chuangyue-phase1-start-status.txt
git branch --show-current > F:/tmp/chuangyue-phase1-start-branch.txt
git rev-parse HEAD > F:/tmp/chuangyue-phase1-start-head.txt
git diff --stat > F:/tmp/chuangyue-phase1-start-diffstat.txt
git ls-files --others --exclude-standard > F:/tmp/chuangyue-phase1-start-untracked.txt
```

- [ ] 确认当前分支仍为 `m0-baseline`，HEAD 仍为 `ab05835c40a53df916fcf368475e55f442cbcc4a`；若不一致，停止并报告。
- [ ] 确认没有实现代理正在写同一工作区。
- [ ] 在 `F:/tmp/chuangyue-phase1-ledger.md` 记录 BASE、任务清单、禁操作清单。

**验收:** 快照文件存在；未执行任何清理/覆盖/提交。

### Task 2：设计 Token 与可访问性 CSS 基线

**Files:**
- Create: `web/src/lib/contrast.ts`
- Create: `web/src/lib/contrast.test.ts`
- Create: `web/src/lib/designCss.test.ts`
- Modify: `web/src/theme.ts`
- Modify: `web/src/styles.css`

**Interfaces:**

```ts
export function relativeLuminance(hex: string): number;
export function contrastRatio(a: string, b: string): number;
export function meetsTextAA(a: string, b: string, large?: boolean): boolean;
```

新增 Token（已本轮预测量，实施时仍需测试确认）：

```ts
successText: "#047857";
accentText: "#BE123C";
```

- [ ] RED：写 `contrast.test.ts`，断言：
  - `contrastRatio("#FFFFFF", "#4F46E5") >= 4.5`
  - `contrastRatio("#FFFFFF", "#8B5CF6") < 4.5`
  - `contrastRatio("#9AA0B4", "#FFFFFF") < 4.5`
  - `contrastRatio("#047857", "#E7F8F2") >= 4.5`
  - `contrastRatio("#BE123C", "#FFE9EE") >= 4.5`
- [ ] 运行 RED：

```bash
npm --prefix "F:/自动编码器/web" test -- src/lib/contrast.test.ts
```

预期失败：模块不存在。

- [ ] GREEN：实现 `contrast.ts`，新增 Token。
- [ ] RED：写 `designCss.test.ts`，读取 `web/src/styles.css`，断言存在：
  - `select:focus-visible`
  - `prefers-reduced-motion`
  - `.micro` 使用 `var(--ink2)`
  - `.btn-primary` 小字按钮不使用 `var(--grad-primary)` 作为背景
- [ ] 运行 RED：

```bash
npm --prefix "F:/自动编码器/web" test -- src/lib/designCss.test.ts
```

- [ ] GREEN：修改 CSS：
  - `.micro { color: var(--ink2); }`
  - 扩展 focus-visible 到 select/textarea/[tabindex]/summary。
  - `@media (prefers-reduced-motion: reduce)` 关闭非必要 animation/transition。
  - `.btn-primary` 与 `.seg-btn.on-grad` 小字白字背景改为 `var(--primary)`；`grad.primary` 保留给品牌/大装饰。
  - 增加 `--success-text`、`--accent-text`。
- [ ] 运行 GREEN：

```bash
npm --prefix "F:/自动编码器/web" test -- src/lib/contrast.test.ts src/lib/designCss.test.ts
```

**验收:** 对比度测试通过；CSS 守卫通过；浏览器 computed style 复核 micro/按钮/focus/reduced-motion。

**风险:** 静态 CSS 测试较脆弱；只守卫关键规则，不替代浏览器验收。

### Task 3：项目保存与恢复（W-01）

**Files:**
- Create: `web/src/lib/projectStorage.ts`
- Create: `web/src/lib/projectStorage.test.ts`
- Modify: `web/src/App.tsx`

**Interfaces:**

```ts
export interface SavedProjectV1 {
  schemaVersion: 1;
  score: MusicalScore;
  beat: BeatInfo | null;
  fingering: ElementFingering[][];
  instrument: Instrument;
  peaks: number[];
  duration: number;
  savedAt: string;
}
export function serializeSavedProject(input: Omit<SavedProjectV1, "schemaVersion" | "savedAt">): string;
export function parseSavedProject(raw: string | null): SavedProjectV1 | null;
```

- [ ] RED：写测试覆盖：
  - 合法 v1 roundtrip。
  - 旧格式 `{score, beat, fingering, instrument}` 迁移为 v1，peaks/duration 缺省为 `[]/0`。
  - 非法 JSON 返回 null。
  - 缺 score/parts、divisions<=0、非法 instrument 返回 null。
  - peaks 非数组返回 null。
- [ ] 运行 RED：

```bash
npm --prefix "F:/自动编码器/web" test -- src/lib/projectStorage.test.ts
```

- [ ] GREEN：实现纯序列化/校验。
- [ ] 修改 App：
  - 挂载时读取 `localStorage["sw-project"]`；合法则恢复 score/beat/fingering/instrument/peaks/duration，`status="ready"`、`saved=true`、`file=null`。
  - 非法则显示明确错误，不静默清空用户数据。
  - `handleSave` 写入完整 v1 envelope。
- [ ] 运行 GREEN：

```bash
npm --prefix "F:/自动编码器/web" test -- src/lib/projectStorage.test.ts
```

**验收:** 保存→刷新→恢复谱面/波形/乐器/指法；saved 状态真实；非法数据不崩溃。

**API 影响:** 无。

**风险:** 恢复后无原始音频文件，导出必须走 Task 4 的当前 score 路径。

### Task 4：导出当前编辑后的 MusicXML（W-02）

**Files:**
- Modify: `crates/quantize/src/musicxml.rs`
- Modify: `crates/quantize/tests/musicxml_test.rs`
- Modify: `crates/api/src/lib.rs`
- Create: `crates/api/tests/musicxml_export_test.rs`
- Modify: `web/src/lib/api.ts`
- Create: `web/src/lib/api.test.ts`
- Modify: `web/src/App.tsx`
- Modify: `web/src/components/Header.tsx`

**新增 API（additive）:**

```text
POST /api/musicxml
Request:  { "score": MusicalScore }
Response: { "musicxml": string }
```

现有 `/api/transcribe`、`/api/score`、`/api/fingering` 请求/响应不变。

- [ ] RED：在 `musicxml_test.rs` 增加 part name `A&B<C>"D"` 测试，断言输出含 `A&amp;B&lt;C&gt;&quot;D&quot;` 且标准解析器可读。
- [ ] 运行 RED：

```bash
cargo test -p score-quantize --test musicxml_test
```

- [ ] GREEN：在 `musicxml.rs` 增加 XML 转义并用于 part id/name。
- [ ] RED：写 `musicxml_export_test.rs`：
  - POST `/api/musicxml` 传入含 MIDI 61 的 score，返回 200 且 XML 含对应音高。
  - 缺 score 返回 400/422（按 Axum JSON 拒绝实际状态断言）。
  - 不依赖模型路径。
- [ ] 运行 RED：

```bash
cargo test -p score-api --test musicxml_export_test
```

- [ ] GREEN：在 `api/src/lib.rs` 注册路由与 handler。
- [ ] RED：写 `api.test.ts`，mock fetch，断言 `fetchMusicXml(score)` POST JSON、返回 musicxml、非 2xx 抛错。
- [ ] 运行 RED：

```bash
npm --prefix "F:/自动编码器/web" test -- src/lib/api.test.ts
```

- [ ] GREEN：实现 `fetchMusicXml`；App `handleExport` 使用当前 score，不再要求 file；`canExport = Boolean(score && isTranscriptionInstrument(instrument))`。
- [ ] 运行 GREEN：

```bash
cargo test -p score-quantize --test musicxml_test
cargo test -p score-api --test musicxml_export_test
npm --prefix "F:/自动编码器/web" test -- src/lib/api.test.ts
```

**验收:** 编辑音高/时值/删除后导出保留修改；示例无原始文件也可导出；XML 可解析；特殊字符不破坏 XML。

**风险:** 新端点必须 additive；不得改变现有 score 端点行为。

### Task 5：Header 导航与项目状态统一

**Files:**
- Modify: `web/src/components/Header.tsx`
- Create: `web/src/components/Header.test.tsx`
- Modify: `web/src/App.tsx`（如需传递恢复/保存状态）

- [ ] RED：写 `Header.test.tsx`，用 `renderToStaticMarkup` 断言：
  - 当前视图按钮有 `aria-current="page"`。
  - 保存按钮有可访问名称。
  - `canExport=false` 时导出按钮 disabled。
  - `saved=false` 显示“未保存”，`saved=true` 显示“已保存”。
- [ ] 运行 RED：

```bash
npm --prefix "F:/自动编码器/web" test -- src/components/Header.test.tsx
```

- [ ] GREEN：完善 Header 状态与键盘可达；导航保持 button 焦点，不引入不可达自定义控件。
- [ ] 运行 GREEN：

```bash
npm --prefix "F:/自动编码器/web" test -- src/components/Header.test.tsx
```

**验收:** 键盘可切换视图；保存/导出状态与真实项目一致；屏幕阅读器可获知当前视图。

### Task 6：原创 SVG 氛围与统一反馈状态

**Files:**
- Create: `web/src/components/NoteSprite.tsx`
- Create: `web/src/components/NoteSprite.test.tsx`
- Modify: `web/src/App.tsx`
- Modify: `web/src/components/Toolbar.tsx`
- Modify: `web/src/components/InstrumentStage.tsx`
- Modify: `web/src/components/ScoreWorkspace.tsx`

- [ ] RED：写 `NoteSprite.test.tsx`，断言渲染 `<svg>`、`role="img"`、可访问标题、无外部资源引用。
- [ ] 运行 RED：

```bash
npm --prefix "F:/自动编码器/web" test -- src/components/NoteSprite.test.tsx
```

- [ ] GREEN：实现原创音符精灵 SVG；不使用外部动漫 IP。
- [ ] 修改 App loading/drag overlay：用 NoteSprite 替代纯字符装饰；loading 仍显示真实解析状态。
- [ ] 修改 Toolbar 状态芯片：
  - ready：`✓ 已解析`，文本用 `successText`。
  - error：`! 处理失败`，文本用 `accentText`。
  - loading/idle：图标+文字，不只靠颜色。
- [ ] 修改 InstrumentStage/ScoreWorkspace 说明文本：必需说明用 `ink2`，装饰才用 `ink3`。
- [ ] 运行 GREEN：

```bash
npm --prefix "F:/自动编码器/web" test -- src/components/NoteSprite.test.tsx src/components/Toolbar.test.tsx
```

**验收:** 空/加载/错误/成功状态有图标+文字+高对比；原创资产无外部许可风险；谱面区无装饰遮挡。

### Task 7：响应式与舞台触控打磨

**Files:**
- Modify: `web/src/styles.css`
- Modify: `web/src/components/InstrumentStage.tsx`
- Modify: `web/src/components/Toolbar.tsx`（如需）

- [ ] 调整移动端触控目标：hi-hat 演奏法按钮、贝斯/鼓试听按钮最小高度建议 44px；保持网格不溢出。
- [ ] 确认 600px 以下 Transport 不遮挡谱面最后一行；页面 paddingBottom 足够。
- [ ] 舞台背景保持浅色渐变；不合并 Canvas；不添加无事件循环动画。
- [ ] 浏览器验证 390、768、1440 宽度：

```text
F:/tmp/chuangyue-phase1-mobile-390.png
F:/tmp/chuangyue-phase1-tablet-768.png
F:/tmp/chuangyue-phase1-desktop-1440.png
```

- [ ] 记录 document scrollWidth/clientWidth、Canvas 数量、横向溢出、控件可达性。

**验收:** 三档截图无横向溢出；移动端可点击上传/示例/播放/乐器切换/试听；舞台仍为当前单乐器视图，不冒充统一乐队。

**风险:** 触控目标增大可能改变舞台高度；必须复核谱面可见区域。

### Task 8：全量回归、浏览器金路径与实施报告

**Files:**
- Create: `docs/PHASE1_REPORT.md`
- Output: `F:/tmp/chuangyue-phase1-*`

- [ ] 运行前端全量测试与构建：

```bash
npm --prefix "F:/自动编码器/web" test > F:/tmp/chuangyue-phase1-vitest.log 2>&1
npm --prefix "F:/自动编码器/web" run build > F:/tmp/chuangyue-phase1-build.log 2>&1
```

- [ ] 运行 Rust 回归：

```bash
cargo test --workspace --exclude m0cli > F:/tmp/chuangyue-phase1-rust-libraries.log 2>&1
M0_BEAT_MODELS="F:/tmp/btprobe/models" cargo test --workspace > F:/tmp/chuangyue-phase1-cargo-test-with-models.log 2>&1
```

- [ ] 运行采样脚本单测（本阶段不重建采样）：

```bash
python scripts/test-sample-assets.py > F:/tmp/chuangyue-phase1-sample-unit.log 2>&1
```

- [ ] 浏览器金路径：
  1. 打开页面，确认浅色工作台。
  2. 加载《茉莉花》示例。
  3. 编辑一个音符，确认 undo/redo。
  4. 保存，刷新，确认恢复。
  5. 导出 MusicXML，确认包含编辑后音高。
  6. 播放/暂停/停止，确认高亮与波形。
  7. 切换吉他/钢琴/贝斯/鼓，确认试听与拒绝消息。
  8. 打开跟弹开关（不要求真人麦克风评分通过）。
  9. 键盘完成视图切换、保存、播放。
  10. reduced-motion 模拟下确认非必要动效关闭。
- [ ] 保存截图与证据 JSON：

```text
F:/tmp/chuangyue-phase1-browser-evidence.json
F:/tmp/chuangyue-phase1-golden-path.png
```

- [ ] 收工快照并与开工快照比较，确认无关 dirty/untracked 未被删除/覆盖：

```bash
git status --short > F:/tmp/chuangyue-phase1-end-status.txt
git ls-files --others --exclude-standard > F:/tmp/chuangyue-phase1-end-untracked.txt
```

- [ ] 写 `docs/PHASE1_REPORT.md`，按“发现、改进、验收”记录：
  - 修改文件与新增文件。
  - 测试命令、exit code、测试数。
  - 截图路径与浏览器实测尺寸。
  - 已知风险与未通过真人门。
  - 未执行 Git 提交/清理声明。

**验收:** 自动门全部通过；浏览器金路径有证据；报告区分已自动验证与待真人验收；用户确认浅色动漫方向与谱面可读性后才标记 Phase 1 真人门通过。

## 3. API 影响汇总

| API | 影响 |
|---|---|
| `GET /api/health` | 不变 |
| `POST /api/transcribe` | 不变 |
| `POST /api/score` | 不变 |
| `POST /api/fingering` | 不变 |
| `POST /api/musicxml` | 新增 additive，导出当前 score |

## 4. 存在风险与回退

| 风险 | 缓解 |
|---|---|
| 保存恢复引入坏状态 | 纯校验测试；非法数据不清空；恢复失败显示错误 |
| 导出新端点破坏现有 API | additive 路由；现有 score/fingering 测试全量回归 |
| CSS 改动影响谱面可读性 | 谱面区白底守卫；浏览器截图复核 |
| 渐变改纯色影响品牌感 | 品牌/大装饰保留渐变；小字按钮优先可读性 |
| 触控目标增大导致溢出 | 三档视口实测 scrollWidth/clientWidth |
| 误动 dirty/untracked | 开工/收工快照；禁止宽泛 git add/clean |
| 测试依赖外部模型 | 显式 `M0_BEAT_MODELS`；裸跑失败根因记录 |

回退方式：本阶段不提交 Git；若某任务引入回归，优先修复根因。需要撤销本轮新增文件时，只删除本轮创建且确认无用户数据的文件；不得清理既有 untracked。

## 5. 明确不在 Phase 1

- 不实现 MusicProject/MusicTrack/MusicEvent。
- 不实现 EnsembleTransport/多轨 mixer。
- 不合并四个 Canvas 为 EnsembleStage。
- 不实现贝斯 TAB/鼓谱/PDF/MIDI/WAV。
- 不接入 AI 生成/音源分离/外部高成本 API。
- 不启动旧任务 #20。
- 不关闭 Phase A/B 真人门。

## 6. 审核清单

请用户确认：
- Phase 1 范围接受“UI 改造 + W-01/W-02/W-09 保护性修复”。
- 浅色动漫方向与原创 SVG 氛围层可接受。
- 新增 `/api/musicxml` additive 端点可接受。
- 统一舞台/Music IR 延后到 Phase 2/5 可接受。
- 不执行 Git 提交/清理的约束继续有效。

**审核通过前不开始编码。**
