# 项目基线报告

日期：2026-11-21。批次：P0-0（基线核验），不是 P0 修复完成报告。

## 1. 结论

现有预览可以完成测试音频上传和转谱，但编辑后指法过期、乐器切换丢失编辑、窄窗口控件遮挡均已复现。本轮只建立可追溯基线，不修改业务代码、不重命名、不换技术栈、不发布。

## 2. 版本与环境

| 项目 | 核验结果 | 证据与限制 |
| --- | --- | --- |
| 当前分支 | `m0-baseline` | `.git/HEAD:1` |
| 分支指向 | `48855481ea8b5f9a36d969185f1f18339e7facdc` | `.git/refs/heads/m0-baseline:1`；不是会话初始快照中的 `408d034` |
| 最新记录 | `feat(web): vite preview 配置(host+allowedHosts+api 代理)供隧道体验` | `.git/logs/HEAD:40` |
| 本地 main | `eabfc760f4942650765e67ce85639599ace55eb7` | `.git/refs/heads/main:1`；reflog 记录为初始化设计与调研提交 |
| 工作区是否干净 | 未知 | `git status` 未能执行，不假设没有用户修改 |
| 正式主线 | 待确认 | 未合并、切换、删除分支，未操作远端 |
| 开发入口 | `http://127.0.0.1:5173` 连接被拒绝 | 浏览器实测；不能据此判断其他端口或进程状态 |
| 本地预览 | `http://127.0.0.1:4173` 可访问 | 浏览器实测，现有页面，并非本轮构建 |
| 预览健康检查 | `GET /api/health` 返回 200，`{"status":"ok"}` | 通过 4173 的代理请求 |
| 预览对应源码提交 | 未确认 | 健康接口不返回 build commit，不能将可访问等同于部署与源码一致 |
| 根目录节拍模型 | `models` 目录不存在 | 专门查询该目录返回不存在；不代表运行服务缺模型 |
| 运行服务节拍能力 | 测试响应显示 3 个拍点、约 58 BPM、2/4 | 服务可能从其他目录读取模型，实际路径与启动环境未知 |
| 开发终端 | 阻塞 | Bash 启动器找不到 `F:\Git\bin\..\usr\bin\bash.exe`；命令在执行前失败 |

源代码中的后端环境变量为 `BEAT_MODELS_DIR`（默认 `models`）、`PORT`（默认 8080），见 `crates/api/src/main.rs:3-10`。测试读取 `M0_BEAT_MODELS`，见 `crates/api/tests/api_test.rs:13-15`。未读取或导出服务进程中的实际环境变量或凭据。

## 3. 架构事实

- Rust workspace 包含 core、transcribe、beat、quantize、fingering、api、m0cli，见 `Cargo.toml:1-3`。
- 浏览器先解码音频为单声道 WAV，再请求 `/api/score`，见 `web/src/App.tsx:51-78`。
- 后端执行转录、节拍、量化、布局、指法；`/api/score` 可返回 MusicXML，见 `crates/api/src/lib.rs:128-234`。
- 前端以 `MusicalScore` 展示乐谱，但指法、历史、播放状态尚未形成一致的更新机制。
- 当前源码与预览是浅色、卡通着色风格，不是附件描述的深色专业工作台；首轮不擅自改变视觉方向。
- 钢琴是 C4-C6 范围的 25 键模型，不是完整键盘；吉他与钢琴均关闭缩放，见 `web/src/three/Keyboard.tsx:9-10`、`web/src/components/InstrumentStage.tsx:60,67`。

## 4. 已复现问题

### B01：编辑乐谱后指法仍为旧音高

上传仓库合成样例 `crates/m0cli/tests/fixtures/chords.wav`，选择简谱第一个和弦并升半音。编辑区从 C4/E4/G4 变为 C#4/F4/G#4，指法仍为 C4/E4/G4。撤销恢复原音，重做再次出现旧指法。

证据：`web/src/App.tsx:119-139` 只更新 score；浏览器快照 [baseline-editor-2026-11-21.txt](baseline-editor-2026-11-21.txt)。

### B02：切换乐器重复转谱并清空编辑

在 B01 的修改状态切换钢琴，网络再次出现 `POST /api/score`，返回 200；简谱恢复原音，选择清空，撤销与重做均禁用。

证据：`web/src/App.tsx:102-116`；浏览器快照 [baseline-instrument-switch-2026-11-21.txt](baseline-instrument-switch-2026-11-21.txt)。请求存在由网络面板实测，服务是否对应当前源码提交仍未确认。

### B03：窄窗口中 3D 区域覆盖编辑控件

浏览器实测 CSS viewport 为 526×560，固定双列与舞台最小高度导致 3D 内容越过卡片边界。正常点击升半音按钮报被其他元素覆盖。为了继续验证数据逻辑，随后使用 DOM click；该操作不算正常交互验收通过。

相关源码：`web/src/App.tsx:172-184`、`web/src/components/InstrumentStage.tsx:44-53`。只在该窄窗口复现，未泛化为所有桌面分辨率失败。

### B04：拍号显示与输入值不一致

上传后乐谱显示 2/4，输入框仍为 4。`web/src/components/Toolbar.tsx:73` 使用 `defaultValue`，未随返回结果更新。

## 5. 静态确认但尚未完整动态验证

| 问题 | 证据 | 下一批处理 |
| --- | --- | --- |
| 指法面板用小节号索引扁平数组，忽略小节内音符序号 | `FingeringPanel.tsx:13` | 使用当前谱的小节前缀偏移加元素索引，休止也占位 |
| 3D 从全曲指法选 MIDI 首次匹配，无法区分同音异指 | `Fretboard.tsx:99`、`Keyboard.tsx:38` | 仅传当前选中或播放元素的指法 |
| 播放回调只携带音高 | `web/src/lib/player.ts:25-44` | 增加元素定位，与当前谱版本对齐 |
| 改拍号重新识别并清空历史 | `web/src/App.tsx:85-99` | 独立小批次定义重排与撤销语义 |
| 编辑不停止旧谱播放，编辑标记不随历史恢复 | `web/src/App.tsx:119-139` | 统一历史快照，编辑与撤重先停止播放 |
| 乐器/拍号错误可能不显示 | `App.tsx:97-98,114-115`、`Toolbar.tsx:91-93` | 错误独立展示，不展示失效指法 |
| 录音按钮没有操作回调 | `Toolbar.tsx:59` | 不把未实现入口包装成已具备的功能 |
| CPU 推理直接在 async handler 中执行 | `crates/api/src/lib.rs:100-102,190-192` | 后续 P0 小批次隔离阻塞任务及并发 |
| 重采样使用线性插值 | `crates/transcribe/src/lib.rs:114-125` | 后续 P0 小批次引入抗混叠并做频谱测试 |
| 不可演奏音回退为任意位置、和弦可能复用弦 | `crates/fingering/src/lib.rs:34-44,98-103` | 单独处理可演奏性，不当作本轮同步修复已经解决 |

## 6. 测试与交付门禁

完整记录见 [TEST_REPORT.md](TEST_REPORT.md)。已有预览的合成 WAV 上传转谱、健康检查、缺少音频返回 400 已验证；这不代表真实录音准确率、完整编辑流程或新源码构建通过。

Rust fmt/clippy/test、前端 Vitest/build 均未执行，原因是 Bash 启动失败。本轮不能创建经 git 核验的功能分支或构建新预览，因此不进入业务代码修复，不能标记 P0 完成。

下一步先恢复终端并核对预览构建来源，再按 [NEXT_PHASE_PLAN.md](NEXT_PHASE_PLAN.md) 进行小批次实施。
