# 音乐管线审查

- 日期：2026-11-26
- 范围：Rust 转录/节拍/量化/布局/指法/MusicXML，以及浏览器播放与跟弹。
- 约束：保留现有 Rust 后端与吉他/钢琴 transcription/fingering API；本轮未改业务代码。

## 1. 当前链路

```text
上传音频
  → 浏览器解码为 mono WAV
  → POST /api/score
  → score_transcribe::transcribe_wav
  → score_beat::beats_wav（模型可用时）
  → 用户拍号优先 / beat 推断 / 默认
  → quantize + layout
  → fingering
  → MusicalScore JSON（可选 MusicXML）
  → 三谱渲染、单乐器采样播放、单音跟弹
```

路由与请求边界见 `crates/api/src/lib.rs:24`、`crates/api/src/lib.rs:130`。

## 2. 发现

### M-01 推理在 async handler 内直接执行（高）

- **已实现**：multipart 解码、临时 WAV、转录、节拍、量化与指法形成同步处理段，见 `crates/api/src/lib.rs:180`。
- **已自动验证**：API 集成测试通过；临时文件错误路径清理测试通过。
- **待真人验收**：多用户、长音频、模型缺失与慢请求体验。
- **尚未实现**：`spawn_blocking`、inference semaphore、timeout、任务队列、cancel、progress。
- **存在风险**：CPU/ONNX 工作可能占用 async runtime worker；50 MiB body limit 不等于推理资源上限。

### M-02 MusicalScore 不是多轨 Music IR（高）

- **已实现**：`MusicalScore` 只有 time_sig、key_fifths、divisions、meter_source、parts，见 `crates/core/src/lib.rs:74`；part 有稳定字符串 id，element 没有 event id/tick。
- **已自动验证**：serde roundtrip 与 TS export bindings 通过。
- **待真人验收**：编辑、undo/redo、导出、播放之间的身份一致性。
- **尚未实现**：project/track/event 稳定 ID、PPQ 480 tick、tempo map、track mixer、来源与版本元数据。
- **存在风险**：编辑后重算指法、定位播放、导出和未来多轨同步缺少稳定事件身份；不宜直接删除旧类型。

### M-03 重采样为线性插值（中高）

- **已实现**：现有转录重采样路线采用线性插值。
- **已自动验证**：当前合成/夹具转录测试通过；未进行高质量真实录音重采样对照实验。
- **待真人验收**：44.1kHz/48kHz、单声道/立体声、不同录音设备的识别质量。
- **尚未实现**：高质量重采样 A/B、采样率转换误差与性能测量。
- **存在风险**：不能从单元测试推出复杂音乐上的音高/onset 质量；Task 7 自采录音评测仍未启动。

### M-04 量化与调号默认值限制（中）

- **已实现**：`DIVISIONS=12`，layout 默认 `key_fifths=0`，见 `crates/quantize/src/layout.rs:4`、`:152`。
- **已自动验证**：grid/layout 17 项测试通过，包括三连音、tempo change、跨小节 tie。
- **待真人验收**：复杂速度、弱起、不规则节奏与大调/小调真实曲目。
- **尚未实现**：完整 tempo map、任意 PPQ、自动调号、per-measure attributes。
- **存在风险**：固定 divisions 与 key 会影响高分辨率编辑、变速曲与正确调性显示。

### M-05 MusicXML 表达力有限（中高）

- **已实现**：partwise 4.0、pitch/duration/chord/tie/tuplet，见 `crates/quantize/src/musicxml.rs:18`。
- **已自动验证**：生成、解析与 quantize→layout→export roundtrip 测试通过。
- **待真人验收**：MuseScore/Sibelius/Finale 等真实软件打开复杂谱例。
- **尚未实现**：钢琴 bass clef、staff/voice/backup、正确升降号拼写、per-part metadata 转义、鼓谱、TAB。
- **存在风险**：黑键固定 sharp spelling，见 `crates/quantize/src/musicxml.rs:4`；所有 part 首小节固定 G clef，见 `:40`；part id/name 直接插入 XML，未来接受外部输入时需转义。当前内部生成不等于已被外部攻击触发。

### M-06 指法越界 fallback 需验证（中）

- **已实现**：candidate 查找失败时回退 `Cand { s: 0, fret: 0 }`，见 `crates/fingering/src/lib.rs:35`；动态规划也使用同值初始化，见 `:79`。
- **已自动验证**：现有 fingering 7 项测试通过。
- **待真人验收**：极端音域、宽和弦、高把位与不常见指型。
- **尚未实现**：不可演奏事件的显式状态、fallback 可追溯测试与 UI 说明。
- **存在风险**：回退可能产生物理无效位置；尚未在真实极端谱例中复现，需先写失败测试再修。

### M-07 单音播放与鼓事件缺口（高）

- **已实现**：单乐器 score 播放、节拍器合成、采样速度层与 round-robin，见 `web/src/lib/player.ts:210`。
- **已自动验证**：播放器、sample bank、selection、tone graph 测试通过。
- **待真人验收**：真实听感、同步、pause/resume、快速 retrigger。
- **尚未实现**：鼓 `MusicEvent`、per-track mixer、pan/mute/solo、tempo map、统一 tick scheduler。
- **存在风险**： drums 旋律播放明确不可用；不能用循环动画或假 MIDI 冒充鼓演奏。

### M-08 采样真实但不等价完整 SFZ（高验收边界）

- **已实现**：1297 个真实 FLAC，加载 SHA-256 校验、Web Audio 解码、playback rate `2 ** ((midi-center)/12)`，见 `web/src/lib/sampleSelection.ts:151`。
- **已自动验证**：全量 FLAC/PCM/格式校验通过；音色图上限测试通过。
- **待真人验收**：Phase A 真人听感门仍未通过。
- **尚未实现**：SFZ microphone blend、EQ、limiter、mute groups、keyswitches、velocity curves。
- **存在风险**：许可与 PCM 完整不等于音色处理等价；禁止声称“绝对一模一样”。

### M-09 单音跟弹不是完整教学评测（中）

- **已实现**：最高音目标、音高命中、错音计数、200ms cooldown，见 `web/src/lib/follow.ts:24`。
- **已自动验证**：判定纯函数测试通过。
- **待真人验收**：真人麦克风与节奏准确性。
- **尚未实现**：onset 对齐、漏音、反应时、节奏得分、错误位置报告、复调与鼓/贝斯课程。
- **存在风险**：只验证音高会误判节奏；不能称为完整跟弹评分。

### M-10 裸测试依赖外部模型路径（中）

- **已实现**：CLI 测试通过 `M0_BEAT_MODELS` 或默认 `models/` 找权重，见 `crates/m0cli/tests/beats_test.rs`。
- **已自动验证**：显式 `F:/tmp/btprobe/models` 后工作区 65 tests 全通过。
- **待真人验收**：干净环境按项目文档部署模型。
- **尚未实现**：仓库内可追溯模型获取、测试前模型门、无模型明确 skip 策略。
- **存在风险**：裸 `cargo test --workspace` 当前失败，容易被误判为代码回归。

## 3. 建议目标边界

- 新增 `MusicProject` / `MusicTrack` / `MusicEvent`，PPQ 480，tick 为权威时间。
- `MusicalScore` 保留为乐谱视图/迁移源，通过版本化 adapter 转换，不直接删除。
- 现有 `/api/transcribe`、`/api/score`、`/api/fingering` 保持请求/响应兼容。
- 长任务使用 task ID/status，不在 async handler 内无限阻塞。
- 新生成能力必须区分规则/结构化生成与生成模型；未部署模型不得宣传为 AI 模型生成。

## 4. 验收矩阵

| 层级 | 必测项 | 当前状态 |
|---|---|---|
| 转录 | 真实录音、复调、噪声、采样率、长音频 | 自动夹具通过；Task 7 未启动 |
| 节拍 | 已知 tempo/meter、弱起、变速、模型缺失 | 显式模型自动通过；真实复杂曲目待验 |
| 量化 | 三连音、跨小节、tempo map、编辑身份 | 基础通过；tempo map 未实现 |
| 指法 | 可演奏性、极端音域、编辑后重算 | 基础通过；fallback 待验 |
| 播放 | 四轨同步、stop、pause、retrigger、preset | 单乐器自动通过；四轨未实现 |
| 导出 | 编辑后 XML、外部软件 reopen、PDF | roundtrip 通过；编辑后链路有风险 |
| 教学 | 音高+节奏+漏音+报告 | 单音音高自动通过；完整评测未实现 |

## 5. 证据

- `F:/tmp/chuangyue-3.0-current-cargo-test-with-models.log`
- `F:/tmp/chuangyue-3.0-current-rust-libraries.log`
- `F:/tmp/chuangyue-3.0-current-vitest.log`
- `F:/tmp/chuangyue-3.0-current-sample-verify.log`
- `F:/tmp/chuangyue-3.0-current-cargo-test.log`（首次裸跑失败与根因证据）
