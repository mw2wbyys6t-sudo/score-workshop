# Web 架构审查

- 日期：2026-11-26
- 范围：React 工作台、状态、播放、乐谱视图、采样加载、跟弹、可访问性与响应式。
- 状态口径：以下“改进”均为建议，除本轮明确列出的验证外尚未实现。

## 1. 当前架构

```text
App.tsx（score/beat/history/fingering/playback/follow/UI 状态）
  ├─ Header / Toolbar
  ├─ InstrumentStage（guitar | piano | bass | drums，各自 Canvas）
  ├─ ScoreWorkspace → StaffView | JianpuView | TabView
  ├─ Waveform / EditPanel / FingeringPanel / FollowPanel
  └─ api.ts → Axum /api/transcribe | /api/score | /api/fingering

播放与音频
  App → player.ts（单个 Tone.Transport）
      → sampleBank.ts（四乐器缓存、真实 FLAC、独立 voices）
          → sampleToneGraph.ts（共享安全 master、路由、preset、room）
```

## 2. 发现

### W-01 项目保存只写不读（高）

- **已实现**：`handleSave` 写入 `localStorage["sw-project"]`，包含 score、beat、fingering、instrument，见 `web/src/App.tsx:266`。
- **已自动验证**：本轮源码检索未发现读取 `sw-project` 的恢复路径。
- **待真人验收**：刷新后恢复是否符合用户预期。
- **尚未实现**：启动时校验、schema 版本、迁移、损坏数据处理、后端项目持久化。
- **存在风险**：用户会看到“已保存”，但刷新不能恢复项目；localStorage 容量与隐私边界也未治理。

### W-02 MusicXML 导出重新转录原音频（高）

- **已实现**：编辑链路更新 score 与 undo/redo，见 `web/src/App.tsx:238`；导出却再次 `fetchScore(file, { format: "musicxml" })`，见 `web/src/App.tsx:271`。
- **已自动验证**：Rust MusicXML roundtrip 测试通过，但该测试不覆盖“前端编辑后导出”。
- **待真人验收**：编辑音符后导出并在制谱软件 reopen。
- **尚未实现**：从当前 score 直接导出、服务端无音频 score-to-XML 契约、导出内容一致性断言。
- **存在风险**：用户的编辑可能在导出时丢失，且重复推理增加等待。

### W-03 单乐器播放器，不是多轨 transport（高）

- **已实现**：`createPlayback` 持有一个 Tone.Transport，`playScore` 接收单一 instrument，见 `web/src/lib/player.ts:61`、`web/src/lib/player.ts:210`。
- **已自动验证**：播放调度、错误与 preset 单测通过。
- **待真人验收**：真实浏览器中的播放、暂停恢复、停止和循环。
- **尚未实现**：track ID、鼓事件、per-track volume/pan/mute/solo、tempo map、统一 tick 时钟。
- **存在风险**：四乐器无法同步构成完整乐队；架子鼓旋律播放被明确拒绝，见 `web/src/lib/player.ts:127`。

### W-04 暂停是 stop + 保存位置（中）

- **已实现**：暂停时读取 playhead，调用 `stop()`，保存 `startSec`；恢复时重新 `startPlayback`，见 `web/src/App.tsx:131`。
- **已自动验证**：代码路径确认；未进行长曲暂停恢复的运行时听测。
- **待真人验收**：暂停点准确性、恢复时是否重复音符、房间尾音是否符合预期。
- **尚未实现**：Tone.Transport 原生 pause/resume 或等价可恢复调度状态。
- **存在风险**：重新构建调度会改变起点与尾音行为；不能把它描述为原生无缝暂停。

### W-05 四个条件 Canvas，不是统一舞台（高）

- **已实现**：吉他、钢琴、贝斯、架子鼓分支分别创建 `<Canvas>`，见 `web/src/components/InstrumentStage.tsx:88`、`:101`、`:116`、`:140`。
- **已自动验证**：当前初始页面只有 1 个 Canvas；GLB 与模型契约通过。
- **待真人验收**：四乐器外观、点击区域、视角与移动交互。
- **尚未实现**：一个共享 R3F Canvas、共享相机/灯光/舞台、四模型同场、统一 active event 驱动。
- **存在风险**：多 Canvas 带来重复 WebGL 上下文与渲染成本；也无法证明“完整乐队舞台”。

### W-06 整 bank 加载，缺少缓存策略（高）

- **已实现**：manifest 校验后对全部 checksums 路径执行 `Promise.all`，完整后才 ready，见 `web/src/lib/sampleBank.ts:175`。
- **已自动验证**：1297 个 FLAC 的完整性、PCM、格式与 SHA-256 全量通过。
- **待真人验收**：真实网络与低端设备首次加载、切换乐器、内存压力。
- **尚未实现**：按音/速度层需求加载、LRU、bank eviction、IndexedDB 缓存、加载优先级。
- **存在风险**：955,749,092 bytes 源资产不意味着全部同时驻留，但当前整库解码策略仍有显著首响与内存风险；具体数值尚未测量。

### W-07 乐谱视图能力不完整（中）

- **已实现**：无 score 时显示明确标注的 `MOCK_SCORE`，见 `web/src/components/ScoreWorkspace.tsx:21`、`:43`；支持 staff/jianpu/tab。
- **已自动验证**：前端 170 tests 通过，MusicXML roundtrip 通过。
- **待真人验收**：不同长度、复调、跨小节、三连音的排版。
- **尚未实现**：贝斯四弦 TAB、鼓谱、完整总谱、多轨时间轴、PDF。
- **存在风险**：“六线谱”标签在钢琴也固定显示；StaffView 宽度按元素数而非累计时值，见 `web/src/score/StaffView.tsx:55`；Jianpu 调号硬编码 `1=C`，见 `web/src/score/JianpuView.tsx:61`。

### W-08 跟弹只判定单音音高（中）

- **已实现**：目标取每 element 最高音，见 `web/src/lib/follow.ts:24`；命中推进、错音 misses、200ms cooldown，见 `web/src/lib/follow.ts:40`。
- **已自动验证**：命中、错音、cooldown 单测通过。
- **待真人验收**：真人麦克风、不同音色、环境噪声、复音乐曲。
- **尚未实现**：onset/节奏精度、漏音检测、反应时、错误位置报告、复调、贝斯/鼓跟弹。
- **存在风险**：音高正确但节奏错误仍可能命中；score 更新会重置 follow；没有显式 HTTPS/secure-context 守卫。

### W-09 可访问性与动画偏好缺口（中）

- **已实现**：按钮有可见文本，部分图标按钮有 aria-label；390px 布局无横向溢出。
- **已自动验证**：AX 树包含主导航、乐器、三谱、播放控件；键盘全局快捷键存在，见 `web/src/App.tsx:330`。
- **待真人验收**：键盘-only 完成上传、编辑、3D 发声、跟弹；屏幕阅读器与 contrast。
- **尚未实现**：`select`/link/SVG/3D 等价键盘操作的完整 focus 体系；`prefers-reduced-motion`；SVG 音符的键盘角色与 tabIndex。
- **存在风险**：当前 `:focus-visible` 只覆盖 button/input，见 `web/src/styles.css:62`。

### W-10 主包过大与外部字体/资源边界（中）

- **已实现**：Vite 生产构建成功。
- **已自动验证**：主 JS `2,881.59 kB`，gzip `1,181.12 kB`；>500 kB warning。
- **待真人验收**：真实网络首屏与低端设备交互。
- **尚未实现**：按视图/3D/乐谱/音频拆包、模型与采样预取策略、资源预算门。
- **存在风险**：不能把 build 成功当作加载性能合格；具体 LCP/内存数据未测。

### W-11 AudioContext 启动警告（待诊断）

- **已实现**：播放前调用 `Tone.start()`，试听与预加载有用户手势路径。
- **已自动验证**：本轮浏览器观察到 AudioContext 用户手势警告；未启动播放，未形成故障复现。
- **待真人验收**：首次点击播放/3D 发声是否稳定出声。
- **尚未实现**：warning 根因定位与统一 audio unlock 生命周期。
- **存在风险**：不能仅凭 warning 次数断言根因，也不能忽略潜在重复 Context 创建。

## 3. 已实现且应保留

1. Rust `/api/score` 与 `/api/fingering` 契约，编辑后指法重算，见 `web/src/App.tsx:88`。
2. 真实采样、整库校验、速度层/round-robin、独立 voice 与 stop 清理。
3. 共享安全输出链与 `raw/natural/room` 三预设；改预设不重载 FLAC、不重置 round-robin、不停止 Transport，见 `web/src/lib/sampleBank.test.ts:316`。
4. 贝斯 MIDI 28–32 的明确拒绝与精确提示，见 `web/src/lib/bass.ts:55`。
5. 鼓 11 articulations / 9 physical nodes 契约，见 `web/src/lib/drumKit.ts:22`。
6. 示例明确标注“示例（上传音频后替换）”，没有把 fixture 冒充识别结果。

## 4. 改进顺序（建议）

1. **保护与可恢复**：项目 schema、save/load roundtrip、编辑后导出一致性。
2. **音频边界**：按需加载/缓存预算、AudioContext 生命周期、加载与失败可观测性。
3. **统一数据与时钟**：先引入 MusicProject/MusicTrack/MusicEvent，再替换单乐器播放器。
4. **统一舞台**：共享 Canvas 与事件驱动；保留现有四模型节点。
5. **谱面扩展**：贝斯 TAB、鼓谱、多轨时间轴、可访问交互。
6. **性能治理**：拆包、资源预算、真实设备测量。

## 5. 验收建议

- 自动：保存→刷新→恢复；编辑→导出→ reopen；四轨同步；stop 无尾音；390px 无横向溢出；键盘路径；减少动态效果。
- 真人：首次音频解锁、真实网络加载、四乐器同场、移动端触控、屏幕阅读器基础流程。
- 证据：每阶段保存 `F:/tmp/` 完整日志、桌面/移动截图与实施报告；不得只写“已测试”。
