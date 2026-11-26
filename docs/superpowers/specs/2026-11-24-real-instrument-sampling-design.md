# 四乐器真实采样扩展设计

## 目标

将创乐工坊的合成播放替换为真实多层录音采样，并分阶段支持吉他、钢琴、贝斯和架子鼓。第一阶段交付真实采样播放、统一乐器选择、加载校验和失败即停；后续阶段分别交付贝斯指法/TAB/3D，以及鼓组事件/鼓谱/3D/跟弹。

## 硬约束

- 正常乐器发声只使用真实录音样本，禁止振荡器、Karplus-Strong 或合成备用音。
- 采样、清单、解码或校验失败时停止播放并显示错误。
- 保留源声明的全部力度层和 round-robin，不降为单层。
- 仅使用源映射声明的键域移调；贝斯 E1–G♯1 无原生样本，明确拒绝。
- Web 产物为无损 FLAC，保留源 PCM、采样率和位深。
- 不重写 Rust 后端，不删除音频识别，不改变 React/Three.js/Tone.js 技术栈。
- 一份采样清单驱动播放和界面；四乐器共用统一 Instrument 类型。
- 模型与音频资产保留来源、固定版本、许可和加工记录。
- 每阶段可运行、通过测试，并进行真实浏览器发声与失败路径验证。

## 第一阶段音源

- 钢琴：Meta Piano v1.0.0，CC0，A0–C8，4 力度层，352 个 WAV 样本。
- 吉他：Meta Steel Guitar v1.0.0，CC0，E2–C6，3 力度层，375 个 WAV 样本。播放时从该音高实际采样的琴弦中循环选择。
- 贝斯：Growlybass v1.002，CC0，持续音 4 力度层 × 4 RR，原生 A1–G5。力度边界 1–60、61–95、96–120、121–127。
- 架子鼓：Big Rusty Drums 1.100，CC0。第一阶段精选 kick、snare center/top、closed/open hi-hat、四个 tom、ride、crash；每个所选 articulation 保留完整源层和 RR。详细键位由构建脚本从源映射生成。

## 播放架构

清单记录每组样本的键域、中心音高、力度边界、RR 顺序、URL、源文件、PCM SHA-256 和来源。Tone.ToneAudioBuffer 按乐器懒加载；Tone.Player 为每次触发创建独立声源。每音高/力度层独立循环 RR。所有声源接入统一 Gain；stop 取消 Transport 并停止全部声源。playScore 在任何 Transport 调度前完成样本与音高校验。

## 数据与界面

- Instrument = guitar | piano | bass | drums，集中定义。
- ScoreElement 增加可选 velocity，默认 100；保持 Rust 现有 JSON 结构兼容。
- 第一阶段贝斯和鼓组没有独立指法、TAB、鼓谱与 3D 模型；选择后显示“本阶段支持真实采样试听与旋律播放，教学视图下一阶段交付”，不得错误落入吉他/钢琴分支。
- 上传接口第一阶段仍只接受 guitar/piano，避免后端把贝斯当吉他、把鼓组当旋律乐器。
- 播放器提供 playDrumNote 供后续鼓组事件使用。

## 验收

1. 单元测试覆盖力度边界、RR、键域、缺音、非法 velocity、清单不完整和停止全部声源。
2. 构建脚本核验源 ZIP SHA-256、样本数量、FLAC PCM 与源 PCM 一致，并输出体积报告。
3. 浏览器以真实用户点击解锁 AudioContext，四乐器均产生非静音输出；检查采样请求与音频状态。
4. 浏览器验证贝斯 E1 拒绝、缺文件/坏清单失败、停止后无活跃声源。
5. 吉他、钢琴播放与既有高亮、循环、速度、音量、节拍器和停止功能无回归。
6. 提供实际页面截图；未实现的后续阶段明确列出。

## 来源

- Meta Open Sound：https://github.com/facebookincubator/Meta-open-sound
- Growlybass：https://github.com/sfzinstruments/karoryfer.growlybass
- Big Rusty Drums：https://github.com/sfzinstruments/karoryfer.big-rusty-drums
