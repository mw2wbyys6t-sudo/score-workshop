# 创乐工坊 3.0 项目基线

- 核对日期：2026-11-26
- 工作区：`F:/自动编码器`
- 性质：第一轮现状快照；不是 Phase 1 实施报告，也不是发布验收。
- 证据原则：只记录本次重新读取源码、执行命令或观察浏览器得到的结果；历史文档仅作为线索。

## 1. 结论摘要

创乐工坊已有可运行的 Rust 音乐分析内核、React 工作台、三谱显示、编辑/撤销重做、指法、单音跟弹、四乐器真实 FLAC 采样试听，以及可交互的吉他/钢琴/贝斯/架子鼓模型。当前自动化基线通过，但产品仍是“单乐器谱面工作台”，不是统一多轨 AI 乐队工作站。

最需要保护的成果是现有 API、编辑与指法链路、采样完整性、模型节点契约和浅色专业 UI。最需要优先处理的风险是工作区保护、推理并发边界、整库采样加载、项目保存恢复、编辑后导出，以及统一音乐 IR 与舞台时钟的缺失。

## 2. Git 与工作区保护

### 已实现

- 当前分支 `m0-baseline`，HEAD 为 `ab05835c40a53df916fcf368475e55f442cbcc4a`，与 `origin/m0-baseline` 相同。
- 当前是普通 checkout，不是 linked worktree。
- 工作区有 11 个 tracked 文件修改，diff stat 为 `11 files changed, 498 insertions(+), 155 deletions(-)`。

### 已自动验证

- 状态证据：`F:/tmp/chuangyue-3.0-current-git-status.txt`。
- untracked 证据：`F:/tmp/chuangyue-3.0-current-untracked.txt`。
- tracked 修改文件：`Cargo.lock`、`web/index.html`、`web/src/App.tsx`、`web/src/components/FingeringPanel.tsx`、`web/src/components/Header.tsx`、`web/src/components/InstrumentStage.tsx`、`web/src/components/Toolbar.tsx`、`web/src/lib/api.ts`、`web/src/lib/player.ts`、`web/src/styles.css`、`web/src/types/index.ts`。

### 待真人验收

- 由项目所有者确认这些 dirty/untracked 内容均为需保留工作。
- 批准后续工作的隔离方式；本轮没有创建 worktree、分支或提交。

### 尚未实现

- 未发现能自动阻止误提交 `node_modules`、`dist`、采样与模型资产的完整治理方案。
- `.gitignore` 当前只显式忽略 Rust/Python/IDE 等路径，没有忽略 `web/node_modules/`、`web/dist/`、`web/public/samples/` 或 Web GLB，见 `.gitignore:1`。

### 存在风险

- status 中折叠的 untracked 目录不能按输出行数当作文件数。
- 后续若执行宽泛 `git add`、清理或覆盖，可能影响大量现有成果。
- 本轮 build 更新了既有 untracked `web/dist/` 与 `web/tsconfig.tsbuildinfo`；cargo 更新 ignored `target/`。没有删除或还原用户文件。

## 3. 技术栈与运行边界

### 已实现

- Rust workspace：`core`、`transcribe`、`beat`、`quantize`、`fingering`、`api`、`m0cli`。
- Axum 0.8；Basic Pitch、Symphonia、beat-this 路线。
- React 19.3.1、TypeScript 5.9.2、Vite 8.3.8。
- Three.js 0.187.0、React Three Fiber 9.8.2、drei 10.7.9。
- VexFlow 5.3.0、Tone.js 15.1.22、Vitest 5.1.1。
- Python 3.14.7、FFmpeg 9.0.2、Blender 4.2.0。

### 已自动验证

- Web 开发页面 `http://127.0.0.1:5173/` 与 API `http://127.0.0.1:8080/api/health` 本轮均返回 HTTP 200。
- 当前 API 路由见 `crates/api/src/lib.rs:24`：`/api/health`、`/api/transcribe`、`/api/score`、`/api/fingering`。
- 请求体上限为 50 MiB，见 `crates/api/src/lib.rs:29`；这不是音频时长上限。

### 待真人验收

- 在目标部署网络、浏览器与设备上确认首屏、上传、麦克风和音频输出。

### 尚未实现

- 任务状态 API、后台推理队列、项目版本 API、统一多轨存储与正式部署流水线。

### 存在风险

- 当前推理直接在 async handler 中执行，未发现 inference semaphore、timeout 或 `spawn_blocking`，见 `crates/api/src/lib.rs:59`、`crates/api/src/lib.rs:130`。
- 50 MiB 请求体仍可能容纳很长音频；压缩格式与推理耗时缺少显式边界。

## 4. 本轮自动验证账本

| 检查 | 命令/方法 | 本次结果 | 证据 |
|---|---|---:|---|
| 前端测试 | `npm --prefix "F:/自动编码器/web" test` | exit 0；15 files / 170 tests | `F:/tmp/chuangyue-3.0-current-vitest.log` |
| 前端构建 | `npm --prefix "F:/自动编码器/web" run build` | exit 0；1651 modules | `F:/tmp/chuangyue-3.0-current-build.log` |
| Rust 库测试 | `cargo test --workspace --exclude m0cli` | exit 0；62 tests | `F:/tmp/chuangyue-3.0-current-rust-libraries.log` |
| Rust 全工作区 | `M0_BEAT_MODELS="F:/tmp/btprobe/models" cargo test --workspace` | exit 0；65 tests | `F:/tmp/chuangyue-3.0-current-cargo-test-with-models.log` |
| 采样脚本单测 | `python scripts/test-sample-assets.py` | exit 0；5 tests | `F:/tmp/chuangyue-3.0-current-sample-unit.log` |
| 采样全量校验 | `python scripts/build-sample-assets.py --verify-only --cache "F:/tmp/chuangyue-unused-sample-cache"` | exit 0；1297 samples | `F:/tmp/chuangyue-3.0-current-sample-verify.log` |
| GLB 契约 | Blender 后台运行 `tools/validate_phase_b_models.py` | exit 0；bass/drums errors 为空 | `F:/tmp/chuangyue-3.0-current-model-validation.log` |
| 浏览器冒烟 | 当前本地页面 + 《茉莉花》示例 | 示例加载成功；未启动播放 | `F:/tmp/chuangyue-3.0-browser-evidence.json` |

### 已自动验证：补充事实

- 生产 JS 主 chunk 为 `2,881.59 kB`，gzip `1,181.12 kB`；存在 >500 kB chunk warning。
- Rust 全量测试依赖显式 `M0_BEAT_MODELS`。首次裸跑 `cargo test --workspace` 失败，根因是默认相对 `models/` 不存在，不是 `beat.wav` fixture 丢失，也不是编译失败。
- 采样全量复核逐文件核对 FLAC SHA-256、PCM SHA-256、sample rate 与 channels。

### 存在风险

- 裸 `cargo test --workspace` 在当前工作区不可自包含复现。
- 自动化通过不等于真人听感、模型外观、麦克风跟弹或部署验收通过。

## 5. 真实资产基线

### 已实现

- 四个程序化 Blender 源脚本生成 GLB；没有引入外部角色或商业模型。
- 采样来自 Meta Piano、Meta Steel Guitar、Growlybass、Big Rusty Drums，许可记录为 CC0-1.0。

### 已自动验证

| 资产 | 数量/对象 | 字节数 | SHA-256 |
|---|---:|---:|---|
| Piano FLAC | 352 | 479,545,467 | 见 provenance/manifest |
| Guitar FLAC | 375 | 357,659,194 | 见 provenance/manifest |
| Bass FLAC | 224 | 88,471,876 | 见 provenance/manifest |
| Drums FLAC | 346 | 30,072,555 | 见 provenance/manifest |
| 采样合计 | 1297 | 955,749,092 | 全量复核通过 |
| `guitar.glb` | — | 739,860 | `a1c58653ea6db233c87501c080f424f7c0c3216ee69f5bc05d8d2ebed7baa2f7` |
| `piano.glb` | — | 137,360 | `daf20555599babc7d6cee30903c0a775f05aecc7581e2e7ad3c6e4033408ad0c` |
| `bass.glb` | 74 objects / 74 meshes | 648,568 | `9c61bd6484fb8f9c8e28a74fa41c65fe085f9a2f771bdb59f27587a6341041ba` |
| `drum_kit.glb` | 124 objects / 124 meshes | 2,532,116 | `fcd61e87fe88550270eb1da0396cc01d62abecf03701fd537becd97a2225baff` |

资产汇总：`F:/tmp/chuangyue-3.0-current-asset-summary.json`。

### 待真人验收

- Phase A 真人试听门仍未通过；不得把校验哈希或单元测试称为“听感完全一致”。
- Phase B 真人模型交互、外观与 pad mapping 仍未完成。

### 尚未实现

- 完整 SFZ 引擎等价：原麦克风混合、EQ、limiter、mute groups、keyswitches 与 velocity curves 未复现。
- 按需采样、LRU、未使用 bank 驱逐、流式分块与离线持久缓存。

### 存在风险

- 当前整 bank `Promise.all` 加载，见 `web/src/lib/sampleBank.ts:175`；大 bank 的首响与内存成本需要测量，不能凭空给数字。
- 原始 FLAC/WAV 体量与网页交付体量都较大。

## 6. 当前产品能力状态

| 能力 | 已实现 | 已自动验证 | 待真人验收 | 尚未实现/风险 |
|---|---|---|---|---|
| 吉他/钢琴上传转谱 | 是 | API 测试通过 | 真实录音质量 | 长音频并发边界 |
| 五线谱/简谱/吉他 TAB | 是 | 前端与 roundtrip 测试 | 可读性与排版 | 贝斯 TAB、鼓谱、PDF |
| 编辑/undo/redo | 是 | 纯函数测试 | 编辑交互 | 项目恢复 |
| 指法 | 是，编辑后重算 | Rust/API/前端测试 | 指型可弹性 | 越界 fallback 风险 |
| 单音跟弹 | 是，最高音目标 | 判定单测 | 真人麦克风 | 节奏精度、漏音、复调、报告 |
| 四乐器采样试听 | 是 | 选择/路由/资产测试 | 真人听感 | 多轨 mixer |
| 四乐器 3D | 是，各自 Canvas | GLB/纯契约测试 | 真人点击与外观 | 统一 EnsembleStage |
| 保存 | 写 `localStorage` | 代码确认 | 用户流程 | 读取恢复、后端项目存储 |
| MusicXML 导出 | 是 | 导出/解析测试 | 编辑后导出 | 当前重转原音频，可能丢编辑 |

## 7. 阶段门状态

- 旧任务 #20 `Task 7: 自采录音评测` 保持 `in_progress`，未启动，不擅自改优先级。
- Phase A 真人试听门：#91 保持 `in_progress`。
- Phase B 真人交互门：#107、#115 保持 `in_progress`。
- 3.0 第一轮只做审查、架构、视觉规范和 Phase 1 计划。审核通过前不进入 Phase 1 编码。

## 8. 运行时截图与诊断副作用

- 桌面：《茉莉花》已加载，31.2s / 26 拍 / BPM 50 / 2/4 / 已解析；未启动播放。截图：`F:/tmp/chuangyue-3.0-browser-desktop.png`。
- 移动：配置 390×844，Chrome 实测文档 `scrollWidth=392`、`clientWidth=392`，1 个 Canvas，未发现横向溢出。截图：`F:/tmp/chuangyue-3.0-browser-mobile-390.jpg`。
- 页面出现 AudioContext 用户手势警告；根因未确定，不把警告次数直接当作故障结论。
- 临时移动审查页面已关闭；浏览器视口恢复。临时 Browser Use 标签按工具生命周期清理。没有遗留播放。
