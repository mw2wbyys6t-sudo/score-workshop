# 创乐工坊 3.0 升级路线图

- 日期：2026-11-26
- 状态：Phase 0 审查文档已完成；Phase 1 计划待用户审核；**未开始 Phase 1 编码**。
- 依据：用户附件第十七/十八/十九部分、本轮源码审查、本轮自动验证账本。
- 原则：保护现有成果 → 按附件九阶段渐进升级 → 每阶段有截图/测试/报告 → 真人门未过不得标记完成。
- 实施状态更新（2026-11-26 晚）：Phase 1–8 的代码实施与自动验收已完成，总报告见 `docs/ROADMAP_COMPLETION_REPORT.md`。下文各阶段“计划状态”保留为立项记录，以总报告为准；真人听感/交互门、真实录音评测与正式部署仍未关闭。

## 1. 第一轮交付映射

| 附件要求 | 文档 | 状态 |
|---|---|---|
| Task 1 保护现有成果 | `docs/PROJECT_BASELINE.md` | 已创建 |
| Task 2 架构审查 | `docs/WEB_ARCHITECTURE_AUDIT.md`、`docs/MUSIC_PIPELINE_AUDIT.md`、`docs/THREE_D_ASSET_AUDIT.md` | 已创建 |
| Task 3 统一架构设计 | `docs/VIRTUAL_BAND_ARCHITECTURE.md` | 已创建，目标尚未实现 |
| Task 4 二次元视觉规范 | `docs/ANIME_VISUAL_DESIGN.md` | 已创建，目标尚未实现 |
| Task 5 第一阶段实施计划 | `docs/PHASE_1_IMPLEMENTATION.md` | 已创建，待审核 |
| Phase 0 路线图 | `docs/UPGRADE_ROADMAP.md` | 本文件 |

## 2. 当前总状态

### 已实现

- Rust 音乐分析内核与现有 API：`/api/health`、`/api/transcribe`、`/api/score`、`/api/fingering`。
- React 工作台、三谱、编辑/undo/redo、指法、单音跟弹。
- 四乐器真实 FLAC 采样试听与可演奏 3D。
- 浅色设计系统、响应式单列、真实波形与播放高亮。

### 已自动验证

- 前端 170 tests、build exit 0。
- Rust 库 62 tests；显式模型路径下全工作区 65 tests。
- 采样脚本 5 tests；1297 FLAC 全量 SHA-256/PCM/格式校验。
- bass/drums GLB 契约校验。
- 桌面/移动浏览器冒烟与截图。
- 色彩对比度实测：`F:/tmp/chuangyue-3.0-color-contrast.txt`。

### 待真人验收

- Phase A 默认“自然”预设真实听感：#91 仍 `in_progress`。
- Phase B 贝斯/鼓真人交互、外观、pad mapping：#107、#115 仍 `in_progress`。
- 旧任务 #20 自采录音评测仍 `in_progress`，未启动，不擅自改优先级。
- 3.0 各阶段真人门均未开始。

### 尚未实现

- 统一 Music IR、EnsembleTransport、EnsembleStage、多轨 mixer。
- 项目恢复、后端项目持久化、任务状态 API。
- 贝斯 TAB、鼓谱、钢琴大谱表、总谱、MIDI/PDF/WAV 完整导出。
- AI 创作、音源分离、多乐器识别、环境声转音乐。
- 完整教学评测、练习数据、正式部署流水线。

### 存在风险

- 工作区大量 dirty/untracked，误清理/误提交风险。
- 推理在 async handler 内直接执行，无并发/超时/时长边界。
- 整 bank 加载与主包过大。
- 保存只写不读、导出重转原音频可能丢编辑。
- 四个独立 Canvas，不是统一舞台。
- 可访问性、reduced-motion、键盘路径缺口。
- 裸 Rust 测试依赖外部模型路径。
- AudioContext 警告根因未确定。

## 3. 阶段路线

### Phase 0：当前成果保护与架构审查

**状态：本轮基本完成，等待用户审核。**

任务：
- 重新读取 Git、源码、资产、API、测试、阶段门。
- 保护全部 dirty/untracked，不做清理/覆盖/提交。
- 输出基线、三份审查、统一架构、视觉规范、路线图、Phase 1 计划。

交付：
- 八份文档齐全。
- 证据保存在 `F:/tmp/chuangyue-3.0-*`。

验收门：
- 文档区分五种状态。
- 目标能力不被写成当前事实。
- 用户审核通过后才进入 Phase 1。

风险：
- 若用户未确认 dirty/untracked 归属，后续任何写操作都必须先快照。

### Phase 1：二次元 Web UI 改造

**状态：计划已写，尚未实现。**

附件任务：
- 视觉规范、全局设计 Token。
- 首页/工作台升级、导航结构、响应式布局。
- 统一交互状态。
- 二次元原创视觉素材接入。

本路线图补充的保护性前置修复（来自审查，不改变附件阶段目标）：
- W-01：保存必须有恢复路径，saved 状态不得虚假。
- W-02：MusicXML 导出必须导出当前编辑后的 score，不得重转原音频。
- W-09：focus-visible、键盘路径、reduced-motion、必需文本对比度。

范围边界：
- 保持浅色专业工作台；动漫氛围只进入舞台/空状态/反馈层。
- 不合并四个 Canvas；统一舞台属于 Phase 2。
- 不引入 Music IR/多轨播放；属于 Phase 5。
- 不接入未授权角色或外部视觉模型。

依赖：
- Phase 0 审核通过。
- 现有 API 与采样/模型资产保持可用。

验收门：
- 网页外观统一，主要页面浏览器可访问。
- 现有业务功能不受破坏：上传、示例、三谱、编辑、指法、播放、跟弹开关。
- 自动测试/build/浏览器截图通过。
- 色彩对比度、focus-visible、reduced-motion 有测试或浏览器证据。
- 真人确认浅色动漫方向与谱面可读性。

风险：
- 装饰遮挡谱面；动效干扰编辑；移动端控件不可达。
- 保存/导出修复若引入新状态，必须与 UI 状态同步。

### Phase 2：统一 3D 虚拟乐队

**状态：尚未实现。**

任务：
- `EnsembleStage`，一个共享 R3F Canvas。
- 吉他、钢琴、贝斯、架子鼓同场。
- 相对位置、相机、灯光、背景、选中/聚焦。
- 保留现有模型节点契约与交互。

依赖：
- Phase 1 视觉 Token 与舞台氛围层。
- 现有 GLB 契约：bass 74 objects、drums 124 objects、9 physical nodes、11 articulations。

验收门：
- 用户看到完整浅色动漫风格虚拟乐队舞台。
- 四乐器可独立选择和交互。
- 动画由真实 hit/event 驱动，不是循环动画。
- WebGL fallback 可用。
- 贝斯 MIDI 28–32 仍拒绝发声并显示精确消息。
- 真人确认外观、点击手感、移动端。

风险：
- 共享 Canvas 性能；模型遮挡；拾取坐标错误；旧交互回归。

### Phase 3：网页音频输入和 AI 识别

**状态：部分已实现，扩展尚未实现。**

已实现：
- 文件上传、解码、吉他/钢琴转录、BPM/拍号、音符事件、乐谱生成。

尚未实现：
- 麦克风录音完整链路、音源分离评估、多乐器识别、环境声转音乐、结果可视化增强。

任务：
- 麦克风 HTTPS + 明确授权。
- 音频解码/重采样质量评估。
- 起音/时值/BPM/拍号评测。
- 分离模型候选评估：许可、成本、部署方式未确认前不接入。
- 长任务与 Axum handler 分离：task ID/status、并发上限、超时、取消。

依赖：
- Phase 2 舞台可展示识别结果。
- M-01/M-03/M-10 风险处理。

验收门：
- 现有识别继续可用。
- 新浏览器输入链路正常。
- 真实录音和多乐器识别有独立评测结果。
- 不编造识别准确率；未测指标标为未知。

风险：
- 长音频阻塞 handler；模型路径不自包含；麦克风隐私；分离成本。

### Phase 4：AI 音乐创作

**状态：尚未实现。**

任务：
- 创作界面、参数、旋律/和弦/鼓节奏/贝斯线生成。
- 多轨组织、生成结果播放/编辑/转谱。
- 第一阶段可用规则生成、和弦模板、节奏模板与经过验证的模型能力组合。

边界：
- 结构化/规则生成不得表述为已部署生成模型。
- 具体 AI 模型必须完成部署和真实测试后才能标记可用。
- 外部高成本 API 必须明确配置与批准，不默认连接。

依赖：
- Phase 3 事件模型与任务 API。
- Phase 5 Music IR 可承载生成结果；若提前实现，必须有 adapter。

验收门：
- 用户能生成结构化音乐轨道，并用现有真实采样播放。
- 生成结果可编辑、可转谱。
- 每个模型/资产记录许可与部署成本。

风险：
- 假 MIDI 冒充 AI；版权旋律；不可控外部成本；生成质量未评测。

### Phase 5：多轨项目与统一播放

**状态：尚未实现。**

任务：
- 版本化 `MusicProject` / `MusicTrack` / `MusicEvent`，PPQ 480。
- `EnsembleTransport`，统一时钟。
- 事件调度、多轨播放、mute/solo/volume/pan。
- 项目保存/恢复，IndexedDB + 后端持久化。
- 保留 `MusicalScore` adapter，不删除旧类型。

依赖：
- Phase 2 共享舞台。
- Phase 3/4 事件来源。
- W-03/W-04/M-02/M-07 风险处理。

验收门：
- 吉他、钢琴、贝斯、架子鼓共同演奏一个项目。
- tick 为权威时间；秒由 transport 计算。
- stop 清理 voices/room tails；快速 retrigger 不中断前 voice。
- 项目 roundtrip、undo/redo、编辑后导出一致。
- 真人确认四轨同步听感与 mixer。

风险：
- 一次性重写；旧项目迁移丢信息；调度漂移；采样内存。

### Phase 6：专业乐谱和编曲

**状态：部分已实现，扩展尚未实现。**

已实现：
- 五线谱、简谱、吉他 TAB、MusicXML 基础导出。

尚未实现：
- 贝斯 TAB、钢琴大谱表、架子鼓谱、总谱、多轨时间轴、MIDI 导入导出、PDF/WAV。

任务：
- 修复 Jianpu 硬编码 `1=C`、TAB 固定六弦标签。
- MusicXML clef/spelling/staff/voice/backup 表达力。
- 导出当前项目，不重转原音频。
- 乐谱与 Music Event、多轨播放保持一致。

依赖：
- Phase 5 Music IR。
- M-04/M-05/W-07 风险处理。

验收门：
- 各谱面与事件一致。
- 编辑后导出保留修改。
- MusicXML 可被标准解析器读取。
- 真人确认可读性与排版。

风险：
- 谱面表达力不足；导出丢编辑；调号/声部错误。

### Phase 7：学习与练习功能

**状态：单音跟弹已实现，完整教学尚未实现。**

任务：
- 吉他/钢琴跟弹增强。
- 贝斯练习、鼓组节奏训练。
- 虚拟乐队伴奏、练习评价、练习数据保存。

依赖：
- Phase 5 多轨播放。
- Phase 6 谱面一致。
- W-08/M-09 风险处理。

验收门：
- 已实现练习模块正常。
- 新增模块有测试和真人验收。
- 鼓/贝斯跟弹独立验收，不得用吉他/钢琴结果替代。
- 评价区分音高、节奏、漏音、复调；未实现能力明确标注。

风险：
- 麦克风延迟；评分误判；练习数据隐私。

### Phase 8：网页性能和部署

**状态：尚未实现正式部署。**

任务：
- 代码拆分、3D 优化、音频按需加载/LRU/IndexedDB。
- CDN/静态资源托管评估。
- 后端并发、超时、错误处理、安全、备份。
- 浏览器兼容、HTTPS、正式部署。

依赖：
- 前序功能稳定。
- W-06/W-10/M-01 风险处理。

验收门：
- 用户不安装桌面软件，通过网页完成核心流程。
- 首屏、解码内存、Canvas 帧时间、包体有实测数据后再设预算。
- 麦克风 HTTPS/授权；autoplay 限制有明确用户手势路径。
- 部署回滚与备份可验证。

风险：
- 955,749,092 bytes 采样交付；主包 2,881.59 kB；WebGL 兼容；外部资源许可。

### Phase 9：真人测试与产品发布

**状态：尚未开始。**

任务：
- 不同浏览器/屏幕/麦克风/识别/演奏/多轨/3D/听感/长时间运行/部署环境测试。
- 所有未通过事项保留明确状态。

依赖：
- Phase 1–8 自动门与阶段报告。
- Phase A/B 历史真人门关闭或明确豁免。

验收门：
- 用户批准核心流程、听感、视觉、交互。
- 发布报告包含截图、测试结果、已知风险、回滚方式。
- 不得把自动化通过等同于真人验收。

## 4. 跨阶段硬约束

1. 保留 Rust 后端、React/TypeScript、四乐器、真实 FLAC 采样。
2. 现有 `/api/transcribe`、`/api/score`、`/api/fingering` 兼容；新增 API 优先 additive。
3. 保留所有无关 dirty/untracked；禁止 `git reset --hard`、`git clean -fd`、`git checkout -- .`。
4. 未经批准不删除、覆盖、提交、合并既有工作。
5. 一个 worktree 同一时间只有一个实现代理。
6. 只声明当场量出来的结果；诊断输出完整保存 `F:/tmp/`。
7. 诊断副作用精确恢复；跨 Git Bash/Python 用显式 Windows 路径或 `cygpath -w`。
8. 含中文改写优先脚本文件；任务中发现的缺陷当批修掉。
9. 报告使用“发现、改进、验收”；不编造性能/成本/音质数字。
10. 只用自建或明确商业许可模型/资产；新增外部模型记录许可与部署成本。
11. 不声称完整 SFZ 等价或未测量的“绝对一致”。
12. 真人听感/交互是硬门；旧任务 #20 未获新优先级前不启动。
13. 不静默切换暗色主题；不牺牲谱面可读性。
14. 不把静态 fixtures 冒充识别、假 MIDI 冒充 AI、循环动画冒充同步、四 Canvas 冒充统一舞台。

## 5. 外部模型与资产候选（未确认）

| 能力 | 候选方向 | 当前状态 | 接入前必须确认 |
|---|---|---|---|
| 音高识别 | Basic Pitch 现有路线 | 已实现 | 真实录音评测 |
| 节拍 | beat-this 现有路线 | 已实现 | 模型路径自包含 |
| 音源分离 | 开源分离模型待调研 | 尚未选型 | 许可、CPU/GPU 成本、部署体积、质量评测 |
| 旋律/和弦生成 | 规则/模板优先 | 尚未实现 | 版权边界、可编辑性、真实采样播放 |
| 生成模型 | 待评估 | 尚未选型 | 许可、成本、延迟、离线/在线、用户批准 |
| 动漫角色/贴图 | 原创 SVG/自建优先 | 尚未实现 | 作者、许可、可商用、体积 |
| 字体 | 系统字体栈优先 | 已实现 | 如需新增，确认许可与加载成本 |

## 6. 证据索引

- Git：`F:/tmp/chuangyue-3.0-current-git-status.txt`、`F:/tmp/chuangyue-3.0-current-untracked.txt`
- 前端：`F:/tmp/chuangyue-3.0-current-vitest.log`、`F:/tmp/chuangyue-3.0-current-build.log`
- Rust：`F:/tmp/chuangyue-3.0-current-rust-libraries.log`、`F:/tmp/chuangyue-3.0-current-cargo-test-with-models.log`、`F:/tmp/chuangyue-3.0-current-cargo-test.log`
- 采样：`F:/tmp/chuangyue-3.0-current-sample-unit.log`、`F:/tmp/chuangyue-3.0-current-sample-verify.log`
- 模型：`F:/tmp/chuangyue-3.0-current-model-validation.log`、`F:/tmp/chuangyue-3.0-current-asset-summary.json`
- 浏览器：`F:/tmp/chuangyue-3.0-browser-desktop.png`、`F:/tmp/chuangyue-3.0-browser-mobile-390.jpg`、`F:/tmp/chuangyue-3.0-browser-evidence.json`
- 色彩：`F:/tmp/chuangyue-3.0-color-contrast.txt`

## 7. 审核请求

请审核八份文档，尤其是：
- 浅色动漫方向是否符合预期。
- Phase 1 是否接受“UI 改造 + 保存/导出/可访问性保护性修复”的范围。
- 统一舞台与 Music IR 放在 Phase 2/5 是否符合预期。
- 外部模型/资产未确认前不接入的边界。

**审核通过前不开始 Phase 1 编码。**
