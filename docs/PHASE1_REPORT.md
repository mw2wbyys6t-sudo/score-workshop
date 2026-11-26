# Phase 1 实施报告：二次元 Web UI 改造 + 保护性正确性修复

日期：2026-11-26
计划：`docs/PHASE_1_IMPLEMENTATION.md`（用户已批准）
执行方式：会话内顺序执行 + 严格 TDD（RED→GREEN 均当场运行）；未创建 worktree/分支；未执行任何 Git commit/push/reset/clean/stash/branch deletion。
账本：`F:/tmp/chuangyue-phase1-ledger.md`

## 一、发现

1. W-01 保存只写不读：`localStorage["sw-project"]` 无恢复路径，刷新即丢项目。
2. W-02 导出重转原音频：`handleExport` 依赖 `file` 并重新转录，编辑后的谱面被丢弃；示例（无原始文件）无法导出。
3. W-09 可访问性缺口：`.micro` 用 `ink3`（对比度 2.61）；focus-visible 未覆盖 select/textarea/[tabindex]/summary；无 `prefers-reduced-motion`；小字白字按钮用渐变底（白字/渐变端 4.23–4.47，低于 4.5）。
4. MusicXML `part id/name` 未做 XML 转义，特殊字符可破坏 XML。
5. 状态芯片仅靠颜色区分（ready/error），且 success/accent 文本对比度不足（2.54/2.97）。
6. 舞台触控目标不足：hi-hat 按钮 30px；鼓试听按钮内联 `minHeight: 38` 覆盖 CSS。
7. 多个组件的必需说明文本用 `ink3`（InstrumentStage/ScoreWorkspace/FingeringPanel/EditPanel/FollowPanel/Waveform/TabView）。
8. 工程缺陷（当批修复）：项目缺 `vite-env.d.ts` 与 `@types/node`，CSS 静态守卫测试无法通过 `tsc -b`；Vitest 默认 CSS stub 使 `?raw` 返回空串。
9. 自动化限制（非产品缺陷判定）：浏览器自动化点击简谱音符后触发 `♯ +1` 未能改变选择状态（无 console/window 报错），编辑→undo/redo 的浏览器金路径步本轮记为“自动化未验证”，改由既有 `scoreEdit` 单测与真人验收覆盖。

## 二、改进

### 新增文件
- `web/src/lib/contrast.ts` / `contrast.test.ts`：WCAG 相对亮度/对比度/AA 判定纯函数。
- `web/src/lib/designCss.test.ts`：CSS 可访问性静态守卫（focus-visible、reduced-motion、micro ink2、小字按钮纯色底、success/accent text token、44px 触控目标）。
- `web/src/lib/projectStorage.ts` / `projectStorage.test.ts`：`SavedProjectV1` 序列化/校验/旧格式迁移；非法数据返回 null 不清空。
- `web/src/lib/api.test.ts`：`fetchMusicXml` 请求/错误测试。
- `web/src/components/NoteSprite.tsx` / `NoteSprite.test.tsx`：原创音符精灵 SVG（role=img + title，无外部资源）。
- `web/src/components/Header.test.tsx`：导航 aria-current、导出禁用、保存可访问名称、未保存/已保存、aria-live 直播区。
- `web/src/vite-env.d.ts`：vite/client 类型声明。
- `crates/api/tests/musicxml_export_test.rs`：additive 导出端点测试（200 含音高 / 缺 score 422，不依赖模型）。
- `docs/PHASE1_REPORT.md`：本报告。

### 修改文件
- `web/src/theme.ts`：新增 `successText #047857`、`accentText #BE123C`。
- `web/src/styles.css`：micro→ink2；focus-visible 扩展；`prefers-reduced-motion`；`.btn-primary`/`.seg-btn.on-grad` 改纯色 `--primary`；新增 `--success-text`/`--accent-text`；hi-hat 与试听按钮 min-height 44px。
- `web/src/App.tsx`：挂载恢复项目（非法保留原数据并报错）；`handleSave` 写完整 v1 envelope；`handleExport` 改用当前 score（`fetchMusicXml`），`canExport` 去除 file 依赖；drag overlay 用 NoteSprite。
- `web/src/lib/api.ts`：新增 `fetchMusicXml(score)`。
- `web/src/components/Header.tsx`：保存状态 aria-live=polite；状态文字 ink3→ink2。
- `web/src/components/Toolbar.tsx`：状态芯片图标+文字（✓ 已解析 / ⏳ 解析中 / ! 处理失败 / ⬆ 待上传），文本用 successText/accentText；错误 alert 用 accentText。
- `web/src/components/InstrumentStage.tsx`：说明/状态文本 ink2、successText/accentText；移除鼓试听内联 minHeight 覆盖。
- `web/src/components/ScoreWorkspace.tsx`、`FingeringPanel.tsx`、`EditPanel.tsx`、`FollowPanel.tsx`、`Waveform.tsx`、`score/TabView.tsx`：必需说明文本 ink3→ink2（装饰线条与禁用态保留 ink3）。
- `web/vite.config.ts`：改从 `vitest/config` 导入并设 `test.css=true`。
- `crates/quantize/src/musicxml.rs`：`xml_escape` 用于 part id/name。
- `crates/quantize/tests/musicxml_test.rs`：转义回归测试。
- `crates/api/src/lib.rs`：新增 additive `POST /api/musicxml`；现有 `/api/transcribe`、`/api/score`、`/api/fingering` 不变。

## 三、验收（当场测量）

### 自动化门
| 命令 | exit | 结果 |
|---|---|---|
| `npm --prefix web test`（全量） | 0 | 205 passed / 21 files |
| `npm --prefix web run build` | 0 | tsc -b + vite build，8.18s |
| `cargo test --workspace --exclude m0cli` | 0 | 65 passed / 0 failed |
| `M0_BEAT_MODELS=F:/tmp/btprobe/models cargo test --workspace` | 0 | 68 passed / 0 failed |
| `python scripts/test-sample-assets.py` | 0 | 5 tests OK |
| 各任务 RED→GREEN | 见账本 | 均先失败后通过 |

日志：`F:/tmp/chuangyue-phase1-vitest.log`、`-build.log`、`-rust-libraries.log`、`-cargo-test-with-models.log`、`-sample-unit.log`、`-t2-*`、`-t3-*`、`-t4-*`、`-t5-*`、`-t6-*`、`-t7-*`。

### 浏览器金路径（Browser Use + CDP 视口模拟）
- 浅色工作台、单 Canvas（canvases=1，非四 Canvas 冒充）。
- 390/768/1440 三档：scrollWidth==clientWidth（390/768/1440），无横向溢出。
- 计算样式：`.micro` = rgb(90,95,115)=ink2；`.btn-primary` 背景 = rgb(79,70,229)=primary 纯色（backgroundImage none）。
- 触控目标：hi-hat 按钮 44px、鼓试听按钮 44px（修复内联覆盖后实测）。
- reduced-motion：transition-duration 1e-05s（非必要动效关闭）。
- 键盘 Tab：focus-visible outline solid 生效。
- 保存→刷新→恢复：schemaVersion=1；恢复后 已加载谱面/已保存/波形/BPM 50 均在。
- 导出当前谱面：`POST /api/musicxml` 200，8589 bytes，含 `<pitch>`（无原始文件亦可导出）。
- 播放→暂停→停止：按钮状态正确切换。
- 贝斯低音拒绝：精确消息“该音在 3D 指板上存在，但贝斯采样从 MIDI 33 开始，暂不发声。”出现。
- 鼓试听：无错误、采样已校验。
- 键盘 Ctrl+S 保存、Enter 切换视图：生效。
- 跟弹开关：有响应；麦克风评分不 asserted（不要求真人通过）。
- 编辑→undo/redo：自动化未验证（见发现 9），待真人验收。

截图与证据：
- `F:/tmp/chuangyue-phase1-mobile-390.png`（390×844）
- `F:/tmp/chuangyue-phase1-tablet-768.png`（768×1024）
- `F:/tmp/chuangyue-phase1-desktop-1440.png`（1440×900）
- `F:/tmp/chuangyue-phase1-golden-path.png`（1440×900）
- `F:/tmp/chuangyue-phase1-browser-evidence.json`
- `F:/tmp/chuangyue-phase1-export.musicxml`

### 成果保护
- 开工快照：`F:/tmp/chuangyue-phase1-start-{status,branch,head,diffstat,untracked}.txt`；分支 m0-baseline、HEAD ab05835c40a53df916fcf368475e55f442cbcc4a 与基线一致。
- 收工快照：`F:/tmp/chuangyue-phase1-end-{status,untracked}.txt`。
- untracked 对比：仅减少 `web/dist/assets/index-BeBddmnd.css`、`index-IIGhmHUf.js` 两个旧构建产物（被新 vite build 替换，可再生，非用户数据）；其余无关 untracked（采样/模型/文档）全部保留。
- tracked diff：11 files/498+/155- → 21 files/621+/179-（增量均为本阶段相关修改）。
- 未执行 Git commit/push/reset/clean/stash/branch deletion/destructive overwrite。

## 四、存在风险与未通过门

- Phase A 真人听感门、Phase B 真人交互门、旧任务 #20 保持开放，本阶段不关闭。
- Phase 1 真人门：需用户确认浅色动漫方向与谱面可读性后才标记通过。
- 编辑→undo/redo 浏览器步本轮自动化未验证，需真人复核。
- 异步 Axum handler 内推理、整 bank 加载、主包体积等审查风险不在 Phase 1 范围，留待后续阶段。
- 静态 CSS 守卫较脆弱，只守卫关键规则，不替代浏览器验收。

## 五、明确不在本阶段

Music IR / EnsembleTransport / 多轨 mixer / 统一 Canvas / 贝斯 TAB / 鼓谱 / PDF / AI 生成 / 音源分离 / 外部高成本 API / 启动 #20。