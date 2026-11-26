# 真实采样乐器第一阶段验收报告

日期：2026-11-25

## 结论

第一阶段已完成：吉他、钢琴、贝斯、架子鼓均使用本地无损 FLAC 真实录音，按来源声明的音高、力度层和 round-robin 变体选择采样；乐器缺失、损坏、不完整或不支持时明确报错，不以合成器或其他乐器替代。Rust 后端及既有吉他/钢琴转谱接口未修改。

本验收不声称复刻完整 SFZ 引擎，也不把“真实录音播放”表述为未经测量的“绝对一模一样”。来源包中的音色处理、滤波器、 microphone blend、EQ、limiter、mute group 等并不全部复刻，具体排除项见 `web/public/samples/provenance.json`。

## 一、发现

1. 原播放器使用 `Tone.PluckSynth`、乐器 `Tone.Synth` 和 `Tone.PolySynth`，不是真实乐器录音，且不同乐器容易获得相近音色。
2. 新增采样最初存在四类边界问题：
   - FLAC 请求缺少 `/samples/` 前缀。
   - 解码、Player 与输出图使用了不一致的 AudioContext。
   - 贝斯 E1（MIDI 28）没有 Growlybass 原生采样，不能隐式移调。
   - 贝斯/鼓会落到钢琴 UI 或旋律指法端点，产生错误的产品语义。
3. 采样清单结构错误时，页面只显示原始 JSON 解析错误，缺少具体乐器文件名。
4. 乐谱播放没有把乐谱 BPM 写入 `Tone.Transport`，也没有正确处理异步启动/加载期间的用户取消。
5. 自然播放结束后没有重置起点，再次播放可能从曲末空白处开始并立即停止。
6. 密集同音重叠会超过输出上限。加入 -1 dB WaveShaper 后，4× 过采样重建滤波器仍会产生样本间过冲；修复前 14 声同音实测峰值为 `0.9091960191726685`，高于上限 `0.8912509381337456`。
7. 页面 favicon 缺失产生 `/favicon.ico` 404；播放速度和音量控件缺少稳定表单标识，控制台报告 form-field accessibility issue。
8. 验收中曾错误判断 `Transport.scheduleOnce` 的数值参数为 tick。阅读 Tone 源码后确认其单位是秒，撤回该判断；真正缺陷是未同步乐谱 BPM。

## 二、改进

### 播放架构

- 统一乐器类型：`guitar | piano | bass | drums`。
- 使用不可变 JSON manifest 描述来源、许可证、checksum、音高范围、力度层和 RR 变体。
- 加载流程：Fetch → SHA-256 校验 → Web Audio decode → `Tone.ToneAudioBuffer`。
- 每个触发创建独立 `Tone.Player`；不同音高/力度组分别维护 round-robin 游标。
- 每个乐器完整加载、解码并预检全部乐谱事件后才启动 `Tone.Transport`。
- Stop-all 取消 Transport，停止并释放全部声音，并使未完成加载失效。
- 音高映射仅使用 `playbackRate = 2 ** ((midi - sample.center) / 12)`；不支持的音高在创建 Player 前拒绝。
- 最终主输出链：

```text
Gain(0.9)
  → Limiter(threshold -1 dB)
  → WaveShaper(-1 dB, oversample 4x)
  → WaveShaper(-1 dB, oversample none)
  → Destination
```

末端 `oversample = "none"` 用于消除 4× 重建滤波器造成的样本间过冲。

### 资产与来源

| 乐器 | 来源与版本 | FLAC 数 | 输出字节 | 源采样率/声道/位深 |
|---|---|---:|---:|---|
| 钢琴 | Meta Piano v1.0.0，CC0 | 352 | 479,545,467 | 48 kHz / 2 / 24 bit |
| 吉他 | Meta Steel Guitar v1.0.0，CC0 | 375 | 357,659,194 | 48 kHz / 2 / 24 bit |
| 贝斯 | Growlybass v1.002，CC0 | 224 | 88,471,876 | 44.1 kHz / 1 / 24 bit |
| 架子鼓 | Big Rusty Drums v1.100，CC0 | 346 | 30,072,555 | 44.1 kHz / 1–2 / 16 bit |
| **合计** | | **1,297** | **955,749,092** | |

来源 ZIP SHA-256：

- 钢琴：`0536f29ea2342fe63571d3031e9c8edde2558f6abf7f31ebc866dee3a635bf60`
- 吉他：`caaa8a9c07217f4a82d1dfd9f5657c286155464b66bf4dd27797811c2558a909`
- 贝斯：`b92dca75494fa39d6e8d8b8addaabfe70c5aaa59b5f9a0f624be6de51a2374bc`
- 架子鼓：`d4a9990acd19376d91ce446dae415c81428728b5adebb6a88eddbb3a6aac8744`

WAV 来源转换为 32-bit PCM 内部精度的 FLAC，保留来源采样率和声道；转换前后解码为 `s32le` 并比较 PCM SHA-256。Big Rusty Drums 的来源 FLAC 按比特复制。每个输出文件的 FLAC SHA-256、PCM SHA-256、源文件名、时长、字节、采样率、声道和位深均记录在 `web/public/samples/provenance.json`。

### 产品边界

- 四乐器均提供真实采样试听。
- 吉他/钢琴保留既有 3D 指板/键盘、转谱、指法和旋律播放。
- 贝斯原生 MIDI 33–79；E1 等 28–32 明确报错，不移调、不合成。
- 架子鼓提供 11 个来源演奏法的独立鼓垫。
- 贝斯/鼓不请求 `/api/fingering` 或 `/api/score`，不伪装为钢琴/吉他。
- 贝斯指法/TAB/3D、鼓事件模型/鼓谱/3D/跟弹教学仍属于后续阶段。

## 三、验收

### 自动化命令

已执行并保留未截断日志；最终前端测试与构建在收尾时重新执行。资产内容自构建后未变更。

| 命令 | 结果 | 完整日志 |
|---|---|---|
| `PYTHONUTF8=1 python scripts/test-sample-assets.py` | 5 tests OK | `F:/tmp/phase1-assets-last.log` |
| `npm --prefix web test -- --reporter=dot` | 9 files，75 tests passed | `F:/tmp/phase1-vitest-final2.log` |
| `npm --prefix web run build` | TypeScript 与 Vite 构建成功 | `F:/tmp/phase1-build-final2.log` |
| `python scripts/build-sample-assets.py --cache F:/tmp/instrument-samples` | 完整构建并核验四乐器交付清单 | `F:/tmp/sample-build.log` |

收尾时额外尝试重跑 `--verify-only`，执行被中断；`F:/tmp/phase1-assets-verify-final.log` 仅完成 piano/guitar 并出现 FFmpeg Broken pipe。该中断运行不计为通过，本报告以完整 build 日志和 5 项资产测试为资产验收依据。

生产构建结果：

- 1,644 modules transformed。
- `dist/assets/index-BCk68DDI.js`：2,847.79 kB，gzip 1,174.28 kB。
- `dist/assets/index-D9gb52pn.css`：3.65 kB，gzip 1.33 kB。
- 构建成功；仍有 Vite 单 chunk 大于 500 kB 的警告，未通过调整阈值隐藏它。

合成审计：

- `new Tone.Player` 仅出现在 `web/src/lib/sampleBank.ts:64`。
- `new Tone.Synth` 仅出现在 `web/src/lib/player.ts:41`，用途为独立节拍器。
- `PitchSynth`、`PluckSynth`、`PolySynth`、`Sampler`、`MembraneSynth`、`MetalSynth`、`NoiseSynth`、`FMSynth`、`AMSynth`、`DuoSynth` 的构造调用均无匹配。

### 资产构建与故障回归

- 构建器对来源 ZIP 哈希、安全解压、预期文件集合、重复/缺失/损坏文件、PCM 相等、实际 FLAC inventory、provenance 与 manifest 三方哈希进行校验。
- 下列故障均产生可见错误并停止播放，不以合成器回退：
  - 缺失 FLAC：HTTP 404。
  - checksum 不符：采样文件校验失败。
  - decode 失败：加载失败并清空不完整 bank，可重试。
  - malformed manifest：错误包含 `bass.json` 文件名。
  - wrong-instrument manifest：乐器不匹配。
  - 贝斯 MIDI 28：`no native sample for MIDI 28`，Player start 数不增加。
- 4× 过冲修复有红绿回归证据：
  - 红测：`F:/tmp/phase1-ceiling-red.log`，1 failed / 11 passed，原因是只创建一个 WaveShaper。
  - 绿测：`F:/tmp/phase1-ceiling-green.log`，12/12 passed，验证 4× shaper 后存在末端 none shaper 与 -1 dB 曲线上限。
- 异步取消竞态在修改前为 2 failed / 7 passed；加入运行代号保护后 `player.test.ts` 9/9 passed。

### 浏览器音频测量

浏览器：Chrome，Windows 10，Tone.js 15.1.22，开发页面 `http://127.0.0.1:5173/`。AudioContext 在真实用户点击后恢复为 `running`；测量使用 Destination 输入后的 AnalyserNode，静音支路不重复播放。

| 场景 | 实测结果 |
|---|---|
| 吉他银行 | 375/375 FLAC 校验并解码 |
| 钢琴银行 | 352/352 FLAC 校验并解码 |
| 贝斯银行 | 224/224 FLAC 校验并解码 |
| 架子鼓银行 | 346/346 FLAC 校验并解码 |
| 吉他 MIDI 60、velocity 120、14 声同音重叠 | starts 14、stops 14；peak `0.8912509083747864`；ceiling `0.8912509381337456`；`withinCeiling: true`；Stop 后 peak/RMS 均为 0 |
| 钢琴 MIDI 60、0.6 秒 | peak `0.275024950504303`；RMS `0.1367736906498185`；Stop 后输出 0 |
| 贝斯 A1（最终输出链） | 真实点击试听；peak `0.712857723236084`；无页面错误 |
| 架子鼓 kick/center | peak `0.7444045543670654`；RMS `0.2892240226420517`；Stop 后输出 0 |

四乐器均测得非零输出。14 声重叠测试用于验证绝对峰值上限，不是正常聆听音量推荐。

### 播放交互

- 《茉莉花》原始波形时长 31.2 秒；50 BPM、1.5× 时实际调度结束约 20.8 秒。
- 停止态定位到 50%：Transport stopped、seconds 0、cursor `2720px`、waveX `600`、输出 0。
- 从 50% 续播：Transport started、seconds 约 `0.4107`、cursor `2789.87px`、waveX `613.4359`，输出非零。
- 播放中定位到有效位置 55%（17.16 秒）：cursor `3072.44px`、waveX `665.0256`、player starts 7、错误为空。
- 循环跨曲尾：从 19.76 秒、1.5× 开始，自然结束后出现新的 Transport start，seconds 回到约 `0.02133`，`looped: true`。
- 暂停续播正常推进：cursor `579.022px → 786.022px`，waveX `84.7179487 → 134.6666667`。
- 音量归零且节拍器关闭时，采样 Player 已启动但实测 peak/RMS 均为 0。
- 节拍器与采样 Player 分离：等待 React 状态提交后，节拍 clicks 与采样 starts 独立增长；停止后输出 0。
- 加载时间有一次干净文档重载实测：吉他 375 FLAC，`5092.5ms`。该结果没有单独证明为完全冷缓存，不与先前 `15791.1ms` 混为同一条件。

### API、网络与控制台

- 切换贝斯、点击 E1、切换架子鼓、触发底鼓期间，`/api/` 请求数为 0。
- favicon 显式请求：`/favicon.svg` 返回 200、`image/svg+xml`、353 bytes。
- 最终干净页面请求中无 404；表单控件已具备 `id/name`，form-field issue 消失。
- 最终干净页面无自定义 monkeypatch、analyser 或验收探针，无应用错误。
- 仍存在非阻断警告：AudioContext 首次创建时的 autoplay 提示、Three.js `THREE.Clock` deprecation。前者由浏览器自动播放策略触发，点击后恢复；后者来自现有 Three.js 依赖。
- 构建仍有大于 500 kB chunk 警告；移动端弱网下的首包优化未在本阶段完成。

### 截图

- [吉他](screenshots/real-samples-guitar.png)
- [钢琴](screenshots/real-samples-piano.png)
- [贝斯](screenshots/real-samples-bass.png)
- [架子鼓](screenshots/real-samples-drums.png)
- [真实错误提示](screenshots/real-samples-error.png)

## 四、后续阶段缺口

1. 贝斯开放弦/指法算法、TAB、3D 指板和跟弹评价。
2. 架子鼓 additive percussion event 数据模型、鼓谱、3D 鼓组与跟弹评价。
3. 贝斯/鼓的上传、转谱、指法和导出链路；当前仅开放既有吉他/钢琴接口。
4. 完整 SFZ 引擎能力，包括 source 包中的 microphone blend、EQ、limiter、mute group、keyswitch 与自定义 velocity curve。
5. 955,749,092 bytes 采样资产的 CDN/按需分块部署策略，以及 Vite 大 chunk 拆分。

## 五、工作区说明

- 本阶段未创建 git commit。
- 未修改 Rust 后端和既有吉他/钢琴转谱 API。
- 保留所有无关 dirty/untracked 文件，包括既有 `Cargo.lock` 修改、旧报告和构建产物。
