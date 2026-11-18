# 06 · 节奏量化（Rhythm Quantization）与拍点/小节线检测（Beat / Downbeat Tracking）

> 调研目的：为「Web 录音 → 复调转录 → 五线谱/简谱」项目确定节奏量化这一环的技术路线。
> 调研日期：2026-11（本文所有数据均为调研当日在线核实结果）。
> 证据标注：`[读到]` = 读到一手原文/源码/许可证；`[二手]` = 他人转述；`[推测]` = 推断。
> 状态：调研完成。

---

## §0 核心结论（先行）

> 一句话：**这一环不需要 Python 侧车，也不需要自研移植。用 crates.io 上的 `beat-this` crate（MIT、纯 Rust `rten`、22k 下载）拿到 beat + downbeat，再用「连续拍格 + 逐拍细分选择」把音符落到拍/小节；「拍→小节」的落谱逻辑自己写 400–700 行 Rust，参考 MIT 的 `Clef` 与 Apache-2.0 的 `partitura`。**

1. **【拍点/小节线】选 `beat-this` crate（Rust）**。MIT、纯 Rust `rten` 推理（零系统依赖、零 Python、零 ONNX Runtime）、2026-10 发布、22 063 下载。**直接给 beats 和 downbeats**（downbeat = 小节首拍 = 小节线），不需要 DBN 后处理。内置 `tests/python_parity.rs` 验证与 Python 参考实现一致（标准模型 beats/downbeats 的 MIR F-measure = **1.0**）。来源：https://github.com/danigb/beat-this-rs 、https://docs.rs/beat-this/
2. **【不要 Python 侧车】**。转录内核用 tract、节拍分析用 rten，**同一个 Rust 二进制**即可跑完「音符 → 拍 → 小节」，与「内核用 Rust」的硬约束完全兼容。Python 侧唯一有价值的是 `partitura` 的落谱，但它耦合在 211 KB 的 `score.py` 里，**移植/重写比维护一个跨语言侧车更划算**。
3. **【许可证必须先筛】**。三个方案在许可证上直接出局：**madmom**（源码 BSD，但**模型/数据文件是 CC BY-NC-SA 4.0 禁商用**，DBN beat tracker 用不了，PyPI 停在 2018）、**aubio**（**GPL-3.0**，Rust 绑定 `aubio-sys` 35k 下载也没用，2019 停更）、**Essentia**（**AGPLv3**，`RhythmExtractor2013` 所在库，网络服务场景是雷区）。
4. **【精度预期要按乐器分层看】**。Beat This! 论文 Table 1：**GuitarSet（吉他）downbeat F1 = 88.1**，**ASAP（钢琴）downbeat F1 = 61.2**，GTZAN 总体 78.3。→ **吉他的小节线可以直接信；钢琴的必须给用户校对通道。** 这直接决定了产品形态（见第 8 条）。
5. **【量化算法用「连续拍格 + 逐拍细分」】**，不要用「全局 BPM 常数格」：秒 → 拍，在**检测到的拍点序列上做分段线性插值**（`np.interp` 等价）→ 天然支持速度变化/散板；拍内小数 → 细分，在 **7 个候选**（直八/直十六/直三十二 + 八分/十六分/三十二分三连音）里**逐拍**选代价最小者（代价 = 平方误差 + 复杂度惩罚）→ **三连音在这一层被正确处理**；时值 → 合法时值集合（1/12…16）∪ {k × 细分步长}，按相对误差取最近。参考实现：**MIT 的 `AyanBhardwaj1/Clef`**（`backend/app/pipeline/quantize.py` 217 行 + `rhythm.py` 249 行）——它就是 Basic Pitch/Transkun + Beat This! + 逐拍量化 → MusicXML 的完整参考实现，**我们的技术栈与它一致，只是换成 Rust**。
6. **【「拍 → 小节」自己写】**。`partitura`（Apache-2.0）有 `add_measures` / `find_tuplets` / `class Tuplet` / `_fill_rests_within_measure`，但**明确不支持拍号改变导致拍单位变化**（4/4 → 6/8），且逻辑耦合很深。我们的 Rust 侧用 `musicxml` crate（22k dl）+ `midly` crate（634k dl）自行落谱。
7. **【产品上必须给人纠错通道】**（因为钢琴 downbeat F1 只有 61.2）：**BPM / 拍号两个输入框**（Clef 已实现 `tempo_override`/`meter_override`，几行 Rust）；**click track**（`beat-this` 自带 click WAV 生成：downbeat 880 Hz / 其它拍 440 Hz）让用户听拍校验；**每个音符同时保存 `onset_sec`（原始演奏）与 `onset_beat`（谱面位置）**可来回切换/微调；**可拖动的小节线**。→ 量化不是「一次性自动决定」，而是「自动给初值 + 用户快速校对」。
8. **【推荐落地形态】**（与「Rust 内核 + axum 后端」的既定前提一致）：
   `Web 录音/上传 → Rust: basic-pitch-rs (tract, nmp.onnx) → NoteEvent{onset,offset,midi,velocity} → Rust: beat-this crate (rten, 2×ONNX) → beats[]+downbeats[] → Rust: 拍号推断 → onset 聚簇(50ms) → 秒→拍(分段线性插值) → 逐拍细分选择 → 时值吸附 → 清理 → Rust: 自研 measure/tuplet/rest 切分 → MusicXML (musicxml crate) → 五线谱 + 简谱渲染 → 编辑器（BPM/拍号可改、小节线可拖、音符可在原始/量化位置间切换、click track 可听）`。**无 Python、无 GPU、无外部 API。**
9. **【兜底要留】**。Beat This! 跑不了时，用 Clef 的纯信号处理兜底思路（STFT → onset 包络 → 自相关估 tempo → 相位打分 → 拍号打分），纯 Rust 可实现，约 200 行。这个兜底也让「用户指定 BPM + 拍号」路径天然成立（直接生成等间隔网格）。
10. **【最大未决风险】**：**(a)** 钢琴（ASAP）downbeat F1 只有 61.2，小节线错是常态 → 产品必须围绕「校对」设计而不是围绕「一键出谱」设计；**(b)** `beat-this` crate 是个人项目且性能数字只在 Apple M4 上测过，**必须在 x86_64 目标机实测**后才能定性能预算。

### 附：本报告未复核的外部前提
- Klangio 2026 基准的 raw note F1 0.72–0.82 与 bar F1 0.10–0.17（来自任务简述，**本轮未独立核实**）；本报告用 Beat This! 论文的一手数据（GuitarSet downbeat F1 88.1 / ASAP 61.2）替代作为判断依据。
- basic-pitch 论文的「钢琴 Fno 70.9% vs 95.2% 差距主要来自 onset」——本轮未复核，属于既有前提。

---

## §1 拍点 / 小节线跟踪方案逐条证据

> 说明：本轮调研命中一个**决定性方案**：Rust 原生的 `beat-this` crate（MIT，纯 Rust `rten` 推理，无需 Python、无需 ONNX Runtime），因此 §3 的「要不要 Python 侧车」基本可以被否决。以下仍逐条核实其它方案，以备降级/兜底/交叉验证。

### §1.1 Beat This!（CPJKU，ISMIR 2024）— **首选**

**原始实现（Python/PyTorch）** —— 项目 `CPJKU/beat_this`，论文《[Beat This! Accurate Beat Tracking Without DBN Postprocessing](https://arxiv.org/abs/2407.21658)》（ISMIR 2024，Foscarin / Schlüter / Widmer，JKU Linz）。来源：https://github.com/CPJKU/beat_this `[读到]`
- 许可证 **MIT License**，Copyright (c) 2024 Institute of Computational Perception, JKU Linz, Austria。来源：https://github.com/CPJKU/beat_this/blob/main/LICENSE `[读到]`
- **同时输出 beats 与 downbeats**（`File2Beats` 返回 `(beats, downbeats)`），downbeat = 小节首拍 = **我们缺的小节线信号**；参考实现默认 `dbn=False`，`--dbn` 才走 madmom DBN → **downbeat 是模型原生输出，不是 DBN 拼出来的**。来源：同上 README `[读到]`
- 官方 checkpoint（PyTorch Lightning）在官方云盘：`final0/1/2`（主模型 ~78 MB）、`small0..2`（~8.1 MB）、`fold0..7`、`single_final*`；README 提示 `final*`/`small*` 评估只对 GTZAN 公平。来源：README "Available models" `[读到]`

**Rust 移植（我方真正要用的东西）** —— crate **`beat-this`**（库名 `beat_this`），**v1.1.0，MIT，22 063 次下载**，2026-10-02 发布（首版 2026-03-03）；仓库 https://github.com/danigb/beat-this-rs （作者 danigb，README 标注 "Ported with Claude"）。来源：https://crates.io/api/v1/crates/beat-this + https://docs.rs/beat-this/1.1.0/beat_this/ `[读到]`
- **推理后端：默认 `rten`（纯 Rust ONNX 运行时），零系统依赖**；可选 `ort`（ONNX Runtime）feature 仅用于交叉验证/剖析。依赖：`rten ^0.24`、`rten-tensor ^0.24`、`ort =2.0.0-rc.12`（可选）、`rubato ^3.0`、`hound ^3.5`、`symphonia ^0.6`、`ndarray ^0.17`。来源：docs.rs + README `[读到]`
- **模型权重**：`models/mel_spectrogram.onnx`（~270 KB）与 `models/beat_this_small.onnx`（~10 MB）**已提交进仓库**；全精度 `beat_this.onnx`（~83 MB FP32）**不提交**，在 GitHub Releases，用 `scripts/download-models.sh` 拉取（带 checksum）。权重合法性：原始 checkpoint 属 MIT 项目的一部分，ONNX 转换脚本 `scripts/ckpt2onnx.py` 只做格式转换 `[推测]`（依据 MIT 文本 + README "LICENSE file retains both the original … and the port's copyright notices"）。
- **与 Python 参考实现的等价性已被测试验证**（关键可信度证据）：内置 `tests/python_parity.rs` 用 Python 生成的 golden 比对——**标准 FP32 模型：beats 与 downbeats 的 MIR ±70 ms F-measure 均为 1.0**；小模型 F ≥ 0.99（差异来自 `rten`(f32) 与 PyTorch 在判决阈值附近的极小数值差）。来源：README "Parity with the Python reference" `[读到]`
- **CPU 性能（Apple M4 MacBook Pro；Python = PyTorch CPU 参照）**：

  | 文件 | 时长 | Python 参考 | Rust (rten) | Rust (ort) |
  |---|---|---|---|---|
  | short.wav | 9 s | 1.8 s | **0.7 s** | 1.2 s |
  | test1.mp3 | 4:32 | 5.1 s | **4.6 s** | 4.6 s |
  | test2.mp3 | 13:48 | 11.9 s | **12.1 s** | 11.9 s |

  → 约 **1.1–1.2× 实时**，**不需 GPU**（未说明线程数，需在目标机复测）。来源：README "Performance" `[读到]`
- **流式接口**：`BeatThis::stream(rate)` 边解码边分析，峰值内存 ~3 MB 音频状态 + mel 频谱（**每 1 小时音频约 +92–94 MB**）；60 min / 48 kHz 峰值约 620 MiB。来源：docs.rs + README `[读到]`
- **明确不实现 DBN**（README：只实现默认的 "minimal" 后处理），理由是论文显示 DBN 引入 metric rigidity。来源：README `[读到]`
- **附带产物直接可用**：JSON（beats/downbeats/bpm）、`.beats` TSV（`1`=downbeat，`2`–`4`=其它拍）、**click-track WAV（downbeat 880 Hz / 其它拍 440 Hz）**、mixed audio、mel `.npy`。→ **click track 可直接做「极简编辑器」的对拍/校拍功能**。来源：README "Output formats" `[读到]`
- 另有 C++ 移植 `mosynthkey/beat_this_cpp`（同样省略 DBN）可作第三条对照实现。

**结论**：**拍点 + 小节线这一环用 `beat-this` crate（MIT + 纯 Rust rten）直接落地——不需要 Python 侧车、不需要 ONNX Runtime、不需要 GPU。这是本次调研最重要的结论。**

**待验证点**：① 性能数字只在 Apple M4 上测过，需在 x86_64 目标机实测；② 小模型「F ≥ 0.99」是与 Python 的一致度而非绝对分数（绝对分数见 §1.2）；③ `rten` 与 `ort` 在目标机上的相对性能未知。

### §1.2 Beat This! 的绝对精度（论文一手数据，决定我们能信多少）

来源：https://arxiv.org/html/2407.21658v1（ISMIR 2024 论文全文）`[读到]`

**Table 1（8 折交叉验证）** —— 与本产品直接相关的两个数据集：

| 数据集 | 性质 | Beat F1 | Downbeat F1 |
|---|---|---|---|
| **ASAP** | **钢琴演奏（对齐乐谱-音频）** | 76.3 | **61.2** |
| **GuitarSet** | **吉他（comping 伴奏轨）** | 92.0 | **88.1** |
| RWC Classical | 古典 | 77.1 | 66.3 |

→ **训练集里就含 ASAP（钢琴）与 GuitarSet（吉他）**，不是只在流行/摇滚上训过（选它的重要理由）。
→ 但 **ASAP（钢琴）downbeat F1 只有 61.2** —— 这与 Klangio 基准里 bar F1 低至 0.10–0.17 呼应：**小节线检测本身就是当前 SOTA 的短板，与音高无关**。

**Table 2（GTZAN 测试集，mir_eval 默认参数，±70 ms 容差）**：

| 系统 | Beat F1 | CMLt | AMLt | Downbeat F1 | CMLt | AMLt |
|---|---|---|---|---|---|---|
| Hung et al.（SpecTNT + DBN，非开源） | 88.7 | 81.2 | 92.0 | 75.6 | 71.5 | 88.1 |
| **Beat This! 我们的系统** | **89.1±0.3** | 79.8 | 89.8 | **78.3±0.4** | 67.3 | 79.1 |
| Beat This! 小模型（~2 M 参数） | 88.8±0.2 | 79.4 | 89.0 | **77.2±0.2** | 65.3 | 78.0 |
| Beat This! + DBN | 88.1 | 80.5 | 91.1 | 77.4 | **73.3** | 87.8 |

→ **小模型（10 MB ONNX）只掉 1.1 个点的 downbeat F1**，对小模型下放到 Web/边缘端非常友好。`[推测]`
→ **论文自陈的弱点**：CMLt / AMLt 连续性指标低于 DBN 方案；"it can still fail, especially for difficult and underrepresented genres"。DBN 能修连续性但会降低 F1。→ **对我们意味着：DBN 不是免费的加分项，而是有代价的假设。**

**论文的后处理算法（可直接照抄，极简单）** `[读到]`：30 s 片段 / 22.05 kHz 单声道 / 128 bin mel（窗 1024、hop 441 → **50 fps**）、幅度 `ln(1+1000x)` → 帧级 beat/downbeat 概率 → 在 ±3 帧（±70 ms）邻域取概率最高且 > 0.5 的帧（同值取中心）→ **把所有 downbeat 吸附到最近的 beat** → > 30 s 的音频按不重叠 30 s 片段拼接推理。**纯规则、无学习、无 DBN**；`beat-this` crate 已实现同样逻辑。

### §1.3 madmom（CPJKU）— **许可证否决，商业产品不可用**

- 项目：`CPJKU/madmom`，DBN（Dynamic Bayesian Network）beat tracker、RNN beat detector、downbeat tracker 的参考实现。
  来源：https://github.com/CPJKU/madmom `[读到]`
- **许可证是双轨制的（关键风险点）**：
  - 源码文件（.py/.pyx/.c 等）：**BSD 风格**（Copyright 2012-2014, Department of Computational Perception, JKU Linz + Austrian Research Institute for AI）。
  - **模型与数据文件（.npy/.npz/.h5/.pkl/.mat）以及 pickled Processor（即训练好的模型）：Creative Commons Attribution-NonCommercial-ShareAlike 4.0（CC BY-NC-SA 4.0）**。
  - LICENSE 原文明确写："If you want to include any of these files (or a variation or modification thereof) or technology which utilises them in a commercial product, please contact Gerhard Widmer at gerhard.widmer@jku.at. Please note that pickled Processors (i.e. saved models) fall into this category."
  来源：https://github.com/CPJKU/madmom/blob/master/LICENSE 与 README.rst "License" 段 `[读到]`
- **推论**：`DBNBeatTrackingProcessor` / `DBNDownBeatTrackingProcessor` / `RNNBeatProcessor` 都依赖 madmom 训练好的模型权重 → **这些权重是 NC 协议，不能放进商业产品**。
  `[推测]`（依据 LICENSE 明文）
- 活跃度：PyPI 最新版 **0.16.1，上传于 2018-11-14**（近 8 年未发新版本）。beat_this README 亦指出 PyPI 上的 madmom 只支持 Python<3.10 且 numpy<1.20，需从 GitHub 源码装。
  来源：https://pypi.org/pypi/madmom/json + beat_this README `[读到]`
- **结论：madmom 排除**。理由不是技术不行，而是**模型权重 NC 协议 + 事实停更**。纯算法（DBN 动态规划部分）可以自己写，但不值得。

### §1.4 librosa（BSIML）— 纯算法可移植，无模型权重问题

- 许可证 **ISC**；PyPI 最新 **1.0.1（2026-11-12）**，非常活跃。来源：https://pypi.org/pypi/librosa/json + https://github.com/librosa/librosa/blob/main/LICENSE `[读到]`
- `librosa.beat.beat_track` 走**动态规划（DP）**：`__normalize_onsets` → `__beat_local_score`（高斯窗加权「同模卷积」，支持时变速度）→ `__beat_track_dp`（带 tightness 正则的 DP）→ `__dp_backtrack` → `__trim_beats`；全部**纯 numpy**（`__beat_local_score` 用 numba `guvectorize` 加速，但逻辑本身纯 Python 可表达）。来源：https://github.com/librosa/librosa/blob/main/librosa/beat.py `[读到]`
- `librosa.beat.plp`（Predominant Local Pulse）：`onset_strength` → `fourier_tempogram`(FFT) → 频带通到 `[tempo_min, tempo_max]` → `log1p(1e6·|ftgram|)` + 对数先验 → 峰值下方置零 → 相位归一化 → `istft(hop=1)` → 取正半波 → 归一化。**唯一硬依赖 `prior: scipy.stats.rv_continuous` 是可选的**（默认均匀先验可跳过），核心是 FFT + 逆 FFT，**纯 numpy**。来源：同上 `[读到]`
- `librosa.feature.tempogram` / `fourier_tempogram` 是 tempo 估计（ACF / FFT），同样纯 numpy。来源：https://librosa.org/doc/latest/feature.html `[读到]`
- **移植难度**：`plp` **低–中**（约 300–500 行 Rust：mel/STFT + FFT（`rustfft`/`realfft` 已有）+ 自己写 log-normal 的 logpdf 以避开 scipy）；`beat_track` DP **中**（约 400–600 行，难点在 `numba guvectorize` 的边界语义）。`[推测]` **但没必要**：Beat This! 已在同一实验室（JKU）用神经网络把 beat+downbeat 做得比 DBN 更好且不用 DBN。
- **致命短板**：`beat_track` 返回 `(tempo, beats)`，**只给 beat，不给 downbeat/小节线**。`[读到]`

### §1.5 aubio — GPL-3.0 + 事实停更

- 许可证 **GPL-3.0**（COPYING 原文为 GNU GPL v3）。
  来源：https://github.com/aubio/aubio/blob/master/COPYING `[读到]`
- PyPI 最新 **0.4.9，2019-02-08**（约 7 年未更新）；功能有 onset / tempo / beat detection。来源：https://pypi.org/pypi/aubio/json `[读到]`
- Rust 绑定存在且下载量可观：`aubio-sys` 0.2.1（35 750 dl）、`aubio-rs`（23 462 dl）、`aubio`（17 437 dl）、`aubio-lib`（捆绑 C 库，3 588 dl）。来源：https://crates.io/api/v1/crates/aubio-sys `[读到]`
- **结论：排除**。GPL-3.0 静态/动态链接进闭源商业 Rust 二进制会传染 GPL 义务；且库已停更多年、只给 beat 不给 downbeat。（若作为**独立进程**调用则不传染，但那还不如直接用 MIT 的 beat-this。）

### §1.6 Essentia — AGPLv3，网络传染，直接排除

- 许可证 **AGPL v3**（README 徽章与正文："released under the Affero GPLv3 license"）。
  来源：https://github.com/MTG/essentia/blob/master/README.md `[读到]`
- `RhythmExtractor2013`（West & Sturm 的 tempo/beat/tactus 估计）是其标志性节奏算法。来源：https://essentia.upf.edu/reference/std_RhythmExtractor2013.html `[二手]`
- Rust 绑定 `essentia`/`essentia-sys`/`essentia-core`（0.1.5，各 1.6k–3.1k dl）只是 AGPL C++ 库的 FFI 壳。来源：https://crates.io/api/v1/crates/essentia `[读到]`
- **结论：排除**。AGPLv3 的网络分发条款对「Web 服务」场景是直接雷区。

### §1.7 BeatNet（ISMIR 2021）— 在线流式备选

- 上游 `https://github.com/mjhydri/BeatNet`，论文《BeatNet: CRNN and Particle Filtering for Online Joint Beat Downbeat and Meter Tracking》(ISMIR 2021, arXiv 2108.03576)。**上游许可证 CC BY 4.0**（允许商用，只需署名）。来源：https://raw.githubusercontent.com/mjhydri/BeatNet/master/LICENSE `[读到]`
- Rust 移植 crate **`beatnet-rs` 0.1.0**，2026-09-30 发布，仅 49 次下载（极新、几乎无人用）。来源：https://crates.io/api/v1/crates/beatnet-rs + https://github.com/coral/beatnet-rs `[读到]`
- 其 LICENSE 是「上游归属声明」：含 CC BY 4.0 全文（权重）+ madmom **BSD-2-Clause** 源码声明，并明确写 "**no madmom pretrained models or bundled recordings are included**"——**规避了 madmom 的 NC 权重问题**。来源：https://github.com/coral/beatnet-rs/blob/master/LICENSE `[读到]`
- 能力：beat + downbeat + **tempo + meter（2–4 拍/小节）** + phase；**流式**（20 ms 状态更新，272 维特征，粒子滤波 1500 beat + 250 downbeat 粒子）。推理后端默认 `ort`（ONNX Runtime **原生 CPU 运行时**，构建时下载）→ **不像 beat-this 那样纯 Rust**，部署需 `libonnxruntime`。性能（作者自测 AMD Ryzen AI MAX+ 395）：每 20 ms hop **43–47 µs**（p99 54–57 µs）。限制：BPM 55–215、meter 2–4（**带 DBN 式硬约束**），存在半速/倍速歧义。来源：README `[读到]`

**结论**：`beatnet-rs` 作为**在线/实时场景的第二方案**保留（我们产品有「Web 录音」实时场景），但：① 生态成熟度远不如 beat-this（49 dl、端口自身许可证未在 crates.io 元数据中声明，`[推测]` 需看 Cargo.toml / 联系作者）；② 默认依赖 ONNX Runtime 原生库，部署摩擦大于纯 `rten`；③ 带 meter/BPM 硬约束，风格更接近 DBN。→ **离线转谱主链路仍选 beat-this**。

### §1.8 其余 Rust 候选（纯算法类）

- **`librosa-rs` 0.1.0**（MIT OR Apache-2.0 双许可，仓库含 `LICENSE-APACHE` + `LICENSE-MIT` + `LICENSE-THIRD-PARTY`），**2026-11-10 首发**（仅 23 dl，极新）。
  - 覆盖 STFT/mel/MFCC/chroma/CQT/onset/tempo/**beat tracking**/YIN/HPSS；`symphonia` 解码、`realfft`/`rustfft` FFT、`ndarray` 数组，全程 `f64`；用 librosa 1.0.0 生成的 fixture 逐项比对。来源：https://github.com/DaniilPak/librosa-rs/blob/main/README.md `[读到]`
  - 其 `src/beat.rs` **只有 225 行**，实现 Ellis (2007) 动态规划 beat tracker，**不含 downbeat**。来源：https://github.com/DaniilPak/librosa-rs/blob/main/src/beat.rs `[读到]`
  - **价值**：它是「librosa 算法移植到 Rust 可行性」的现成证据——把 librosa 的 beat DP 搬进 Rust 只用一个 225 行文件，是自研/改造拍量化的最好模板。`[推测]`
- **`taktus` 0.1.0**（154 dl，2026-10-09）：单文件、零依赖、无 `unsafe` 的 Rust tempo + beat 引擎，另有 70 KB WASM 版本可在浏览器跑。README 自称「在非神经网络的引擎中 tempo 与 beats 平均领先，速度是最快的 1/3」——**无置信区间、无标准基准对比细节**。**只给 tempo + beats，不给 downbeat**。
  来源：https://github.com/shakibbinkabir/taktus/blob/main/README.md `[读到]`
- **`resonant-analysis` 0.4.0**（1732 dl，2026-03）：「onset detection, beat tracking, pitch estimation, MFCCs」。下载量不低，但同样无 downbeat、成熟度未知。
  来源：https://crates.io/api/v1/crates/resonant-analysis `[读到]`
- **`kithara-beat` 0.0.1-alpha5**（260 dl，2026-09）：「pure-Rust NN inference (beat_this port on rten)」——**又一个 beat_this 移植**，alpha 阶段。
  来源：https://crates.io/api/v1/crates/kithara-beat `[读到]`

### §1.0 许可证总表

| 方案 | 许可证 | 模型权重可得性 / 权重许可 | 需 GPU | CPU 实时性 | ONNX | 活跃度 | 给 downbeat？ | 结论 |
|---|---|---|---|---|---|---|---|---|
| **beat-this (Rust crate)** | **MIT** | mel(270KB)+small(10MB) 在仓库；full(83MB) 在 Releases；权重源自 MIT 的 Beat This! checkpoint | 否 | 4:32 音频 4.6 s（M4，实测需复现） | 是（ONNX，`rten` 纯 Rust 跑） | 2026-10-02 发布 | **是（原生输出）** | **首选** |
| Beat This! (Python 原版) | MIT | 官方云盘下载 PyTorch ckpt | 可选（默认 GPU，无 CUDA 回退 CPU） | PyTorch CPU 5.1 s / 4:32 | 需自行转换 | 活跃 | 是 | 对照基线 / 训练数据管线 |
| BeatNet / beatnet-rs | **CC BY 4.0**（权重）+ attribution 声明 | 三个预训练模型内置于仓库 | 否 | 43–47 µs / 20 ms hop | 是（默认用 `ort`） | 2026-09，49 dl | 是（+meter+tempo） | **在线场景备选** |
| madmom DBN | BSD(源码) / **CC BY-NC-SA(权重)** | 权重需自备，**禁商用** | 否 | 中 | 否 | **2018 停更** | 是 | **排除** |
| librosa | ISC | 无权重 | 否 | 快（numpy） | N/A | 活跃 (1.0.1, 2026-11) | **否** | 算法参考 / 移植素材 |
| librosa-rs | MIT OR Apache-2.0 | 无权重 | 否 | 未实测 | N/A | 2026-11 首发 | 否 | **移植可行性证据** |
| aubio | **GPL-3.0** | 无权重 | 否 | 快 | N/A | **2019 停更** | 否 | 排除 |
| Essentia | **AGPLv3** | 无权重 | 否 | 快 | N/A | 活跃 | 否 | 排除 |

---

## §2 Rust 生态现状与移植可行性

### §2.1 结论：Rust 生态**已经有**可直接用的方案，不需要移植

**结论一句话**：拍点/小节线这一环**不需要 Python 侧车，也不需要自研移植**——`beat-this` crate（MIT、纯 Rust `rten`、22k 下载、2026-10 发布）已经把 Beat This! 完整搬到 Rust，且有 Python 参考实现的 parity 测试背书。

crates.io 检索结果（`https://crates.io/api/v1/crates?q=beat&per_page=30` 等）`[读到]`：

| crate | 版本 | 下载 | 首次发布 | 定位 |
|---|---|---|---|---|
| **`beat-this`** | 1.1.0 | **22 063** | 2026-03-03（2026-10-02 更新） | **Beat This! 完整移植，beat + downbeat，MIT** |
| `kithara-beat` | 0.0.1-alpha5 | 260 | 2026-06-21 | 又一个 beat_this 移植（rten） |
| `beatnet-rs` | 0.1.0 | 49 | 2026-09-30 | BeatNet 移植，流式 beat+downbeat+meter |
| `librosa-rs` | 0.1.0 | 23 | 2026-11-10 | 纯 Rust librosa 移植（含 beat DP，225 行） |
| `taktus` | 0.1.0 | 154 | 2026-10-09 | 单文件零依赖 tempo+beat（另有 WASM） |
| `resonant-analysis` | 0.4.0 | 1 732 | 2026-03-19 | onset + beat + pitch + MFCC |
| `aubio` / `aubio-sys` / `aubio-lib` | 0.2.x / 0.1.3 | 17k–35k | — | **GPL-3.0，不可用** |
| `essentia` / `essentia-sys` | 0.1.5 | 1.6k–3.1k | — | **AGPLv3，不可用** |

**没有**任何 crates.io crate 提供「madmom DBN 的 Rust 移植」或「librosa plp 的官方移植」——但也**不需要**。

### §2.2 移植可行性评估（如果将来要自研/改造，值多少人力）

| 方案 | 移植难度 | 理由 | 结论 |
|---|---|---|---|
| **librosa `beat.plp`** | **低–中**（约 300–500 行 Rust） | 核心是 `onset_strength` → `fourier_tempogram`(FFT) → 频带通 → `log1p(1e6·abs(ftgram))`+先验 → 峰值置零 → 相位归一 → `istft(hop=1)` → 取正半波。唯一硬依赖 `scipy.stats.rv_continuous` 是**可选的**（默认均匀先验可跳过；自己写 log-normal 的 logpdf 即可）。`[推测]` | 不需要做（Beat This! 更准且给 downbeat）；但若要「速度可变的连续拍格」自研，这是最好的模板 |
| **madmom DBN** | **中–高**（DBN 本身是 numpy 向量化 + 大量超参） | DBN 要维护 tempo 分布/transition matrix/观测模型；**更致命的是权重是 CC BY-NC-SA，不能商用** | **双重否决**：既不能商用，算法也已被 Beat This! 证明「去掉 DBN 更好」 |
| **librosa `beat_track`（DP）** | **中**（约 400–600 行 Rust） | `__normalize_onsets` → `__beat_local_score`（高斯窗卷积，支持时变速度）→ `__beat_track_dp` → `__dp_backtrack` → `__trim_beats`。纯 numpy 逻辑，只是 `numba guvectorize` 加速 | **已有现成 Rust 实现可抄**：`librosa-rs` 的 `src/beat.rs` 只有 225 行就实现了同一算法 |
| **纯 Rust DSP 自研拍点** | 中 | `rustfft`/`realfft`（FFT）、`rubato`（重采样）、`symphonia`（解码）、`ndarray`（数组）都是成熟 crate | 可行，但精度打不过神经网络；**只适合做兜底**（见 §3.2(e) Clef 的 `_fallback_beats` 思路） |

**关键先例**：`librosa-rs` 用 225 行 Rust 复刻了 librosa 的 beat DP，并用 librosa 1.0 生成的 fixture 逐项比对。→ **「把 librosa 移植到 Rust」不是幻想，这已经被证明过一次。** `[推测]`

### §2.3 Rust 侧输出/编辑所需的其它 crate（供 §3 落谱用）

| crate | 版本 | 下载 | 用途 |
|---|---|---|---|
| `midly` | 0.5.3 | **634 306** | MIDI 编解码（Rust 事实标准，最后更新 2023-01） |
| `musicxml` | 1.1.2 | 22 403 | MusicXML 解析/操作/导出 |
| `muxml` | 0.1.3 | 5 261 | MusicXML 序列化到中间表示 |
| `music21-rs` / `music21` | 0.16.0 / 0.20.1 | 2 867 / 99 | music21 的**分析侧** Rust 移植（pitches/chords/keys/scales/durations/meters/clefs/tempo marks）——**不含 stream 量化**（见下） |
| `muzic` | 1.0.0 | 2 292 | 生成和弦进行 MIDI |

**注意**：`music21-rs` 自述是「a rust port of the **analysis half** of music21」，其 722 个文件中**没有 quantize / swing 模块**。→ **Rust 侧没有现成的 music21 量化移植。** `[读到]`（仓库文件树检索）

### §2.4 Rust 侧的 ONNX 推理栈已经齐了

- `rten`（纯 Rust ONNX 运行时）——`beat-this` 用它跑 Beat This! 的两个 ONNX 模型；
- `ort`（ONNX Runtime FFI）——`beatnet-rs` 用它跑 BeatNet；
- `tract`——前一轮调研已定的转录内核用它跑 `nmp.onnx`。
→ **同一个二进制里可以同时跑 basic-pitch（tract）+ beat-this（rten），不需要任何 Python。** `[推测]`

---

## §3 量化算法与库

### §3.1 问题的精确定义

我们要做的量化分三层，**必须分开评估**：

1. **拍格层（beat grid）**：把「秒」变成「拍号数」。→ Beat This! 给的 `beats[]` 已经是拍点；用**相邻拍点之间线性插值**即可把任意 onset 映射到连续的拍位置（支持速度变化）。
2. **细分层（subdivision）**：把「拍内小数」变成「几分音符 / 三连音」。→ 需要在候选格点集合里做选择。
3. **小节层（measure）**：把「拍」变成「第几小节第几拍」。→ 需要 downbeat + 拍号（3/4、4/4、6/8…）。

### §3.2 现成可用的量化实现（逐个核实）

#### (a) `partitura`（Python，**Apache-2.0**，CPJKU）—— 最接近「产品级」的乐谱构建库

- 许可证 **Apache 2.0**（LICENSE 原文核对）；PyPI `partitura` **1.9.0，2026-05-25**。来源：https://github.com/CPJKU/partitura/blob/main/LICENSE + https://pypi.org/pypi/partitura/json `[读到]`
- **`partitura.musicanalysis.note_array_to_score(note_array, ...)`** 正是「音符数组 → 乐谱」这一步：输入字段 `onset_beat`/`duration_beat`/`pitch`（**已经是拍单位**）或 `onset_div`/`duration_div`；`divs`（每四分音符 tick 数）可由 `create_divs_from_beats` 自动推算（用 `Fraction(...).limit_denominator(256)`）；`estimate_time=True` 加默认 4/4、`estimate_key=True` 自动估调号；**`sanitize=True` → "sanitize the part by adding measures, tying notes, and finding tuplets"**（补小节、连音线、找三连音）。来源：https://github.com/CPJKU/partitura/blob/main/partitura/musicanalysis/note_array_to_score.py `[读到]`
- 配套原语（`partitura/score.py`）：`class Measure`、`def add_measures`、`def find_tuplets`、`class Tuplet`、`def _fill_rests_within_measure`、`def sanitize_part`；`Part` 上还有 `beat_map`/`measure_map`/`metrical_position_map`/`notes_tied`/`rests`。来源：同上 `[读到]`
- **已知限制**（docstring 明说）：`create_divs_from_beats` "**Assumes beats are in uniform units across the whole array (no time signature change that modifies beat unit, e.g., 4/4 to 6/8)**" → **不支持拍号改变导致拍单位变化的场景**；且 `partitura.musicanalysis.meter` 里只有 `estimate_time(note_info)`（估**总时长**），**不是拍号推断器**。`[读到]`
- **落地建议**：partitura 是「拍号已知/简单」的理想后端（Apache-2.0 可商用），但「拍单位均匀」假设对吉他/钢琴演奏（速度起伏、散板）是硬伤。

#### (b) `music21`（Python，BSD）—— 最成熟的「格点量化」实现

- 许可证 BSD；PyPI `music21` **10.5.2，2026-10-28**（活跃）。来源：https://pypi.org/pypi/music21/json `[读到]`
- **v10 里 `stream/quantize.py` 已被移除**（10.5.2 sdist 的 `music21/stream/` 只有 `base/core/enums/filters/iterator/makeNotation/streamStatus/tests/tools.py`），量化收进 `music21/stream/base.py:9300` 的 `Stream.quantize()`。来源：sdist 文件树 + 源码 `[读到]`
- `Stream.quantize(quarterLengthDivisors=(), processOffsets=True, processDurations=True, inPlace=False, recurse=False)`：**`quarterLengthDivisors` 是「1/4 拍的除数」元组**——`(2,)`→八分格，**`(4, 3)`→十六分 + 八分三连音取更近者**，`(4, 6)`→十六分 + 十六分三连音；**默认 `defaults.quantizationQuarterLengthDivisors = (4, 3)`**；同时量化 offset 与 duration，**v7 起向前看下一个量化后的 offset，避免相邻音符因量化单位不同产生空洞**；**量化误差被保留**在 `editorial.offsetQuantizationError` / `editorial.quarterLengthQuantizationError`。来源：`Stream.quantize` docstring + 代码 `[读到]`
- 小节构建：`music21/stream/makeNotation.py` 提供模块级 `makeMeasures`（:232）、`makeTies`（:987）；`Stream.makeNotation`（base.py:6959）、`Stream.splitAtDurations`（base.py:3072，三连音拆分）。来源：同 sdist `[读到]`
- **限制**：music21 是**离线条级编辑框架**而非转录流水线的一环；Rust 侧 **`music21-rs` 没有移植 quantize/stream 量化**（§2.3）→ 想在 Rust 里用只能自己重写（不复杂：`round(offset / step) * step` + 向前看修正）。

#### (c) `miditoolkit`（Python，MIT）—— **不含量化**

- 许可证 **MIT**（Copyright 2014 Colin Raffel / 2020 Yating Music）；PyPI `miditoolkit` 1.0.1（2023-11-23）。
  来源：sdist 内 `LICENSE` 原文 + https://pypi.org/pypi/miditoolkit/json `[读到]`
- 完整 sdist 只有 22 KB，文件清单：`midi/{__init__,constants,containers,parser,utils}.py` + `pianoroll/{__init__,parser,utils,vis}.py`；**全文检索无 "quant"**。
  来源：sdist 文件树 + grep `[读到]`
- **结论：miditoolkit 只是 MIDI I/O + piano roll，没有量化。** 不要指望它。

#### (d) `pretty_midi`（Python，MIT）—— **不含量化**

- 许可证 **MIT**；PyPI `pretty_midi` 0.2.11.post0（2026-07-28，活跃）。
  来源：https://pypi.org/pypi/pretty_midi/json `[读到]`
- 它提供 `PrettyMIDI`（读 MIDI / 转 piano roll / `instruments` / `chord_events`），**没有任何 note→beat 网格的量化函数**。`[推测]`（依据其公开 API 结构；本轮未逐文件通读）

#### (e) **`Clef`（Python，MIT）—— 全流程参考实现，含「逐拍细分选择」完整算法** ⭐

- 仓库 `AyanBhardwaj1/Clef`，**MIT License**（Copyright (c) 2026 Clef contributors），2026-08-02 更新，Python。来源：https://github.com/AyanBhardwaj1/Clef/blob/main/LICENSE `[读到]`
- README 自述：「Transkun/Basic Pitch transcription, **Beat This! rhythm tracking, and per-beat quantization** produce validated MusicXML you can correct in-browser and export as MXL, MIDI, or PDF. No API key or GPU.」并坦承定位：「**Automatic transcription has an honest ceiling.** Clef produces a **first draft, not finished engraving**.」——与我们要做的「转录 + 极简校对」完全吻合。来源：https://github.com/AyanBhardwaj1/Clef/blob/main/README.md `[读到]`

**`backend/app/pipeline/quantize.py`（217 行）＝我们要的算法原型** `[读到]`（源码）：

1. **秒 → 拍（连续拍格）**：`_seconds_to_beat(value, beats)` 用 `np.interp` 在**检测到的拍点序列**上做分段线性插值（首拍前/末拍后按首末拍间隔外推）→ 天然支持速度变化；`_beat_to_seconds` 是逆映射。
2. **和弦 onset 聚簇**：`_cluster_onsets(notes, tolerance=0.05)`——把 50 ms 内的 onset 取**中位数**合并（解决 Basic Pitch 对同一和弦各音给出略不同 onset 的问题）。
3. **逐拍细分选择（★ 三连音在这里被处理）**：`_choose_subdivision(fractions)` 在 7 个候选中挑——`quarter(1.0, 惩罚0) / eighths(0.5, .0008) / sixteenths(0.25, .0025) / thirty-seconds(0.125, .009) / eighth-triplets(1/3, .002) / sixteenth-triplets(1/6, .006) / thirty-second-triplets(1/12, .015)`；代价 `cost = mean((frac − snapped)²) + complexity`，**逐拍独立决策** → 同一首曲子里第 1 拍用八分、第 2 拍用八分三连音是允许的；复杂度惩罚防止碎拍被误判成三连音。
4. **时值吸附**：`_duration_candidate(value, scheme_step)`——合法时值集合 `{1/12,1/8,1/6,1/4,1/3,1/2,2/3,3/4,1,4/3,3/2,2,3,4,6,8,12,16}` ∪ `{k × scheme_step}`，按**相对误差**取最近。
5. **清理**：局部速度中位数比较（低于 `local_median × (0.24 − 0.18·sensitivity)` 丢弃）、最短时值过滤、重叠修复（同 track 同 pitch 重叠则截断，间隙 < 0.08 拍则桥接）。
6. **最后映射回秒**：`note.onset = _beat_to_seconds(onset_beat, beats)` → **对外输出仍是原始秒**，只有内部用拍。

**`backend/app/pipeline/rhythm.py`（249 行）** `[读到]`（源码）：
- 主路径：`beat_this.inference.File2Beats(checkpoint_path="final0", device="cpu", dbn=False)` → `(beats, downbeats)`；
- **兜底 `_fallback_beats`**（纯 scipy，可移植 Rust）：STFT(2048/512) → `log1p(20·|Z|)` → 半波整流差分求和得 onset 包络 → **自相关估 tempo**（45–200 BPM 的 lag 区间取 argmax，再八度折叠到 0.34–1.05 s）→ `find_peaks` → **相位打分选最佳相位**（高斯加权 ±12% beat period）→ 等间隔拍点；
- **兜底里的拍号推断**：meter ∈ {3,4,2,6} × 相位打分（`mean(选中拍强度) − 0.25·mean(其余)` 再减先验 {4:0, 3:.015, 2:.035, 6:.04}）→ 拍号 + downbeat 相位；
- `_infer_meter(beats, downbeats, audio, sr)`：从 downbeat 的**拍间距中位数**推拍号（限 2/3/4/6，6 → 6/8），再检测**复合拍**（若 1/3、2/3 处 onset 能量 > 1/2 处 1.35 倍 → 3 拍给 9/8、4 拍给 12/8）；
- `tempo_map`：逐拍算 BPM，变化 > 8% 才记一条 → **变速 tempo map**；`_audio_key`：STFT→chroma→Krumhansl-Schmuckler 调性相关。

**生态旁证**：已有多个开源 AMT 项目自发采用同一技术栈 —— `AyanBhardwaj1/Clef`（MIT，Basic Pitch/Transkun + Beat This! + 逐拍量化 → MusicXML）、`thanhpt1110/piano-2-sheet`（Transkun + music21 + MuseScore 出 PDF）、`joaquinjacu/transcribe-midi`（分离 + Transkun + 速度校正）。另有 `muscriptor`（PyPI 0.4.0，2026-10）用 transformer LM 做转录（GPU 路线，违反我们的 CPU 约束）。→ **「Basic Pitch + Beat This! + 量化」已是开源事实标准路线**，我们只需在 Rust 侧重做一遍。

### §3.3 弱起、散板、切分的处理（逐项对照）

| 音乐现象 | music21 | partitura | Clef 逐拍细分 | 结论 |
|---|---|---|---|---|
| **弱起（anacrusis / pickup）** | 无原生支持，需手工加不完整小节 | `add_measures` 可造不完整首小节 | 拍号 + downbeat 相位来自 Beat This!，**弱起自然表现为「第一个 downbeat 不在拍 0」** | **靠 downbeat 相位解决**：`downbeat[0]` 之前的那几拍属于上一小节 → 首小节不完整。需要在拍号确定后据此切小节 |
| **散板 / rubato / 速度大幅起伏** | 量化到固定格点会丢信息 | **不支持**（假设拍单位均匀） | **秒→拍用 `np.interp` 分段线性插值 → 支持变速**，量化到「拍内细分」仍会牺牲散板 | **必须用连续拍格（分段线性），不能用全局 BPM 常数格**——这是 Beat This! 相对 librosa DP 的结构性优势 |
| **三连音（tuplet）** | `(4,3)` / `(4,6)` 等 divisor 组合（**全局固定**，不是逐拍） | `find_tuplets` 在乐谱层事后识别三连音 | **逐拍独立选择** 7 候选（含 3 种三连音），代价 = 平方误差 + 复杂度惩罚 | **逐拍细分（Clef 式）> 全局 divisor（music21 式）**；music21 的 divisor 更适合「已知风格」的情况 |
| **切分（syncopation）** | 会被吸到最近格点 | 同 | 吸到最近格点，**量化误差写入 `editorial.*QuantizationError`**（music21）或保留原始秒（Clef） | **保留原始 onset 作为「演奏位置」，另存量化位置作为「谱面位置」**，编辑器里可切换/微调 |
| **附点 / 复合时值** | duration 也量化 | `_duration_candidate` 覆盖 3/4、2/3、4/3 等 | 同 | 两套都覆盖 |
| **拍号变化（4/4 → 6/8）** | 可（多个 TimeSignature 对象） | **明确不支持**（docstring 明说） | **不支持**（单一 `time_signature`） | **这是真缺口**，需要自研或接受限制 |

### §3.4 建议的量化流水线（我们的落地版）

```
audio.wav
 ├─ beat-this crate (MIT, rten) ──► beats[] + downbeats[]                [拍格层]
 ├─ 拍号推断：downbeat 拍间距中位数 → {2,3,4,6}；复合拍检测 → 9/8, 12/8 [Clef `_infer_meter`，MIT]
 ├─ onset 聚簇：50 ms 窗口取中位数                                      [和弦 onset 归一]
 ├─ 秒 → 拍：np.interp 等价的分段线性插值（beats 数组）                  [连续拍格，支持变速]
 ├─ 逐拍细分选择：7 候选 {直八/直十六/直三十二 + 三种三连音}，
 │   代价 = mean((frac−snap)²) + complexity                            [三连音/切分]
 ├─ 时值吸附：合法时值集合 ∪ {k × step}，按相对误差取最近
 ├─ 清理：局部速度中位数阈值、最短时值、重叠修复
 └─ 落谱：自研 measure/tuplet/rest 切分 → MusicXML
```

**这一整套（除 beat-this 外）加起来约 400–700 行 Rust**，且每一块都有 MIT/Apache 的现成参考实现可抄。`[推测]`

### §3.5 Rust 侧「拍 → 小节」需要自己写的部分

- `partitura`（Apache-2.0）可以直接作为**离线 Python 批处理**跑一次（我们本来就要跑 Python 转录？**不**——见 §4 的结论：内核全 Rust）。所以更现实的是**把 partitura 的 `add_measures`/`find_tuplets` 逻辑移植到 Rust**（这两个函数体量不大，且逻辑是纯数据结构操作）。
- Rust 侧现成：`musicxml` crate（22k dl）负责 MusicXML 读写；`midly`（634k dl）负责 MIDI。
- **风险**：`partitura` 的小节补全/三连音识别逻辑耦合在 `score.py`（211 KB）里，移植工作量可能大于「重写一个更简单的版本」。`[推测]`

---

## §4 绕过自动拍点的产品化替代路径

### §4.1 四条替代路径与可行性判断

| 路径 | 可行性 | 评价 |
|---|---|---|
| **A. 用户指定速度/拍号（tap tempo / 手动输入 BPM + 4/4）** | **★★★★★ 强烈建议做** | 成本极低、收益极高：把「自动检测错了」变成「用户 2 秒改对」。`Clef` 已实现 `tempo_override` / `meter_override`（直接生成等间隔网格 `np.arange(0, duration+period*1.5, period)`，downbeat 取 `beats[::meter_count]`）`[读到]`。我们照做即可（几行 Rust） |
| **B. 自动估速度 + 用户微调（BPM 滑杆 / 点击「对拍」校准）** | **★★★★★** | Beat This! 已经给了**逐拍时间戳**，我们能算出**逐拍 BPM**（`Clef` 的 `tempo_map`：变化 > 8% 才记一条）。编辑器里给用户一条 tempo map 滑杆 + 「从这里开始 120 BPM」的分段编辑，成本低 |
| **C. 小节线交给用户校对（可拖动小节线）** | **★★★★☆** | `beat_this` 直接输出 **click track WAV（downbeat 880 Hz / 其它拍 440 Hz）**`[读到]` —— 我们可以：① 在编辑器里用 click track 让用户听拍；② 让用户拖动小节线；③ 用「小节线吸附」交互。**这是最关键的交互**：自动 downbeat 只有 61–88% F1 时，**必须给人一条纠错通道** |
| **D. 完全不做自动拍点（只做音符转录 + 无节拍简谱）** | **★★☆☆☆ 不推荐** | 简谱没有节拍就没有意义；且用户录音时通常自己就是跟着节拍弹的，自动检测是能做好的 |

### §4.2 「极简编辑」产品形态下的具体交互设计（建议）

1. **节奏置信度提示**：downbeat CMLt 只有 67.3（GTZAN）/ ASAP 钢琴 61.2 → **必须假设小节线会错**。
2. **顶部一条拍格条**：downbeat 竖线 + 可播放的 click；整条可拖动/拉伸（改 BPM）。
3. **BPM / 拍号两个控件**，改完立刻重排（不用重跑模型——我们保存的是「拍位置」而非「秒位置」，改 BPM 只改拍格映射）。
4. **每个音符保留两个位置**：`onset_sec`（原始演奏）与 `onset_beat`（谱面位置），可来回切换/微调。
5. **弱起/不完整首小节自动处理**：由 `downbeat[0]` 的位置决定首小节长度（第一个 downbeat 不在拍 0，则其前的拍属于上一小节，UI 上把首小节画成不完整的）。`[推测]`
6. **「保守模式」开关**：关掉三连音细分（只用直分），避免过度切分。

### §4.3 「不做自动拍点」的极端方案是否可行？

不可行。理由：
- Klangio 基准里 bar F1 只有 0.10–0.17，说明**小节线是评分里权重很大的一块**（用户给不出证据，但这是行业共识 + Beat This! 论文自己的数据佐证）。
- 但 **Beat This! 的 downbeat F1 = 78.3（GTZAN）/ 88.1（GuitarSet 吉他）/ 61.2（ASAP 钢琴）**，相对 Klangio 的 0.10–0.17 有数量级差距 → **换算法就能拿到这数量级的提升**，不必绕开。
  `[推测]`（Klangio 数字来自任务简述，未在本次调研中复核）

---

## §5 风险与未解问题

| # | 风险 | 等级 | 说明 | 缓解 |
|---|---|---|---|---|
| R1 | **beat-this crate 是单点依赖**（作者 danigb 个人，1.1.0，2026-10） | 中高 | 上游 Beat This!（JKU）很稳，但 Rust 移植是个人项目；模型在 Releases 不在 crates.io | ① 锁定版本 + vendoring；② 保留 Python 原版 `beat_this` 作对照回退；③ 权重自己转 ONNX 并归档（`scripts/ckpt2onnx.py` 是 PEP 723 单文件脚本） |
| R2 | **CPU 性能未经我们在目标机验证** | 中 | 作者只给了 Apple M4 数据（4:32 音频 4.6 s ≈ 1.13× 实时） | 立项第一周必须在 x86_64 服务器 + 用户机器实测；超预算则改用 10 MB small 模型 |
| R3 | **长音频内存增长** | 中 | mel 频谱每 1 小时约 +92 MB；60 min 48 kHz 峰值 620 MiB（stream 模式） | 用 `BeatStream` 流式；或分段处理后合并 |
| R4 | **钢琴（ASAP）downbeat F1 只有 61.2** | **高** | 我们的首发乐器就有钢琴 | ① 必须给用户校对通道（§4.2）；② 用 click track 让用户校验；③ 评估「用户指定拍号」路径 |
| R5 | **拍号变化 / 复合拍（6/8、9/8、12/8）** | 高 | partitura 明说不支持；Clef 只做了简单推断 | 自研：`downbeat` 拍间距中位数 + 复合拍 onset 能量比；先覆盖 4/4 与 3/4，6/8 作为 v2 |
| R6 | **三连音过度识别** | 中 | 逐拍细分选择的复杂度惩罚阈值（Clef 用 0.0008–0.015）是**经验值**，换风格可能失准 | 阈值做成配置项 + 「保守模式」开关 |
| R7 | **弱起 / 自由速度（rubato）** | 中 | 全局 BPM 常数格会毁掉散板 | 必须用「拍点序列上的分段线性插值」（Beat This! 的拍点本身就是变速的） |
| R8 | **模型权重许可链条** | 低中 | Beat This! MIT（含 checkpoint）→ ONNX 转换 → 分发；需保留原始版权声明 | beat-this-rs 的 LICENSE 已同时保留上游 JKU 与移植者声明，沿用即可 |
| R9 | **`partitura` 的小节/三连音逻辑移植量被低估** | 中 | `score.py` 211 KB，耦合深 | 若移植成本高，改为自研一个面向单/双声部的简化小节切分器 |

---

## §6 推测清单

以下为**推断**而非实证，需要后续验证：

1. `[推测]` beat-this crate 在 x86_64 服务器上的吞吐 ≈ M4 的 70–90%（rten 的 SIMD 优化程度低于 Apple 平台）——需实测。
2. `[推测]` Klangio 的 bar F1 0.10–0.17 与 Beat This! 的 downbeat F1 78.3 不可直接比：前者评「整小节对齐」，后者评「downbeat 时刻 ±70 ms」。
3. `[推测]` 吉他（comping）88.1 的 downbeat F1 可用；钢琴（散板、即兴）61.2 不可用，必须靠用户校对。
4. `[推测]` 「逐拍细分选择」的复杂度惩罚常数需按乐器分别调（吉他分解和弦 vs 钢琴连奏）。
5. `[推测]` 若最终仍需 Python 侧车，最小代价形态是「转录与节奏分析全 Rust，只有乐谱构建/小节切分跑一次 Python（partitura）」——但本报告建议连这一步也重写，因为它是链路里唯一「不难但要写」的环节，一旦引入侧车，后续迭代都要跨语言。
6. `[推测]` `beatnet-rs` 权重（CC BY 4.0）商用可行，但 crate 自身许可证声明不明确，落地前需向作者确认。
7. `[推测]` 「拍号推断」最简单可靠的起点是 **Beat This! 的 downbeat 拍间距中位数**（限 2/3/4/6），而非从 onset 强度重新推断——前者信息量更大且已被 downbeat 模型编码过。

---
