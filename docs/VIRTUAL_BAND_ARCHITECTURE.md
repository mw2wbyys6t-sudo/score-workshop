# 统一虚拟乐队架构（提议）

- 日期：2026-11-26
- 状态：**目标设计，尚未实现。**
- 目标：在不删除现有 `MusicalScore`、不破坏 Rust transcription/fingering API 的前提下，把单乐器工作台演进为统一音乐项目、统一时钟、统一舞台、多轨混音的产品。
- 审核门：本设计需用户审核通过后才进入实施；当前不是已实现架构。

## 0. 状态口径

| 状态 | 本文对应事实 |
|---|---|
| 已实现 | 现有 `MusicalScore`、单乐器播放器、四个条件 Canvas、真实采样银行、现有 Rust API |
| 已自动验证 | 本轮前端 170 tests、Rust 65 tests（显式模型路径）、1297 FLAC 全量校验、GLB 契约校验；证据见 `PROJECT_BASELINE.md` |
| 待真人验收 | Phase A 默认“自然”预设听感、Phase B 贝斯/鼓交互与外观；3.0 统一舞台真人门尚未开始 |
| 尚未实现 | `MusicProject`、`EnsembleTransport`、`EnsembleStage`、Track Mixer、任务 API、IndexedDB/backend persistence |
| 存在风险 | async handler 内直接推理、整 bank 加载、保存只写不读、导出重转原音频、四 Canvas 无统一时钟、旧项目迁移可能丢信息 |

## 1. 现状约束

- 当前 `MusicalScore` 见 `crates/core/src/lib.rs:74`，没有 project/track/event ID、tick、tempo map 或 mixer。
- 当前播放器只有单 instrument 与单 Tone.Transport，见 `web/src/lib/player.ts:210`。
- 当前四乐器各自 Canvas，见 `web/src/components/InstrumentStage.tsx:88`。
- 当前真实采样与模型可用，但整 bank 加载且无 LRU，见 `web/src/lib/sampleBank.ts:175`。
- 现有 API `/api/transcribe`、`/api/score`、`/api/fingering` 必须保持兼容。

## 2. 方案比较

| 方案 | 做法 | 优点 | 代价/风险 | 结论 |
|---|---|---|---|---|
| A. 继续叠加 | 在 `MusicalScore` 上不断增加字段，复用现有 player | 短期改动少 | 类型快速膨胀；四轨同步、编辑身份、导出与 mixer 仍耦合 | 不推荐 |
| B. 版本化 Music IR + adapter | 新增 `MusicProject/MusicTrack/MusicEvent`，PPQ 480；`MusicalScore` 保留为视图并双向迁移 | 稳定事件身份、统一时钟、渐进兼容 | 需要迁移测试与 adapter，不能一次替换所有页面 | **推荐** |
| C. 后端数据库优先重写 | 先建项目服务/数据库，再重做前端与播放 | 后端持久化强 |  blast radius 大；现有 dirty 工作与真实音频链路风险高；违背第一轮保护目标 | 不推荐 |

推荐 B：先让新 IR 承载 Phase 1 的项目与事件，不立即删除旧谱面；每个转换必须版本化、可 roundtrip、失败可解释。

## 3. 目标领域模型（尚未实现）

```ts
type MusicProject = {
  schemaVersion: 1;
  id: string;
  title: string;
  ppq: 480;
  tracks: MusicTrack[];
  tempoMap: TempoEvent[];
  markers: Marker[];
  updatedAt: string;
};

type MusicTrack = {
  id: string;
  name: string;
  kind: "guitar" | "piano" | "bass" | "drums";
  events: MusicEvent[];
  mixer: { volume: number; pan: number; mute: boolean; solo: boolean };
  tonePreset: "raw" | "natural" | "room";
  source?: { kind: "audio" | "score" | "generated"; ref: string };
};

type MusicEvent =
  | { id: string; type: "note"; trackId: string; tick: number; durationTicks: number; midi: number; velocity: number; articulation?: string }
  | { id: string; type: "drum"; trackId: string; tick: number; durationTicks: number; piece: DrumPiece; technique: DrumTechnique; velocity: number }
  | { id: string; type: "rest"; trackId: string; tick: number; durationTicks: number };
```

设计规则：

- tick 是权威音乐时间；秒只由 `EnsembleTransport` 在播放边界计算。
- PPQ 固定 480，避免当前 `DIVISIONS=12` 限制未来编辑。
- 每个 note/drum/rest 有稳定 ID；编辑、指法、导出、播放高亮都引用同一 ID。
- 复音是多个 event，不再只依赖 `pitches[]` 的最高音。
- 鼓使用 piece/technique，与当前 `DRUM_ARTICULATIONS` 对齐，见 `web/src/lib/drumKit.ts:22`。
- mixer 是项目状态，不是每个 Player 自己保存的隐式全局值。
- `MusicalScore` 保留；由 `scoreToProject` / `projectToScore` adapter 迁移。不能 roundtrip 的信息必须显式报告，不得静默丢弃。

## 4. 目标组件

```mermaid
flowchart LR
  UI[React Workspace] --> Store[Project Store]
  Store --> IR[MusicProject / MusicTrack / MusicEvent]
  IR --> Transport[EnsembleTransport]
  IR --> Views[Staff / Jianpu / TAB / Drum / Timeline]
  IR --> Stage[EnsembleStage]
  Transport --> Mixer[Track Mixer]
  Mixer --> Bank[Sample Bank / Voice Pool]
  Stage --> Bank
  API[Axum existing + future tasks] --> Store
  Store --> Persist[IndexedDB + backend project]
```

### 4.1 Project Store（提议）

- 单一项目状态源：project、selection、undo/redo、dirty、save status。
- 命令式更新：add/edit/delete/move event、track mixer、tempo map。
- 纯 reducer + 选择器，先写 roundtrip 与 undo/redo 测试。
- 不在 Store 中创建 Tone 节点或 Three 对象。

### 4.2 EnsembleTransport（提议）

- 一个共享调度器，按 tick→seconds 映射所有轨道。
- 每轨 volume/pan/mute/solo；solo 规则必须确定且可测。
- 支持 play/pause/resume/seek/stop/loop；pause 保留调度状态。
- stop 使用 generation invalidation，释放 voices 与 room tails。
- 事件触发与 active event 高亮来自同一事件 ID，不允许独立循环动画。
- Tone.Transport 可作为底层时钟，但业务层不能把秒当作唯一项目时间。

### 4.3 EnsembleStage（提议）

- 一个共享 R3F `<Canvas>`，四模型同场。
- 每模型保留现有节点契约：吉他 `string_*`/`fret_*`、钢琴 `key_<midi>`、贝斯 4 弦/24 品、鼓 9 physical nodes。
- `activeEvents` 驱动按键/弦/鼓皮动画与高亮；点击产生真实 `MusicEvent` 或试听请求。
- 共享相机、灯光、背景与性能预算；支持 WebGL fallback。
- 3D 与谱面共享 selection/event ID，不再各自维护一份真相。

### 4.4 Track Mixer 与 Sample Runtime（提议）

- 每轨 Gain/Pan → 共享安全 master；鼓可按 route 分组。
- 保留 `raw/natural/room` 与共享 room；preset 是 track 状态。
- 每个发声事件创建独立 voice ID；鼓 retrigger 不中断前 voice。
- 按需采样加载 + 有界 LRU + IndexedDB 缓存；缓存 key 包含 checksum。
- bank 不可用时明确失败，不用合成音色冒充真实采样。

### 4.5 Persistence（提议）

- 第一阶段：IndexedDB 保存完整 project、schemaVersion、checksums 与 media refs。
- 第二阶段：后端 `/api/project` 持久化与版本历史。
- localStorage 只保存轻量 view/preferences，不再承载完整项目真相。
- 恢复时校验版本、轨道引用、事件 ID、tick 范围与 mixer 值。

## 5. API 演进

### 保留

- `POST /api/transcribe`
- `POST /api/score`
- `POST /api/fingering`

### 提议新增，尚未实现

| API | 用途 | 边界 |
|---|---|---|
| `POST /api/audio/analyze` | 长音频分析任务 | 返回 task ID，不阻塞 handler |
| `POST /api/audio/separate` | 分离/多轨候选 | 模型、成本、许可未定 |
| `POST /api/music/generate` | 结构化/规则或模型生成 | 响应必须声明生成方式 |
| `GET/POST /api/project` | 项目持久化 | schema 版本、鉴权、配额 |
| `GET /api/tasks/:id` | 状态、进度、取消、结果 | 超时与错误契约 |
| `GET /api/version` | 前端/模型/IR 版本 | 部署诊断 |

任务状态建议：`queued → running → succeeded | failed | cancelled`。所有长任务都要有 timeout、并发上限、取消与清理；不能把高成本外部 API 设为默认。

## 6. 迁移策略

1. **Inventory**：冻结当前 Git/资产基线，保留所有 dirty/untracked。
2. **Pure IR**：新增 TS 纯类型、转换器、校验器与测试，不接 UI。
3. **Single-track bridge**：把现有 score 转成单 track project，再由 adapter 渲染旧三谱；验证无回归。
4. **Store**：迁移编辑/undo/redo/save 到 project store，加入真实恢复。
5. **Transport**：新 `EnsembleTransport` 先承载现有单轨，再逐步加入鼓与 mixer。
6. **Stage**：共享 Canvas，四模型同场；旧 `InstrumentStage` 退役前保留验收对照。
7. **Multitrack**：时间轴、per-track mixer、solo/mute、四轨同步。
8. **Exports/persistence**：MIDI、MusicXML、PDF、WAV 与项目包按阶段增加。

每一步都要能独立回退到 adapter，不做一次性大重写。

## 7. 非功能要求

- 音频：安全 master 上限保持 `0.8912509381337456`；stop 无残留 voice/room tail。
- 性能：先测量首响、解码内存、Canvas 帧时间与包体，再制定数值预算；本文件不编造指标。
- 可访问性：所有 3D 操作有键盘/按钮等价路径；支持 reduced motion。
- 隐私：麦克风仅 HTTPS/secure context，用户明确授权；录音默认本地，上传需确认。
- 许可：每个新增模型/贴图/采样/外部模型记录来源、许可、部署成本与删除方式。
- 兼容：WebGL fallback 必须可用；WebGPU 只能作为可选增强。

## 8. 验收门

### 自动门（尚未实现）

- IR serde/schema roundtrip、非法引用拒绝、tick/秒可逆。
- `MusicalScore ↔ MusicProject` 转换与已知信息损失报告。
- undo/redo、save/load、编辑后导出保持 event ID 与内容一致。
- 四轨同 tick 调度、mute/solo/pan/volume 确定性。
- stop 清理、快速 retrigger、preset 切换不重载采样。
- 一个 Canvas、共享 active event、WebGL fallback。

### 真人门（尚未开始）

- 四乐器同场视觉、同步听感、点击手感、移动端、键盘与屏幕阅读器。
- 用户批准默认“自然”预设与舞台外观。
- Phase A/B 历史真人门继续保持开放，不被新架构自动替代。

## 9. 状态声明

本文中的 `MusicProject`、`EnsembleTransport`、`EnsembleStage`、Track Mixer、任务 API、IndexedDB/backend persistence 均为**提议，尚未实现**。当前可运行事实以 `PROJECT_BASELINE.md` 与本轮日志为准。
