# 本机环境实测记录

测量日期：2026-11-18。本文件只记录**当场量到的事实**，不含推测。每条都附测量方式，便于复现与复核。
推测与未验事项单独列在最后一节，不与实测混写。

---

## 1. Rust 工具链

| 项 | 实测值 | 测量方式 |
|---|---|---|
| rustc | 1.98.1 (48a229cea 2026-09-01) | `rustc --version` |
| cargo | 1.98.1 (797e8a9bc 2026-08-05) | `cargo --version` |
| rustup | 1.29.1 | `rustup --version` |
| 已安装 target | 仅 `x86_64-pc-windows-msvc` | `rustup target list --installed` |

**wasm32 target 未安装，但可下载。** `rustup target list` 列出以下可安装项：
`wasm32-unknown-emscripten`、`wasm32-unknown-unknown`、`wasm32-wasip1`、`wasm32-wasip1-threads`、`wasm32-wasip2`、`wasm32v1-none`。

## 2. cargo 依赖源连通性

| 端点 | 结果 | 备注 |
|---|---|---|
| `https://crates.io/api/v1/crates/tract`（无 User-Agent） | **HTTP 403** | 缺 UA 导致，不是网络封锁 |
| `https://crates.io/api/v1/crates/tract`（带 UA） | **HTTP 200** | 加 `-A "qoder-research/1.0"` 即通 |
| `https://index.crates.io/config.json` | **HTTP 200** | 返回 `{"dl":"https://static.crates.io/crates","api":"https://crates.io"}` |
| `https://static.crates.io/crates/serde/serde-1.0.219.crate` | **HTTP 200** | 实际 crate 下载可用 |
| `https://static.rust-lang.org/dist/channel-rust-stable.toml` | **HTTP 200** | rustup 补装 target 可用 |

**结论：cargo 拉依赖与补装 target 的通路都是通的。** 先前那次 403 是探针缺 User-Agent，属探针自身缺陷，已排除。

## 3. 中文路径下的 cargo 编译（承重问题）

工作目录是 `F:\自动编码器`（含中文）。上一个工程（鸿蒙 SimLab）曾实测 hvigor 拒绝非 ASCII 路径，
所以本项目必须先量清楚 cargo 是否同样受限，再决定工程放哪。

### 3.1 第一轮探针失败 —— 是探针自己写错，不是环境问题

记录在此以免将来误引：

- ASCII 组：`cargo new` 生成的 `Cargo.toml` **已自带 `[dependencies]` 段**，探针又用 `printf` 追加了一个，
  导致 `error: duplicate key --> Cargo.toml:8:2`。**这是探针缺陷。**
- 中文组：包名取成 `.rustprobe-cn`，以点开头，cargo 报
  `invalid character '.' in package name ... the first character must be a Unicode XID start character`。
  **这也是探针缺陷**（需 `--name` 覆盖）。

两组都 exit 101，但**都不能用来推断环境能力**。

### 3.2 第二轮探针（修正后）—— 实测通过

改用 `cargo add` 管理依赖、`--name` 指定合法包名，两组各三步全部 exit 0：

| 步骤 | ASCII 组 `F:\tmp\rustprobe\ascii2` | 中文组 `F:\自动编码器\rustprobe-cn` |
|---|---|---|
| `cargo new --bin --name <pkg>` | 0 | 0 |
| `cargo add rustfft` | 0 | 0 |
| `cargo build` | 0 | 0 |

**编译是真的发生了，不是空跑**，证据：

- 两组日志都列出实际编译的 crate：`autocfg 1.5.1`、`strength_reduce 0.2.4`、`num-traits 0.2.19`、
  `num-integer 0.1.47`、`num-complex 0.4.6`、`primal-check 0.3.4`、`transpose 0.2.3`、`rustfft 6.4.1`
- ASCII 组 `Finished dev profile in 16.17s`（冷缓存，含下载）；中文组 `in 7.64s`（热缓存）
- 两组各产出 **135168 字节**的可执行文件：
  `target/debug/rustprobe_ascii.exe`、`target/debug/rustprobe_cn.exe`
- 中文组日志明确打印 `Compiling rustprobe_cn v0.1.0 (F:\自动编码器\rustprobe-cn)`

**结论：cargo 1.98.1 + MSVC 工具链在中文路径下可以正常编译并链接出可执行文件。**
工程可以放在 `F:\自动编码器`，不必像鸿蒙工程那样迁到 ASCII 路径。

探针目录已清理（`rm -rf` 后 `ls -d` 确认不存在）。

### 3.3 这条结论的边界（重要，不要过度外推）

`rustfft` 及其依赖链是**纯 Rust**，没有 C/C++ 构建脚本。所以本次实测证明的是：
**纯 Rust 依赖 + MSVC 链接器**在中文路径下可用。

**尚未验证**：带原生构建脚本的 crate 在中文路径下是否可用。具体风险点：
- `ort`（ONNX Runtime 绑定）需要下载/链接预编译原生库
- 任何走 `cc` / `cmake` crate 的依赖
- 构建脚本里把路径拼进 shell 命令的情形

这些要等确定具体依赖后**逐个实测**，不能援引本节结论当作已验。

## 4. 音频与推理链路（本机已装）

| 组件 | 实测版本 | 意义 |
|---|---|---|
| ffmpeg | **9.0.2**-essentials_build (gyan.dev, gcc 16.2.0) | 音频解码链路现成，不必自己写解码 |
| onnxruntime (Python) | **1.30.0** | ONNX 推理现成 |
| torch (Python) | **2.14.1+cpu** | CPU 版 PyTorch 现成 |
| numpy | 2.5.3 | |
| scipy | 1.18.1 | |
| fastapi | 0.141.1 | |
| librosa | **未装** | 可 pip 补 |
| soundfile | **未装** | 可 pip 补 |
| madmom | **未装** | 可 pip 补 |
| mido | **未装** | 可 pip 补 |
| music21 | **未装** | 可 pip 补 |

测量方式：`ffmpeg -version`；`python -c "import importlib; ..."` 逐个 import 并读 `__version__`。

**这条事实改变了施工顺序**：因为 onnxruntime 与 CPU 版 torch 已在本机，
**复调转录的精度基线可以立刻用 Python 探针量出来，不必等 Rust 内核写完**。
先量精度、再写内核，可避免"写完内核才发现模型精度撑不起产品"的最坏情况。
该探针是一次性度量工具，产物是数字而非保留代码；产品内核仍为 Rust。

## 5. 前端与存储

| 项 | 实测值 |
|---|---|
| Node.js | v26.9.0（会话环境报告）；探针中 `node -e` 亦返回 v26.9.0 |
| npm | 11.19.1 |
| F: 盘 | 总 205G，已用 64G，**可用 141G** |
| Java | 27 (build 27+35-2325) |
| Graphviz `dot` | **不在 PATH**（`command not found`） |

`dot` 缺失意味着架构图不能直接渲染 DOT；可产出 DOT/Structurizr DSL 源文件，
或改用不依赖外部二进制的出图方式（如手写 SVG / HTML）。

## 6. GitHub 网络通路

| 端点 | 结果 |
|---|---|
| `https://api.github.com/rate_limit` | **HTTP 200**，1.09s |
| `https://api.github.com/search/repositories?q=basic-pitch` | **HTTP 200**，返回真实结果（`spotify/basic-pitch`，total_count 351） |

沿用工作区既有记忆并本次复核：`https://github.com` 的 **git 传输**被连接重置，`git clone` 不可用；
但 **API 可达**。因此调研走 API / 网页抓取，不走 clone。

**注意：GitHub MCP 连接器在本会话中反复掉线**（先可用、后断开、再恢复、又断开）。
依赖它的调研必须有 `curl https://api.github.com` + WebFetch 的兜底路径，不能把 MCP 当作稳定前提。

---

## 7. 未验事项清单（不得当作已验引用）

1. 带 C/C++ 构建脚本的 crate（尤其 `ort`）在中文路径下能否编译 —— 见 3.3。
2. `wasm32-unknown-unknown` target 实际补装与 WASM 构建能否成功 —— 只确认了「可下载」，未装未编。
3. Rust 侧 ONNX 推理的算子覆盖度与 CPU 延迟 —— 未量。
4. 复调转录精度（钢琴 / 吉他）—— **未量，这是 M0 的首要任务**。
5. 浏览器录音 → 后端解码的端到端链路 —— 未验。
6. 简谱渲染规则中「上下加点 vs 上下加短横线」的体系区别 —— 待调研确认，未定论。