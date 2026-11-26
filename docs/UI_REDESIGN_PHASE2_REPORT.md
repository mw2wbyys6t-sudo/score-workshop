# UI 重设计 + Phase 2 统一舞台 实施报告

日期：2026-11-26
规格：`docs/superpowers/specs/2026-11-26-ui-redesign-phase2-design.md`
计划：`docs/superpowers/plans/2026-11-26-ui-redesign-phase2.md`
账本：`F:/tmp/chuangyue-redesign-ledger.md`
执行：会话内顺序 TDD（RED→GREEN 当场运行）；未创建 worktree/分支；未执行任何 Git commit/push/reset/clean/stash/branch deletion。

## 一、发现

1. 旧 UI 视觉平淡、布局浪费：鼓模型居中偏小、Canvas 大片空白、试听行固定列被裁切、卡片为实白缺乏层次。
2. 四个独立条件 Canvas（吉他/钢琴/贝斯/鼓）并非统一舞台，切换即卸载重建，无法同屏呈现乐队。
3. 缺乏动漫识别度与玻璃/灯光质感；品牌带与 accent 插画不足。
4. 舞台 primitives（StudioEnv/ModelBoundary）内嵌于 InstrumentStage，无法被统一舞台复用。
5. 继承 Phase 1 的待真人项：编辑→undo/redo 浏览器自动化 noop（无报错），需真人复核。

## 二、改进

### 组 A：UI 外壳 + 浅色动漫换肤
- `theme.ts`：新增 `glass`、`stageBackdrop`（浅色演唱会灯光径向渐变）、`brandBand`。
- `styles.css`：新增 `--glass-bg/--stage-backdrop/--space-1..5/--type-1..6`、`.glass-card`、`.shell-grid`（响应式）、`.transport-dock`；`.card/.panel` 玻璃化；试听条改 flex-wrap 不裁切（按钮 ≥44px）。
- `AppShell.tsx`（新）：header/main/panels/waveform/transport/overlay 插槽 + 拖拽 handlers + `gridColumns` 保留视图权重；App 接入后所有 state/handlers/props 不变。
- `Header` 根改 div，由 AppShell 提供 `<header>` landmark（避免嵌套）。
- `AccentMotifs.tsx`（新）：原创 Sparkle/SoundRings/StageBeams SVG（role=img+title、无外部资源）；StageBeams 用于舞台背景、Sparkle 用于上传空态；谱面不加装饰。

### 组 B：Phase 2 统一舞台
- `three/stagePrimitives.tsx`（新）：抽出 StudioEnv/ModelBoundary 共享。
- `lib/ensembleLayout.ts`（新）：STAGE_SLOTS/LOCAL_CENTERS/groupOffset/focusPose/routePick/routeDrum/notesFor/isRigActive 纯函数 + 单测。
- `EnsembleStage.tsx`（新）：**单一** R3F Canvas，StageFloor + 四乐器 rig（group 偏移补偿）同屏；FocusControls 按 focus 设置相机 target/position；非聚焦 rig 不接收 activeNotes/点击（noop 路由）；复用 `player` 的 Tone.Transport 单例为唯一时钟（不新建 Transport）。
- `InstrumentStage`：条件 Canvas 替换为 `<EnsembleStage focus=… hiHatTechnique=…>`；试听/hi-hat 条移至 Canvas 外按乐器条件渲染；切换器 aria-label="聚焦乐器"。

## 三、验收（当场测量）

| 命令 | exit | 结果 |
|---|---|---|
| `npm --prefix web test` | 0 | 220 passed |
| `npm --prefix web run build` | 0 | tsc -b + vite build |
| `cargo test --workspace --exclude m0cli` | 0 | 65 passed / 0 failed |
| `M0_BEAT_MODELS=F:/tmp/btprobe/models cargo test --workspace` | 0 | 68 passed / 0 failed |
| `python scripts/test-sample-assets.py` | 0 | 5 tests OK |

浏览器（Browser Use + CDP 视口）：
- 单 Canvas：guitar/drums/piano 聚焦切换下 `canvases=1`，四 rig 同屏（见 ensemble.jpg）。
- 390/768/1440：scrollWidth==clientWidth，无横向溢出，canvases=1。
- 播放→暂停→停止、贝斯精确拒绝消息、鼓试听、保存→刷新→恢复、`/api/musicxml` 导出当前谱面 200 含音高：均通过。
- 对比度/reduced-motion/focus-visible/44px 守卫继承 Phase 1 并保持绿。

证据：
- `F:/tmp/chuangyue-redesign-{mobile-390,tablet-768,desktop-1440}.png`
- `F:/tmp/chuangyue-redesign-ensemble.jpg`（统一舞台同屏）
- `F:/tmp/chuangyue-redesign-browser-evidence.json`
- 日志 `F:/tmp/chuangyue-redesign-*.log`

成果保护：
- 收工 untracked 对比开工仅减少两个旧 `web/dist` 构建产物（被新 build 替换，可再生）；其余无关 untracked 全保留。
- tracked diff：22 files / 789+ / 300-（均为本阶段相关修改）。
- 未做 Git 提交/清理。

## 四、存在风险与未通过门

- 编辑→undo/redo 浏览器步自动化 noop，待真人复核（继承 Phase 1）。
- Phase A 真人听感门、Phase B 真人交互门、旧任务 #20 保持开放。
- 统一舞台初始同时加载四 GLB，首屏负载高于旧单乐器；非聚焦乐器 inert 为设计语义（聚焦控制），真人需确认体验。
- CDP PNG 偶发损坏（incomplete IDAT），统一舞台截图改用 JPEG 存证。
- 重设计真人门：需用户确认新视觉与统一舞台体验后才关闭。

## 五、明确不在本次

Music IR / 多轨 mixer / 每轨 volume·pan·mute·solo / 贝斯 TAB / 鼓谱 / PDF / AI 生成 / 音源分离 / 外部高成本 API / 暗色主题 / 启动 #20。