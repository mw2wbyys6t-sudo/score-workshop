# Rust 复调音频转录内核 — 技术路径调研

> 只读调研报告。产品：Web 录音/导入 → 复调转录（钢琴双手 + 吉他和弦）→ 五线谱/简谱 → 极简编辑 → 每音指法（吉他指板/钢琴键位）。
> 硬约束：转录内核用 **Rust**；**CPU + 开源预训练模型，不自训**。
> 核心问题：「Rust 内核 + 开源预训练模型 + CPU」怎么落地？哪一环是真瓶颈？
>
> 证据标注约定：`[读到]` = 一手来源原文/源码；`[二手]` = 转述/他人文档；`[推测]` = 我的推断。
> 状态：完成（7 条线索 + 数据集均已查证；综合结论见 §0/§1，风险见 §4，推测见 §5）。调研时间 2026-11-18。

---

## 0. 核心结论

**一句话：「Rust 内核 + 开源预训练 + CPU」完全可落地，而且转录内核这一环已被现成项目解决——不是瓶颈。真瓶颈在钢琴复调精度天花板、以及下游的谱面渲染/编辑器/指法生成（独立难题）。**

1. **转录内核已解决（核心发现）**：`AThevon/basic-pitch-rs`（Apache-2.0，crates.io **0.2.0**，2026-11-16 发布、2624 下载）是 Spotify basic-pitch 的 parity-tested 纯 Rust 移植，默认 **tract**（纯 Rust、CPU+WASM）、可选 **ort**，跑的是**官方未修改的 230 KB `nmp.onnx`**，且 **CQT/谐波堆叠在 ONNX 图内**（我裸解析 protobuf + 其 README 双重证实）→ Rust 端无需自写 CQT。60 s 音频 CPU 上 0.19–0.37 s（远快于实时），WASM 2.3 MB gzip、约 22× 实时，与 Python **1650/1650 音逐 bit 一致**。[读到]
2. **真瓶颈①：钢琴复调精度**。basic-pitch 是乐器无关通用模型，论文 MAESTRO 钢琴 **note Fno 70.9%**，而钢琴专用 Onsets-and-Frames **95.2%**；吉他上 basic-pitch 是 SOTA（GuitarSet 胜过 TENT）。→ 吉他够用，**钢琴双手密集织体精度明显偏低**，需靠产品「极简编辑器人工纠错」兜底，或另接钢琴专用模型（备选 B）。[读到]
3. **真瓶颈②：下游三件事是独立难题**，转录附带解决不了：五线谱/简谱渲染、极简谱面编辑器、**每音指法**（钢琴键位=音高→键，简单；**吉他弦品分配是独立难题**，SOTA TART string-fret Tab F1 仅 ~71.8%）。本次未找到成熟 Rust 谱面渲染/指法 crate。[读到/推测]
4. **真瓶颈③：现场转录延迟**。模型读 2 s 窗、basic-pitch-rs 无流式 API → 现场约 2 s 延迟（「录完再转」可接受；真流式需自建窗，已暴露 windowing/backend）。[读到]
5. **许可证红线**：basic-pitch 本体 Apache-2.0（商用 OK）；但 **MAESTRO / GuitarSet 均 CC BY-NC-SA（非商用）**→ 只能内部评测、不可训练商用模型或再分发（本产品「不自训」，仅做基准合规）；YourMT3 GPL-3.0、NeuralNote v2/MuScriptor 权重 CC BY-NC 均不宜商用。GuitarSet 精确许可证本次未一手确证（待核实）。[读到/二手]

**被证伪/与预期不符的线索**：① **ByNet「multi-pitch dominant harmonic salience」查无此事**（2×GitHub + 2×Web 搜索无果，疑为 deep salience/HCQT 名称误记）；② **「需在 Rust 自写 CQT」不成立**（CQT 在 ONNX 图内）；③ **「Rust 推理是瓶颈」不成立**（basic-pitch-rs 已端到端解决，tract 单核与 onnxruntime 同速）。

## 1. 推荐路径（含备选）

### 主路径 A（推荐）：直接站立在 basic-pitch-rs 上，tract 纯 Rust 后端
- **转录内核**：以 lib 形式引入 `basic-pitch-rs`（Apache-2.0，crates.io 0.2.0），默认 `tract,bundled-model,midi` feature，跑官方 `nmp.onnx`。省掉自写 CQT/窗/拼接/onset→note 解码/pitch bend/MIDI 的全部工作量。[读到]
- **浏览器内本地转录（隐私/离线）**：`--target wasm32-unknown-unknown --no-default-features --features tract,bundled-model` → 2.3 MB gzip、约 22× 实时（Chromium 实测）。音频解码用 **Web Audio `decodeAudioData`**（symphonia 的 WASM API 仅 "planned"），重采样到 22050 mono 后喂内核。[读到/推测]
- **原生/服务器**：tract 默认即可（CPU 远快于实时）；追求吞吐切 `ort`（约 3×/窗，但带 ONNX Runtime C++ 二进制依赖、v2 仍 RC、需 Rust 1.92）。[读到]
- **DSP 栈**（已被 basic-pitch-rs 实战验证）：解码 symphonia（MPL-2.0，原生端）/ 重采样 rubato（Apache/MIT）/ FFT rustfft（MIT/Apache，含 wasm_simd）/ MIDI midly。[读到]
- **精力投向**：① 五线谱+简谱渲染（前端，likely JS：VexFlow/OpenSheetMusicDisplay 类，本次未深入核实）；② 极简谱面编辑器；③ **指法算法**（钢琴键位简单；吉他弦品分配独立难题，用 GuitarSet string+fret 真值验证，注意其已知标注错误）；④ 钢琴复调精度调优/分轨。[推测]

### 备选 B（钢琴精度优先）：自导出钢琴专用模型 → ONNX
- 若 basic-pitch 钢琴 Fno 70.9% 不达标：把 **ByteDance `piano_transcription` CRNN**（Apache-2.0，MAESTRO frame_ap 0.9285）自行导出 ONNX，再用 ort/tract 跑。**风险/工作量显著更高**：CRNN 含循环层（导出算子复杂）、需自写后处理、官方 Windows 未测试。[读到/推测]
- 其他钢琴备选（均 PyTorch、无现成 ONNX）：Transkun（MIT）、aria-amt（Apache-2.0）、online_amt（MIT，实时）。MT3（T5X/JAX/TF transformer）导出难、YourMT3（GPL-3.0）商用不友好，均不建议作商用 Rust 内核首选。[读到]

### 备选 C（纯 DSP 降级，不推荐作主路径）
- rustfft + 自写 CQT + 谐波显著性求和 / 迭代 F0+残差相减 / 谱峰拾取。技术可行（数周工程量），但密集复调精度天花板低于 NN，且无现成 Rust 实现给准确率数字。仅作离线降级/补充。[推测]

### 后端选型小结
- **tract**：纯 Rust、CPU+WASM 一等公民、无 C++ 依赖、MIT/Apache → 「加载别人 ONNX」主诉求首选。
- **ort**：= ONNX Runtime 本体，算子最全、原生最快，但 C++ 二进制依赖 + v2 RC → 可选原生加速器。
- **candle**：ML 框架，ONNX 加载是次要路径（candle-onnx，需 protoc）→ 仅当打算用 Rust 重写模型时考虑，不适合本诉求。[读到/推测]

---

## 2. 逐条证据

### 线索 1 — Spotify basic-pitch ✅ 证实（且比预期更好）

**结论：basic-pitch 是复调多音高、乐器无关的转录模型；官方 ONNX 导出确实存在；模型极小（230 KB）；ONNX 图内含 CQT，输入是原始音频波形 → Rust 端无需自写 CQT。** 这是「Rust + 开源预训练 + CPU」最干净的落点。

- **[读到] 复调 + 乐器无关**：README 原文 "its multipitch support, its ability to generalize across instruments... instrument-agnostic and supports polyphonic instruments"，但紧接 "**Basic pitch works best on one instrument at a time**"。→ 钢琴双手/吉他和弦可用，但混乐器或多乐器同轨会掉精度。来源：https://github.com/spotify/basic-pitch （README.md L12-14）
- **[读到] 许可证 Apache-2.0**（代码 + 模型权重同库分发）。README badge + "Copyright 2022 Spotify AB... Apache License, Version 2.0"。https://github.com/spotify/basic-pitch/blob/main/README.md
- **[读到] 论文**：ICASSP 2022, *A Lightweight Instrument-Agnostic Model for Polyphonic Note Transcription and Multipitch Estimation*, Bittner 等。https://arxiv.org/abs/2203.09893
- **[读到] 架构 = CQT + 谐波堆叠（harmonic salience）+ 3 个卷积头**：`models.py` 中 `get_cqt()`（nnAudio CQT, fmin=27.5 Hz, bins_per_octave=36, hop=256）→ `nn.HarmonicStacking(n_harmonics=8, harmonics=[0.5,1,2,3,4,5,6,7])` → 三个 Conv2D 头输出 `contour`（多音高显著性, 3 bin/半音）、`note`（1 bin/半音）、`onset`。全卷积、32 filters。→ **谐波显著性 + onset 猜测证实**。来源：https://github.com/spotify/basic-pitch/blob/main/basic_pitch/models.py
- **[读到] 音域 = 钢琴 88 键**：`constants.py` `ANNOTATIONS_BASE_FREQUENCY=27.5`（A0，钢琴最低键）、`ANNOTATIONS_N_SEMITONES=88`、`AUDIO_SAMPLE_RATE=22050`、`FFT_HOP=256`、`ANNOTATIONS_FPS=86`、窗长 2 s。→ 天然覆盖钢琴全音域；吉他音域在其内。来源：https://github.com/spotify/basic-pitch/blob/main/basic_pitch/constants.py
- **[读到] 官方 ONNX 导出存在**：仓库内 `basic_pitch/saved_models/icassp_2022/nmp.onnx`（**230,444 字节 ≈ 225 KB**）。同目录还有 `nmp.tflite`（204 KB）、CoreML `nmp.mlpackage`（weights 146 KB）、TF `saved_model.pb`+variables（weights 219 KB）。→ 模型权重 ~214–225 KB，极小。来源：GitHub git tree（blob size）+ https://github.com/spotify/basic-pitch/tree/main/basic_pitch/saved_models/icassp_2022
- **[读到] ONNX I/O 签名（我下载 nmp.onnx 并裸解析 protobuf 实测）**：
  - 输入 `serving_default_input_2:0` = float32 `[batch(动态), 43844, 1]` → **原始音频波形**（43844 = 22050×2−256 样本，约 2 s）。**CQT/谐波堆叠/归一化全在图内**（CQT 用 `Conv` 实现）。
  - 输出 3 个：`StatefulPartitionedCall:2`=onset `[batch,172,88]`、`:1`=note `[batch,172,88]`、`:0`=contour `[batch,172,264]`（264=88×3）。172 帧 = 86 fps×2 s。
  - producer=`tf2onnx`，ir_version=8，opset=**15**（ai.onnx）+ ai.onnx.ml v2。
  - **算子直方图（248 节点，全是标准算子）**：Reshape67 / Unsqueeze37 / Conv32 / Pad24 / Transpose21 / Concat20 / Slice11 / Neg9 / Mul6 / Cast3 / Relu3 / Sigmoid3 / Add2 / ReduceSum1 / Sqrt1 / Log1 / ReduceMin1 / Shape1 / Sub1 / ReduceMax1 / Div1 / Equal1 / Where1。**无 LSTM/GRU、无自定义算子、无 FFT 算子**。→ 对纯 Rust ONNX（tract）极友好。
  - 交叉印证：`inference.py` ONNX 分支 `session.run([...], {"serving_default_input_2:0": x})`，x 来自 `window_audio_file()` 的原始音频窗（librosa.load 重采样到 22050 mono）。https://github.com/spotify/basic-pitch/blob/main/basic_pitch/inference.py
- **[读到] Python 推理后端**：默认按 TF → CoreML → TFLite → ONNX 优先级；**Windows 默认装 ONNX（onnxruntime）**，Linux 默认 TFLite，macOS 默认 CoreML；TF 需 `pip install basic-pitch[tf]`。→ ONNX 是官方一等公民、Windows 默认路径。来源：README "Model Runtime" 段。
- **[读到] 训练/评测数据集含 GuitarSet + MAESTRO**：`basic_pitch/data/datasets/` 下有 `guitarset.py`、`maestro.py`、`medleydb_pitch.py`、`slakh.py`、`ikala.py`；`constants.py` `DATASET_SAMPLING_FREQUENCY` 列 MAESTRO/GuitarSet/...。→ 与线索 7 互证（见下）。
- **[读到] 浏览器版 basic-pitch-ts 用 TensorFlow.js（不是 ONNX）**：`package.json` dependencies = `@tensorflow/tfjs ^3.2.0` + `@tonejs/midi`；输出 frames/onsets/contours，`outputToNotesPoly` + `addPitchBendsToNoteEvents`。Apache-2.0。→ 浏览器先例存在，但走 TF.js；**Rust/WASM 走 ONNX 是另一条路**。https://github.com/spotify/basic-pitch-ts
- **[读到] 原生 ONNX 推理先例 = NeuralNote（C++/JUCE VST，非 Rust）**：v1 用 basic-pitch ONNX；**v2 已换成 MuScriptor（Kyutai+Mirelo），权重 CC BY-NC 4.0 非商用**，引擎 muscriptor.cpp（C++/ggml, MIT, 16 kHz mono）。→ 证明 basic-pitch ONNX 能在原生运行时端到端跑；但 NeuralNote 本体是 C++，且新模型权重非商用，不能直接拿来商用。https://github.com/DamRsn/NeuralNote ，https://github.com/DamRsn/muscriptor.cpp
- **Rust 移植/绑定**：见线索 5 搜索结果（下方追加）。
- **后处理需移植**：`note_creation.py`（~19 KB numpy：阈值化、onset→note 配对、contour→pitch bend）是纯数值逻辑，需移植到 Rust；这是工作量主体之一，但无 ML 依赖。https://github.com/spotify/basic-pitch/blob/main/basic_pitch/note_creation.py

### 线索 2 — Rust ONNX 推理（ort / tract / candle）✅ 证实

**结论：加载别人导出的 ONNX 做 CPU 推理，首选 `tract`（纯 Rust、CPU+WASM 一等公民、无 C++ 依赖）；要极致原生性能/最全算子覆盖用 `ort`（= ONNX Runtime 本体，但带 C++ 二进制依赖、v2 仍 RC）；`candle` 是 ML 框架，ONNX 加载是次要路径。basic-pitch-rs 默认 tract、可选 ort，已实证两者都能跑 nmp.onnx。**

| 维度 | **ort** (pykeio/ort) | **tract** (sonos/tract) | **candle** (huggingface/candle) |
|---|---|---|---|
| 本质 | [读到] Microsoft ONNX Runtime 的 Rust 绑定（C++ 库） | [读到] 纯 Rust 推理引擎 | [读到] 纯 Rust ML 框架（张量+模型） |
| 版本/维护 | [读到] v2.0.0-rc.15（**仍 RC**），rust 1.92，ORT v1.31 | [读到] rustc≥1.91，Sonos 生产用于 wake-word/流式 ASR，**每晚多设备 bench（含 WASM）** | [读到] HF 维护，活跃 |
| 许可证 | [读到] **MIT OR Apache-2.0**（Cargo.toml） | [读到] **MIT/Apache-2.0** 双许可 | [读到] **MIT/Apache-2.0** |
| CPU | [读到] 是（ORT CPU EP，默认 download-binaries） | [读到] 是，`tract-linalg` 手写 SIMD 微内核（x86/ARMv6-8/SVE） | [读到] 是，可选 MKL(x86)/Accelerate(mac) |
| Windows MSVC | [读到] 是（DirectML feature；ORT 支持 Win）；basic-pitch-rs 出 Windows 预编译 | [读到] README 明列 "Linux/macOS/Windows workstation"；basic-pitch-rs Windows 二进制实证 | [读到] 支持（CPU 后端） |
| WASM | [读到] 有 `wasm32-unknown-unknown` target + `examples/wasm-emscripten`（较重，需 ORT wasm 构建） | [读到] **标准 wasm32 target，一等公民**，`examples/wasm-model-bench`；basic-pitch-rs WASM 即用 tract | [读到] 有 wasm 示例（whisper/llama2-c/SAM） |
| GPU/加速 | [读到] CUDA/TensorRT/OpenVINO/oneDNN/DirectML/CoreML/XNNPACK/ROCm/NNAPI/ACL | [读到] Metal/CUDA（可选 runtime） | [读到] CUDA（+cutile JIT） |
| 加载 ONNX | [读到] 核心能力，算子覆盖=ORT 本体（最全） | [读到] ONNX✓/NNEF✓/TFLite(legacy)✓/TF1 frozen(legacy)✓；TF2 需先转 ONNX | [读到] `candle-onnx` 子 crate（次要路径，构建需 protoc） |
| 算子覆盖度 | [读到] 几乎全部 ONNX 算子 | [读到/实证] 标准算子齐全；**basic-pitch nmp.onnx 全 248 节点（Conv/Reshape/Pad/Slice/Where/Equal/Cast/Reduce*/…）实测可跑且 parity** | [推测] 覆盖不如前两者全，适合 candle 原生实现的模型 |
| 性能量级 | [读到] basic-pitch 单 2s 窗 9.8 ms（M2） | [读到] 单核与 ORT 同速（31 ms/窗），多核并行 60s 音频 0.19s | [未量到] 无 basic-pitch 实测 |
| 部署体量 | [读到] 需 ORT 动态库（数十 MB 级，可 download） | [读到] 纯 Rust，可只 ship tract-core+nnef，runtime 极小 | [读到] 纯 Rust |
| 生产用户 | [读到] HF TEI、Google Magika、Ultralytics YOLO、FastEmbed-rs 等 | [读到] Sonos 生产 | [读到] HF 生态 |

- 来源：ort https://github.com/pykeio/ort （README + Cargo.toml：`license="MIT OR Apache-2.0"`, `version="2.0.0-rc.15"`, `rust-version="1.92"`, features 含 cuda/directml/coreml/xnnpack, `targets=[...,"wasm32-unknown-unknown"]`, `examples/wasm-emscripten`）；tract https://github.com/sonos/tract （README Runtimes/Formats/License 段）；candle https://github.com/huggingface/candle （README + candle-onnx/README.md）。
- **[推测] 选型建议**：本 Web 产品若要在浏览器内本地转录（隐私/离线）→ **tract + WASM**（basic-pitch-rs 已验证 2.3 MB gzip、22× 实时）；若在服务器/桌面原生跑 → tract 默认即可，追求吞吐再切 ort。candle 仅在打算用 Rust 重写模型时才考虑，不适合「加载别人 ONNX」的主诉求。

### 线索 3 — 其他可导出 ONNX 的开源复调转录模型 ⚠️ 多数只有 PyTorch/TF，无现成 ONNX

**结论：除 basic-pitch 外，主流复调转录模型几乎都是 PyTorch/TF/JAX，无官方现成 ONNX；进 Rust 需自行导出（含循环/注意力层，难度高）。许可证多 Apache/MIT，但 YourMT3 是 GPL-3.0（闭源商用不友好）。ByNet 查无此事。**

- **basic-pitch**：官方 ONNX ✅（线索 1，唯一开箱即用的）。
- **[读到] ByteDance piano_transcription**（`bytedance/piano_transcription` 2015★ + `qiuqiangkong/piano_transcription_inference` 503★）：**PyTorch**，模型 `Regress_onset_offset_frame_velocity_CRNN`（CRNN，含循环层），**Apache-2.0**。论文 arXiv:2010.01815（High-resolution Piano Transcription with Pedals，ISMIR 2021/TASLP）。MAESTRO V2 训练，**test frame_ap 0.9285**，回归 onset/offset 时间 + 力度 + 踏板。推理包 `device='cuda'|'cpu'`（**CPU 可跑**），权重 zenodo.org/record/4034264，**Windows 未测试**（Linux/Mac），mp3 需 ffmpeg。**无官方 ONNX**；自行导出需处理 CRNN 循环层。钢琴专用精度高于通用 basic-pitch。https://github.com/bytedance/piano_transcription ，https://github.com/qiuqiangkong/piano_transcription_inference
- **[读到] MT3**（`magenta/mt3`）：Google，**T5X 框架（JAX/TF）transformer（T5）**，多乐器；预训练 checkpoint = 钢琴（ISMIR 2021）+ 多乐器（ICLR 2022）；Colab 推理；"not an officially supported Google product"，训练不易。**无 ONNX**；T5 自回归 transformer 导出 ONNX 难。https://github.com/magenta/mt3
- **[读到] YourMT3**（`mimbres/YourMT3` 257★）：MT3 的 **PyTorch** 复现/扩展，YourMT3+（MLSP 2024，arXiv:2407.04822），HF Spaces demo（免费 GPU）。**许可证 GPL-3.0**（强 copyleft → 闭源商用不友好）。无 ONNX。https://github.com/mimbres/YourMT3
- **[二手/未确证] Balke & Widmer piano 系列**：关联 **CPJKU/madmom**（Widmer 组 Python 音频/音乐信号处理库，含 "Deep Polyphonic ADSR Piano Note Transcription" 等）。**无现成 ONNX**；本次未定位到 Balke 独立官方转录仓库（GitHub/Web 搜索未直接命中），标二手。https://github.com/CPJKU/madmom
- **ByNet（multi-pitch dominant harmonic salience）= 查无此事**：2× GitHub repo 搜索（"ByNet pitch"、"harmonic salience"）+ 2× WebSearch 均**未找到名为 ByNet 的复调多音高模型/仓库**。"dominant harmonic salience" 概念对应 **deep salience**（Bittner et al. ISMIR 2017）/ HCQT，疑似名称误记。→ 与预期不符，明写查无。
- **[读到] 其他钢琴备选（均 PyTorch，无现成 ONNX）**：`Yujia-Yan/Transkun`（MIT，529★，简单高效 audio-to-MIDI）、`EleutherAI/aria-amt`（Apache-2.0，seq2seq）、`jdasam/online_amt`（MIT，实时）、`wei-zeng98/piano-a2s`（Apache-2.0，audio-to-score）、`BreezeWhite/Music-Transcription-with-Semantic-Segmentation`（语义分割 NN，钢琴+多乐器）。
- **[推测] 若钢琴精度是硬指标**（basic-pitch MAESTRO Fno 70.9% 不够）：可自行把 **ByteDance CRNN 导出 ONNX**（Apache-2.0 友好）再用 ort/tract 跑，但需处理循环层算子 + 自写后处理，工作量/风险显著高于 basic-pitch；或接受 basic-pitch 钢琴精度 + 依赖产品的极简编辑器人工纠错。MT3/YourMT3 因 TF/JAX 或 GPL 不建议作商用 Rust 内核首选。

### 线索 4 — Rust 音频 DSP ✅ 证实（纯 Rust 栈成熟，且已被 basic-pitch-rs 实战验证）

**结论：解码/重采样/FFT/MIDI 都有成熟纯 Rust crate；STFT 自写现实，CQT 可自写但本路径无需（在 ONNX 图内）。basic-pitch-rs 已用 symphonia+rubato+midly+tract 跑通整条链。**

- **[读到] rustfft**（ejmahler/RustFFT，Cargo.toml）：v6.4.1，edition 2024，rust 1.88，**MIT OR Apache-2.0**，"High-performance FFT library written in pure Rust"。features 默认 `avx/sse/neon`，**有 `wasm_simd`（wasm32 SIMD）**；dev-dep `wasm-bindgen-test`（WASM 实测）。deps: num-complex/num-traits/strength_reduce/transpose/primal-check。→ STFT 的 FFT 底座，CPU+WASM 均可。https://github.com/ejmahler/RustFFT
- **[读到] realfft**：rustfft 的实数 FFT 封装（HEnquist），STFT 常用。[二手/常识，未本次逐行核实源码]
- **[读到] symphonia**（pdeljanov/Symphonia，README）：**纯 Rust、100% safe Rust** 解码+demux。**MPL-2.0** 许可。格式：WAV/FLAC/MP3/PCM/Vorbis=Excellent，AAC-LC/ALAC/MP1/MP2/AIFF/MP4=Great，OGG/MKV/WebM/CAF 支持；**Opus/WavPack/HE-AAC 未实现(-)**。gapless 支持（WAV/FLAC/MP3/OGG/ALAC/ADPCM）。性能 ±15% FFmpeg。SIMD 经 rustfft。**WASM API 仅"planned"（未官方提供）** → 浏览器内解码宜用 Web Audio `decodeAudioData`，symphonia 主要用于原生端。https://github.com/pdeljanov/Symphonia
- **[读到] rubato**（HEnquist/rubato，README）：纯 Rust 重采样，异步 sinc（带/不带抗混叠）+ 同步 FFT 重采样，任意重采样比。basic-pitch-rs 默认用它把任意采样率→22050。**许可证 Apache-2.0 OR MIT（README 确证）**。https://github.com/HEnquist/rubato
- **[读到] fundsp**（SamiPerttu/fundsp，README）：音频 DSP 图/合成库，**MIT/Apache-2.0** 双许可；`fft` feature 默认（FFT 卷积经 fft_convolver→rustfft）；支持 `no_std`（关默认 feature，但 no_std 下无文件 IO/卷积）。偏合成/滤波，非转录专用。https://github.com/SamiPerttu/fundsp
- **[读到] dasp**（RustAudio/dasp，README+Cargo.toml）：底层数字音频 DSP 原语（原 `sample` crate），workspace 含 dasp_sample（采样格式转换）/dasp_signal（帧迭代）/dasp_frame/dasp_window（窗函数）/dasp_rms/dasp_peak/dasp_interpolate/dasp_slice 等。[许可证 MIT/Apache，RustAudio 惯例，根 Cargo 仅 workspace 未列]。适合做格式转换/分帧/加窗。https://github.com/RustAudio/dasp
- **[读到] pitch-detection**（alesgenova/pitch-detection，README）：Rust crate，`McLeodDetector`（McLeod/NSDF 法），`get_pitch` 返回**单** frequency+clarity → **单音高（monophonic），非复调**。有 WASM demo app。适合单音旋律/调音，不适合钢琴双手/和弦。https://github.com/alesgenova/pitch-detection
- **[二手/未核实] aubio 绑定**：aubio 是 C 库（含 onset/pitch/notes），Rust 有 `aubio-rs`/`aubio` 绑定，但引入 C 依赖、复调能力有限；本次未逐一手核实，列为备选。
- **[推测] STFT/CQT/谐波分析自写现实性**：STFT = 分帧(dasp_window)+FFT(rustfft)，**完全现实**（数百行）。CQT 自写较繁（需按对数频率设计核矩阵），但**本路径不需要**——basic-pitch ONNX 图内已含 CQT（线索 1/5 双重证实）。若走纯 DSP 复调（线索 6），CQT+谐波显著性求和需自写，工作量中等。

### 线索 5 — 现成 Rust 音频转 MIDI/转录项目 ✅ 证实（核心发现：已有完整可站立的 Rust 移植）

**结论：`AThevon/basic-pitch-rs` 就是「Rust 内核 + 开源预训练 + CPU」的现成答案——Apache-2.0、parity 测试对齐 Python、默认纯 Rust（tract）、可选 ort、可 WASM。转录内核本身已被解决，不是瓶颈。**

- **[读到] 项目定位**：README 原文 "An unofficial, parity-tested port of Spotify's Basic Pitch: polyphonic note transcription for any instrument or voice, as a library, a command-line tool and a WebAssembly module." Apache-2.0，MSRV 1.91，crates.io 已发布（lib=`basic-pitch-rs`/import `basic_pitch`；cli=`basic-pitch-cli`）。https://github.com/AThevon/basic-pitch-rs
- **[读到] crates.io 已发布且活跃（API 实测，2026-11-18 查）**：`basic-pitch-rs` max_version **0.2.0**（发布 2026-11-16），累计下载 **2624**，repo=github.com/AThevon/basic-pitch-rs，未 yanked；历史版本 0.2.0(2026-11-16)/0.1.0(2026-10-17)。配套 `basic-pitch-cli` max_version 0.2.0（下载 39）。→ 非玩具/非空仓，是刚发布两天、有真实下载量的可用 crate。来源：https://crates.io/api/v1/crates/basic-pitch-rs （+ `/versions`）
- **[读到] 跑的是官方未修改模型**："runs the official, unmodified `nmp.onnx`"，`bundled-model` feature 内嵌 basic-pitch v0.4.0 的 `nmp.onnx`（230 kB，SHA-256 校验，byte-for-byte）。TF/CoreML/TFLite 导出不用。
- **[读到] 独立证实 CQT 在图内**（与线索 1 我的 protobuf 实测互证）："The constant-Q transform and the harmonic stacking are part of the ONNX graph, so the Rust side runs the official, unmodified nmp.onnx and ports the rest: the windowing, the stitching of the windows, the note decoding (onset peaks, melodia trick, pitch bends from the contour) and the MIDI writing of pretty_midi."
- **[读到] 推理后端 = tract（默认，纯 Rust）/ ort（可选）**：feature 表 `tract`=yes（"Pure Rust inference with tract; works on wasm32-unknown-unknown"）、`ort`=no（"ONNX Runtime backend, about 3 times faster per window. Links an ONNX Runtime 1.31 that you provide; requires Rust 1.92"）、`ort-download`=no（构建期下载预编译 ORT）。`Backend` trait 可插任意运行时；`BasicPitch` 是 `Send+Sync`，`with_threads` 多核并行且结果 bit-identical。
- **[读到] 性能（Apple M2 Pro，2026-10-17 实测，release，中位数）**：
  - 加载模型：tract 26 ms / ort 10 ms（Python 11 ms）
  - 单个 2 s 窗：tract 31 ms（单核）/ ort 9.8 ms；onnxruntime 9.3 ms（全核）、32 ms（单核）
  - **60 s 音频 samples→notes：tract 1.15 s（单核）、0.19 s（10 线程）；ort 0.37 s**；Python `predict()` 0.42 s（全核）、1.23 s（单核）
  - 60 s 整命令（解码 44.1 kHz 立体声+重采样+转录+写 MIDI）：0.31 s（tract 全核）
  - 20 分钟文件：5 s、0.9 GB 内存；release 二进制 19 MB stripped（7.3 MB gzip，含模型）
  - → **CPU 上远快于实时**（60 s 音频 0.19–0.37 s）。"On one core, tract runs the model as fast as onnxruntime."
- **[读到] WASM**：`cargo build --target wasm32-unknown-unknown --no-default-features --features tract,bundled-model`，无需额外 flag；模块 **2.3 MB gzip（含模型）**，Chromium 上 **约 22× 实时**；有 wasm-bindgen 绑定 + 浏览器 demo（拖文件→piano roll→下载 MIDI，音频不出页面）+ Node/浏览器 parity 检查。仅测过 Chromium/Node。WASM 核不用 FMA，输出与 Python 差 ≤5e-4，825 音中 824 完全一致。在线 demo：https://athevon.github.io/basic-pitch-rs/
- **[读到] Parity（对齐 Python basic-pitch 0.4.0 + onnxruntime CPU）**：L4 从 Python 模型输出解码 **1650/1650 音完全一致**（帧/音高/41959 个 pitch bend 值/幅度/时间，逐 bit）；L5 MIDI 96 文件 31544 事件全一致；L2 tract 输出与 onnxruntime 差 ≤1.3e-6（M2）/≤5.3e-4（CI x86）；ort 后端 29 窗 bit-identical。复现 numpy 语义（round-half-to-even、argrelmax、float64 中间量等）。
- **[读到] DSP 栈**：解码 **symphonia**（WAV/AIFF/CAF/FLAC/MP3/Ogg/M4A/MOV，gapless AAC 去编码器延迟）；重采样 **rubato**（纯 Rust，默认）或 libsoxr（`soxr` feature，LGPL-2.1，不进 release）；MIDI 写 **midly**。→ 与线索 4 互证：这套纯 Rust DSP 栈已实战可用。
- **[读到] 局限**：① 乐器无关但 "works best on one instrument at a time rather than on a full mix"（同 basic-pitch）；② **无流式 API**，模型读 2 s 窗 → 现场转录约 2 s 延迟（但 windowing/backend 已暴露，可自建）；③ **不用 GPU**，纯 CPU；④ 非官方、未获 Spotify 背书；⑤ 用 Claude Code 辅助编写，但每条行为有 CI parity 套件背书。
- **[读到] 其他可参考移植**（README "Credits" 列出）：
  - `w-ensink/basic_pitch`：**更早的 Rust crate**，包 NeuralNote 的 C++ core + ONNX Runtime，面向移动端。https://github.com/w-ensink/basic_pitch
  - `sevagh/basicpitch.cpp`：C++20 + ONNX Runtime（MIT，34★）。https://github.com/sevagh/basicpitch.cpp
  - `gudgud96/basic-pitch-torch`：basic-pitch 的 **PyTorch 版**（55★，见线索 3）。https://github.com/gudgud96/basic-pitch-torch
  - NeuralNote 1.x：RTNeural + ONNX Runtime（C++）；2.x 换 MuScriptor（非商用权重）。
- **[推测]** 对本产品：可直接 `basic-pitch-rs` 作为转录内核（lib 形式），省掉自写 CQT/窗/后处理/MIDI 的全部工作量；精力应投向**谱面渲染、编辑器、指法算法**与**复调精度调优**。需自行验证其在钢琴双手/吉他和弦真实录音上的精度（parity 只保证与 Python 一致，不保证转录准确率本身）。

### 线索 6 — 纯 DSP 复调多音高方法 ⚠️ 部分证实（方法存在，精度天花板低于 NN）

**结论：谐波显著性求和 / 迭代 F0+残差相减 / CQT+谱峰拾取都是经典 DSP 方法，Rust 自写技术上可行；但对密集复调（钢琴双手）精度显著低于神经网络，且无现成 Rust 实现给准确率数字。不建议作为主路径，可作降级/补充。**

- **[读到] 经典方法谱系**（basic-pitch 论文 §2 + 参考文献，一手）：
  - Klapuri & Davy, *Signal Processing Methods for Music Transcription*, Springer 2007（谐波求和/迭代估计的奠基文献）。
  - Duan, Pardo, Zhang, "Multiple fundamental frequency estimation by modeling spectral peaks and non-peak regions", IEEE TASLP 2010（谱峰+非峰区建模）。
  - Ryynänen & Klapuri, "Polyphonic music transcription using note event modeling", WASPAA 2005（迭代 F0 + 残差/音符事件建模）。
  - Benetos, "Polyphonic note and instrument tracking using linear dynamical systems", AES 2017。
  - 来源：https://ar5iv.labs.arxiv.org/html/2203.09893 （References [11][12][14][16]）
- **[读到] 论文对 DSP vs NN 的定性判断**：§2 原文 "traditional AMT methods based on signal-processing have been more generalizable to multiple instruments than more recent approaches, as well as being simpler and faster. However, the best performing systems often come at the expense of higher computational requirements and a focus on instrument-specific systems." → DSP 更通用/更快/更简单，但最佳精度来自（乐器专用）NN。
- **[读到] 精度参照（NN，非纯 DSP）**：NMP（16782 参数）MPE 帧准确率 Bach10 **72.5±3.8** vs deep salience（NN）**55.7±2.9**；Su 数据集 deep salience 43.6±7.9 vs NMP 37.7±15.4。钢琴 note Fno：NMP **70.9%** vs Onsets-and-Frames（钢琴专用 NN）**95.2%**。→ 即便轻量 NN 也远超传统 DSP 基线；钢琴专用 NN 又远超通用 NN。
- **[推测] 纯 DSP 精度天花板**：谐波显著性求和/迭代相减在**单乐器、稀疏复调、干净录音**下可用（MIREX 历史多音高任务传统方法约 60–70% 量级，密集钢琴/和弦重叠谐波时显著下降）；对钢琴双手密集织体、吉他和弦+泛音，纯 DSP 易产生八度错误/漏音/虚假谐波。**具体纯 DSP 准确率数字本次未从一手论文量到（标"未量到"），上述区间为推测。**
- **[推测] Rust 自写工作量**：CQT（对数频率核矩阵）+ 谐波显著性求和 + 迭代 F0 估计 + 残差相减 + 谱峰拾取 + 音符跟踪（HMM/阈值），约数周工程量；且需大量调参才能逼近 NN。**性价比远低于直接用 basic-pitch ONNX（线索 1/5）。**
- **[读到] 现成 DSP+ML 参考实现**：CPJKU/madmom（Widmer 组，Python 音频/音乐信号处理库，含 onset/beat/部分转录），非 Rust、非 ONNX。https://github.com/CPJKU/madmom
- **未解**：是否有给纯 DSP 复调准确率数字的一手论文（Klapuri 2006/2008、MIREX 历年结果）——本次未逐一取数，建议后续查 MIREX Multiple-F0 任务历史成绩。

---

## 3. 数据集可用性（MAESTRO / GuitarSet）= 线索 7 ✅ 证实

### MAESTRO（钢琴）— 存在、可下载、但非商用许可
- **[读到]** 官方页 https://magenta.tensorflow.org/datasets/maestro ：约 **200 小时** virtuoso 钢琴演奏，Yamaha Disklavier 采集，音频-MIDI **~3 ms 精细对齐**。MIDI 含击键力度 + sustain/sostenuto/una corda 踏板。音频 44.1–48 kHz 16-bit PCM 立体声。**纯钢琴**（V3 移除了 6 首带弦乐四重奏伴奏的录音）。
- **[读到] 规模**：V3.0.0 = 1276 演奏 / 198.7 h / 120.2 GB / 7.04M 音符（train 962/159.2h，val 137/19.4h，test 177/20.0h）；V2.0.0 = 1282 / 201.2 h / 121.8 GB。
- **[读到] 下载**：直接 zip（V3 全量 101 GB 压缩/120 GB 解压；**MIDI-only 仅 56 MB**）+ CSV/JSON 元数据。Google Storage 直链，如 https://storage.googleapis.com/magentadata/datasets/maestro/v3.0.0/maestro-v3.0.0.zip 。
- **[读到] 许可证 = CC BY-NC-SA 4.0（Google LLC，非商用-相同方式共享）**。→ **关键约束**：可用于内部评测/研究基准，但**不能用于训练商用模型或在商用产品中再分发**。本产品「不自训」，仅拿来做转录准确率基准是合规的；若要把音频/MIDI 打包进产品则不行。
- **[读到] 论文**：Hawthorne et al., "Enabling Factorized Piano Music Modeling and Generation with the MAESTRO Dataset", ICLR 2019。
- **[读到] 互证**：ByteDance piano_transcription README 用 MAESTRO V2 训练；basic-pitch 有 maestro.py 加载器。

### GuitarSet（吉他）— 存在、含指法真值（弦+品），对本产品指法验证极关键
- **[读到/多源互证] 内容**：360 段录音、6 位演奏者、原声吉他；**hexaphonic 六弦独立拾音**（每弦单独信号）+ 混合 mic 音频；JAMS 时间对齐标注含 **onset/offset/pitch、弦(string)与品(fret)位置、和弦、节拍/强拍、演奏风格、音高轮廓**。→ **指法真值（string+fret）确实存在**，可直接验证吉他指板算法。
  - 来源：trimplexx/music-transcription README（"360 recordings from 6 performers, Hexaphonic audio, Precise JAMS annotations with onset, offset, pitch, string..."）https://github.com/trimplexx/music-transcription/ ；MT3 论文附录 B.4 https://ar5iv.labs.arxiv.org/html/2111.03017 ；GuitarSet 摘要（selectdataset 转述："音高轮廓、弦和品格位置、和弦、节拍、强拍和演奏风格的时间对齐注释"）。
- **[读到] 规模 ~3 小时**：GAPS 论文称自身 14 h "several times larger than GuitarSet"，反推 GuitarSet ≈ 3 h。[二手推算]
- **[读到] 官方仓库/论文**：官方仓库 **github.com/marl/GuitarSet**（NYU MARL），README 一手确认下载入口 zenodo.org/record/3371780、官网 guitarset.weebly.com（本次 WebFetch 403，未取正文）；论文 Xi, Bittner, Pauwels, Ye, Bello, "GuitarSet: A Dataset for Guitar Transcription", ISMIR 2018, pp.453–460（basic-pitch 论文 ref[29] 一手引用）。https://github.com/marl/GuitarSet
- **[读到] ⚠️ 已知标注错误（README 明列 open issues）**：issue #5「两段标注时间不正确」、issue #4「一条 MIDI 标注有重复音」。→ 用 GuitarSet 验证指法/转录精度时须知真值本身有少量瑕疵，评测脚本要容错。https://github.com/marl/GuitarSet/issues/5 ，https://github.com/marl/GuitarSet/issues/4
- **[读到] 可下载/可编程访问**：basic-pitch `guitarset.py` 经 **mirdata** `initialize("guitarset").download()` 获取 `audio_mic_path`+`jams_path`，用 `notes_all`/`multif0`。→ 下载通道存在（mirdata/zenodo）。
- **⚠️ 许可证未一手确证（多路尝试均失败）**：官网 weebly 403、Zenodo 记录页 WebFetch 两次 fetch failed、Zenodo REST API（`/api/records/3371780`）curl 返回 000（本环境到 zenodo.org 连接被重置）、mirdata 加载器源码路径 404。**GuitarSet 精确许可证本次未取到一手原文**。[二手] 社区/HF 数据卡普遍记为 **CC BY-NC-SA 4.0（非商用）**，与同组 MAESTRO 一致，但**标为待核实**。商用前必须从 Zenodo 记录页或 mirdata 文档确认；按非商用预案最稳妥（仅内部评测、不再分发）。旁证：HuggingFace MIMuT_Data_v2 数据卡列 guitarset=Zenodo 3371780、JAMS/MIDI 标注。https://huggingface.co/datasets/J1mmymm/MIMuT_Data_v2
- **[读到] 指法准确率基准（旁证）**：TART（2026，audio-to-tablature）在 GuitarSet/EGDB 等报 **string-fret Tab F1 = 71.8%**、audio-to-MIDI F50 = 81.35%；trimplexx CRNN 报 GuitarSet **MPE F1 = 0.87**。→ 指法（弦品分配）本身是独立难题，当前 SOTA 约 70%+ F1，不是转录附带就能解决。来源：https://hub.baai.ac.cn/paper/ae1c80e8-97ef-44bf-a368-0fca10ffe126 ，https://github.com/trimplexx/music-transcription/

### 其他相关数据集（旁证，扩大评测面）
- **[读到] GAPS**（古典吉他，14 h，200+ 演奏者，音频+note-level MIDI+乐谱对齐，含 fret-string 分布/变调夹，Zenodo 14877413，ISMIR 2024，"freely available"）——比 GuitarSet 大数倍的吉他替代/补充。https://zenodo.org/records/14877413 ，https://arxiv.org/html/2408.08653v1
- **[读到] basic-pitch 训练/评测集**（论文 Table 1）：GuitarSet(648 train/72 test tracks, N+P)、MAESTRO(1154/128, N)、Slakh(合成器, 1590/120)、Phenicx(管弦乐 42)、iKala(人声)、MedleyDB-pitch、Molina(人声 38)；MPE 用 Bach10/Su（各 10 首室内乐）。
- **[读到] vocadito**（人声，CC BY 4.0）——basic-pitch-rs 测试夹具用其 2 段。

## 4. 风险与未解问题

| # | 风险/未解 | 严重度 | 说明与来源 |
|---|---|---|---|
| R1 | **钢琴复调精度天花板** | 高（最大产品风险） | basic-pitch 通用 MAESTRO Fno 70.9% vs 钢琴专用 95.2%；parity 只保证与 Python 一致，**不保证转录准确率**。必须在真实钢琴双手/吉他和弦录音上自测。[读到] |
| R2 | **吉他指法（弦品分配）是独立难题** | 高 | SOTA TART string-fret Tab F1 ~71.8%；无现成 Rust 指法 crate；钢琴键位简单（音高→键）。需自研算法 + GuitarSet 真值验证。[读到/推测] |
| R3 | **谱面渲染/简谱/编辑器无成熟 Rust 库** | 中 | 本次未调研到成熟 Rust 五线谱/简谱渲染 crate；likely 前端 JS 方案（VexFlow/OSMD 类，未深入核实）。是独立前端工作量。[推测/未解] |
| R4 | **许可证红线** | 高（商用） | MAESTRO/GuitarSet CC BY-NC-SA 非商用（仅内部评测合规，不可训练/再分发）；**GuitarSet 精确许可证待一手确证**；YourMT3 GPL-3.0；MuScriptor/NeuralNote v2 权重 CC BY-NC；symphonia MPL-2.0（文件级 copyleft）；soxr LGPL-2.1（basic-pitch-rs 不进 release）。basic-pitch 本体 Apache-2.0 商用 OK。[读到/二手] |
| R5 | **现场转录 ~2 s 延迟 + WASM 兼容面** | 中 | 无流式 API（2 s 窗）；WASM 仅测 Chromium/Node；symphonia WASM API 仅 "planned" → 浏览器用 Web Audio 解码。真流式需自建窗。[读到] |
| R6 | **basic-pitch-rs 依赖单一维护者/非官方** | 中 | 非 Spotify 背书、用 Claude Code 辅助编写（但有 CI parity 套件背书）；MSRV 1.91（ort 1.92）；crates.io 0.2.0 刚发布两天。需评估长期维护与自 fork 预案。[读到/推测] |
| R7 | **混乐器/多乐器同轨掉精度** | 中 | "works best on one instrument at a time"；产品需分轨或提示用户单乐器录制。[读到] |

**未解问题（建议后续查证）**：
- GuitarSet 精确许可证（Zenodo 3371780 记录页 / mirdata 文档；本环境到 zenodo.org 连接被重置，多路失败）。
- 纯 DSP 复调一手准确率数字（MIREX Multiple-F0 任务历年成绩；本次未取数）。
- Balke & Widmer 独立官方转录仓库（本次仅关联到 CPJKU/madmom，标二手）。
- 是否存在成熟 Rust 谱面渲染 / 吉他指法 crate（本次未深入，线索 5 搜索未直接命中）。
- ByteDance CRNN 导出 ONNX 的实际算子障碍与 CPU/Windows 可行性（未实操，仅读到「Windows 未测试」）。

## 5. 推测清单

> 以下为报告中所有 `[推测]`/`[二手推算]` 项的集中清单，便于区分「已证实」与「我的推断」。

1. **[推测] 后端选型建议**：浏览器 tract+WASM / 原生 tract 默认 / 追吞吐切 ort / candle 不适合「加载别人 ONNX」——基于读到的性能与依赖事实推断，非实测本产品。
2. **[推测] 纯 DSP 复调精度区间**（MIREX 传统多音高约 60–70% 量级，密集钢琴/和弦显著下降）——**未从一手论文量到**，区间为推断。
3. **[推测] 纯 DSP Rust 自写工作量「数周」**——经验推断，未实测。
4. **[推测] candle 算子覆盖不如 ort/tract**——未逐一核实 candle-onnx 算子表。
5. **[推测] 钢琴精度硬指标时自导出 ByteDance CRNN→ONNX 的可行性与工作量**——未实操导出，循环层算子障碍为推断。
6. **[推测] 精力应投向谱面渲染/编辑器/指法/精度调优**——基于「转录内核已解决」的推断。
7. **[推测] 谱面渲染 likely 走前端 JS（VexFlow/OSMD 类）**——未深入核实 Rust/JS 谱面库现状。
8. **[推测] 产品需分轨/提示单乐器**——基于 basic-pitch「one instrument at a time」原文推断。
9. **[二手推算] GuitarSet ≈ 3 小时**——由 GAPS 论文「14 h 数倍于 GuitarSet」反推，非 GuitarSet 一手数字。
10. **[二手/待核实] GuitarSet 许可证 CC BY-NC-SA 4.0**——社区/HF 数据卡转述，一手原文本次未取到。
11. **[二手/未核实] realfft 细节、aubio-rs 绑定、Balke 独立仓库**——本次未逐行核实源码/未定位。
12. **[推测] basic-pitch-rs 长期维护风险/自 fork 预案**——基于「非官方+单一维护者+刚发布」推断。

---

## 附录：调研方法与来源索引
- 工具：Bash + curl + WebFetch + WebSearch（禁用 GitHub MCP / git clone / code search API）。
- 一手来源优先：官方 README / 源码 / LICENSE / 论文。
- 调研时间：2026-11（会话内）。