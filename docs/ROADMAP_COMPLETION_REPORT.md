# 创乐工坊 3.0 路线图实施与整合回归总报告

- 日期：2026-11-26
- 范围：UI 重设计、统一虚拟乐队舞台、Phase 3–8 可实施功能、全量回归与生产浏览器金路径。
- 结论口径：**代码实施与自动验收已完成；真人听感/交互门、真实录音评测、正式部署仍未关闭。**
- Git：分支 `m0-baseline`，HEAD `ab05835c40a53df916fcf368475e55f442cbcc4a`；未执行 commit/push/reset/clean/stash/branch deletion。
- 既有约束：Rust 后端与吉他/钢琴 `/api/transcribe`、`/api/score`、`/api/fingering` 契约保持兼容；新增能力仅做 additive 端点。

## 一、发现

1. 旧工作台视觉层级弱，四个乐器各用独立 Canvas，切换即卸载重建，不是统一乐队舞台。
2. 保存只写不读；MusicXML 导出依赖原音频重新转录，编辑后的谱面可能丢失。
3. 缺少项目级 Music IR、多轨统一时钟、mixer、贝斯 TAB、鼓谱、MIDI 导出与完整练习统计。
4. 采样银行整库 `Promise.all` 解码，无字节预算 LRU；已驻留样本播放不刷新 recency；失败后可能出现迟到任务写入缓存。
5. WebGL 不可用或上下文丢失时没有可操作的中文降级与重试路径。
6. Axum 推理缺少并发上限、超时、音频时长边界和 `spawn_blocking` 隔离。
7. 生产单入口 JS 为 2,941.70 kB / gzip 1,202.09 kB；Three、Tone、VexFlow 与业务代码混在一起。
8. 浏览器验收脚本一度把上传链路错误地要求为 `/api/transcribe` + `/api/score`；实际 `/api/score` 一次返回 `score/musicxml/beat/fingering`。这是脚本契约错误，不是产品上传失败。
9. 诊断 Chrome 的 Blob 下载在接收完字节后仍被标记 `canceled`；不能把该环境现象当作“文件已落盘”。
10. 工作区有本次之前的 tracked dirty 与大量 untracked 资产；任何宽泛清理都可能破坏采样、模型、脚本和历史文档。

## 二、改进

### Phase 1：正确性与可访问性保护

- 新增项目保存/恢复 envelope，刷新后可恢复谱面、拍号、指法与波形。
- MusicXML 改为导出当前编辑后的 `MusicalScore`，不再依赖原音频重转。
- 补齐焦点可见、reduced-motion、文字对比度、触控目标与状态图标。
- MusicXML 的 part id/name 做 XML 转义；新增 additive `POST /api/musicxml`。

### UI 重设计 + 统一舞台

- 浅色动漫工作台：玻璃卡片、舞台灯光渐变、品牌带、响应式 shell、停靠播放条、44px 触控目标。
- `EnsembleStage`：**一个 R3F Canvas** 承载吉他、钢琴、贝斯、架子鼓；相机聚焦、真实事件驱动、共享 `Tone.Transport` 时钟。
- 原创 inline SVG 装饰（Sparkle/SoundRings/StageBeams），无外部角色或未授权资产；谱面区不加装饰。

### Phase 3：网页音频输入

- 新增麦克风录音、音频解码与上传评分链路。
- 录音文件走现有真实音频解码与 `/api/score` 评分，不用 fixture 冒充识别。
- 音源分离、多乐器识别仍不在已实现范围内。

### Phase 4：规则化音乐创作

- 新增可调调式/风格/拍号/速度的规则生成器、创作面板、转谱与真实采样试听。
- UI 明确标注“规则生成 · 非 AI 模型”，不把结构化 MIDI 冒充 AI 生成。

### Phase 5：项目级音乐 IR 与多轨播放

- `MusicProject`/`MusicTrack`/`MusicEvent`，schemaVersion 1，PPQ 480，tick 为权威时间。
- `MusicalScore ↔ MusicProject` 双向 adapter 与 loss reporting。
- `EnsembleTransport` 统一调度四轨；每轨 GainNode + PannerNode，支持 mute/solo/volume/pan/preset。
- IndexedDB 与后端 `POST/GET /api/project` 持久化；MixerPanel 接入工作台。

### Phase 6：专业谱面与导出

- 四弦贝斯 TAB、11 种架子鼓 articulation 鼓谱。
- SMF format 1 MIDI 导出，含鼓通道；MusicXML clef 推断：Bass F/4、Drums percussion、其他 G/2；保留 key_fifths。

### Phase 7：学习与练习增强

- 跟弹新增节奏/时值容差、和弦覆盖与复调目标；区间循环、渐进变速训练。
- 连续命中、命中率、覆盖率与循环成功/失败统计；训练自动开启循环。
- 麦克风真实评分能力存在，但真人麦克风与环境噪声验收未完成。

### Phase 8：性能、缓存与部署边界

- Vite manualChunks 拆分 React/Tone/Three/VexFlow；舞台与乐谱 `React.lazy` + Suspense。
- 字节加权 LRU 采样缓存（默认 256 MiB），活跃发声保护、淘汰 dispose、按 checksum 重载。
- 已驻留采样播放刷新 LRU；整库加载改串行 fail-fast；失败/取消停止后续解码并清理。
- WebGL 不支持与上下文丢失显示中文 DOM fallback，可重试重建单 Canvas。
- Rust 推理并发上限 2、60 秒超时、WAV 声明时长 300 秒上限、`spawn_blocking`；超时 504、超长 413；超时任务仍持 permit 至真正结束。
- 未调高构建 warning 阈值掩盖大 chunk；未宣称首屏总下载量下降。

## 三、验收（当场测量）

### 1. 自动化门

| 检查 | exit | 结果 | 完整日志 |
|---|---:|---|---|
| 前端 Vitest 全量 | 0 | 50 files / **511 tests passed**，5.23s | `F:/tmp/chuangyue-final-web-test.log` |
| Rust workspace 全量 | 0 | 各 crate 相加 **100 passed**，0 failed / 0 ignored | `F:/tmp/chuangyue-final-rust-test.log` |
| 采样资产脚本 | 0 | **5 tests OK** | `F:/tmp/chuangyue-final-sample-test.log` |
| 前端生产构建 | 0 | `tsc -b && vite build`，1678 modules，5.30s | `F:/tmp/chuangyue-final-web-build.log` |

严格 RED→GREEN 证据：

- LRU recency：RED 1 failed / 7 passed，GREEN 8 passed。
- 串行 fail-fast：RED 失败时仍解码 4 次，GREEN 9 passed。
- Rust 时长守卫、并发、超时：见 `F:/tmp/chuangyue-phase8-red-rust-duration.log` 与全量 Rust 日志。

### 2. 生产包体

| 产物 | 大小 | gzip |
|---|---:|---:|
| 改造前单入口 | 2,941.70 kB | 1,202.09 kB |
| 新入口 | 107.44 kB | 37.80 kB |
| vendor-react | 218.75 kB | 68.27 kB |
| vendor-tone | 246.30 kB | 60.79 kB |
| vendor-three | 1,123.09 kB | 310.50 kB |
| vendor-vexflow | 1,206.90 kB | 714.09 kB |
| InstrumentStage | 26.45 kB | 8.19 kB |
| ScoreWorkspace | 17.93 kB | 6.23 kB |

入口缩小 96.35% / gzip 96.86%。但当前首屏随后请求全部八个 JS chunk，合计 2,947.58 kB / gzip 1,206.29 kB，因此不宣称首屏总下载量下降；Tone 仍在初始依赖，Three/VexFlow 仍有 >500 kB warning。

### 3. 浏览器与真实链路

生产预览 `http://127.0.0.1:5173/`：

- 桌面 1440×1000：1 个 Canvas；`clientWidth = scrollWidth = 1430`。
- 移动 390×844：1 个 Canvas；`clientWidth = scrollWidth = 390`；无横向溢出。
- 屏蔽 WebGL：Canvas=0，fallback=true，显示正确中文原因。
- `WEBGL_lose_context.loseContext()`：Canvas=0，fallback=true，显示“重试”。
- 点击重试：Canvas=1，fallback=false。
- 生产金路径：采样加载后可发声；内置《茉莉花》共享 Transport 播放/停止；真实 WAV 上传后 `/api/score` 200，页面显示 4.0s、3 拍、BPM 58、2/4、✓ 已解析；`exceptions=[]`、`failedRequests=[]`。
- MusicXML/MIDI 均触发下载：8,595 B / 679 B 总字节；诊断 Chrome 随后 `canceled`，未取得 completed/path，因此不宣称文件落盘。导出字节正确性由单元测试与既有语料测试覆盖。

证据：`F:/tmp/chuangyue-phase8-browser-cdp.json`、`F:/tmp/chuangyue-phase8-golden.json`、`F:/tmp/chuangyue-phase8-golden.png`、`F:/tmp/chuangyue-phase8-mobile-headless-390.png`。

### 4. 工作区保护

- 开工基线：11 个 tracked 修改、大量 untracked。
- 收工：26 个 tracked 修改，均为本阶段相关源码/文档；`git diff --stat` 为 26 files / 2,483 insertions / 363 deletions。
- 对基线 15,835 个 untracked 文件逐项存在性核对：仅缺失 `web/dist/assets/index-BeBddmnd.css`、`web/dist/assets/index-IIGhmHUf.js` 两个被新生产构建替换的可再生产物；其余全部保留。
- 基线与收工状态：`F:/tmp/chuangyue-3.0-current-git-status.txt`、`F:/tmp/chuangyue-final-git-status.txt`、`F:/tmp/chuangyue-final-untracked-comparison.json`。
- 未执行任何 Git 提交、推送、清理、重置或 stash；未删除用户资产。

## 四、未关闭门与未实现范围

### 真人验收门

- #20 自采录音评测：仍 `in_progress`，未启动。
- #91 Phase A 默认“自然”预设真实听感：仍 `in_progress`。
- #107 / #115 Phase B 贝斯/鼓真人交互、外观与 pad mapping：仍 `in_progress`。
- 新 UI、统一舞台、移动端手感：待用户真人确认。
- 编辑→undo/redo 浏览器自动化仍未验证，待真人复核。
- 真实麦克风跟弹在不同设备/环境下的评分：待真人测试。

自动化通过不等于真人听感、外观或交互通过。

### 未实现的路线图能力

- 音源分离、多乐器识别、环境声转音乐。
- 已部署生成式 AI 模型；当前创作为规则生成，明确非模型。
- PDF / WAV 完整导出、总谱多轨时间轴。
- 正式 CDN/HTTPS 部署、回滚与备份演练。
- 首屏总 JS 体积优化、弱网首屏、Canvas 帧时间、解码峰值内存和长时间运行测量。
- 外部高成本 API/model 接入需另行批准。

## 五、结论

Phase 1–8 的计划内代码实施、全量自动回归、生产构建和浏览器金路径已完成；四乐器真实采样、统一单 Canvas 舞台、多轨项目、专业谱面/导出与练习增强均可用。剩余工作集中在真人验收、未实现的产品扩展和正式部署，不应被本报告描述为已完成。

证据索引：`F:/tmp/chuangyue-phase8-report.md`、`F:/tmp/chuangyue-*`。
