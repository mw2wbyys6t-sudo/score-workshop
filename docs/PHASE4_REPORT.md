# Phase 4 实施报告（乐谱与指法联动深化）

- 日期：2026-11-23 · 分支 m0-baseline。

## 已完成
1. **编辑后指法重算**：新增 `POST /api/fingering`（Rust 同一指法算法，不重转录音频）。`fingering_for` 抽为共用函数，/api/score 与 /api/fingering 同源。前端 `fetchFingering`；App 在 score 变化（编辑/undo/redo/上传）后防抖 150ms 重算 → TAB/3D/指法面板同步。
2. **五线谱优化**：选中音符=主色、当前播放音符=珊瑚色高亮；当前小节底色高亮；调号（key_fifths→VexFlow key spec）；符干方向按音高相对中线自动（stemDirection）。
3. **简谱优化**：当前小节高亮；延音线（tie_start 弧线）。
4. 六线谱/指法信息面板/3D 定位/undo-redo 联动沿用 Phase 1/3（单一 IR 派生）。

## 验证
- Rust：score_test 4 过（含 `fingering_endpoint_recomputes_from_score`）。
- 前端：tsc 0 错、34 测试过。
- 浏览器实测：选中 C4E4G4 和弦→♯+1→面板即时更新为 C#4F4G#4 且指法重算（3弦6品/2弦6品/1弦4品），证明编辑→指法→视图同步。
- release 后端已重启，/api/fingering 线上可用。

## 未完成 / 遗留
- 五线谱多声部/复杂节奏/连音线（spec 后续扩展）；简谱连音（非延音）弧线。
- Phase 5 统一 getOutputTimestamp 时间源、循环区间；Phase 6 动效/设置；Phase 7 性能/验收。