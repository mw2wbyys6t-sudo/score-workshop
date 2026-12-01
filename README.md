<div align="center">
  <img src="web/public/brand/creator-workshop-headphones-woman-selected-icon-128.png" width="88" alt="创乐工坊图标" />

  <h1>创乐工坊</h1>

  <p><strong>把声音变成乐谱，把练习变成现场。</strong></p>

  <p>
    <a href="https://mw2wbyys6t-sudo.github.io/score-workshop/"><strong>在线体验</strong></a>
    ·
    <a href="https://chuangyue-workshop-221garhe2if.qoder.zone">Qoder Site</a>
    ·
    <a href="#快速开始">本地运行</a>
    ·
    <a href="docs/VIRTUAL_BAND_ARCHITECTURE.md">架构说明</a>
  </p>

  <p>
    <img alt="React 19" src="https://img.shields.io/badge/React-19.3-20232a?logo=react" />
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&logoColor=white" />
    <img alt="Rust" src="https://img.shields.io/badge/Rust-Axum-000000?logo=rust" />
    <img alt="Three.js" src="https://img.shields.io/badge/Three.js-0.187-000000?logo=three.js" />
  </p>
</div>

<img src="web/public/site/hero-band-live.webp" width="100%" alt="创乐工坊录音棚舞台概念图" />

## 这是什么

创乐工坊是一个运行在浏览器里的音乐创作与练习工作台。它把原本分散在多个软件里的 **读谱、听声、编辑、跟练和虚拟乐队演出** 放进同一条时间轴：选一首曲子，看清每个声部，跟着真实乐器采样演奏，再把卡住的小节反复练稳。

它面向没有完整乐队配置、但仍希望“把一首歌完整玩起来”的音乐学习者和业余创作者。

> **在线版是无后端演示**，可以体验乐谱工作台、四乐器采样、多轨混音、循环练习和 2.5D 舞台。
> 音频上传转谱、麦克风跟弹和服务端导出需要本地启动完整版。

## 核心能力

| 模块 | 能做什么 |
| --- | --- |
| 乐谱工作台 | 五线谱、简谱、吉他六线谱、贝斯 TAB 与鼓谱共享同一份 Music IR；点选音符、改写音高、调整拍号、撤销/重做 |
| 声音转乐谱 | 本地完整版支持吉他/钢琴音频上传，自动推断音符、BPM 与拍号，并生成可编辑乐谱 |
| 真实乐器演奏 | 钢琴、吉他、贝斯、架子鼓使用真实录音采样，按音域与力度选择样本；Tone.js 统一调度 |
| 跟练与循环 | 波形定位、区间循环、渐进变速、麦克风单音判定与命中统计 |
| 虚拟乐队 | 五人品牌拟人阵容与四件乐器同台；2.5D 分层骨骼动作由演奏事件驱动，灯光、粒子和镜头共享演出时钟 |
| 多轨与导出 | 每轨独立音量、声像、静音与独奏；支持 MusicXML、MIDI 导出和浏览器本地项目保存 |
| 扩展曲库 | 通过运行时 JSON 加载用户自备曲目的转谱；原始录音不随应用打包，公开演示只包含转谱数据 |

## 在线体验

打开 **<https://mw2wbyys6t-sudo.github.io/score-workshop/>**，进入工作台后可以：

1. 选择“公版曲库”或“扩展曲库”中的曲目；
2. 等待钢琴/吉他采样加载完成，点击播放；
3. 观察乐谱、乐器与舞台同步推进；
4. 切换乐器，点击音符修改音高，并尝试撤销/重做；
5. 进入“学习模式”体验循环与跟练界面。

在线演示不包含原曲录音文件，也不提供音频上传与麦克风识别。

## 快速开始

### 环境

- Node.js 20+
- Rust stable（本地完整版）
- Python 3.11+（可选，用于重建采样与角色资产）
- 支持 WebGL 2 的现代浏览器

### 只跑前端

```bash
npm --prefix web install
npm --prefix web run dev
```

打开 `http://127.0.0.1:5173`。没有后端时，内置曲目、乐谱编辑、采样试听与舞台仍可使用；上传转谱和麦克风跟弹不可用。

### 启动完整版

```bash
# 1. 可选：准备推理模型，供音频转谱与节拍估计使用
bash scripts/download-models.sh

# 2. 启动 Rust API（默认 http://127.0.0.1:8080）
cargo run -p score-api

# 3. 另开终端启动前端
npm --prefix web install
npm --prefix web run dev
```

Vite 会把 `/api` 代理到 `127.0.0.1:8080`。API 路由包括 `/api/health`、`/api/score`、`/api/fingering`、`/api/musicxml` 和 `/api/project`。

### 构建静态演示站

```bash
npm --prefix web run build:site
npm --prefix web run preview:site
```

完整采样库与模型权重不进入 Git。需要从零重建采样资产时，使用 `scripts/build-sample-assets.py`；脚本会依据 `web/public/samples/provenance.json` 校验来源与哈希。

## 测试

```bash
# 前端单元/组件测试
npm --prefix web test

# 前端类型检查与生产构建
npm --prefix web build

# 站点资产清单与采样校验
npm --prefix web run test:site-assets

# Rust 库测试
cargo test --workspace --exclude m0cli
```

部分 Rust 测试需要显式提供节拍模型目录：

```bash
M0_BEAT_MODELS="/path/to/models" cargo test --workspace
```

## 仓库结构

```
.
├── crates/                 # Rust 音乐分析内核与 Axum API
│   ├── core/               # 共享类型、Music IR 与 ts-rs 绑定
│   ├── transcribe/         # 音频转录
│   ├── beat/               # 节拍与 BPM 估计
│   ├── quantize/           # 量化、排版与 MusicXML
│   ├── fingering/          # 吉他/钢琴指法
│   └── api/                # HTTP 服务
├── web/
│   ├── src/features/       # 工作区、学习、播放与项目仓库
│   ├── src/score/          # 五线谱、简谱、TAB、鼓谱与编辑
│   ├── src/three/          # 3D 乐器、舞台环境、灯光与粒子
│   ├── src/components/     # 工作台、首页与共享 UI
│   ├── public/             # 品牌、角色、乐器模型、采样与曲库
│   └── scripts/            # 站点构建与资产校验
├── m0/                     # 转谱/节拍精度评测工具链
├── docs/                   # 架构、验收、评审与阶段报告
└── scripts/                # 模型下载与采样资产管线
```

## 技术栈

- **前端**：React 19、TypeScript、Vite、Vitest
- **乐谱与音频**：VexFlow、Tone.js
- **舞台**：Three.js、React Three Fiber、drei、2.5D 分层骨骼
- **后端**：Rust、Axum、Tokio
- **音乐分析**：Basic Pitch 路线、beat-this、Symphonia、ONNX Runtime
- **存储与导出**：IndexedDB、REST 项目仓库、MusicXML、SMF

## 设计边界

- 在线演示是静态发布物，不等同于本地完整版；音频识别与麦克风能力必须以本地 API 实测为准。
- “虚拟乐队演出”由乐谱事件和时间轴驱动，不是预渲染视频，也不宣称与真人演奏逐帧一致。
- 转谱结果仍需要听音校对，自动生成不等于原曲的权威记谱。
- 项目当前以个人练习与作品展示为主，尚未提供多人协作、账号体系或云端项目同步。
