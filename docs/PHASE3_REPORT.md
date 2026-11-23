# Phase 3 实施报告（钢琴 88 键 GLB）

- 日期：2026-11-23 · 分支 m0-baseline · 来源：Blender 4.2 无头自建（许可自有）。
- 资产：`web/public/models/piano.glb`（137,360 B）。脚本 `tools/model_piano.py`。88 键 A0(21)–C8(108)，52 白+36 黑，L=12.22。

## 已完成
1. 独立白/黑键网格，命名 `key_<midi>`，正确键位比例（白宽0.235/深1.5，黑宽0.14/深0.95/更高）。
2. 琴体 Case/背板/侧木/红呢毡，PBR（ivory/ebony/case 清漆）。
3. `PianoModel.tsx`：useGLTF 加载，MIDI→键位（`pianoKeyX` 与建模同公式），点击键→onPick(midi)。
4. 按键下沉动画（useFrame lerp，黑键行程更大）；活跃键高亮**左右手分配色**（≥60 右手=主色，<60 左手=紫）。
5. 指号 Text 标记；InstrumentStage 钢琴分支 Suspense+错误边界回退程序化 Keyboard。
6. 坐标 helper 入 `lib/music.ts`（PIANO_LOW/HIGH/WW/WD/LEN/isBlackKey/pianoKeyX），单一映射来源。

## 验证
- tsc 0 错、34 前端测试过；浏览器截图确认 88 键完整渲染+左手简谱联动。
- MIDI→键位映射与建模公式一致（白键序计数），无固定偏移猜测。

## 未完成 / 遗留
- 钢琴视角可再优化（更俯视以便读键）；88 键全显较长，小屏可考虑聚焦当前音域（后续）。
- Phase 5 统一时间源、Phase 6 动效/设置、Phase 7 性能（键 InstancedMesh 可选）。