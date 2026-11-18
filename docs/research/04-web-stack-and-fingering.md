# Web 技术栈与指法可视化调研

调研日期：2026-11-18。只读调研，不写代码、不装依赖、不改已有文件。
证据分级标注：**[读到]** = 一手来源原文；**[转述]** = 二手；**[推测]** = 未证。
环境前提直接采用 `00-environment-measured.md`，不重复测量。

产品：浏览器录音/导入音频 → 后端自动转录（五线谱+简谱）→ 极简谱面编辑 → 每音指法（吉他指板/钢琴键位）+ 示范音。
首发吉他+钢琴，复调。约束：转录内核 Rust；CPU + 开源预训练模型，不自训。

---

## 0. 核心结论

**推荐栈（全宽松许可证，可闭源 SaaS）**：**Rust axum** 后端 + **tract**（纯 Rust ONNX）跑 **basic-pitch ONNX**（Apache-2.0）**服务端转录** + **React/TS** 前端；**ts-rs** 贯通 Rust↔TS 类型；**midly**（Rust MIDI）+ **tonal**（JS 乐理）；五线谱 **vexflow**（MIT，含吉他 TAB）/ **OSMD**（BSD-3，MusicXML）；简谱 **JianpuRender**（Apache-2.0）+ 自研；钢琴 **react-piano**（MIT，`activeNotes` 高亮）；吉他图 **chordy-svg/ChordJS**（MIT）+ 指法 **guitar_dp** DP 移植（MIT）；示范音 **Tone.js**（MIT，PluckSynth=Karplus-Strong）/ **soundfont-player**（MIT）；录音 **AudioWorklet→PCM/WAV**；解码 **ffmpeg 子进程 + symphonia**；进度 **axum SSE**。

**四个核心问题的回答**：
1. **后端语言**：选 **Rust axum**（非 Python FastAPI）。内核既定 Rust，axum 让内核+Web 同语言/同进程/同 tokio，零 IPC、单运行时，工程最省；FastAPI 仅当要直接复用 Python 音频生态做预处理时才更省（线索 1）。
2. **Rust→WASM / 转录放哪**：**主转录放服务端原生**（tract/ort），不默认上浏览器 WASM——避开 wasm32 编译未验、SIMD trap、COOP/COEP 与外部 soundfont 冲突、ort WASM 链接坑。浏览器端仅作可选短音频预览（basic-pitch-ts）。tract 纯 Rust、中文路径安全、可上 WASM，是内核首选（线索 2/3）。
3. **浏览器录音/解码/播放**：录音 **AudioWorklet→PCM/WAV**（解码链最干净，symphonia WAV=Excellent）或 MediaRecorder→webm/opus（省事但触发 opus 缺口）；**ScriptProcessorNode 已弃用**。解码 ffmpeg 子进程兜底 opus + symphonia 纯 Rust 非 opus + 浏览器 decodeAudioData。播放 Tone.js/soundfont-player（MIT），**避开 webaudiofont（GPL）**（线索 4/5/6）。
4. **吉他/钢琴可视化**：钢琴 **react-piano**（MIT，最成熟省事）；吉他图 **chordy-svg/ChordJS**（MIT）；**吉他指法算法是难点**——guitar_dp（MIT）仅单音+Python，复调需自研 DP（线索 8/9）。

**最大风险（决定可行性，本轮只读均未实测）**：① tract/ort 在**中文路径**能否编译并跑通 basic-pitch ONNX（ort 仍 RC + C++ 构建未验）；② basic-pitch 对**吉他+钢琴复调混奏**的实际精度（一手「works best on one instrument at a time」）；③ **简谱 + 复调指法**两处自研工程量（无成熟宽松现成实现）。

**被证伪的用户猜测**：
- **smf crate ≠ MIDI**（实为 oxidecomputer 的 illumos SMF 系统绑定）。
- **music-theory crate = 0.0.0 占位包**（近期下载仅 2，不可用）；Rust 侧无对等 tonal 的成熟乐理 crate。
- **ort 原生 ≠ 干净 WASM**（C++ 链接坑，尤其 WASM；仍 2.0.0-rc.15）。
- **symphonia 不支持 opus**（状态「-」，需原生 libopus adapter）。
- **ScriptProcessorNode 可用**→ 已 Deprecated，应换 AudioWorklet。

**许可证红旗**：⛔ MoeMusicTranscription（**AGPL-3.0，SaaS 即开源**）；🔴 webaudiofont（GPL-3.0）、本机 ffmpeg 二进制（GPL v3，子进程+SaaS 缓解）；🟠 verovio（LGPL-3.0）、symphonia（MPL-2.0 文件级）；⚫ 大量指法/简谱/KS 库**无许可证**（react-jianpu、mrahtz KS、Conchordance 等，仅参考思路）。**soundfont 采样许可证待核实。**

**证据基础**：11 条线索全部完成，一手来源含 crates.io / registry.npmjs.org / PyPI / MDN / GitHub API / jsDelivr 镜像（raw 不可达时）/ 本机 ffmpeg buildconf。详见 §3 逐条证据、§4 许可证表、§6 风险、§7 推测清单。

## 1. 推荐技术栈

**一句话：Rust axum 后端 + tract 跑 basic-pitch ONNX（服务端转录）+ React/TS 前端（vexflow/OSMD 五线谱、自研简谱、react-piano/chordy-svg 指法、Tone.js 示范音），ts-rs 贯通类型，AudioWorklet 录音、ffmpeg/symphonia 解码。**

| 层 | 首选 | 许可证 | 备选 / 取舍 | 依据 |
|---|---|---|---|---|
| **后端框架** | **axum**（Rust，tokio 原生） | MIT | actix-web（Apache-2.0，无额外收益）；**FastAPI（Python）仅当要直接复用 librosa/madmom/torch 做预处理**——但内核既定 Rust，axum 省掉 Rust↔Python IPC/双运行时 | 线索 1 |
| **转录运行时** | **tract**（纯 Rust ONNX/NNEF） | MIT/Apache-2.0 | **ort 原生**（ONNX Runtime C++ 封装，**仍 2.0.0-rc.15**，中文路径 C++ 构建未验）；浏览器侧 tract WASM 或 onnxruntime-web | 线索 2 |
| **转录模型** | **basic-pitch ONNX** | Apache-2.0 | Transkun（MIT，钢琴专项）；**复调吉他+钢琴混奏精度需实测**（basic-pitch「works best on one instrument at a time」） | 线索 10 |
| **音频解码** | **ffmpeg 子进程**（opus 兜底）+ **symphonia**（非 opus 纯 Rust） | ffmpeg 本机 GPL v3（SaaS+子进程安全）；symphonia MPL-2.0 | 浏览器 `decodeAudioData`（导入文件原生解码）；**symphonia 无 opus** 是硬缺口 | 线索 5 |
| **浏览器录音** | **AudioWorklet→PCM/WAV** | Web API（无许可证问题） | MediaRecorder→webm/opus（MVP 省事，但触发 opus 缺口）；**ScriptProcessorNode 已弃用** | 线索 4 |
| **前端框架** | **React + TypeScript** | MIT | Vue/Svelte 亦可，但 react-piano/vexflow/OSMD 生态偏 React | 线索 9/10 |
| **Rust↔TS 类型** | **ts-rs**（`#[derive(TS)]`→.ts） | MIT | schemars→JSON Schema→TS（多一道转换，但兼做校验/OpenAPI） | 线索 11 |
| **MIDI（Rust）** | **midly** | Unlicense | —（**smf≠MIDI、music-theory=0.0.0 占位，均证伪**） | 线索 7 |
| **乐理（JS）** | **tonal** | MIT | teoria（MIT 但停滞）；**Rust 侧无对等成熟乐理 crate** | 线索 7 |
| **五线谱渲染** | **vexflow**（五线谱+吉他 TAB） | MIT | **OSMD**（BSD-3，MusicXML→谱，底层 vexflow）；verovio（LGPL-3.0，最强雕版/MEI，有 WASM） | 线索 10 |
| **简谱渲染** | **JianpuRender**（TS）+ **自研/深改** | Apache-2.0 | react-jianpu（84★ 但**无许可证**）；jpFun（Apache-2.0 标记语言）；x-Vacle（OFL 字体）。**简谱是最薄弱、最需自研的一块** | 线索 10 |
| **吉他指板/和弦图** | **chordy-svg / ChordJS / chord-illustrator-js** | MIT | vue-fretboard（无许可证）；dsebastien/music-notation（MIT 多合一） | 线索 8 |
| **吉他指法算法** | **guitar_dp 的 DP 思路**（移植到 Rust/TS） | MIT | **仅单音 + Python**，复调需自扩展；多数指法库**无许可证** | 线索 8 |
| **钢琴键位可视化** | **react-piano**（`activeNotes` 高亮 + `renderNoteLabel` 标指法） | MIT | klavier/pianoo（MIT）；noteflow/pianoforte（无许可证） | 线索 9 |
| **示范音播放** | **Tone.js**（Sampler + **PluckSynth=Karplus-Strong**）或 **soundfont-player** | MIT | **避开 webaudiofont（GPL-3.0）**；gleitz soundfont 采样许可证**待验**；服务端离线渲染可用 rodio/kira 或 basic-pitch `--sonify-midi` | 线索 6 |
| **转录进度推送** | **axum 内置 SSE**（`axum::response::Sse`） | MIT | WebSocket（双向交互时）；multipart 上传需调高 `DefaultBodyLimit`（默认 2MB[待验]） | 线索 1 |

**WASM 边界（关键架构决策）**：
- **转录推理放服务端原生**（tract/ort），**不默认上浏览器 WASM**——避开 wasm32 编译未验、SIMD trap、COOP/COEP 跨源隔离与外部 soundfont/CDN 冲突、ort WASM 链接坑（线索 2/3）。
- **浏览器 WASM 仅作可选补充**：短音频即时预览/离线，用 **basic-pitch-ts（TF.js，Apache-2.0，与 Rust 内核解耦）** 或 **tract WASM**；DSP（rustfft）可进 WASM（一手证实，但 SIMD 有 trap 坑）。
- **录音/播放/可视化用 JS Web API**（AudioWorklet/MediaRecorder/Web Audio/React），**不强行 Rust→WASM**；Rust 经 web-sys 可调 Web API，但 AudioWorkletProcessor 胶水必须 JS。
- **类型契约**：Rust 内核定义 note/谱面/指法结构 → ts-rs 导出前端 TS，单一事实来源。

**与 Python FastAPI 的取舍（核心问题 1 的回答）**：转录内核既定 Rust，**axum 让内核 + Web 同语言/同进程/同 tokio 运行时，零 IPC、零序列化、单运行时**，工程最省。FastAPI 的唯一优势是直接复用 Python 音频生态（librosa/madmom/torch）做预处理——但本机已装 onnxruntime/torch 只利于「先量精度」的一次性探针，**不等于产品后端该用 Python**；若预处理确需 Python，可作独立微服务，但主后端仍推荐 axum。[论证]

## 2. 转录放服务端还是浏览器端：论证

**决策：主转录放服务端（Rust 内核 + ONNX）。浏览器端仅作可选「短音频即时预览/离线」补充。** 逐维对比（依据见线索 3 的一手事实）：

| 维度 | 服务端 Rust ONNX | 浏览器 WASM/TS | 倾向 |
|---|---|---|---|
| 几十 MB 长音频 | 内存/算力可控，分窗流式（basic-pitch 一手推荐 streaming） | 受设备内存/线程限，长音频易卡顿崩溃 | **服务端** |
| 模型权重加载 | 常驻、多用户共享、版本统一 | 每用户首载数 MB~数十 MB + 缓存策略 | **服务端** |
| 推理工程坑 | 原生 tract/ort 无 WASM 约束 | wasm32 编译未验、SIMD trap、**COOP/COEP 与外部 soundfont/CDN 冲突**、ort WASM 链接坑 | **服务端** |
| 与 Rust 内核协同 | 同语言/同进程/同 tokio，零 IPC | basic-pitch-ts 解耦（两套）或 tract WASM（踩坑） | **服务端** |
| 精度一致性/可迭代 | 统一模型/参数，可缓存可 A/B | 设备异构（算力/WASM 支持差异）体验不一 | **服务端** |
| 复调吉他+钢琴混奏 | 便于集中调参实测（basic-pitch 单乐器最佳） | 难集中迭代 | **服务端** |
| 隐私/离线 | 音频需上传 | **音频不出本机、离线 PWA** | **浏览器** |
| 服务器算力成本 | 需推理服务器 | **省服务器算力** | **浏览器** |

**结论**：本产品核心是「导入几十 MB + 复调 + 谱面编辑 + 指法 + 示范音」，**服务端在工程量、稳定性、一致性上全面占优**；浏览器端仅在「隐私/离线/省算力」卖点下才值得，且basic-pitch-ts（Apache-2.0）提供了现成官方浏览器路径作补充。**主链路服务端，浏览器端可选预览，两套模型同源（basic-pitch）但运行时不同需对齐输出。**[论证，依据线索 2/3/10 一手]

---

## 3. 逐条证据

### 线索 1：axum vs actix-web

**结论：两者都活跃、都够用；推荐 axum。** 理由：tokio 原生（与 Rust 转录内核共用一个异步运行时）、tower 中间件生态、MIT、近期下载量约为 actix 的 12 倍（生态势能）。actix-web 不是错误选择，但对本项目无额外收益。

| 维度 | axum | actix-web | 证据级 |
|---|---|---|---|
| 仓库 | tokio-rs/axum | actix/actix-web | [读到] GitHub API |
| Stars | 27,855 | 24,964 | [读到] |
| 许可证 | **MIT** | **Apache-2.0** | [读到] |
| 最近 push | 2026-11-17 | 2026-11-18 | [读到]（均极活跃，未 archived） |
| open issues | 111 | 196 | [读到] |
| crate 版本 | 0.8.9 | 4.20.0 | [读到] crates.io |
| 总下载 / 近期下载 | 602M / **169M** | 91M / **13.6M** | [读到] crates.io |
| 异步运行时 | tokio 1.44 + tower 0.5 + hyper 1.1 | actix-rt（tokio 之上） | [读到] docs.rs 依赖列表 |
| 文件上传 multipart | 内置 `multipart` feature（底层 multer 3.0） | 需 `actix-multipart` 独立 crate | [读到] crate features |
| WebSocket | 内置 `ws` feature（tokio-tungstenite 0.29） | 内置 `ws` feature | [读到] crate features |
| SSE | **内置** `axum::response::Sse<S>`（非 feature 门控），`keep_alive` 需 tokio feature | 需 `actix-web-lab` 独立 crate | [读到] docs.rs |
| HTTP/2 | `http2` feature | `http2` feature | [读到] |
| TLS | 经 tower-http / hyper-rustls | 内置 `rustls`/`openssl` feature | [读到] |
| 文档覆盖 | 100% documented | — | [读到] docs.rs |

- axum feature 全集（0.8.9）：`form, http1, http2, json, macros, matched-path, multipart, original-uri, query, tokio, tower-log, tracing, ws`。[读到] crates.io versions.features
- actix-web feature 全集（4.20.0）：`compress-brotli/gzip/zstd, cookies, secure-cookies, http2, macros, openssl, rustls(-0_20/21/22/23), ws, unicode, experimental-introspection`。[读到]
- **SSE 一手证据**：docs.rs `axum::response::Sse` —「An SSE response」，`pub fn new(stream: S)` 接受 `TryStream<Ok = Event>`，`into_response` 实现 `IntoResponse`。转录进度推送可直接用 SSE（单向、自动重连、比 WS 简单）；若要双向（如实时取消/交互）再用 `ws`。[读到] https://docs.rs/axum/latest/axum/response/struct.Sse.html
- **大文件上传注意**：axum 默认请求体上限 2MB（`DefaultBodyLimit`），几十 MB 音频必须显式调高（`DefaultBodyLimit::max(...)` 或路由层 `disable`）。**[待验：默认 2MB 数值本轮未读到源码原文，raw 路径 404；属广泛已知但需复核]**
- 来源：https://api.github.com/repos/tokio-rs/axum ；https://api.github.com/repos/actix/actix-web ；https://crates.io/api/v1/crates/axum ；https://crates.io/api/v1/crates/actix-web ；https://docs.rs/axum/latest/axum/response/struct.Sse.html

**与 Python FastAPI 的取舍见 §0/§1（核心结论）。** 要点：转录内核既定 Rust，axum  lets 你「同一语言、同一进程、同一 tokio 运行时」跑内核 + Web，省掉 Rust↔Python 的 IPC/序列化/双运行时；FastAPI 仅当你想直接复用 Python 生态（librosa/madmom/torch）做预处理时才更省——但本机已装 onnxruntime/torch 只利于「先量精度」的一次性探针，不等于产品后端该用 Python。

### 线索 2：Rust→WASM（wasm-bindgen/web-sys/wasm-pack/trunk；DSP；ONNX；SIMD/线程；体积）

**工具链（均活跃、宽松许可证）**[读到] GitHub API + crates.io
| 工具 | 版本/Stars | 许可证 | 最近 push | 作用 |
|---|---|---|---|---|
| wasm-bindgen | crate 0.2.130 / 9,231★ | Apache-2.0（README 标 MIT/Apache 双） | 2026-11-17 | Rust↔JS 绑定；`web-sys`/`js-sys` 同仓 |
| wasm-pack | 7,309★ | Apache-2.0 | 2026-11-11 | 构建/打包 wasm + npm 包 |
| trunk | 4,428★ | Apache-2.0 | 2026-11-18 | WASM SPA 构建/ bundler（Yew/Leptos 常用） |
- **注意仓库迁移**：`rustwasm/wasm-bindgen`、`rustwasm/wasm-pack` 已 301 迁到 **`wasm-bindgen/` org**（API 返回 Moved Permanently）。引用旧 URL 会跳。[读到]
- wasm-bindgen 0.2.130：670M 总下载 / 183M 近期 → 事实标准。[读到] crates.io
- 来源：https://api.github.com/repos/wasm-bindgen/wasm-bindgen ；https://crates.io/api/v1/crates/wasm-bindgen ；https://api.github.com/repos/trunk-rs/trunk

**DSP 能否进 WASM：能（rustfft 一手证实）**[读到] https://raw.githubusercontent.com/ejmahler/RustFFT/main/README.md
- rustfft 6.4.1 纯 Rust，README 专设「WebAssembly Targets」节：支持 **WASM fixed-width SIMD**，用 `FftPlanner` 即可，无需特殊代码。
- **坑（原文）**：WASM 不允许动态特征检测，故启用 `wasm_simd` feature 后**无条件**走 SIMD 路径；若浏览器不支持 SIMD → **trap（立即终止）**。`wasm_simd` 默认关闭。
- 推论：STFT/频谱/自相关等转录前处理可在 WASM 内做；本机已实测 rustfft 在中文路径 native 编译通过（00 号报告），wasm32 编译**未实测**。

**ONNX 推理能否进 WASM：能，但分三条路（关键）**
1. **tract（纯 Rust，推荐用于「Rust 内核同时上服务端和浏览器」）**[读到] https://raw.githubusercontent.com/sonos/tract/main/README.md
   - README 原文：「runs them anywhere — from embedded ARM CPUs to NVIDIA / Apple GPUs, **in the browser via WebAssembly**」；Runtimes 表列「WebAssembly | default | via standard wasm32 targets | Browser / WASI deployment」。
   - 有真实示例 `examples/wasm-model-bench`（Cargo.toml edition 2024，license MIT OR Apache-2.0，依赖 tract-onnx/tract-nnef）。[读到] 目录 + Cargo.toml
   - **MIT/Apache-2.0 双许可**；MSRV 1.91（本机 1.98 满足）；Sonos 生产用于唤醒词/流式语音。
   - **纯 Rust、无原生构建脚本 → 中文路径安全**（不像 ort 需下载/链接 C++ 库）。这是 tract 对本项目的最大工程优势。
   - 加载 ONNX/NNEF；「translate-once / ship-tiny-runtime」：构建期转 NNEF，运行期只带 tract-core+tract-nnef，**运行时足迹小**（无 protobuf/训练框架 loader）。[读到]
2. **ort 的 alternative backends（实验性）**[读到] https://ort.pyke.io/backends
   - ort 本体是 Microsoft ONNX Runtime（C++）的 Rust 封装；原文：「Since ONNX Runtime is written in C++, linking troubles often arise ... **especially with WASM**」。→ **ort 原生后端不适合 WASM**。
   - v2.0.0-rc.12 起支持「alternative backends」（用别的 crate 实现 ONNX Runtime C API）：
     - **ort-tract**（基于 tract）：支持 CPU + WebAssembly，算子覆盖好。
     - **ort-candle**（基于 HF candle）：CPU/CUDA/WebAssembly，算子覆盖有限。
     - **ort-web**：在 web 跑**完整 ONNX Runtime**，支持 WebAssembly（含 WebGL/WebGPU 后端），算子覆盖好。
   - **原文警告：「Alternative backends are experimental ... use them at your own risk!」** ort 当前版本 **2.0.0-rc.15（仍 RC，未 1.0/2.0 正式）**。[读到] crates.io
   - 含义：想要「ort 统一 API + 服务端原生 ORT + 浏览器 WASM」可行但踩实验性后端；想要稳，服务端 ort 原生 / 浏览器 tract 或 onnxruntime-web 分开更稳。
3. **onnxruntime-web（JS 侧另一条路，官方微软）**[读到] npm
   - npm `onnxruntime-web` **1.31.1，MIT**，「A Javascript library for running ONNX models on browsers」，repo Microsoft/onnxruntime。
   - 这是**浏览器端跑 ONNX 的最成熟官方路径**（WASM + WebGL/WebGPU EP），但它是 **JS 库**，不是 Rust→WASM；若用它在浏览器推理，则「浏览器端推理」与「Rust 内核」解耦（内核仍在服务端 Rust）。
   - 来源：https://registry.npmjs.org/onnxruntime-web

**WASM 线程 / SIMD 现状**
- **线程需跨源隔离（一手 MDN）**[读到] https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer
  - SharedArrayBuffer「Baseline Widely available，since December 2021」；但「To use shared memory your document must be in a **secure context** and **cross-origin isolated**」，用 `crossOriginIsolated` 检测。
  - 需响应头 **`Cross-Origin-Opener-Policy: same-origin` + `Cross-Origin-Embedder-Policy: require-corp`**；否则全局 `SharedArrayBuffer` 构造器被隐藏、`postMessage` 对 SAB 抛错。
  - `WebAssembly.Memory({shared:true})` 的 backing buffer 即 SAB → **WASM 多线程同样受此门控**；WASM atomic 指令本身无条件可用，只有「跨线程共享」被门控。
  - Rust 侧并行用 **`wasm-bindgen-rayon`**（GoogleChromeLabs）把 rayon 搬到 WASM；**本轮 GitHub API 限流未读到其 README 原文，标[待验]**。
  - **工程代价**：开 COOP/COEP 后，页面所有跨源资源（第三方脚本/图片/字体/CDN soundfont）必须带 CORS/CORP 头，否则被拦。对「要加载外部 soundfont/CDN」的本产品是实打实的部署约束。[读到 MDN + 转述]
- **SIMD**：rustfft 一手证实 WASM SIMD 可用（见上）。浏览器支持面：现代 Chrome/Firefox/Safari 均支持 WASM SIMD（**[待验：本轮搜索只回 CSDN 二手博客，其中「Safari 不支持 SIMD」说法疑似过时（Safari 16.4+ 已支持），需 caniuse/webassembly.org 一手复核，不采信博客]**）。
- **包体积量级**：**[待验/推测]** 本轮未读到 tract/ort-web/onnxruntime-web 的 .wasm 实测字节数。已知定性：tract 主打「ship-tiny-runtime」（NNEF 运行时小）；onnxruntime-web 的 WASM 后端通常数 MB~十几 MB 级（含 SIMD/线程多份变体），**具体数字未读到出处，不写死**。模型权重另计（basic-pitch 等 ONNX 模型本身数 MB~数十 MB）。

**未解/待验**：wasm32 target 实际补装+编译（00 报告已列未验）；symphonia/tract 在 wasm32 的实际编译；wasm-bindgen-rayon README；WASM SIMD 浏览器支持一手；.wasm 体积实测。

### 线索 3：转录放哪（服务端 Rust ONNX vs 浏览器 WASM）

**结论：主转录放服务端（Rust 内核 + ONNX）。浏览器端仅作可选的「短音频即时预览/离线」补充。** 这是基于下列一手事实的论证（论证本身标 [推测/论证]，依据标 [读到]）。

**支持服务端的六条依据：**
1. **几十 MB 导入 + CPU 密集推理**：basic-pitch README 一手「can process any size or length ... recommend **streaming** ... windows of audio at a time」[读到]。服务端内存/算力可控、可分窗流式、可排队；浏览器端跑长音频受设备内存与主线程/Worker 限制，易卡顿甚至崩溃。[论证]
2. **模型权重体积与加载**：basic-pitch 提供 ONNX 模型 [读到]，权重数 MB~数十 MB 级（**具体字节本轮未量，标[待验]**）。服务端模型常驻、多用户共享、版本统一；浏览器端每用户首载下载 + 缓存策略复杂。[论证]
3. **WASM 推理的工程代价（线索 2 一手）**：tract 可上 WASM 但需 wasm32 编译（**本机未实测**）；rustfft WASM SIMD 有「不支持即 trap」坑；**WASM 线程需 COOP/COEP 跨源隔离**，与本产品要加载的外部 soundfont/CDN 冲突 [读到 MDN]；ort 原生「linking troubles ... especially with WASM」[读到 ort 文档]。服务端原生 ort/tract **无以上任何约束**。[论证]
4. **内核既定 Rust → 服务端零 IPC（线索 1）**：axum + tract/ort「同一语言、同一进程、同一 tokio 运行时」跑内核 + Web [读到/论证]。浏览器端则要么用 **basic-pitch-ts（TF.js，Apache-2.0）**——与 Rust 内核解耦、等于维护两套推理；要么 Rust→WASM tract——踩编译/实验性坑。[论证]
5. **精度与一致性**：服务端统一模型版本/参数，输出可控、可缓存、可复测；浏览器端设备异构（算力/内存/WASM SIMD/线程支持差异）→ 体验不一致。[论证]
6. **复调吉他+钢琴混奏**：basic-pitch「works best on one instrument at a time」[读到]，混奏精度本就需调参/实测；服务端便于统一调参与 A/B，浏览器端难以集中迭代。[论证]

**浏览器端唯一实质优势 = 隐私/离线/省服务器算力**：音频不出本机、离线 PWA、无推理服务器成本。若产品强打这些卖点，浏览器端（**basic-pitch-ts** 现成官方 TS 路径，或 **tract WASM**）才值得。但本产品核心是「导入几十 MB + 复调 + 谱面编辑 + 指法 + 示范音」，**服务端更稳、工程更省**。[论证]

**推荐主链路（服务端转录）**：
浏览器录音→PCM/WAV（或导入文件）→上传（axum multipart，调高 body limit）→服务端 ffmpeg 子进程/symphonia 解码→**tract 或 ort 跑 basic-pitch ONNX**（分窗流式）→**midly** 产/解析 MIDI→**ts-rs** 导出前端类型→SSE 推进度→前端 **tonal** 乐理 + **vexflow/OSMD** 五线谱 + **JianpuRender** 简谱 + **react-piano/chordy-svg** 指法 + **Tone.js/soundfont-player** 示范音。

**可选补充（浏览器端）**：实时录音的几秒~几十秒短音频，可用 basic-pitch-ts 做「即时预览」，长音频/正式转录仍回服务端。**两套模型同源（basic-pitch ONNX vs TF.js）但运行时不同，需对齐输出格式。**[推测]

### 线索 4：浏览器录音（AudioWorklet vs ScriptProcessorNode；MediaRecorder 格式；重采样；Rust/WASM 录音库）

**结论：录音用 AudioWorklet→PCM/WAV（解码链最干净）或 MediaRecorder→webm/opus（最省事但有 opus 缺口）；ScriptProcessorNode 已弃用，不要用。录音层是 Web API，Rust 经 web-sys 调用即可，不必为录音强行 Rust→WASM。**

**三条录音路径对比（一手 MDN）**
| 路径 | 线程/状态 | 产出 | 解码链影响 | 证据 |
|---|---|---|---|---|
| **AudioWorklet** | **独立 Web Audio 渲染线程**；HTTPS-only；Baseline since 2021-04 | **raw Float32 PCM**（`process(inputs,...)`）→自编码 WAV | **symphonia WAV=Excellent，无 opus 缺口、无需 ffmpeg** | [读到] |
| **MediaRecorder** | Baseline since 2021-04（部分支持度不一） | **压缩容器**（webm/opus、ogg/opus 等），**非 raw PCM** | **opus → symphonia 解不了**（线索 5）→需 ffmpeg 或浏览器 decodeAudioData | [读到] |
| **ScriptProcessorNode** | **Deprecated** | PCM（但主线程[转述]、易 glitch） | — | [读到] 弃用 |

**① AudioWorklet（推荐主链路）**[读到] https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletNode
- 原文：「associated AudioWorkletProcessor, which does the actual audio processing in a **Web Audio rendering thread**」→ **不占主线程**，低延迟、不易 glitch。
- **Secure context（HTTPS）必需**：「`BaseAudioContext.audioWorklet` property is not [available outside secure contexts], thus custom AudioWorkletProcessors cannot be defined outside them」。
- **Processor 必须是 JS**：示例 `class RandomNoiseProcessor extends AudioWorkletProcessor { process(inputs, outputs, parameters){...} }` + `registerProcessor(...)`，**独立 .js 文件**，经 `audioContext.audioWorklet.addModule("...js")` 加载。→ **胶水是 JS**，但可在 worklet 内加载 Rust→WASM 做 DSP（如重采样/编码）。
- `AudioWorkletNode.port`（MessagePort）双向通信 → 把捕获的 PCM `postMessage` 回主线程攒成 WAV。
- `processorerror` 事件后「output silence throughout its lifetime」→ 需错误处理。
- **录音接法**：`getUserMedia({audio:true})` → `MediaStreamAudioSourceNode` → `AudioWorkletNode`（捕获 PCM）→ port → 主线程编码 WAV → 上传。

**② MediaRecorder（最省事，但有 opus 缺口）**[读到] https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder
- 构造可选「set the container's MIME type (such as `video/webm` or `video/mp4`)」；`mimeType` 属性返回实际选定的容器；**`MediaRecorder.isTypeSupported()`** 检测某 MIME 是否被当前浏览器支持。
- `start(timeslice)` 分块；`dataavailable`（BlobEvent）含 `data` Blob；`stop()` 触发最终 Blob。
- **MDN 示例原文用 `new Blob(chunks, { type: "audio/ogg; codecs=opus" })`** → **opus 编码**。Chrome/Firefox 默认音频常为 **webm/opus**（**具体默认值随浏览器，本轮未逐浏览器实测，标[转述]**）。
- **不产 raw PCM/WAV**：MediaRecorder 输出压缩容器。→ **与线索 5 的 symphonia opus 缺口直接冲突**：后端要么 ffmpeg（含 libopus），要么前端 `decodeAudioData` 把 opus 解成 PCM 再传。

**③ ScriptProcessorNode（弃用，避开）**[读到] https://developer.mozilla.org/en-US/docs/Web/API/ScriptProcessorNode
- 原文横幅：「**Deprecated. Avoid using this feature in new projects.** This feature may be a candidate for removal from web standards or browsers.」
- 「This feature was **replaced by AudioWorklets** and the AudioWorkletNode interface.」
- bufferSize 须 256–16384 的 2 的幂；「Small numbers lower the latency, but large number may be necessary to avoid **audio breakup and glitches**」→ 延迟/爆音两难（主线程处理是根因[转述]）。

**重采样**
- `AudioContext.sampleRate` 设备相关（常 44100/48000 Hz）[转述/常识]。
- **basic-pitch 内部强制重采样到 22050 Hz + downmix 单声道**[读到 PyPI]→ 可直送 48000 Hz WAV，由 basic-pitch（librosa）或服务端 ffmpeg/symphonia 降采样，**前端不必精确重采样到 22050**。
- 若要前端重采样：AudioWorklet 内做（或 Rust→WASM DSP），或用 `OfflineAudioContext` 重渲染到目标采样率[转述]。

**Rust/WASM 录音库（关键界定）**
- **浏览器录音没有「纯 Rust 绕过 JS」的方案**：`getUserMedia`/`MediaRecorder`/`AudioWorklet` 都是 Web API；Rust→WASM 经 **web-sys** 绑定调用（web-sys 覆盖绝大多数 Web API，含 MediaRecorder/AudioWorklet，**具体 feature flag 本轮未读 docs.rs 原文，标[转述/待验]**）。
- **AudioWorkletProcessor 的 `registerProcessor` 胶水必须 JS**（MDN 一手），可在其中嵌 Rust→WASM 做 DSP，但「录音 API 调用」本身离不开 JS/Web API。
- **cpal（RustAudio）是原生音频 I/O，非浏览器**[转述]；rodio/kira 同属原生（线索 6）。**不要指望把 cpal/rodio 编进 WASM 来录音**。
- **结论**：录音层用 JS（或 Rust→web-sys）调 Web Audio API；**Rust 内核专注转录**，录音不必强行 Rust 化。

**推荐**
- **主链路：AudioWorklet→PCM/WAV**——解码链最干净（symphonia WAV=Excellent，无 opus/ffmpeg 依赖），契合「录音→服务端 Rust 转录」。代价：写 worklet + WAV 编码（前端 JS 或 Rust→WASM）。
- **MVP/次选：MediaRecorder→webm/opus**——最省事，但后端必须 ffmpeg（本机 GPL 但 SaaS+子进程安全，线索 5）或前端 decodeAudioData 转 PCM。
- **导入文件**：优先浏览器 `decodeAudioData`（原生解 mp3/aac/flac/wav/ogg/opus）→AudioBuffer；或直接上传原文件由服务端 ffmpeg/symphonia 解（几十 MB 走 multipart）。
- **避开 ScriptProcessorNode（deprecated）**。
- 来源：https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletNode ；/MediaRecorder ；/ScriptProcessorNode（均本轮 WebFetch 一手，MDN 2026 年更新）

### 线索 5：音频解码（symphonia 格式/WASM/许可证；ffmpeg LGPL/GPL）

**symphonia**（pdeljanov/Symphonia，crate 0.6.1，22.4M 下载 / 11.6M 近期）[读到] crates.io
- **纯 Rust，100% safe Rust，MPL-2.0**（LICENSE 原文首行「Mozilla Public License Version 2.0」）。[读到] https://raw.githubusercontent.com/pdeljanov/Symphonia/main/LICENSE
- 支持格式（README 原文）：AAC, ADPCM, AIFF, ALAC, CAF, FLAC, MKV, MP1, MP2, MP3, MP4, OGG, Vorbis, WAV, WebM。[读到]
- 解码器成熟度：**MP3 / FLAC / WAV(PCM) / Vorbis = Excellent；AAC-LC / ALAC / MP1 / MP2 = Great**。[读到] README 状态表
- **关键坑：Opus 状态为「-」（in work / not started），默认不支持。** 需第三方 `symphonia-adapter-libopus`（绑定原生 libopus，C 依赖）。HE-AAC/HE-AACv2 同样为「-」，需 `symphonia-adapter-fdk-aac`（原生 libfdk-aac）。[读到] README
  - **直接影响**：浏览器 `MediaRecorder` 默认产出 **webm/opus**，symphonia 纯 Rust 路径**解不了 opus**。要么后端用 ffmpeg（含 libopus），要么录音改走 AudioWorklet→PCM/WAV（symphonia WAV=Excellent），要么引入原生 libopus adapter（破坏纯 Rust/中文路径安全性）。详见线索 4。
- **WASM**：README 把「Providing a WASM API for web usage」列为 **planned（计划中，未实现）**。核心是纯 Rust + rustfft，理论上可编 wasm32，但**官方无 WASM API、本轮未实测编译**。[读到 README + 推测]
- SIMD：默认开 SSE/AVX/Neon，SIMD 会引入 rustfft 依赖。MSRV 1.85。性能自述「±15% of FFMpeg」。[读到]
- 来源：https://raw.githubusercontent.com/pdeljanov/Symphonia/main/README.md（经 API readme）；https://crates.io/api/v1/crates/symphonia

**ffmpeg 许可证（重要）**[读到] https://raw.githubusercontent.com/FFmpeg/FFmpeg/master/LICENSE.md
- FFmpeg 默认 **LGPL v2.1+**；只有显式 `--enable-gpl` 才变 **GPL v2+**（x264/x265/部分滤镜等）。LICENSE.md 原文：「None of these parts are used by default, you have to explicitly pass `--enable-gpl`」。
- **本机实测：gyan.dev essentials 9.0.2 的 buildconf 含 `--enable-gpl --enable-version3 --enable-libmp3lame --enable-libopus --enable-libvorbis`** → **本机这个 ffmpeg 二进制是 GPL v3+**（version3），且**带 libopus，能解 webm/opus**。[读到] `ffmpeg -buildconf`
- **工程含义**：
  1. 后端以**独立子进程**调用 ffmpeg CLI（而非把 libav* 链接进 Rust 二进制）→ GPL copyleft 一般**不传染**调用方（mere aggregation / 独立进程）。这是规避 GPL 的标准做法。[转述/法律常识，非一手判例]
  2. **SaaS 服务端运行不构成「分发」**，GPL（非 AGPL）无源码公开义务；只有把 ffmpeg 二进制随产品分发给用户才触发。[转述]
  3. 若想要纯 Rust、无 GPL、无原生依赖的解码链 → symphonia（MPL-2.0，文件级 copyleft，宽松）覆盖 wav/mp3/flac/ogg/aac，**但 opus 缺口仍在**。
- **推荐解码策略**：后端 ffmpeg 子进程兜底所有格式（含 opus，本机已装且 GPL 但 SaaS+子进程安全）；纯 Rust 偏好/离线场景用 symphonia 处理非 opus。浏览器端导入文件优先用 Web Audio `decodeAudioData`（浏览器原生解码 mp3/aac/flac/wav/ogg/opus），避免搬 ffmpeg.wasm（体积大）。

**未解**：symphonia 能否实际编到 wasm32-unknown-unknown（未实测）；ffmpeg.wasm 的体积与许可证（LGPL/GPL 取决于构建）本轮未量。

### 线索 6：音色播放（Tone.js；soundfont 许可证；Karplus-Strong；rodio/kira 服务端合成）

**结论：浏览器端示范音用 Tone.js（MIT，框架）或 soundfont-player（MIT，轻量）；吉他可用 Tone.PluckSynth（一手证实即 Karplus-Strong）。务必避开 webaudiofont（GPL-3.0）。rodio/kira 是原生 Rust 播放库，不是浏览器方案。**

**浏览器端（Web Audio）**[读到] registry.npmjs.org
| 库 | 版本 | 许可证 | 最近修改 | 定位 |
|---|---|---|---|---|
| **tone（Tone.js）** | 15.1.22 | **MIT** | 2026-11-14（活跃） | 「A Web Audio framework for making interactive music in the browser」——框架级：Sampler/合成器/Transport 调度 |
| **soundfont-player** | 0.12.0 | **MIT** | 2022-06-26（稳定但旧） | danigb，「Lightweight soundfont loader and player for WebAudio API」——专做 soundfont 加载播放 |
| **webaudiofont** | 3.0.4 | **GPL-3.0-or-later** | 2022-06-28 | surikov，「About 2000 musical instruments GM MIDI compatible」——**GPL，宽松产品慎用/隔离** |
| @tonejs/midi | 2.0.28 | MIT | 2022-04-07（旧） | 「Convert binary midi into JSON」——前端 MIDI→JSON（midly 的 JS 对应） |

- **Tone.js PluckSynth = Karplus-Strong（一手证实）**[读到] https://cdn.jsdelivr.net/npm/tone@15.1.22/build/esm/instrument/PluckSynth.d.ts
  - 源码注释原文第 11 行：「**Karplus-Strong string synthesis.**」；示例 `const plucky = new Tone.PluckSynth().toDestination(); plucky.triggerAttack("C4", "+0.5");`
  - 参数：`attackNoise`（起音噪声）、`dampening`（「the lowpass filter frequency of the comb filter」）、`resonance`（延音）、`release`。→ **吉他拨弦示范音的 MIT 合成路径**，无需采样、体积小。
- **soundfont 采样来源与许可证（关键风险）**：
  - **gleitz/midi-js-soundfonts**（794★，**仓库 MIT**）：「Pre-rendered General MIDI soundfonts that can be used immediately」——soundfont-player 默认拉取的预渲染 GM 音色库（含 acoustic_grand_piano / acoustic_guitar_nylon/steel 等）。[读到 search API]
  - **但底层采样（FluidR3_GM / MusyngKite）各自的许可证本轮未读到原文**（jsDelivr 未索引该仓库、raw 不可达）。**仓库 MIT ≠ 采样音频本身许可清晰**。**[待验：发布前必须核实 FluidR3_GM / MusyngKite 采样的原始许可证与署名要求]**——这是「示范音」合规的真实未解点。
- **react-piano 官方背书**：react-piano README 明确「demo 用 danigb/soundfont-player 播放真实采样」→ **react-piano + soundfont-player 组合已被上游验证**（见线索 9）。[读到]
- **独立 Karplus-Strong 实现**：mrahtz/javascript-karplus-strong（305★，**None 无许可证**，「JavaScript/Web Audio implementation of Karplus-Strong guitar」）——最流行但**无许可证，不可直接搬代码**；要 MIT 的 KS 就用 **Tone.PluckSynth**。其余 strong_kar（11★ MIT，VCV Rack 原生插件）、karpsichord（13★ GPL-3.0）、m4l-KS-Synth（11★ GPL-3.0）均非浏览器 MIT 路径。[读到 search API]

**原生 Rust 播放/合成（服务端，非浏览器）**[读到] crates.io
| crate | 版本 | 许可证 | 总/近期下载 | 定位 |
|---|---|---|---|---|
| rodio | 0.23.0 | MIT OR Apache-2.0 | 14.3M / 4.1M | RustAudio，「Audio playback and recording library」 |
| kira | 0.12.6 | MIT OR Apache-2.0 | 1.19M / 321K | tesselode，「Expressive audio library for games」 |

- **用途界定**：rodio/kira 跑在**原生（服务端/桌面）**，**不能直接在浏览器播放**。若要在服务端把 MIDI **离线渲染成示范 WAV**（再发给前端 `<audio>` 播放），可用它们；或直接用 **basic-pitch 的 `--sonify-midi`**（转录时顺带产出 .wav，见线索 10）。**浏览器实时交互播放仍走 Web Audio（Tone.js/soundfont-player），不要搬 rodio/kira 进 WASM**（本轮未验其 wasm 可行性）。[读到 + 推测]

**推荐**：
- 钢琴示范音：**soundfont-player（MIT）+ gleitz soundfont 的 acoustic_grand_piano**（真实采样），或 Tone.Sampler。
- 吉他示范音：真实采样用 acoustic_guitar_nylon/steel；**轻量/无采样依赖用 Tone.PluckSynth（Karplus-Strong，MIT）**。
- 框架统一选 **Tone.js**（Sampler + PluckSynth + Transport 调度回放）；若只要 soundfont 播放、追求最小依赖，选 **soundfont-player**。
- **避开 webaudiofont（GPL-3.0）**；**发布前核实 soundfont 采样许可证**。
- 来源：https://registry.npmjs.org/tone ；/soundfont-player ；/webaudiofont ；/tonejs-midi ；https://cdn.jsdelivr.net/npm/tone@15.1.22/build/esm/instrument/PluckSynth.d.ts ；https://crates.io/api/v1/crates/rodio ；/kira ；https://api.github.com/search/repositories?q=karplus+strong / midi-js-soundfonts

### 线索 7：MIDI 与乐理（midly/smf/music-theory；tonal/teoria）

**Rust 侧 MIDI：midly 是唯一正确选择；用户猜测的 smf / music-theory 两个 crate 均被证伪。**

| crate | 版本 | 许可证 | 总/近期下载 | 仓库 | 真实用途 | 判定 |
|---|---|---|---|---|---|---|
| **midly** | 0.5.3 | **Unlicense**（公有领域奉献，极宽松） | 634K / 258K | negamartin/midly | 「Fast MIDI decoder and encoder both for .mid files and real-time MIDI events」 | ✅ 正解 [读到] |
| smf | 0.2.3 | MPL-2.0 | 590K / 64K | **oxidecomputer/smf** | 「Rust bindings for the **illumos SMF system**」（illumos 服务管理设施，**与 MIDI 无关**） | ❌ **证伪**：同名陷阱 [读到] |
| music-theory | **0.0.0** | None | 1002 / **2** | edwardgeorge/music-theory-rs | 「A library implementing music theory notions permitting no_std usage」 | ❌ **证伪**：0.0.0 占位包，近期下载仅 2，不可用 [读到] |

- **midly 一手能力（README 原文）**[读到] https://raw.githubusercontent.com/negamartin/midly/main/README.md
  - 「feature-complete MIDI decoder and encoder」；同时支持 **`.mid` 文件**与**实时 MIDI 包**（`Smf::parse` / `LiveEvent::parse`）。
  - **可选 `no_std` + 无 `alloc`** → 理论上可进 WASM/嵌入式（对本项目「Rust 内核同构上浏览器」友好）。
  - **零拷贝**（所有 MIDI 类型引用原 buffer）；大文件自动多线程。
  - 读写双向：`smf.save(...)` 可回写 .mid（谱面编辑后导出 MIDI 用得上）。
  - 速度自测（Linux x64，仅参考）：24MB 的 `Pi.mid` → **midly 60ms**（对比 rimd 20575ms / nom-midi 253ms）。[读到 README 基准表，非本机实测]
  - **注意**：midly 只做 MIDI 编解码，**不做乐理**（音名/音阶/和弦/调式）。乐理需另配（见下）。
- 来源：https://crates.io/api/v1/crates/midly ；https://crates.io/api/v1/crates/smf ；https://crates.io/api/v1/crates/music-theory

**JS 侧乐理：tonal 活跃且 MIT；teoria 已停滞。**

| 库 | 版本 | 许可证 | 最近修改 | 仓库 | 判定 |
|---|---|---|---|---|---|
| **tonal** | 6.7.0 | **MIT** | **2026-11-18**（极活跃） | tonaljs/tonal | ✅ 推荐：音名/音程/音阶/和弦/调式/罗马数字分析，TS 原生 [读到] |
| teoria | 2.5.0 | MIT | 2022-06-27（停滞 3 年+） | saebekassebil/teoria | ⚠️ 可用但陈旧，新项目优先 tonal [读到] |

- tonal 描述「tonaljs music theory library」，是 JS 生态事实标准乐理库（`Note`/`Interval`/`Scale`/`Chord`/`Key`/`RomanNumeral` 等子模块）。**指法/和弦命名/简谱音名换算**都靠它。[读到 npm + 转述其模块构成]
- 来源：https://registry.npmjs.org/tonal ；https://registry.npmjs.org/teoria

**分工建议**：Rust 内核用 **midly** 产出/解析 MIDI（note events）；前端用 **tonal** 做音名↔简谱数字、和弦识别、调式分析。乐理逻辑放前端（tonal 成熟）还是 Rust（需自写或找替代）取决于「指法算法在哪算」——见线索 8。**Rust 侧目前没有与 tonal 对等的成熟乐理 crate（music-theory 是占位包），这是 Rust 全栈方案的一个真实缺口。**[读到 + 推测]

### 线索 8：吉他指板/和弦/指法（fretboard svg；chord diagram；fingering algorithm）

**要分两层看：①「画指板/和弦图」的渲染库—— plentiful 且多 MIT；②「算出最优指法」的算法——稀缺、且大多无许可证。这是本线索最重要的区分。**

**① 渲染层（指板/和弦图 SVG/canvas，可直接借鉴）**[读到] GitHub search API
| 项目 | ★ | 许可证 | 说明 |
|---|---|---|---|
| acspike/ChordJS | 150 | **MIT** | HTML5 canvas 画吉他和弦图 |
| andygock/chordy-svg | 28 | **MIT** | Node 模块，生成 SVG 和弦图 |
| calinalexandru/chord-illustrator-js | 20 | **MIT** | SVG 库，画吉他**按弦手指位置** |
| willmcneilly/fretboarder | 5 | MIT | SVG 和弦指板图 |
| yaph/traste | 3 | MIT | JS 渲染 SVG 指板图 |
| **dsebastien/music-notation** | 3 | **MIT** | **和弦图 + 钢琴键盘 + 指板 + ChordPro**（一个库覆盖多种可视化，值得细看） |
| theriault/vue-fretboard | 21 | **None** | Vue SVG 指板（**无许可证，慎用**） |
| ptnghia-j/ChordMiniApp | 438 | MIT | 完整 App：和弦识别/节拍跟踪/吉他图（产品级参考） |

**② 指法算法层（核心难点：给一串音算出可弹的品位/手指分配）**[读到] GitHub search API
| 项目 | ★ | 许可证 | 说明 | 可用性 |
|---|---|---|---|---|
| **jgollub1/guitar_dp** | 6 | **MIT** | 「Determining optimal guitar fingerings via **Dynamic Programming**」 | ✅ **最干净的算法蓝本**，但**仅单音 + Python**（见下） |
| ConchordanceProject/Conchordance | 15 | **None** | 算吉他和弦及指法 | ⚠️ 无许可证 |
| tomcontileslie/ThatChord | 21 | **None** | 任意和弦/任意乐器的按法 | ⚠️ 无许可证 |
| Muzkaw/GuitarChordz | 9 | **None** | 列出任意和弦的所有可能指法 | ⚠️ 无许可证 |
| nogilnick/combinochord | 4 | **None** | Java 搜索吉他和弦指法 | ⚠️ 无许可证 |
| chnor/Fingering | 4 | **None** | 吉他最优指法 | ⚠️ 无许可证 |
| knoguchi/fretpath | 5 | **GPL-3.0** | MuseScore 4.4+ 可弹指法 | ⚠️ GPL（SaaS 服务端用尚可，分发慎） |

**③ 音频/MIDI→吉他谱 产品（端到端参考）**[读到]
- rayBastard/tabforge（7★ **MIT**）：「Turn any audio track into playable guitar tabs and sheet music」——与本产品目标几乎重合，MIT，值得拆解其指法/把位逻辑。
- maikully/tablator（3★ **MIT**）：Webapp，把音符序列/MIDI 转吉他谱。

**关键判断与风险**：
1. **渲染不是问题**：MIT 的 SVG/canvas 指板与和弦图库充足，前端直接借（chordy-svg / ChordJS / chord-illustrator-js）。
2. **「每音指法」≠「和弦指法」**：上述算法库多数是**和弦形状搜索**（给定和弦名→按法）。本产品要对**转录出的任意复调旋律逐音**给指法，更接近 **guitar_dp 的序列 DP**。**guitar_dp 一手 README 已读**[读到] https://cdn.jsdelivr.net/gh/jgollub1/guitar_dp@master/README.md ：
   - 原文「**Currently supports monophonic midi files.** Input a desired melody and the solver will generate a fretboard path via a dynamic programming algorithm.」→ **只支持单音旋律，不支持复调**。
   - DP 思路（原文）：相邻两音，各用 4 指（食指→小指）之一弹奏，累计「到上一音/指组合的最小代价路径 + 转移代价」，递归求出整段旋律的最优指板路径。代价函数可在 `guitar_util.py` 改。
   - **实现是 Python + Flask**（`pip install -r requirements.txt` / `flask run` / `guitar_util.py`），**不是 Rust/JS**。→ 要用进 Rust 内核或 TS 前端，**需移植该 DP**（MIT 允许），且**复调需自行扩展**（多音同时按的弦/品/指约束）。
   - 结论：guitar_dp 是**思路与代价建模的最佳 MIT 蓝本**，但「单音→复调」「Python→Rust/TS」两道扩展都得自做。
3. **许可证雷区**：指法算法层 **6/7 个仓库无许可证（None）**——默认版权保留，**不可直接复制代码**，只能参考思路后自写。务必只搬 MIT 的 guitar_dp / tabforge / tablator 代码。[读到]
4. 复调吉他指法（同时多音）比单音旋律更难，开源实现多为单音/和弦；**复调逐音指法的现成 MIT 实现本轮未找到**，可能需自研 DP。[推测/查无现成]
- 来源：https://api.github.com/search/repositories?q=fretboard / chord / fingering（sort=stars）；各项目仓库页。

### 线索 9：钢琴键位可视化（react-piano；keyboard svg/highlight）

**结论：react-piano（MIT，319★）是首选，且其 API 恰好满足本产品「高亮转录音 + 标指法 + 接示范音」三件事。一手 README 已证实。**

| 项目 | ★ | 许可证 | 说明 |
|---|---|---|---|
| **kevinsqi/react-piano** | 319 | **MIT**（README 原文「## License / MIT」） | 「An interactive piano keyboard for React」 |
| tigranpetrossian/klavier | 7 | MIT | 轻量交互式钢琴键盘（React） |
| isunjn/pianoo | 10 | MIT | 用电脑键盘弹钢琴 |
| ashleymays/piano-keyboard-simulator | 6 | MIT | 键盘/鼠标弹奏模拟 |
| dsebastien/music-notation | 3 | MIT | 和弦图+钢琴+指板（多合一，见线索 8） |
| seehiong/noteflow | 197 | **None** | Web 音乐 IDE+合成器（无许可证，仅参考） |
| xeoneux/pianoforte | 23 | **None** | 「Synthesia for Everyone」（无许可证） |

**react-piano 一手能力（README 原文，逐条对应产品需求）**[读到] https://cdn.jsdelivr.net/gh/kevinsqi/react-piano@master/README.md
- **高亮键位 = `activeNotes` prop**：「An array of MIDI numbers, e.g. `[44, 47, 54]`, which allows you to programmatically play notes on the piano.」→ **把转录出的 MIDI 音号塞进 `activeNotes` 即高亮**，正是「钢琴键位高亮」所需。
- **键上标指法/标签 = `renderNoteLabel`**：`({ keyboardShortcut, midiNumber, isActive, isAccidental }) => node` → 可在键上渲染自定义内容（如指法编号/音名/简谱数字）。
- **示范音 = `playNote`/`stopNote`（必填）**：「react-piano **does not implement audio playback** ... you have to implement it with `playNote` and `stopNote` props」。README 明确推荐配 **danigb/soundfont-player** 播放真实采样（官方 demo 即如此）。→ **react-piano + soundfont-player 是官方背书组合**（两者均 MIT）。
- **录音/回放**：`onPlayNoteInput`/`onStopNoteInput` 记录弹奏，再用 `activeNotes` 回放。
- **样式可定制**：CSS `.ReactPiano__Key--active`（改高亮色）、`.ReactPiano__Key--accidental`（黑键）等。
- `noteRange={{first, last}}`（MIDI 号区间）、`MidiNumbers.fromNote('c3')`、`KeyboardShortcuts`。
- **含义**：钢琴可视化几乎零自研——借 react-piano 渲染 + 高亮 + 标签，音频接 soundfont-player，指法数字用 renderNoteLabel 画。**这是所有可视化需求里最成熟、最省事的一块。**
- 来源：https://api.github.com/search/repositories?q=piano（sort=stars）；https://cdn.jsdelivr.net/gh/kevinsqi/react-piano@master/README.md（jsDelivr 镜像 GitHub raw，本轮 raw.githubusercontent.com 不可达时的有效一手替代）

### 线索 10：整体可借鉴开源产品（audio-to-score web；AMT web app；sheet music editor web）

**按四层归类：A 转录模型/内核 · B 端到端产品 · C 五线谱渲染 · D 简谱渲染（产品硬需求、库最稀缺）。许可证陷阱集中标注。**

**A. 转录模型/内核（audio→MIDI）**[读到] GitHub search API + PyPI
| 项目 | ★ | 许可证 | 说明 / 对本项目价值 |
|---|---|---|---|
| **spotify/basic-pitch** | 6095 | **Apache-2.0** | **基石模型**：轻量 CNN，复调、乐器无关、带 pitch bend；**提供 ONNX**（Windows 默认）→ tract/ort 可加载。详见下方一手能力。 |
| **spotify/basic-pitch-ts** | 366 | **Apache-2.0** | **官方 TS 移植**，可跑浏览器/node（TF.js）→「浏览器端转录」的现成官方路径（与 Rust 内核解耦）。 |
| Yujia-Yan/Transkun | 529 | MIT | 「Audio-to-Midi Automatic **Piano** Transcription」——钢琴专项 AMT，钢琴精度参考。 |
| jsleep/wav2mid | 325 | MIT | 「Automatic Music Transcription with Deep Neural Networks」。 |
| kiri603/To-Sheet-Music-Skill | 240 | MIT | 「mixed song recordings → playable [sheet]」——歌曲→谱端到端。 |
| Agerrr/Automated_Music_Transcription | 127 | MIT | 复调音乐文件转录。 |
| 310hz/amt-apc | 87 | MIT | 「Automatic Piano Cover by Fine-Tuning an AMT」——钢琴改编。 |
| sony/hFT-Transformer | 121 | **NOASSERTION** | Pytorch AMT；**许可证未声明，慎用**。 |
| BreezeWhite/...Semantic-Segmentation | 152 | **GPL-3.0** | 语义分割 AMT；GPL。 |
| **luoyily/MoeMusicTranscription** | 83 | **AGPL-3.0** | ⚠️ **AGPL！网络服务即触发源码公开义务**——SaaS 产品**强烈避开**（比 GPL 更严）。 |

**basic-pitch 一手能力（PyPI README 原文，决定转录架构）**[读到] https://pypi.org/project/basic-pitch/
- 版本 **0.4.0**，「Copyright 2022 Spotify AB」，**Apache License 2.0**。
- 「lightweight yet powerful audio-to-MIDI converter with **pitch bend detection**」；「**multipitch support** ... **generalize across instruments** ... note accuracy competes with much larger ... AMT systems」。
- 「**instrument-agnostic and supports polyphonic instruments** ... **works best on one instrument at a time**」→ ⚠️ **关键限制：吉他+钢琴同时混奏时精度可能下降**（最佳是单乐器）。本产品首发吉他+钢琴复调，需实测混奏表现。
- **模型格式**：「original TensorFlow model and ... converted to **CoreML, TensorFlowLite, and ONNX**」；默认加载序 TF→CoreML→TFLite→**ONNX**（Windows 默认 ONNX）。→ **Rust 内核（tract/ort）可直接吃 ONNX 模型**。
- **输入**：mp3/ogg/wav/flac/m4a（经 librosa）；**强制 downmix 单声道**；**重采样到 22050 Hz**；「can process **any size or length** ... recommend **streaming** ... windows of audio at a time」→ **几十 MB 导入靠分窗流式处理**（与产品需求吻合）。
- **输出**：MIDI（含 pitch bend）、note events CSV、raw model NPZ；`--sonify-midi` 可顺带渲染 .wav（示范音另一来源）。
- 论文：ICASSP 2022「A Lightweight Instrument-Agnostic Model for Polyphonic Note Transcription and Multipitch Estimation」arxiv.org/abs/2203.09893。
- 衍生：DamRsn/NeuralNote（VST 版）。

**B. 端到端产品（最接近本产品形态，可拆架构）**[读到]
| 项目 | ★ | 许可证 | 说明 |
|---|---|---|---|
| **Oh-Sheet-Team/oh-sheet** | 400 | **MIT** | 「Turn any song into playable **piano sheet music**. Paste a YouTube...」——**与本产品目标最重合的 MIT 产品**，首选拆解对象。 |
| ptnghia-j/ChordMiniApp | 438 | MIT | 和弦识别/节拍跟踪/吉他图（完整 App）。 |
| rayBastard/tabforge | 7 | MIT | 「audio track → playable **guitar tabs and sheet music**」（吉他端到端，见线索 8）。 |
| maikully/tablator | 3 | MIT | notes/MIDI → 吉他谱 Webapp。 |

**C. 五线谱渲染（score engraving）**[读到] npm + GitHub search
| 项目 | 版本/★ | 许可证 | 说明 |
|---|---|---|---|
| **vexflow** | 5.2.0（npm，2026-11-17 活跃） | **MIT** | 「rendering music notation **and guitar tablature**」——**五线谱 + 吉他 TAB 一体**，吉他首发首选。 |
| **opensheetmusicdisplay（OSMD）** | 2.3.1（npm，2026-11-12 活跃） | **BSD-3-Clause** | 「displaying **MusicXML** based on VexFlow」——MusicXML→五线谱，钢琴谱首选；底层即 vexflow。 |
| rism-digital/verovio | 979★ | **LGPL-3.0** | 「Music notation engraving for **MEI** with MusicXML」——最强雕版引擎，有 WASM 构建（浏览器常用）；**LGPL copyleft**。 |
| music-comp/verovioxide | 2★ | Apache-2.0 | 「**Safe Rust bindings** to the Verovio ... engraving library」——Rust 侧调 verovio（小众）。 |
| kpaede/Verovio-Music-Renderer | 35★ | MIT | Obsidian 插件，渲染/播放/编辑 verovio（集成参考）。 |

- **取舍**：要宽松许可证 + 吉他 TAB → **vexflow（MIT）**；要 MusicXML  interchange + 钢琴谱 → **OSMD（BSD-3）**；要最强雕版/MEI 且能接受 LGPL → **verovio**（动态链接/独立进程可缓解 copyleft，但需法务确认）。**谱面编辑**（改音高/时值/删音）三者都偏「渲染」，编辑交互需自建于渲染层之上（OSMD/vexflow 提供音符对象模型可操作）。[读到描述 + 推测编辑适配]

**D. 简谱渲染（jianpu）——产品硬需求，开源最薄弱**[读到] GitHub search API
| 项目 | ★ | 许可证 | 说明 / 可用性 |
|---|---|---|---|
| **flufy3d/JianpuRender** | 16 | **Apache-2.0** | 「lightweight **TypeScript** library that renders Jianpu」——**最干净可借的简谱渲染（TS+宽松许可）**。 |
| felixhao28/react-jianpu | 84 | **None** | 「numbered music notation renderer (JianPu 简谱)」——**最流行但无许可证，不可直接搬代码**。 |
| madderscientist/jpFun | 36 | Apache-2.0 | 简谱的「functional markup language」（标记语言→谱）。 |
| xPanZuo/x-Vacle | 23 | **OFL-1.1** | 简谱**字体**（OFL 宽松，可用作字形）。 |
| Akane0721/OrpheusNet | 40 | MIT | 简谱 **OMR（光学识别）**，非渲染（方向相反）。 |
| m-july/NMNR | 5 | None | 简谱渲染器（无许可证）。 |
| Mind-Ext/MuseScore-Integer-Notation | 15 | GPL-3.0 | MuseScore 简谱插件。 |
| acow/EasyJianpuPlugin | 11 | GPL-3.0 | MuseScore 数字谱插件。 |

- **关键判断**：**简谱没有像 vexflow/OSMD 那样成熟、宽松、活跃的标准库**。可借的宽松实现仅 **flufy3d/JianpuRender（Apache-2.0，16★）** 与 **jpFun（Apache-2.0）**，流行度最高的 react-jianpu **无许可证**。**简谱渲染大概率需自研/深度改造**（用 x-Vacle OFL 字体 + 自绘，或移植 JianpuRender）。这是产品「五线谱+简谱」双谱承诺里**工程量与风险最高的一块**。[读到 + 推测]

**许可证陷阱汇总（详见 §4）**：AGPL-3.0（MoeMusicTranscription，SaaS 即开源）> GPL-3.0（webaudiofont / BreezeWhite / verovio(LGPL) / 多个 MuseScore 插件）> NOASSERTION（sony/hFT-Transformer）> None（react-jianpu / 多数指法算法库 / mrahtz KS）。**搬代码前逐个核许可证。**
- 来源：https://api.github.com/search/repositories?q=amt / basic-pitch / verovio / jianpu（sort=stars）；https://pypi.org/project/basic-pitch/ ；https://registry.npmjs.org/vexflow ；/opensheetmusicdisplay

### 线索 11：Rust↔TS 类型单一事实来源（ts-rs；schemars→JSON Schema→TS）

**结论：ts-rs 成熟、MIT、活跃，是「Rust 定义类型 → 自动导出 .ts」的首选；schemars 是另一条「Rust → JSON Schema → TS」的路。两者可共存。**

| crate | 版本 | 许可证 | 总/近期下载 | 仓库 | 机制 |
|---|---|---|---|---|---|
| **ts-rs** | **12.0.1** | **MIT** | 23.9M / 11.1M | Aleph-Alpha/ts-rs | `#[derive(TS)]` 直接生成 TypeScript 类型 [读到] |
| schemars | 1.2.3 | MIT | 665M / 257M | GREsau/schemars | 生成 **JSON Schema**，再经工具转 TS [读到] |

- **ts-rs 一手用法（README 原文）**[读到] https://github.com/Aleph-Alpha/ts-rs（WebFetch 全文已存本地）
  ```rust
  #[derive(ts_rs::TS)]
  #[ts(export)]
  struct User { user_id: i32, first_name: String, last_name: String }
  ```
  跑 `cargo test` 即导出 `bindings/User.ts`：
  ```ts
  export type User = { user_id: number, first_name: string, last_name: string, };
  ```
  - 支持：struct→type、enum→union、泛型、**默认与 serde 兼容**（`#[serde(rename_all)]` 等会被尊重）、多文件 import。
  - 环境变量：`TS_RS_EXPORT_DIR`（导出目录）、`TS_RS_LARGE_INT`（i64/u64→`bigint` 而非 `number`，避免 JS 精度丢失）。
  - API：`TS::export_all()` / `export()` / `export_to_string()`。
  - **版本 12.x = 已迭代多年、生产可用**（不是 0.x 玩具）；近期下载 11M 量级证明广泛使用。
- **schemars 路线**：`#[derive(JsonSchema)]` → JSON Schema → 用 `json-schema-to-typescript` 等转 TS。优势是 Schema 还能用于**校验/文档/OpenAPI**；劣势是多一道转换、类型不如 ts-rs 直生贴近。schemars 下载量极大（665M）但因它是 serde 生态通用件，不专为 TS。[读到 crates.io + 转述其用途]
- **对本项目的意义**：转录结果（note events / 谱面 / 指法）的**数据结构在 Rust 内核定义一次**，ts-rs 自动导出前端 TS 类型 → 前后端契约单一事实来源，避免手写两份漂移。**强烈推荐 ts-rs**（MIT、与 axum/serde 同生态）。
- 来源：https://crates.io/api/v1/crates/ts-rs ；https://crates.io/api/v1/crates/schemars ；https://github.com/Aleph-Alpha/ts-rs

---

## 4. 许可证对照表

**许可证风险分级（对本闭源 SaaS 产品）**：
- 🟢 **宽松**（可商用/闭源/SaaS，仅需保留署名与许可声明）：MIT、Apache-2.0、BSD-3、Unlicense、OFL-1.1（字体）。
- 🟡 **文件级 copyleft**（修改该文件本身需开源，**链接不传染**）：MPL-2.0。
- 🟠 **库级 copyleft**（动态链接/独立进程可缓解，静态链接或修改库需开源）：LGPL-3.0、LGPL-2.1。
- 🔴 **强 copyleft**（衍生作品整体须开源）：GPL-3.0。
- ⛔ **网络 copyleft**（**SaaS 通过网络提供服务即触发源码公开义务**，比 GPL 更严）：AGPL-3.0。
- ⚫ **无许可证**（None/NOASSERTION）：默认版权保留，**不可复制代码**，仅可参考思路后自写。

| 组件 | 许可证 | 级 | 一手来源 | 备注 |
|---|---|---|---|---|
| axum | MIT | 🟢 | crates.io | |
| actix-web | Apache-2.0 | 🟢 | crates.io | |
| wasm-bindgen / wasm-pack / trunk | MIT OR Apache-2.0 / Apache-2.0 | 🟢 | crates.io / GitHub | |
| rustfft 6.4.1 | MIT OR Apache-2.0 | 🟢 | crates.io | WASM SIMD 有 trap 坑 |
| **tract / tract-onnx 0.23.10** | MIT OR Apache-2.0 | 🟢 | crates.io + README | 纯 Rust，WASM 可 |
| **ort 2.0.0-rc.15** | MIT OR Apache-2.0 | 🟢 | crates.io | **仍 RC**；原生 C++ 链接 |
| onnxruntime-web 1.31.1 | MIT | 🟢 | npm | 浏览器 ONNX 官方 |
| **symphonia 0.6.1** | **MPL-2.0** | 🟡 | LICENSE 原文 | 文件级 copyleft；**无 opus** |
| **ffmpeg（源码默认）** | **LGPL-2.1+** | 🟠 | LICENSE.md 原文 | `--enable-gpl` 才变 GPL |
| **ffmpeg（本机二进制 9.0.2）** | **GPL-3.0+** | 🔴 | `ffmpeg -buildconf` | 含 `--enable-gpl --enable-version3 --enable-libopus`；**SaaS+子进程调用一般不传染**[转述] |
| midly 0.5.3 | **Unlicense** | 🟢 | crates.io | 公有领域奉献 |
| smf 0.2.3 | MPL-2.0 | 🟡 | crates.io | **illumos SMF，非 MIDI** |
| music-theory 0.0.0 | None | ⚫ | crates.io | **占位包，不可用** |
| rodio 0.23.0 / kira 0.12.6 | MIT OR Apache-2.0 | 🟢 | crates.io | 原生播放，非浏览器 |
| **ts-rs 12.0.1** | MIT | 🟢 | crates.io + GitHub | |
| schemars 1.2.3 | MIT | 🟢 | crates.io | |
| tonal 6.7.0 / teoria 2.5.0 | MIT | 🟢 | npm | tonal 活跃，teoria 停滞 |
| **Tone.js 15.1.22** | MIT | 🟢 | npm | PluckSynth=Karplus-Strong |
| soundfont-player 0.12.0 | MIT | 🟢 | npm | |
| **webaudiofont 3.0.4** | **GPL-3.0-or-later** | 🔴 | npm | **避开** |
| @tonejs/midi 2.0.28 | MIT | 🟢 | npm | |
| **vexflow 5.2.0** | MIT | 🟢 | npm | 五线谱+TAB |
| **OSMD 2.3.1** | BSD-3-Clause | 🟢 | npm | MusicXML |
| **verovio** | **LGPL-3.0** | 🟠 | GitHub | 最强雕版；动态链接/独立进程缓解 |
| verovioxide | Apache-2.0 | 🟢 | GitHub | Rust verovio 绑定 |
| **basic-pitch / basic-pitch-ts** | **Apache-2.0** | 🟢 | PyPI 原文 / GitHub | 「Copyright 2022 Spotify AB」 |
| Transkun / wav2mid / oh-sheet / tabforge / tablator | MIT | 🟢 | GitHub | |
| **guitar_dp** | MIT | 🟢 | GitHub | 单音 DP，Python |
| **react-piano** | MIT | 🟢 | README 原文 | |
| chordy-svg / ChordJS / chord-illustrator-js | MIT | 🟢 | GitHub | |
| **JianpuRender / jpFun** | Apache-2.0 | 🟢 | GitHub | 简谱 |
| x-Vacle（简谱字体） | OFL-1.1 | 🟢 | GitHub | 字体宽松 |
| **gleitz/midi-js-soundfonts（仓库）** | MIT | 🟢 | GitHub | **底层采样 FluidR3_GM/MusyngKite 许可证待验** |
| **react-jianpu** | **None** | ⚫ | GitHub | 84★ 但无许可证 |
| mrahtz/javascript-karplus-strong | **None** | ⚫ | GitHub | 305★ 但无许可证 |
| Conchordance / ThatChord / GuitarChordz / combinochord / Fingering | **None** | ⚫ | GitHub | 指法算法，多无许可证 |
| noteflow / pianoforte / vue-fretboard | **None** | ⚫ | GitHub | |
| fretpath / BreezeWhite-Semantic-Segmentation / MuseScore 简谱插件 | **GPL-3.0** | 🔴 | GitHub | |
| sony/hFT-Transformer | **NOASSERTION** | ⚫ | GitHub | 许可证未声明 |
| **luoyily/MoeMusicTranscription** | **AGPL-3.0** | ⛔ | GitHub | **SaaS 即触发开源，强烈避开** |

**核心提示**：
1. 推荐主栈（axum/tract/basic-pitch/ts-rs/midly/tonal/Tone.js/vexflow/OSMD/react-piano/chordy-svg/JianpuRender）**全 🟢 宽松**，可闭源 SaaS。
2. **三个 copyleft 触点**：ffmpeg 本机二进制 GPL（子进程+SaaS 缓解）、symphonia MPL（文件级，宽松）、verovio LGPL（若用，动态链接/独立进程）。
3. **两个必须避开**：webaudiofont（GPL）、MoeMusicTranscription（**AGPL，SaaS 即开源**）。
4. **大量指法/简谱/KS 库无许可证（⚫）**——只搬 MIT/Apache 的（guitar_dp、JianpuRender、chordy-svg），其余仅参考思路。
5. **soundfont 采样音频许可证未核实**——发布前必须查 FluidR3_GM/MusyngKite 原始许可与署名。

## 5. 可借鉴项目清单

**按产品需求排序的「借什么」清单（全 🟢 宽松许可证优先；⚫ 无许可证者仅参考思路）。**

| 优先级 | 项目 | 许可证 | 借什么 |
|---|---|---|---|
| ★★★ | **spotify/basic-pitch** | Apache-2.0 | **转录基石**：ONNX 模型直接喂 tract/ort；分窗流式处理长音频；note events→MIDI 逻辑 |
| ★★★ | **Oh-Sheet-Team/oh-sheet** | MIT | **最接近的端到端产品**（song→piano sheet）：拆其「上传→转录→谱面」架构与 UX |
| ★★★ | **vexflow** | MIT | 五线谱 + **吉他 TAB** 渲染（吉他首发刚需）；音符对象模型供谱面编辑 |
| ★★★ | **kevinsqi/react-piano** | MIT | 钢琴键位：`activeNotes` 高亮转录音、`renderNoteLabel` 标指法、`playNote/stopNote` 接示范音 |
| ★★★ | **ts-rs** | MIT | Rust 内核类型→前端 TS 单一事实来源 |
| ★★☆ | **OSMD** | BSD-3 | MusicXML→五线谱（钢琴谱/interchange）；底层即 vexflow |
| ★★☆ | **flufy3d/JianpuRender** | Apache-2.0 | **简谱渲染最干净可借的 TS 库**（需评估覆盖度，大概率深改/自研） |
| ★★☆ | **Tone.js** | MIT | 示范音框架：Sampler 播 soundfont + **PluckSynth（Karplus-Strong）吉他** + Transport 调度回放 |
| ★★☆ | **danigb/soundfont-player** | MIT | 轻量 soundfont 加载播放（react-piano 官方背书组合） |
| ★★☆ | **jgollub1/guitar_dp** | MIT | **吉他指法 DP 蓝本**：代价建模/转移思路；**需 Python→Rust/TS 移植 + 单音→复调扩展** |
| ★★☆ | **andygock/chordy-svg** / acspike/ChordJS / chord-illustrator-js | MIT | 吉他指板/和弦图 SVG/canvas 渲染 |
| ★★☆ | **midly** + **tonal** | Unlicense / MIT | Rust MIDI 编解码 + JS 乐理（音名↔简谱数字、和弦/调式） |
| ★☆☆ | **spotify/basic-pitch-ts** | Apache-2.0 | 浏览器端「短音频即时预览」官方 TS 路径（与 Rust 内核解耦） |
| ★☆☆ | **Yujia-Yan/Transkun** | MIT | 钢琴专项 AMT，钢琴精度对照/备选模型 |
| ★☆☆ | **rayBastard/tabforge** / maikully/tablator | MIT | 音频/MIDI→吉他谱端到端，指法/把位逻辑参考 |
| ★☆☆ | **xPanZuo/x-Vacle** | OFL-1.1 | 简谱**字体**（自绘简谱时的字形） |
| ★☆☆ | **madderscientist/jpFun** | Apache-2.0 | 简谱标记语言（数据模型参考） |
| ★☆☆ | **dsebastien/music-notation** | MIT | 和弦图+钢琴+指板多合一（小而全的可视化参考） |
| ★☆☆ | **gleitz/midi-js-soundfonts** | MIT（仓库） | GM 预渲染音色（piano/guitar 采样）；**采样许可证待验** |
| 参考 | rism-digital/verovio | LGPL-3.0 | 最强雕版/MEI（若接受 LGPL，动态链接/独立进程） |
| ⚫ 仅思路 | felixhao28/react-jianpu（84★）/ mrahtz/javascript-karplus-strong（305★）/ Conchordance / ThatChord | **None** | 简谱/KS/指法思路——**无许可证，不可搬代码** |

**借鉴策略**：先用 **oh-sheet** 定架构骨架，**basic-pitch ONNX + tract** 做转录内核，**vexflow + react-piano + chordy-svg** 拼可视化，**JianpuRender + 自研** 补简谱，**guitar_dp DP 移植** 做指法，**Tone.js/soundfont-player** 做示范音，**ts-rs** 贯通类型。**简谱与复调指法是两处必须自研/深改的硬骨头。**

## 6. 风险与未解问题

**按严重度排序。状态：🔴 阻塞性需先验 / 🟡 工程风险有缓解 / 🔵 待核实细节。**

| # | 风险/未解 | 影响 | 缓解 / 下一步 | 状态 |
|---|---|---|---|---|
| 1 | **ort 仍 RC（2.0.0-rc.15）+ 中文路径 C++ 构建未验** | 原生 ONNX Runtime 在 `F:\自动编码器` 的 build-script 编译本机未实测（00 报告：纯 Rust 通过，C 依赖 crate 未验） | **首选 tract（纯 Rust，无原生构建脚本，中文路径安全）**；若用 ort 需先在中文路径试编译 | 🔴 |
| 2 | **tract 跑 basic-pitch ONNX 的算子覆盖/精度未验** | tract 算子集可能不全覆盖 basic-pitch；精度/速度未量 | 本机已装 onnxruntime/torch，可做**一次性精度探针**（只读调研未跑）；tract 加载 ONNX 实测 | 🔴 |
| 3 | **basic-pitch 复调吉他+钢琴混奏精度未量** | 一手「works best on one instrument at a time」→ 混奏可能降精度，影响首发承诺 | 用真实吉他+钢琴混奏样本实测；必要时分轨/单乐器分别转录 | 🔴 |
| 4 | **简谱无成熟宽松活跃标准库** | 「五线谱+简谱」双谱承诺里简谱需要自研/深改 | JianpuRender（Apache-2.0，16★）评估覆盖度；x-Vacle（OFL）字体 + 自绘 | 🟡 |
| 5 | **复调吉他指法无现成 MIT 实现** | guitar_dp 仅**单音 + Python**；复调逐音指法需自研 | 移植 guitar_dp DP 思路到 Rust/TS，扩展复调约束（弦/品/指 simultaneous） | 🟡 |
| 6 | **symphonia 无 opus** | MediaRecorder→webm/opus 纯 Rust 解不了 | **AudioWorklet→PCM/WAV**（symphonia WAV=Excellent）或 ffmpeg 子进程（含 libopus） | 🟡 已有解 |
| 7 | **WASM 线程需 COOP/COEP 跨源隔离** | 与外部 soundfont/CDN 资源冲突（须 CORS/CORP 头） | 主转录服务端规避；浏览器端若用线程，soundfont 改自托管同源 | 🟡 |
| 8 | **wasm32 编译未实测** | tract/symphonia/rustfft 编 wasm32-unknown-unknown 本机未验（wasm32 可下载未装） | 补装 target 后实测（**只读调研未装**） | 🔵 |
| 9 | **soundfont 采样许可证未核实** | FluidR3_GM/MusyngKite 原始许可与署名要求未读 | 发布前查 gleitz 仓库 README/采样来源许可（本轮 jsDelivr 未索引、raw 不可达） | 🔵 |
| 10 | **大量指法/简谱/KS 库无许可证（None）** | 不可复制代码 | 只搬 MIT/Apache（guitar_dp/JianpuRender/chordy-svg），其余仅参考思路 | 🟡 已规避 |
| 11 | **AGPL 陷阱（MoeMusicTranscription）** | SaaS 即触发源码公开 | **避开**；选 basic-pitch（Apache）/Transkun（MIT） | 🟡 已规避 |
| 12 | **谱面编辑交互需自建** | vexflow/OSMD/verovio 偏渲染，改音高/时值/删音的编辑层无现成 | 在渲染库音符对象模型上自建编辑交互 | 🟡 |
| 13 | **Rust 侧无成熟乐理 crate** | music-theory=0.0.0 占位；乐理缺口 | 乐理放前端 tonal（MIT）；或 Rust 自写 | 🟡 |
| 14 | **axum DefaultBodyLimit 默认 2MB 待验** | 几十 MB 上传需显式调高 | 读 axum 源码原文复核（本轮 raw 404）；`DefaultBodyLimit::max(...)` | 🔵 |
| 15 | **.wasm 体积未量** | tract/ort-web/onnxruntime-web 的 .wasm 字节数无出处 | 实测构建产物（只读未构建）；不写死数字 | 🔵 |
| 16 | **WASM SIMD 浏览器支持一手未复核** | 本轮搜索只回 CSDN 二手，「Safari 不支持」疑过时 | caniuse/webassembly.org 一手复核（Safari 16.4+ 疑已支持） | 🔵 |
| 17 | **wasm-bindgen-rayon README / web-sys MediaRecorder feature 未读** | GitHub API 限流 / docs.rs 未查 | 限流恢复后补读 | 🔵 |
| 18 | **ffmpeg GPL「子进程+SaaS 不传染」是法律转述** | 非一手判例 | 法务确认；或改用 LGPL 构建/纯 Rust symphonia（非 opus） | 🔵 |

**最大三个风险（需要最先验证）**：① tract/ort 在中文路径能否编译并跑通 basic-pitch ONNX（#1+#2）；② basic-pitch 对吉他+钢琴复调混奏的实际精度（#3）；③ 简谱与复调指法两处自研工程量（#4+#5）。**这三者决定产品可行性，本轮只读调研均未实测。**

## 7. 推测清单

**所有 [推测]/[转述] 项汇总（非一手证实，需后续验证）。一手 [读到] 项不在此列。**

| 推测/转述 | 内容 | 如何证实 |
|---|---|---|
| [论证] | 主转录服务端比浏览器端更省工程、更稳、更一致 | 依据线索 2/3/10 一手事实推断；实测两端长音频表现 |
| [推测] | tract 能完整跑 basic-pitch ONNX 且精度足够 | tract 加载该 ONNX 实测算子覆盖与输出 |
| [推测] | 简谱大概率需自研/深改 | 评估 JianpuRender 覆盖度后定 |
| [推测] | 复调吉他指法需自研 DP（无现成 MIT） | 扩展 guitar_dp 到复调验证 |
| [推测] | 谱面编辑层需在渲染库上自建 | 查 vexflow/OSMD 编辑 API 深度 |
| [待验/推测] | .wasm 体积数 MB~十几 MB 量级；basic-pitch ONNX 数 MB~数十 MB | 实测构建产物/模型文件字节数 |
| [待验] | WASM SIMD 现代 Chrome/Firefox/Safari 均支持（Safari 16.4+） | caniuse / webassembly.org 一手 |
| [待验] | axum DefaultBodyLimit 默认 2MB | 读 axum 源码原文 |
| [转述/待验] | web-sys 覆盖 MediaRecorder/AudioWorklet（具体 feature flag） | docs.rs web-sys 原文 |
| [转述] | cpal/rodio/kira 是原生音频 I/O，非浏览器 | crates.io/docs.rs 原文 |
| [转述] | MediaRecorder 默认音频 webm/opus（Chrome/Firefox） | 逐浏览器 isTypeSupported 实测 |
| [转述/常识] | AudioContext.sampleRate 常 44100/48000 Hz | 实测设备 |
| [转述/法律常识] | ffmpeg 子进程 + SaaS 不构成 GPL 分发/传染 | 法务确认/一手判例 |
| [转述] | ScriptProcessorNode 在主线程处理（故 glitch） | MDN AudioWorklet 指南对比原文 |
| [待验] | wasm-bindgen-rayon 把 rayon 搬 WASM 的具体用法 | GitHub API 限流恢复后读 README |
| [待验] | gleitz soundfont 底层采样（FluidR3_GM/MusyngKite）许可证 | 读仓库 README/采样来源许可 |

**纪律说明**：本报告性能/体积数字凡未读到出处者一律标 [待验]，不写死；许可证均读原文或 registry 元数据；查不到的写「查无此事/未找到」。本轮 raw.githubusercontent.com 中途不可达、GitHub core API 限流，部分一手改用 **jsDelivr 镜像**（react-piano/guitar_dp README、Tone.js PluckSynth 源码）与 **registry.npmjs.org / crates.io / PyPI / MDN** 取得，均已标注来源。