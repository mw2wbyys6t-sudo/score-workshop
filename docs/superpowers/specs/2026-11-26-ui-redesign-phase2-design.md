# 创乐工坊 UI 重设计 + Phase 2 统一舞台 设计规格

日期：2026-11-26
状态：已获用户批准（方向＝浅色动漫工作台升级；顺序＝先 UI 外壳再 Phase 2）。
上游：`docs/ANIME_VISUAL_DESIGN.md`、`docs/UPGRADE_ROADMAP.md`、`docs/VIRTUAL_BAND_ARCHITECTURE.md`、`docs/PHASE1_REPORT.md`。
约束：保留 Rust 后端与 `/api/transcribe`、`/api/score`、`/api/fingering`、`/api/musicxml` 不变；保留全部无关 dirty/untracked；不做 Git commit/push/reset/clean/stash/branch deletion；同一工作区同一时间一个实现代理；只声明当场测量结果；诊断输出存 `F:/tmp/`。

## 1. 目标与非目标

目标：
- 整 UI 换肤为“浅色动漫工作台”：玻璃卡片、渐变品牌带、舞台灯光背景、原创 SVG accent、统一尺度与停靠播放条；修掉布局浪费（舞台模型偏小、试听行裁切、Canvas 空白）。
- Phase 2：把四个独立条件 Canvas 合并为单一 `EnsembleStage`（一个 R3F Canvas、共享舞台、单一时钟），乐器切换变为共享舞台上的聚焦控制。

非目标（不在本次）：
- Music IR / 多轨 mixer / 每轨 volume·pan·mute·solo（Phase 5）。
- 贝斯 TAB / 鼓谱 / PDF / AI 生成 / 音源分离 / 外部高成本 API。
- 暗色主题；谱面叠加装饰；循环动画冒充真实演奏。
- 关闭 Phase A/B 真人门与旧任务 #20。

## 2. 视觉语言与 tokens

扩展 `web/src/theme.ts`（保留现有浅色 token 与 Phase 1 的 successText/accentText）：
- `glass`：卡片背景 `rgba(255,255,255,.72)` + `backdrop-filter: blur(14px)` + 1px `line` 边框。
- `stageBackdrop`：浅色径向“演唱会灯光”渐变（靛蓝/紫低饱和光晕 + 白底），仅舞台卡使用。
- `brandBand`：头部品牌渐变带（沿用 grad.primary，仅品牌/大装饰）。
- 尺度：spacing 4/8/12/16/24；radius card 20 / control 12 / pill 999；type 12/13/14/16/20/28；shadow 沿用 card/lift/pop。
- accent 插画色：primary/primary2/accent/success 的低饱和变体供 SVG motif。

对比度与可访问性守卫（继承 Phase 1，不得回退）：
- 必需小字用 ink2；小字白字按钮纯色 primary 底；focus-visible 覆盖 button/input/select/textarea/[tabindex]/summary；`prefers-reduced-motion` 关闭非必要动效；触控目标 ≥44px。

## 3. 布局外壳 AppShell

新增 `web/src/components/AppShell.tsx`（纯布局容器，children 插槽）：
- sticky 顶栏：品牌带 + 主导航 + 项目状态（aria-live）+ 操作（撤销/重做/导出/保存）。
- 主区响应式网格：左舞台卡（flex:1，min-height 提升，模型 auto-fit 充满）、右乐谱卡；≥980px 双列，<980px 单列。
- 次区：编辑/指法/跟弹统一 panel 卡行（flex wrap）。
- 波形卡。
- 底部停靠玻璃播放条（fixed；<600px relative）。
- 统一 16px gap、卡片圆角与阴影来自 tokens。

`App.tsx` 改为把现有子组件放入 AppShell 插槽；**所有 state/handlers/props 传递保持不变**。

## 4. 组件换肤映射（纯视觉，行为不变）

- `Header` → 品牌带样式（保留 aria-current/aria-live/禁用逻辑）。
- `Toolbar` → 停靠玻璃播放条；分组簇（播放/上传/示例 | 速度/音量/音色 | 节拍器/循环 | BPM/拍号 | 状态芯片）；保留全部 props 与测试断言。
- `InstrumentStage` → 舞台卡：stageBackdrop、乐器 pill 切换、试听网格（44px、换行/可滚不裁切）、hi-hat 分段；Phase 2 后内部替换为 EnsembleStage。
- `ScoreWorkspace` → 乐谱卡：视图 tabs + 声部切换；谱面白底无装饰。
- `EditPanel`/`FingeringPanel`/`FollowPanel` → 统一 panel 卡。
- `Waveform` → 波形卡。

## 5. 动漫 accent 层

扩展 `NoteSprite` 家族为原创 SVG motif（星光、声波环、舞台光束），仅用于：舞台背景、空态、加载态、品牌带。**绝不覆盖谱面**。reduced-motion 关闭环境动效。无外部 IP/资源。

## 6. Phase 2 统一舞台（外壳完成后实施）

- 新增 `web/src/components/EnsembleStage.tsx`：**单一** `<Canvas>`；内含 StageFloor + 四个乐器 rig（复用现有 GuitarModel/PianoModel/BassModel/DrumKitModel 与各自 ModelBoundary fallback），固定舞台站位。
- `focus: Instrument` prop：控制相机 target/zoom 聚焦某乐器；activeNotes/onPick/onDrum 路由到聚焦乐器；hit 动画仍由真实事件驱动。
- 单一时钟：复用 `player.ts` 的 Tone.Transport 单例；新增 StageClock context 暴露 transportSeconds 供 rig 订阅；不新建第二个 Transport。
- 乐器切换器语义变为“聚焦”，仍设置 playback/sample 路由的 instrument；**不再渲染四个条件 Canvas**。
- 保留 WebGL fallback；WebGPU 仅可选不启用。
- 接口：`EnsembleStage({ focus, activeNotes, onPick, onDrum, fingering, low, high })`，与现 InstrumentStage 对外 props 兼容以便替换。

## 7. 测试与验收

- 现有 205 前端测试 + Rust 65/68 + 采样 5 保持绿。
- 新增：纯逻辑模块 `web/src/lib/ensembleLayout.ts`（舞台站位、focus 相机 target/zoom、hit 路由）配 Vitest 单测；AppShell 以 renderToStaticMarkup 断言插槽/ landmarks；EnsembleStage 的“单 Canvas”由浏览器实测 canvases=1 验证（R3F Canvas 不做 SSR 渲染断言）。CSS 守卫扩展（glass/stageBackdrop）。
- 浏览器金路径 + 390/768/1440 截图；确认单 Canvas（canvases=1）、无横向溢出、对比度守卫、reduced-motion、focus-visible。
- 编辑/undo/redo、保存恢复、导出、播放、贝斯拒绝、鼓试听回归（编辑步若自动化仍 noop 记待真人）。
- 收工 untracked 对比仅允许可再生构建产物变化。

## 8. 顺序与交付

1. UI 外壳 + 换肤 + accent（Task 组 A）。
2. Phase 2 EnsembleStage + 单一时钟 + 聚焦控制（Task 组 B）。
3. 全量回归 + 浏览器证据 + 报告 `docs/UI_REDESIGN_PHASE2_REPORT.md`。
设计阶段两者一起定稿；实现顺序 A→B（一个实现代理）。