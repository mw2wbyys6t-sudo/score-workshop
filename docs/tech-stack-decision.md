# 技术栈定案

> 日期：2026-11-18。依据：`docs/research/01`–`05` 五份调研报告 + 本人一手复核与实测。
> 证据约定：**[实测]** = 本人当场跑出来的；**[一手]** = 读到的一手原文/官方元数据；**[报告]** = 子代理报告结论（已抽检）；**[待定]** = 尚未收敛。

---

## 0. 一句话定案

**Rust(axum) 单进程后端 + `basic-pitch-rs`(tract) 跑官方 nmp.onnx 做转录 → 自有 `MusicalScore` IR 作唯一事实源 → React/TS 前端用 VexFlow 渲染五线谱、`jianpurender` 渲染简谱、react-piano + 自研指板渲染指法；节奏量化是唯一未定项（见 §4）。**

一条铁律贯穿全栈：**只有三层 IR，一层只做一件事，数据只单向流动。**

```
音频 ──► [① NoteEvent IR] ──► [② MusicalScore] ──┬──► [③a 五线谱视图]
   (转录层不知"谱"为何物)   (布局无关的谱面语义)   ├──► [③b 简谱视图]
                                                   └──► [③c 指法视图]
```

- 转录层不知道有"小节""谱号""简谱"这回事——它只吐 `{onset, offset, midi, velocity}`。
- 渲染层不知道有"音频"这回事——它只认 `MusicalScore`。
- **所有乐器差异只存在于一个"乐器适配器"里**（吉他写谱音高 = 实际发音 +12 半音，五线谱视图转调，简谱与指法视图不转）。
- 编辑器改的是 `MusicalScore`，不是转录产物——机器结果始终可重放、可与用户修改对比。

---

## 1. 分层选型

### 1.1 后端与转录内核

| 层 | 选型 | 许可证 | 依据 | 被否决的备选 |
|---|---|---|---|---|
| Web 框架 | **axum** 0.8 | MIT | tokio 原生，与内核同进程零 IPC；内置 SSE/multipart/ws | actix-web（无额外收益）；FastAPI（引入 Python 运行时，与"内核用 Rust"冲突） |
| 转录 crate | **basic-pitch-rs 0.2.0** | Apache-2.0 | [一手] crates.io：2026-11-16 发布、Apache-2.0、2624 下载；[实测] 解包后 API 核实 | 自写 CQT+后处理（工作量数周，且精度低于 NN）；其他 AMT 模型（见 §2 硬否决） |
| ONNX 运行时 | **tract** 0.23.9（纯 Rust） | MIT/Apache-2.0 | 无 C++ 依赖；[实测] 中文路径编译通过 | `ort` 2.0.0-rc.15（仍是 RC，带 C++ 二进制依赖） |
| 音频解码 | **浏览器 `decodeAudioData`** + 服务端 **symphonia** 0.6 兜底 | MPL-2.0(文件级) | 浏览器原生覆盖 mp3/m4a/wav/flac/ogg-opus | **ffmpeg 子进程**（本机二进制是 GPL v3，避免引入） |
| 浏览器录音 | **AudioWorklet** → PCM | Web API | ScriptProcessorNode 已弃用 | MediaRecorder（webm/opus 引入解码缺口） |
| MIDI | **midly** 0.5 | Unlicense | basic-pitch-rs 自带用它 | — |
| Rust↔TS 契约 | **ts-rs** | MIT | `#[derive(TS)]` 单源生成 TS 类型，防 IR schema 静默漂移 | 手写两份类型 |

### 1.2 前端与渲染

| 层 | 选型 | 许可证 | 依据 | 被否决的备选 |
|---|---|---|---|---|
| 前端框架 | **React + TypeScript** | MIT | react-piano / VexFlow 生态偏 React | Vue/Svelte（生态略薄） |
| 五线谱 | **VexFlow 5.2.0**（`vexflow/vexflow` 新仓库） | MIT | [一手] LICENSE 原文为 MIT（GitHub 徽章 `NOASSERTION` 是误判）；[报告] 逐音符 `getBoundingBox()`/`drawPointerRect()`/`addClass`；EasyScore 支持 `fingerings`/`id`/`class`；**吉他 TAB 一等公民**（`FretHandFinger`/`StringNumber`） | **verovio**（LGPL-3.0-only，WASM 打包的 LGPL 义务需法务确认；且 Rust 绑定 0.x 明确不提供编辑 API）；**OSMD**（BSD-3，但底层是 VexFlow 1.2.93，官方自述"不是编辑器"）；**abcjs**（ABC 不支持多声部，直接出局） |
| 简谱 | **jianpurender 1.8.1** fork + 补齐 | Apache-2.0 | [一手] npm 元数据核实；[报告] 已有 `onNoteClick`、播放高亮、滚动跟随、SVG 导出、延音线自动切分、可变拍 | **react-jianpu**（无 LICENSE＝默认全版权保留，不可商用）；**jianpu-ly**（绑定 LilyPond，只适合导出管线）；**自研**（成本高；JianpuRender 已覆盖 80%） |
| 简谱规则 | 参考 **musicxml_to_jianpu**(MIT) 的映射规则 + **GB/T 46845—2025** 国标 | MIT / 国标 | [报告] 规则映射可移植；国标为现行标准（2026-04-01 实施） | — |
| 钢琴键位 | **react-piano** | MIT | `activeNotes` 高亮 + `renderNoteLabel` 标指号 | — |
| 吉他指板 | **自研 SVG** | — | 现成库只做和弦图，不做逐音指板 | chordy-svg/ChordJS（MIT，但只做和弦） |
| 示范音 | **Tone.js**（`PluckSynth` 吉他）/ soundfont-player（钢琴） | MIT | [报告] | **webaudiofont**（GPL-3.0） |
| 乐理 | Rust 侧自写（调号/移调/首调编号/KS 调性检测） + 前端 tonal 按需 | MIT/自写 | [报告] Rust 无对等成熟 crate；这些计算属"转录层输出的一部分"，放 Rust 侧算一次 | 直接依赖 Python music21 |
| **3D 引擎** | **three.js 0.187.0** | MIT | [一手] npm 元数据：37M 周下载，事实标准；后处理生态 WebGL 路径最全 | Babylon.js（Apache-2.0，8.3MB 全量 index）；PlayCanvas（MIT）；**oasis3d（2019 年已死）** |
| **3D React 绑定** | **@react-three/fiber 9.8.2**（drei 按需单项 + `troika-three-text`） | MIT | [一手] npm 元数据；**R3F peer = react >=19 <19.4 → 前端必须 React 19**；3D 场景是 React 拥有的谱面状态的投影，改谱即改场景，取舍论证见设计文档 §7.3 | 直接用 three 实例（每帧命令式；但改谱要手写场景图生命周期与 dispose） |
| **3D 渲染器** | **WebGLRenderer**（首发固定） | — | [报告] WebGL 后处理生态远成熟于 WebGPU；WebGPU 留作后续增强 | WebGPURenderer（`three/webgpu`，带自动 WebGL2 回退，但 NodeMaterial 路径不通用） |
| **3D 资产** | **程序化生成，零外部资产** | — | [报告] **不存在**可直接商用的仿真 3D 乐器资产；最接近的两个是 PolyForm Shield + Noncompete（不可抄），技术最高的无 LICENSE | 采购/下载 glTF（许可陷阱密集） |

### 1.3 尚未收敛

| 项 | 状态 | 候选 |
|---|---|---|
| **节奏量化 / 拍点检测** | **已定** | 见 §4：`beat-this` crate（MIT，纯 Rust `rten`）+ 自研「连续拍格 + 逐拍细分」量化 |
| 吉他指法算法 | 方向已定（自研 Viterbi over hand positions） | 参考 TabForge(MIT) + guitar_dp(MIT) 思路，GuitarSet 真值验证 |
| 跟弹判定 | 方向已定（单音实时音高检测） | Rust 自写 YIN/NSDF 或 `pitch-detection` crate |

---

## 2. 硬否决清单（附一手依据）

这些是"看着不错但不能用"的，记下来避免以后反复讨论。

| 组件 | 否决理由 | 依据 |
|---|---|---|
| **MuScriptor 权重** | **CC BY-NC 4.0 = 禁止商用。** 代码 MIT ≠ 模型可商用；NC 限制的是**使用行为**，"只放服务端不分发"不能规避 | [报告] 官方 README 逐字；我们的产品是商业 Web 服务 |
| **YourMT3 / YourMT3+** | GPL-3.0 强传染 | [报告] |
| **webaudiofont** | GPL-3.0 | [报告] |
| **本机 ffmpeg** | GPL v3 二进制 | [实测] 本机 buildconf |
| **MoeMusicTranscription** | AGPL-3.0，SaaS 即触发开源 | [报告] |
| **react-jianpu** | 仓库无 LICENSE 文件 | [报告] |
| **MT3 / Transkun / aria-amt / online_amt** | PyTorch/TF/JAX，无现成 ONNX，进 Rust 需自行导出（CRNN 循环层/Transformer 算子） | [报告] |
| **Verovio** | LGPL-3.0-only；WASM 静态链接进 JS bundle 的可替换性义务需法务确认 | [报告] |
| **osmd** | 底层 VexFlow 1.2.93 过旧；官方自述"不是编辑器" | [报告] |

> **一条通用纪律**：GitHub 许可证徽章不可信（VexFlow 徽章 `NOASSERTION` 但原文是标准 MIT）；**仓库无 LICENSE = 默认全版权保留**；**代码许可与权重许可必须分开核**（MuScriptor 就是 MIT 代码 + NC 权重）。

---

## 3. 我实测验证的结果（可复现）

| 项 | 结果 | 怎么验的 |
|---|---|---|
| basic-pitch-rs 版本/许可/活跃度 | 0.2.0 / Apache-2.0 / 2026-11-16 发布 / 2624 下载 | crates.io API |
| nmp.onnx 官方体积 | **230,444 字节** | raw.githubusercontent.com HEAD Content-Length |
| crate 内置模型 | 230,444 字节，sha256 `2c3c1d14…c059a0ec`（与官方逐字节一致） | 解包 crates.io 发布包后哈希 |
| 公开 API | `BasicPitch::new()/with_threads/predict/transcribe`；`Transcription::sorted_notes/to_midi`；`NoteEvent{start_s,end_s,pitch,amplitude,pitch_bends}` | 读发布包内 `src/lib.rs` + `src/notes.rs` 源码 |
| 本机 Rust | **1.98.1 stable-x86_64-pc-windows-msvc** ≥ crate MSRV 1.91 | `rustc --version` |
| **中文路径编译 tract + ONNX** | **通过**（`F:\自动编码器` 中文路径下 `cargo build --release` exit 0，产出 23 MB 可执行文件） | 见 `docs/research/probe/` |
| **中文路径真跑推理** | **通过**，合成真值上 F1=1.000，见 §3.1 | 同上 |
| MAESTRO 精度原文 | "OF ... achieves **95.2%** Fno, in comparison to **70.9%** of our method" | ar5iv 论文原文 |
| **精度差距的真实成因** | 原文："The main reason for the difference ... **seems to be due to the onset detection accuracy** ... since Acc is more similar (42.8% OF vs 37.5% NMP)" | 同上 |
| jianpurender npm 元数据 | 1.8.1 / Apache-2.0 / fluy3d/jianpurender / 2026-09-27 更新 | registry.npmjs.org |

### 3.1 已知真值合成音频的转录实测（**已跑通**）

> 探针源码、音频、日志见 `docs/research/probe/`。可复现：探针工程在 `F:/tmp/bprprobe-cn`（`cargo build --release`），再跑 `bprprobe.exe <wav> <threads> <amp_thresh>`；评估脚本 `docs/research/probe/eval_amr.py`。

**被测对象**：`basic-pitch-rs 0.2.0` + `tract` + 官方 `nmp.onnx`，在**中文路径 `F:\自动编码器\bprprobe-cn`** 下编译并运行。

| 测试用例 | 音频 | 真值 | 结果 |
|---|---|---|---|
| A 和弦 | 4.0 s，22050 Hz 单声道，C 大调三和弦 → F 大调三和弦 | 6 音 | **P=1.000 R=1.000 F1=1.000** |
| B 旋律+和弦 | 8.0 s，4 小节 × 3 音持续和弦 + 同音高旋律叠加 | 12 音 | **P=1.000 R=1.000 F1=1.000** |

**性能（本机 12 逻辑核）**：模型加载 74 ms；推理 **单线程 11.9× 实时 / 8 线程 26.5× 实时 / 8 线程 51.5× 实时**（8 s 音频 155 ms）。→ 一首 3 分钟的歌，服务端约 7 秒转完。

**后处理才是全部差距所在**（这是本次实测最有价值的发现）：

| 后处理步骤 | 作用 | 效果 |
|---|---|---|
| ① **振幅阈值**（≥0.40~0.60） | 滤掉**高八度幽灵音**（模型把 G4 额外报成 G5、C5 报成 C6） | 幽灵音振幅 0.31–0.44，真音 0.48–0.79，**区间不重叠**；F1 从 0.545 → 0.96 |
| ② **同音高相邻段合并**（间隔 < 50 ms） | 修掉长音被切成两段的伪影 | 音符数 32 → 12；**时值误差 1174 ms → 46 ms** |

**最终指标**：起始（onset）误差 **8.8–9.5 ms**，时值（duration）误差 **37–46 ms**，F1 = 1.000。

> ⚠️ **这个数字不能当产品精度承诺**。测试音频是**合成**的（纯谐波 + 指数衰减，无噪声、无混响、无真实钢琴音色）。Klangio 2026 基准里最好的商业系统 raw note F1 也只有 0.72–0.82、bar F1 0.10–0.17。**本次实测证明的是"管线能跑、IR 设计正确、后处理旋钮真实存在"，不是"真实录音能到这个精度"。** 真实录音的基线必须用 MAESTRO / GuitarSet 单独测（M0）。
>
> 但它已经给出两个**产品级**结论：
> 1. **后处理参数就是"转干净新谱"的核心**——振幅阈值与合并间隔是可直接暴露给用户的"自动清理"强度档位，而不是隐藏常量。
> 2. **八度幽灵是 basic-pitch 的已知行为**，需要专门的后处理规则（振幅阈值或八度折叠），不能指望默认参数。

---

## 4. 节奏量化：已定案（这是真正的技术缺口）

三处独立证据指向同一结论：

1. **Klangio 2026 官方基准**（130 clips）：raw note F1 **0.72–0.82**，但 score F1 **0.19–0.67**，**bar F1：Klangio 0.72 vs 开源 0.10–0.17**。差距集中在**记谱/小节**，不在音高。
2. **basic-pitch 论文**：钢琴 Fno 70.9% vs 钢琴专用 95.2%，作者明说差距**主要来自 onset 检测**，帧级音高准确率两者接近（42.8% vs 37.5%）。
3. **Beat This! 论文 Table 1**（本人一手核对原文）：**ASAP（钢琴）downbeat F1 = 61.2**，而 **GuitarSet（吉他）downbeat F1 = 88.1**。

→ **结论：pitch detection 用 basic-pitch 已经够用，"音符→拍→小节"才是把"一堆音"变成"干净新谱"的那一步。** 这也正好对应产品的"录音转干净**新谱**"定位。

### 4.1 拍点 / 小节线：`beat-this` crate（已核实为真实存在，**并已在本机实测**）

| 项 | 值 | 核实方式 |
|---|---|---|
| crate | **`beat-this` 1.1.0**（库名 `beat_this`） | **本人直连 crates.io API 核实** |
| 许可证 | **MIT** | crates.io 元数据 + **本人读 `raw.githubusercontent.com/danigb/beat-this-rs/main/LICENSE` 原文**（GitHub 徽章显示 `NOASSERTION`，是误判） |
| 发布 / 下载 | 2026-10-02 / **22,063** 下载 | crates.io API |
| 仓库 | github.com/danigb/beat-this-rs（Rust 移植，原项目 CPJKU/beat_this，489★，MIT） | GitHub API |
| 推理后端 | **默认 `rten`（纯 Rust ONNX 运行时）**，零系统依赖、零 Python、零 ONNX Runtime | crate 依赖清单 |
| **输出** | `BeatAnalysis { beats: Vec<f32>, downbeats: Vec<f32>, mel, beat_logits, downbeat_logits }` | **本人读 crate 源码 `src/lib.rs`** |
| 模型 | `mel_spectrogram.onnx`（270,742 B）+ `beat_this_small.onnx`（10,555,592 B）**已提交进仓库**；全精度模型 ~83 MB 在 GitHub Releases | GitHub API `contents/models` |
| 与 Python 参考实现一致性 | 内置 `tests/python_parity.rs`，标准模型 beats/downbeats 的 MIR F-measure = **1.0** | crate README |
| 可用性证据 | `AyanBhardwaj1/Clef`（MIT，Python）**就是 Basic Pitch + Beat This! + 逐拍量化 → MusicXML 的完整参考实现**——我们的技术栈与它一致，只是换成 Rust | GitHub API |
| 附赠 | 自带 click-track WAV 生成（downbeat 880 Hz / 其它拍 440 Hz）→ **可直接做编辑器的对拍校拍功能** | crate README |

**被许可证否决的替代方案**（避免以后重复讨论）：

| 方案 | 否决理由 |
|---|---|
| **madmom**（DBN beat tracker） | 源码 BSD，但**模型/数据文件是 CC BY-NC-SA 4.0 禁商用**；PyPI 停在 2018 |
| **aubio** | **GPL-3.0**（Rust 绑定 `aubio-sys` 35k 下载也没用）；2019 停更 |
| **Essentia** | **AGPLv3**，网络服务场景是雷区 |
| librosa `beat.plp` | 纯算法可移植，但有 `beat-this` 就不必自研；且其 beat 精度低于 Beat This! |
| BeatNet | 在线流式备选，非本项目首选 |

### 4.1.1 ★ 本机实测（x86_64，修正了调研报告的一处错误）

调研报告把 crate README 的性能表转述成"约 **1.1–1.2× 实时**"——**这是错的**，那是 Python/Rust 的比值，不是实时倍率。README 自己的数字（4:32 音频用 4.6 s）其实是 **~59× 实时**。

**本机实测**（`F:/tmp/btprobe`，探针资产见 `docs/research/probe/`）：

| 项 | 实测值 |
|---|---|
| 模型加载（10 MB 小模型，rten） | **35.4 ms** |
| 推理 | 8.0 s 音频 → **195.5 ms** = **40.9× 实时** |
| 运行环境 | `x86_64-pc-windows-msvc`，rustc 1.98.1 |

**已知速度真值的合成音频**（120 BPM、4/4、16 拍、每小节换和弦、每拍带打击乐起音）：

| 指标 | 结果 |
|---|---|
| 拍（beats） | **16/16 全中，召回 1.000，最大误差 20 ms** |
| 小节首拍（downbeats） | **4/4 全中，召回 1.000，最大误差 20 ms** |
| **拍号推断** | **正确判为 4/4** |
| 误报 | 各 1 个，均在 **8.04 s**（文件末尾的 EOF 伪拍，**按音频长度裁掉即可消除**） |

**一个必须知道的量化特性**：第 5 拍之后所有拍点统一偏 **+20 ms**——这不是误差累积，而是 **Beat This! 的帧率是 50 fps，即 20 ms 一帧**的时间分辨率上限。**拍点量化到拍格后这个精度完全够用**（一个四分音符在 120 BPM 下是 500 ms，20 ms 是 4%）。

> ⚠️ 这是**合成音频**上的结果，只证明"能跑、够快、拍号推得对"。真实录音的绝对精度以论文为准（吉他 downbeat F1 88.1 / 钢琴 61.2）。

### 4.2 量化算法：自研「连续拍格 + 逐拍细分」

**不要用"全局 BPM 常数格"**，要这样做：

```
秒 → 拍：在检测到的拍点序列上做分段线性插值（支持速度变化/散板）
拍内小数 → 细分：在 7 个候选（直八/十六/三十二 + 八分/十六分/三十二分三连音）里逐拍选代价最小者
            代价 = 平方误差 + 复杂度惩罚  → 三连音在这一层被正确处理
时值 → 合法时值集合（1/12…16）∪{k × 细分步长}，按相对误差取最近
```

参考实现：`AyanBhardwaj1/Clef` 的 `quantize.py`(217 行) + `rhythm.py`(249 行)（MIT），以及 `partitura`（Apache-2.0）的 `add_measures`/`find_tuplets`。**Rust 侧自研 400–700 行**，「拍→小节」的落谱逻辑自己写（`partitura` 明确不支持拍号改变导致的拍单位变化）。

**全链路无 Python、无 GPU、无外部 API**：转录用 tract、节拍用 rten，**同一个 Rust 二进制**跑完。

### 4.3 ★ 产品形态必须因此调整：钢琴要校对型，吉他可直出

Beat This! 论文的一手数据直接给出分层结论：

| 乐器 | downbeat F1 | 含义 |
|---|---|---|
| **吉他（GuitarSet）** | **88.1** | 小节线基本可直出，用户极少需要改 |
| **钢琴（ASAP）** | **61.2** | **小节线错是常态**，必须有强校对通道 |

→ 这不是"要不要做钢琴"的问题，而是**钢琴的编辑器必须比吉他更好用**。设计对策：

1. **BPM / 拍号两个输入框**（可改，Clef 已实现 `tempo_override`/`meter_override`）
2. **click track 可听**（`beat-this` 自带生成）——用户听着拍子校对小节线
3. **每个音符同时保存 `onset_sec`（原始演奏）与 `onset_beat`（谱面位置）**，可来回切换/微调
4. **小节线可拖动**

> 这与竞品报告 A5.5 的"正确率鸿沟"完全吻合：**量化不是"一次性自动决定"，而是"自动给初值 + 用户快速校对"。** 产品必须围绕校对设计，而不是围绕"一键出谱"设计。
>
> 同时注意：报告 A5.7 提醒"赛道真实瓶颈可能是分发而非技术"（TabForge 7★ 但做出来了）。**"用户愿不愿意花时间校对"这个假设需要最早验证**——建议 M0 阶段就做一个极薄原型投放到吉他/钢琴自学社群，只测这一个指标。

---

## 5. 产品定位上的一个必须澄清点

调研发现（05 报告 A5/B5）：

- **没有任何一家同时做到**「复调自动转谱 + 简谱输出 + 音符级指法 + 跟弹判定」（24 家逐一核验）。
- 但**"没人做"本身不是差异化**。真正的障碍是一条**正确率鸿沟**：教学层要求谱面接近 100% 正确（跟弹判定拿目标谱比对用户弹奏，谱错一个音，用户弹对了反而被判错），而自动转录只能到 50–70%。
- **破局点是输入形态**：**用户自己弹的录音**让"校对"这件事第一次对新手可行——他不需要识谱，只需要**听出不对 + 在指板/键盘上点一下正确位置**。用户有听觉记忆、肌肉记忆和情感所有权。

这条直接支撑我们已定的产品形态（方案 B：自动 + 极简编辑），并且把编辑器从"补模型缺陷的妥协"重新定义为**"差异化的核心机制"**。

**法律侧（B5）**：以"自弹 → 转谱 → 学指法"为主打是当前可见最优的版权站位，但这是**"设计出来的安全"而非"天然的安全"**。三条产品约束必须写进设计：

1. **MVP 不做公开分享/曲谱库/售谱分成**——一次分享就把场景从"个人学习"推到"信息网络传播"。
2. **输入来源声明 + 留存日志**——麦克风入口与文件导入入口在技术上无法区分"现场自弹"与"播放原唱对着录"，文件导入路径必须单独要求来源声明。
3. **营销口径审查**——不做"一键扒任意热门歌曲"，不用歌名/艺人名做 SEO。

正确表述（不要对外宣称"零版权风险"）：**"本产品用于记录与整理用户本人的演奏，输出为需校对的学习初稿，仅供个人练习使用。"**

---

## 6. 分期路线（每期都可独立验证）

| 期 | 目标 | 交付 | 验证方式 |
|---|---|---|---|
| **M0 精度基线** | 知道自己在哪 | 用 basic-pitch 在真实钢琴双手/吉他和弦录音上跑 note F1 + onset 误差 + 量化误差 | 合成真值集 + 若能取到则 MAESTRO/GuitarSet（**注意两者均为非商用许可，仅内部评测**） |
| **M1 内核打通** | Rust 内核可用 | basic-pitch-rs + tract + axum + 上传接口 + 返回 NoteEvent IR（ts-rs） | 端到端跑通，输出与 Python 一致性对拍 |
| **M2 节奏量化** | 音变成谱 | 拍点/小节线 + onset→拍格量化 | bar F1 / onset 拍内误差 |
| **M3 谱面渲染** | 能看 | 五线谱(VexFlow) + 简谱(jianpurender) 双视图，同一时间轴 | 视觉与拍点对齐 |
| **M4 极简编辑** | 能改 | 改音高/时值/删音，改的是 `MusicalScore` | 可重放机器结果并 diff |
| **M5 指法层** | 能学 | 吉他弦品分配 + 钢琴键位 + 指板/键盘高亮 + 示范音 | GuitarSet 弦品 F1（对照 SOTA ~71.8%） |
| **M6 跟弹判定** | 能练 | 麦克风实时单音检测 + 命中反馈 | 自弹场景命中率 |

---

## 7. 未决问题清单

0. **★ 用户已确认的四项决策（2026-11-18）**：
   1. **「内核用 Rust」= 整个后端都用 Rust**（axum 单进程，零 IPC）。
   2. **钢琴与吉他同时上，但钢琴优先做小节线校对交互**（因钢琴 downbeat F1 61.2 vs 吉他 88.1）。
   3. **MVP 不含跟弹判定**，先做「转谱 + 校对 + 指法」三件套；跟弹判定作为第二阶段（依赖前面的谱面质量）。
   4. **M0 评测数据 = 合成语料 + 少量自采真实录音**（不依赖 MAESTRO/GuitarSet 的下载通道）。

1. ~~节奏量化最终选型~~ → **已定**：`beat-this` crate + 自研逐拍量化，全链路纯 Rust，已在本机实测跑通（见 §4）。
2. ~~简谱国标 GB/T 46845—2025 的 6.2.7 条款~~ → **部分解决**：已取得该国标**完整目次**（逐条抄录，见 `docs/standards/gbt-46845-2025-toc.md`），并核实其为现行标准（2025-12-02 发布、2026-04-01 实施、80 页）。
   - **6.2.7「各调"中音（1）"的记谱音位规则」是首调记谱八度加点规则的权威依据，但正文需购买（119 元）才能读到。** 目录已知，实现前建议购买。
   - **6.2.8「同调移调乐器记谱的种类及规则」正是吉他的记谱约定**（写作音高 = 发音 +12 半音）——**国标层面印证了本项目 IR 的设计**：IR 存发音音高，五线谱视图按乐器适配器 +12，简谱视图不转。**这条得到了一手印证。**
   - **5.10「单行谱表多声部曲谱记法」（并列声部记法 / 主从声部记法）** 正是竞品报告认定"开源供给几乎为零、可能是真正壁垒"的复调钢琴→简谱排版语义在国标中的对应条款。**实现简谱多声部应以这两条为准，不要自己发明。**
3. **GuitarSet 数据集精确许可证**（Zenodo 在本环境连接被重置，多次未取到一手）→ 商用前必须确认；按非商用预案最稳妥（仅内部评测、不再分发）。MAESTRO 已确认为 CC BY-NC-SA 4.0。
4. **Soundfont 采样集许可证**（示范音用）。
5. **是否要做 MusicXML 导出**（给用户拿去 MuseScore）→ 建议做，工作量小、价值高；`musicxml` crate（22k 下载）可直接用。
6. **"Rust 内核"是指只有转录内核用 Rust，还是整个后端用 Rust**→ 本定案按"整个后端 Rust"推进（axum）。**需用户确认。**
7. **M0 真实录音基线还没跑** → 本次只有合成真值。**MAESTRO 音频 101 GB / 120 GB、HuggingFace 在本环境不可达、zenodo 不可达**，需要找到可下载途径或改用用户自己的录音。
