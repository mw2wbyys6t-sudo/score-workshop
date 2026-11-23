# Score Workshop 2.0 · Phase 0 项目审查报告（UI_UX_AUDIT）

- 日期：2026-11-23
- 分支：`m0-baseline`（HEAD `705c4d1` chore(brand): 更名创乐工坊）
- 审查范围：只读审查，未修改业务逻辑。依据《Score Workshop 2.0 全面优化方案》Phase 0 要求。
- 部署现状：Rust 后端 `target/release/score-api.exe` :8080；前端 `vite preview` :4173；Cloudflare 快速隧道公网体验链接（临时，进程存活期间有效）。

---

## 1. 当前架构分析

### 1.1 技术栈（保留，不更换）
- 后端：Rust workspace（axum 0.8），crates：core / transcribe(basic-pitch-rs+symphonia) / beat(beat-this) / quantize / fingering / api / m0cli。CPU 推理，零 IPC。
- 前端：React 19.3.1 + TypeScript 5.9 + Vite 8；three 0.187 + @react-three/fiber 9.8.2 + drei 10.7.9；VexFlow 5.3（五线谱）；自研 SVG 简谱；Tone 15（播放）。**无 Tailwind**，样式 = `theme.ts` tokens + `styles.css` + 组件内联。
- 类型契约：ts-rs 从 Rust 生成 `web/src/types/*`，单一事实源 `MusicalScore`。

### 1.2 数据流（已统一，符合方案 §7.3）
`音频 → NoteEvent → MusicalScore(revision0) → 派生 {StaffView, JianpuView, Fingering, 3D, Playback}`。
编辑产生新 revision，undo/redo 恢复全部视图。**不存在各视图独立权威数据**（六线谱尚未实现，实现时必须从同一 IR+指法派生）。

### 1.3 前端模块现状（`web/src/`）
- `App.tsx`：状态中枢（score/beat/fingering/sel/history/future/mode/follow/playhead）。
- `components/`：Header / InstrumentStage / ScoreWorkspace / Toolbar / Waveform / EditPanel / FingeringPanel / FollowPanel。
- `score/`：StaffView(VexFlow) / JianpuView(SVG) / jianpu / scoreEdit / mock。**无 tab/ 六线谱**。
- `three/`：GuitarModel(加载 glb) / Fretboard(程序化回退) / Keyboard(程序化) / toon。
- `lib/`：api / player / waveform / music(坐标) / pitch / follow / useFollow。
- 目录与方案 §14 目标结构的差距：未分 app/features/hooks/styles 子目录；可渐进整理，不强制一次性迁移。

### 1.4 播放与同步现状
- `player.ts` 用 Tone.Transport.scheduleOnce 预调度全 Part；`playhead` 100ms interval → `playheadBeats` 驱动 Staff/Jianpu 光标；`activeNotes` 驱动 3D 高亮。**单一时间源已具备**，但波形/乐谱/3D 仍由 interval+回调驱动，未完全统一到 `getOutputTimestamp`（方案 §8.3 要求统一映射，Phase 5 处理）。

---

## 2. 当前 UI 问题清单（对照方案 §3.1）

1. 现为**浅色**主题（上一轮按"大众审美"做的现代浅色），与 2.0 目标 **Premium Dark Music Studio** 不符；缺少 DAW 式空间层次。
2. 顶部导航零散：模式切换+流程芯片堆在右侧，无"工作台/音频分析/乐谱编辑/3D指法/学习模式"主导航，无项目名/保存状态，右側无 Undo/Redo/Save/Export/Settings。
3. 乐谱区空间利用率低，无缩放/页面模式/小节跳转；**无六线谱**页签。
4. 指法面板信息过少（仅 弦/品/指），缺 音名/MIDI/时值/起始/小节/置信度/候选指法。
5. 播放器缺 播放速度/音量/节拍器/循环/停止/时间刻度/拖动定位；波形无时间轴组织。
6. 空状态朴素（"上传后显示"灰条），示例与真实内容区分弱。
7. 无完整响应式（窄屏会挤压/溢出）；无键盘快捷键；无 Tooltip。
8. 控件状态不全（部分按钮无 loading/error/selected 完整态）。

## 3. 当前 3D 模型问题清单

### 吉他 `web/public/models/guitar.glb`（165,636 B，51 网格）
- 来源：**Blender 4.2 无头自建**（`tools/model_guitar.py`），许可=自有，无外部资产风险。✔ 符合"自行制作"。
- 问题：低/中模程序化拼装（琴体=两椭圆圆柱重叠），**无木纹/PBR/漆面反射**；品丝/弦钮细节不足；音孔/罗圈花/琴桥粗糙；Toon 平涂材质（上一轮二次元路线）与 2.0"真实产品级 PBR"目标不符。
- 优点：坐标系与拾取映射已统一（`string_0..5`/`fret_1..22` 命名 + 拾取代理面），指法定位准确，可独立控制弦/品。✔ 保留该坐标系统。

### 钢琴 `three/Keyboard.tsx`
- **程序化 Box 拼装，非独立 GLB，非 88 键**（动态音域覆盖谱面）。白/黑键独立、按下动画、MIDI→键映射正确。✔ 映射保留。
- 问题：键位比例/材质/阴影/灯光不达产品级；无独立琴体底座；需按方案 §5 重制 88 键 GLB。

## 4. 当前功能保留清单（不得破坏）

- 上传/拖拽 + 浏览器解码→WAV→后端 symphonia 兜底；QQ 加密格式明确报错。
- AI 转录(basic-pitch) + 节拍(beat-this) + 量化 + 落谱 + MusicXML 导出。
- 五线谱(VexFlow, 双手大谱表) + 简谱(SVG, 双手切换) + 编辑(升降/时值/删除/undo/redo) + 拍号覆盖。
- 指法(Rust Viterbi 吉他/钢琴, 逐 Part) + 3D 指号 + 选中联动。
- 3D 吉他 glb 加载/拾取/高亮/弦振动 + 错误回退；钢琴按键动画/动态音域。
- 播放(全 Part 合并高亮) + 播放光标 + 自动滚动 + 波形/小节线/播放头。
- 跟弹判定(M6: 单音检测+命中引擎+麦克风面板)。
- A/B 布局权重(我在学/我在扒谱) + localStorage 记忆。
- 后端 API `/api/health|transcribe|score` 与 Rust 测试、前端 34 测试。

## 5. 推荐修改文件清单（Phase 1 优先）

| 文件 | 动作 |
|---|---|
| `web/src/theme.ts` | 重写为 2.0 深色 Design Tokens（§2.2），保留 score-paper 浅色 |
| `web/src/styles.css` | tokens.css 化：CSS Variables + 组件类 + 状态(hover/active/disabled/loading) + 尺寸规范(§2.4) |
| `web/src/components/Header.tsx` | 重构顶部导航：左 logo+项目名+保存状态 / 中 主导航 / 右 undo/redo/save/export/settings |
| `web/src/App.tsx` | 五区布局重构 + 底部播放器固定 + 响应式断点 |
| `web/src/components/Toolbar.tsx` | 升级为完整播放控制条(播放/暂停/停止/速度/音量/节拍器/循环/BPM/拍号) |
| `web/src/components/Waveform.tsx` | 时间刻度+拖动定位+小节标记+循环区间 |
| `web/src/components/FingeringPanel.tsx` | 扩充音符/指法/识别三组信息 |
| `web/src/components/ScoreWorkspace.tsx` | 增加六线谱页签占位+缩放+小节跳转（六线谱实现放 Phase 4） |
| `web/src/components/InstrumentStage.tsx` | 舞台工具栏(正/侧/俯/自由/重置/细节)+沉浸模式 |

Phase 2/3（模型）：`tools/model_guitar.py` 重制高模+PBR、新增 `tools/model_piano.py`(88键)、`three/GuitarModel.tsx`/`Keyboard.tsx` 材质升级。

## 6. 可能的风险

1. **深色主题 vs 乐谱可读性**：必须保留乐谱浅色纸面（§2.2/建议2），否则阅读退化。→ score 区独立 `--score-paper`。
2. **风格转向**：上一轮刚做浅色"大众审美"，2.0 转深色 DAW；需用户确认取舍（本报告默认按 2.0 深色）。
3. **大改破坏业务**：严格分 Phase、每阶段可运行+测试+截图（§16）。
4. **3D 性能**：高模+PBR 增加 draw call/纹理；需 InstancedMesh(弦/品/键)、复用材质、资源释放、降级档（§13）。
5. **模型许可**：只自建或明确商业许可资产；不下载无授权模型（§4.3）。
6. **隧道临时性**：体验链接依赖本机进程；正式部署需服务器（另行处理）。
7. 工作区存在未提交的历史过程文档（docs/*.md）与 Cargo.lock 改动，保留不删。

## 7. Phase 1 具体实施计划（待确认后执行）

目标：深色 Premium DAW 视觉 + 五区布局 + 完整控件状态，核心操作可用，不破坏业务。
1. 建立 `theme.ts`/`styles.css` 深色 tokens（§2.2/2.4），乐谱纸面浅色。
2. 重构 Header 为三段式顶部导航（含主导航选中态、保存状态、右侧工具）。
3. App 五区布局：3D | 乐谱 并排 → 指法信息 → 波形时间轴 → 固定底部播放器；桌面/笔记本断点。
4. Toolbar→播放控制条；Waveform→时间轴(刻度/拖动/小节)。
5. FingeringPanel 三组信息；ScoreWorkspace 页签(五线/简谱/六线占位)+缩放。
6. InstrumentStage 舞台工具栏+视角重置。
7. 控件全状态 + Tooltip + 快捷键(Ctrl+Z/Shift+Z/Space/Ctrl+S，不覆盖输入框)。
验收：风格统一、层级清晰、核心可用；`tsc`+34 前端测试+Rust 测试通过；浏览器截图；报告已完成/未完成/遗留。

> 按 §16：Phase 0 已完成。**未经确认不执行 Phase 1+。**