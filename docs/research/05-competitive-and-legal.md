# 05 · 竞品现状 / 版权法律风险 / 乐器教学层调研

> 只读调研报告。状态：**进行中**（每查完一条即追加）。
> 证据分级：`[一手]` 官方文档/法规原文/判决书/论文原文 · `[二手]` 第三方转述/评测/媒体 · `[厂商声明]` 厂商自述精度，未经独立验证 · `[推测]` 我的推理，无直接证据。
> 调研日期：2026-11（会话内）。

---

## 0. 核心结论（待填）

_进行中_

---

## A. 竞品现状

### A1. 完整转谱类：ScoreCloud / AnthemScore / Klangio

#### A1.0 ★ 最重要发现：Klangio 2026 官方基准测试（含开源模型对照）

来源：https://klang.io/zh-hans/blog/music-transcription-benchmark-2026/ （2026-10-22，作者 Sebastian Murgul，Klangio CEO）
分级：**[一手·厂商自测]** — 方法学披露完整、可复核，但**由竞品厂商自己跑、自己选样本、自己发布**，存在明显利益冲突。Klangio 在 13 个测试集中的 12 个第一。以下数字应视为「厂商声明，未经独立验证」，但**方法学细节与开源模型的相对差距**仍有高参考价值。

**测试设置**：130 段录音 = 13 个测试集 × 10 段 × 每段第 1 分钟（在小节线处截断）。公开集：ASAP（古典钢琴，带 MusicXML）、MOSA（小提琴+钢琴，音符级对齐）、URMP（弦乐独奏/管乐独奏/室内乐重奏）、BSED（贝多芬交响曲片段）、Klangio-GST-MM（自家吉他扫弦数据集）。内部集（Klangio 团队自录/整理）：流行钢琴、指弹吉他、爵士吉他、合唱、演唱（业余歌手手机录音）、摇滚乐队。
**被测系统**：Klangio（生产流程）、Songscription（Pro 网页版）、AnthemScore（桌面，全自动默认设置）、**MuScriptor**（Kyutai + Mirelo 开源，1.4B 参数，本地跑，经 MuseScore 4 导出）、**YourMT3+**（作者公开 checkpoint `YPTF.MoE+Multi`，无乐器提示，MIDI 经 MuseScore 4 导入转谱）。
**指标**：乐谱 F1 = 三元组（小节 b、小节内 1/32 网格起音位置 o、MIDI 音高 p）全对才算命中；允许 ±3 小节整体偏移与倍速/半速缩放。原始音符 F1 = mir_eval，起音容差 50/100ms、音高容差 50 音分。乐谱错误率 SER = Levenshtein 编辑距离 / 参考音符数（可 >1）。思路溯源 Nakamura et al. MUSTER (ICASSP 2018)。

**总体均值（13 个测试集）**

| 系统 | 乐谱 F1 | 节奏 F1 | 乐谱错误率↓ | 小节 F1 | 拍号准确率 | 乐谱音符 F1 | 原始音符 F1(100ms) |
|---|---|---|---|---|---|---|---|
| Klangio | **0.67** | 0.59 | 0.41 | 0.72 | 0.92 | 0.78 | 0.82 |
| Songscription | 0.47 | 0.45 | 0.75 | 0.47 | 0.78 | 0.44 | 0.77 |
| AnthemScore | 0.43 | 0.39 | 0.72 | 0.47 | 0.85 | 0.64 | 0.76 |
| **MuScriptor（开源）** | **0.29** | 0.33 | 1.00 | 0.17 | 0.43 | 0.14 | 0.73 |
| **YourMT3+（开源）** | **0.19** | 0.23 | 1.03 | 0.10 | 0.31 | 0.08 | 0.72 |

**分测试集乐谱 F1**

| 测试集 | Klangio | Songscription | AnthemScore | MuScriptor | YourMT3+ |
|---|---|---|---|---|---|
| 古典钢琴 ASAP | 0.76 | 0.67 | 0.35 | 0.16 | 0.11 |
| 小提琴&钢琴 MOSA | 0.86 | 0.79 | 0.24 | 0.32 | 0.23 |
| 流行钢琴（内部） | 0.63 | 0.60 | 0.60 | 0.44 | 0.38 |
| 指弹吉他（内部） | **0.94** | 0.56 | **0.89** | 0.41 | 0.20 |
| 爵士吉他（内部） | **0.23** | 0.18 | 0.16 | 0.18 | 0.08 |
| 扫弦吉他 GST-MM | 0.93 | 0.58 | 0.75 | 0.67 | 0.31 |
| 弦乐独奏 URMP | 0.75 | 0.75 | **0.83** | 0.38 | 0.19 |
| 管乐独奏 URMP | 0.89 | 0.57 | 0.79 | 0.23 | 0.21 |
| 室内乐重奏 URMP | 0.72 | 0.47 | 0.33 | 0.15 | 0.13 |
| 管弦乐队 BSED | **0.22** | 0.18 | 0.06 | 0.11 | 0.08 |
| 合唱（内部） | 0.66 | 0.07 | 0.10 | 0.08 | 0.06 |
| 演唱（内部） | 0.73 | 0.38 | 0.33 | 0.35 | 0.39 |
| 摇滚乐队（内部） | 0.36 | 0.32 | 0.17 | 0.31 | 0.07 |

**★ 对我们技术路线的直接含义（我的推理，[推测]）**：
1. **开源模型与商业模型的差距，主要在「记谱/量化」而非「听音」**。原始音符 F1：开源 0.72–0.73 vs Klangio 0.82（差 ~0.10）；但乐谱 F1：开源 0.19–0.29 vs 0.67（差 ~0.40）。小节 F1 更悬殊：0.10–0.17 vs 0.72。**结论：Rust + 开源预训练模型路线的真正瓶颈是节拍/小节/量化层，不是多音高检测层。** 这一层恰好可以用工程手段（用户给调号拍号、极简编辑器、tap 打拍）大幅补救，而不必自训模型。
2. **「复调」必须限定场景**。全部 5 个系统在爵士吉他（0.08–0.23）与管弦乐（0.06–0.22）上都近乎失效。钢琴复调（0.63–0.76）与指弹吉他（0.89–0.94）才是可用区间。我们首发吉他+钢琴是对的，但**不能宣传「任意复调音乐转谱」**。
3. **人工提示的杠杆极大**：Klangio 自述给定调号+拍号后，拍号准确率 92%→98%，**调号准确率 49%→100%**，乐谱 F1 0.67→0.68。即「全自动调性检测只有一半对」。**极简编辑器里让用户先选调号/拍号，是性价比最高的精度提升手段**（厂商声明，未经独立验证）。
4. **厂商自认的短板**：Klangio 称 ASAP 录音来自 MAESTRO，许多转录模型训练时接触过，故该行对其他系统可能是「最佳情况」；1 分钟片段有利于快速锁速的系统；Songscription 无合唱模式故必然单声部。**这些 caveat 说明该基准并非完全中立。**
5. **速度参照**：Klangio 单块 **GPU** 处理 1 分钟录音中位 7 秒（均值 13 秒，实时因子 0.3）；MuScriptor 同 GPU 中位 20 秒（不含排版）。**我们是 CPU，需自行实测，不能套用此数。**

#### A1.1 AnthemScore（Lunaverus LLC）

来源：https://www.lunaverus.com/ （官网首页，抓取于 2026-11-18）分级 **[一手·厂商声明]**

- 当前版本 **AnthemScore 6**。桌面端 Windows / Mac / Linux，**买断制、无订阅**，本地运算。
- **★ 已有 Web 版**：`AnthemScore Web` — "Works in any browser, even phones"，免费无限次 30 秒转录，订阅解锁整首。**这直接撞我们的 Web 定位**，需重点跟踪。入口 https://www.lunaverus.com/transcribe
- Web 版落地页已覆盖：Audio to Guitar Tab / Audio to Piano Sheet Music / **Easy Piano Arrangement** / Drum Transcription / Piano to MIDI。（"Easy Piano Arrangement" = 简化编配，与新手教学层相邻，待细查）
- **输出格式**：standard sheet music（五线谱）**或 tablature（六线谱）**；PDF / MusicXML / MIDI / ASDT（自有格式）。**官网全站未出现简谱 / numbered notation / jianpu**（待 FAQ 与文档二次确认）。
- **乐器**：可选多种乐器模板，自动适配调性、音域、谱表；含打击乐/鼓转录。
- **编辑能力**（与我们「极简编辑器」对标，它其实很重）：单击增删音符、**滑杆智能增删音符**（按可能性排序候选）、复制粘贴段落、**听着音频 tap 强拍来定小节**、变速不变调回放、任意小节改拍号/调号/速度、加三连音、插入/删除小节、拍数加倍减半。
- **定价（官网按 CNY 显示，2026-11-18 抓取）**：Lite **CN¥193.32**（仅 PDF 输出、无限整首、买断+1 年更新）；Professional **CN¥259.98**（加 MIDI/MusicXML/ASDT 导出 + 全套音符编辑 + 音频回放控制）；Studio **CN¥659.95**（加批量处理 + 终身免费更新）。试用版限每首前 30 秒、累计 100 次转录。
  - 注：另有二手来源（CSDN 2026-10-15）称新加坡币定价 Lite SGD 44.53 / Pro SGD 67.57 / Studio SGD 150.50，授权覆盖 4 台电脑 + 1 年更新。**币种/区域定价不同，以官网实时为准。**
- **精度**：官网首页**未给任何精度数字**（只说 "Usually most of the work of finding notes is done for you automatically"）。第三方基准见 A1.0：总体乐谱 F1 0.43，单乐器强（弦乐独奏 0.83 全场第一、指弹 0.89、流行钢琴 0.60），多声部弱（重奏 0.33、合唱 0.10）。Klangio 评述其「没有乐器模式或重奏设置，全自动时完全靠默认设置」，定位为**面向资深用户的频谱图编辑器**。
- 技术页 https://www.lunaverus.com/cnn （已查，见下）

#### A1.2 ★ AnthemScore 官方技术自述（CNN 页，2016-06）— 含诚实精度数字与致命局限

来源：https://www.lunaverus.com/cnn 分级 **[一手·厂商技术自述]**（注意：文章标注 Jun 2016，可能不完全反映 v6 现状）

架构与做法（原文要点）：
- 把音符检测当**图像识别**问题：频谱图 → CNN。**去掉 softmax 分类层，改为 88 个输出节点对应 88 个钢琴键**，每个独立输出 0/1 → 天然支持**复调**（"Since I wanted to be able to detect multiple notes at once, I omitted the softmax layer"）。
- **Onset 检测不用神经网络**：直接在平均幅度变化上找局部极大值（"I simply looked for local maxima in the mean amplitude change"），取候选时刻前后的频谱矩形切片喂 CNN。宁可多候选不可漏。
- **★ 致命局限：只训练检测音符「起点」，完全忽略「止点」**。原文："I trained the CNN to find which notes start in each region and **ignored offsets**. To create playable sheet music, **I assume that every note ends when the next note begins**."
  → **这直接解释了为什么第三方评测普遍抱怨 AnthemScore「音符长度不准」。时值不是识别出来的，是猜的。** 对我们「极简编辑器改时值」的功能定位是强验证：时值修正是刚需，不是可选。
- 频谱用类 **CQT**（恒定频率/带宽比，**每音 4 个 bin**），使谐波间距与基频无关 → 全网可纯卷积+池化，无需全连接层。**动态 Q**：检测到邻近谐波干涉的局部区域提高 Q（换取频率分辨率、牺牲时间分辨率），默认低 Q 保时间信息。幅度做近对数非线性缩放。
- 卷积核**长条形** Mx1 与 1xN 交替（时间维/频率维），使末层每个输出神经元受全部输入 bin 影响；用 **ResNet 前向跳连**（残差），理由是「音乐输出≈输入去掉非基频谐波」。
- 后处理（低置信度音符过滤 + 传统频谱峰值追踪二次算法）**已在 v3.0.0 移除**，现仅用 CNN。

**训练数据与精度（厂商自述，未经独立验证）**：
- 数据集：**250 万训练样本，来自 3,000 个 MIDI 文件**，跨多种流派；用 **MIDI-to-WAV 工具合成音频**（即**合成数据训练，非真实录音**），平均每样本 3 个音。980 Ti GPU + TensorFlow 训练数天。
- **音符级准确率 99.200%** —— 但作者自己立刻拆穿：数据集平均 3 个音 / 85 个非音，**「什么都不检测」的基线准确率就有 96.6%**。→ 该数字几乎无信息量，**典型的营销式精度陷阱，作者本人诚实标注了**。
- **88 个输出全部正确的样本比例：60.326%**（即整帧全对率仅六成）。
- **★ 端到端、钢琴、仅评音符起点+音高：F-score 约 0.8**（"For piano, only evaluating note starts and pitches, it achieves F-scores around 0.8"）。这是官网给出的**唯一有意义的精度数字**，且明确**不含时值、不含小节/拍号**。
- 与 A1.0 第三方基准对照：Klangio 测得 AnthemScore 原始音符 F1(100ms) 0.76、乐谱 F1 0.43。**厂商自述 0.8（仅起点+音高）与第三方 0.76 量级一致，可信度较高；而「乐谱可用度」远低于「音符准确度」。**

#### A1.3 Songscription（新玩家，Klangio 基准中的第二名）

来源：https://www.songscription.ai/ 官网 FAQ 分级 **[一手·厂商声明]**
- "Our fully in-house AI models are trained specifically for musical transcription."（自研模型）
- **精度自述（厂商声明，未经独立验证）**："incredibly accurate for **single-instrument** recordings, particularly piano"；**"Multi-Instrument transcribes every part at once and is still in beta, so some parts may need cleanup in the editor, especially in dense mixes. If you need one part as accurate as possible, choose that instrument on its own."** → **官方承认多乐器复调仍是 beta**。
- 乐器选项（据 Klangio 基准描述）：Piano 直接转录 / Vocals / Violin / Trumpet / Acoustic guitar / Multi-Instrument。**无合唱模式**。
- **输出格式：PDF、MusicXML、MIDI、Guitar Pro**（Plus/Pro 无限下载）。**未见简谱**。
- 免费额度：30 秒采谱 + 免费试用。
- 第三方基准（A1.0）：总体乐谱 F1 0.47；古典钢琴 ASAP 原始音符 F1 0.82（与 Klangio 持平）；流行钢琴乐谱 F1 0.60（接近 Klangio 0.63）；**钢琴导出含演奏法与装饰音记号，Klangio 自认目前没有**。合唱 0.07（单声部）。
- 自家博客（https://www.songscription.ai/tw/blog/best-music-transcription-software-2026 ，2026-06-16，**[一手·但竞品厂商写的对比文，利益冲突]**）承认："沒有哪套 AI 採譜工具能每次都產出完全正確的樂譜"；并强调**钢琴卷帘（piano roll）编辑器比读五线谱更容易找错改错**——"鋼琴捲軸編輯器會把每個音符顯示成方塊，你能直接移動或刪除。不必逐一讀五線譜，也能快速找出錯誤。" → **对我们「极简编辑器」的交互选型有直接参考价值：piano roll 可能比五线谱直接编辑更适合新手。**
- 同文披露：**Klangio 免费示范只处理 20 秒且只能导出 PDF**；AnthemScore 免费试用每首只采一小段且限制存储/导出。

#### A1.4 Melody Scanner（Klangio 旗下移动端）— 官方明写「不支持多乐器」

来源：https://apps.apple.com/us/app/melody-scanner/id6472921068 （App Store 官方描述）分级 **[一手·厂商声明]**
- 支持乐器：**Piano、Flute、Violin(beta)、Acoustic Guitar(beta)**。原文："**Currently only solo instruments are supported, no bands or orchestras.**"
- **官方「本应用不提供」清单（极有价值的诚实披露）**：
  - "**Separation of multiple instruments**: The note recognition can't separate multiple instruments. **If you record multiple instruments playing simultaneously you will get bad transcription results!**"
  - "**Live note recognition**: This app is not able to show you live note recognition results. Instead, it will take some time to perform the frequency analysis and show you the results." → **无实时逐音反馈**，与我们「浏览器麦克风现场弹奏」的实时性诉求形成对比点。
  - "**100% match percentage**"（不保证全对）。
- 输入：YouTube 翻弹视频、**麦克风录音**、音频文件。
- 视图：**classical score（五线谱）/ piano roll / guitar tab**。**无简谱**。
- 导出：PDF / MIDI / MusicXML；可回放；与桌面版同步。

#### A1.5 ScoreCloud（DoReMIR Music Research，瑞典）

来源：https://scorecloud.com/ 官网首页（抓取 2026-11-18，页面 dateModified 2025-10-27）分级 **[一手·厂商声明]**

**已拆成三条产品线**（不是一個软件）：

| 产品 | 平台 | 输入 | 定位 | 免费额度 |
|---|---|---|---|---|
| **ScoreCloud Studio** | Windows / Mac 桌面 | **"record single-instrument audio"**、手动输入音符、**MIDI 键盘弹奏** | 完整总谱：多谱表、演奏法、力度、反复、排练号、歌词、和弦符号；可 overdub 叠录 | 免费至 **10 首已存歌曲** |
| **ScoreCloud Songwriter** | Windows / Mac 桌面 | **MP3 / YouTube / 现场录音**，**人声+乐器同一遍录** | 快速 **lead sheet**（旋律+歌词+和弦），可选鼓/伴奏 groove；**自动分离旋律与伴奏**，可移调/变速/换伴奏风格/导出卡拉OK轨 | **10 天免费试用** |
| **ScoreCloud Express** | iPhone / iPad | **唱 / 吹口哨 / 哼**旋律或 bassline | 随手记灵感，同步到账号后可在 Studio 扩展 | 一次性买断费，至 10 首已存歌曲 |

**★ 关键判断：ScoreCloud 的「复调」来自 MIDI 与叠录，不是来自音频复调转录。**
官网原文对 Studio 的音频输入明确限定为 **"record single-instrument audio"**；复调总谱能力（multi-staff）与 "play via MIDI keyboard"、"You can overdub recordings" 并列描述。Songwriter 的「复调」是**旋律/伴奏二分**（lead sheet 形态），不是多声部逐音转录。
→ **[推测]** ScoreCloud 音频路径本质接近单旋律转录 + 和弦推断；真正的多声部音符级复调转谱不是它的强项。**待 FAQ 二次确认（见 E 未解问题）。**

- **输出**：print-ready PDF、MusicXML、MIDI、分享链接到交互式 web player。**未见简谱 / jianpu / numbered notation。**
- **订阅定价（官网首页，USD）**：FREE（有打印水印、歌曲数受限）／ **PLUS $5.99/月**（去水印、无限歌曲、更多导入导出）／ **SONGWRITER $11.99/月**（自动 lead sheet、边唱边弹、YouTube 导入）／ **PRO $20.99/月**（本地保存、批量 MIDI 分析、全部导入导出格式）。
- **精度**：官网**无任何精度数字**，只有营销比喻 "Like Google Translate for music!"。**营销话术，不算证据。**
- 第三方评测（outilstice.com，2026-05-12，**[二手]**）："The accuracy of the transcription is highly dependent on the clarity of the source audio and the absence of background noise"；"May encounter difficulties with **very dense harmonies or complex syncopated rhythms**. Opinions on its accuracy are sometimes divided."；教学用途评价正面（作曲课、学生唱出旋律立即看到谱）。
- 另有 **Technology Licensing & APIs** 页（https://scorecloud.com/technology-licensing-api/）→ 说明它把转录引擎当 B2B 授权卖，**可能是我们的潜在上游供应商而非纯竞品**（待查）。
- 媒体背书为 2013 年 CNN / Forbes / Wired 报道（哼唱记谱），**年代久远，不能当作当前复调能力的证据**。

#### A1.6 其他被提及的转谱工具（待深挖）

- **Capella Audio2Score Pro 5**：中文 B 站教程圈热推（"超级扒谱黑科技"、"最牛扒谱神器"），主打古典音乐。**[二手·B站标题，未核实能力]**
- **Neuratron AudioScore / AudioScore Ultimate**、**Sibelius AudioScore**、**WIDI Recognition System**、**RipX**、**Samplab**、**Basic Pitch**（Spotify 开源）、**Transcribe!**（手动辅助，非自动转谱）、**Songs2See Editor**、**MusID**（musidi.org，二手称用字节跳动扒谱模型）、**Piano Scribe**。
- **Muscriptor**（Kyutai + Mirelo，开源 1.4B）与 **YourMT3+**（开源）：见 A1.0，是我们 Rust+开源路线最直接的参照物，**许可证待核（见 B6）**。

#### A1.7 ★ ScoreCloud 官方 FAQ — 推翻/修正 A1.5 的初步推断（关键一手证据）

来源：https://scorecloud.com/support/ （页面 dateModified 2024-09-09）分级 **[一手·官方 FAQ]**

**修正 A1.5 的推断：ScoreCloud 确实支持「复音乐器现场麦克风录音」转谱，但付费门槛 + 明确排除混音。**

1. **复调麦克风输入（原文）**："ScoreCloud Studio includes the new possibility of creating sheet music from analysed live playing of **polyphonic instruments** using your computer microphone. However, this feature **requires plus or pro subscription**, and **importing audio files requires a pro subscription**."
   → 复调音频转录**存在**，但锁在 PLUS($5.99)/PRO($20.99)；**音频文件导入锁在 PRO**。
2. **音频文件导入的能力边界（原文，极重要）**："mainly audio files (wav, aiff, aif, mp3) of **single instruments** can be analysed into sheet music, for example **a recording of a single piano**. Even after analysis, such imports might need a couple of actions for them to be usable. **Produced pop songs, recordings with drums or symphony orchestras will not generate a satisfactory analysis.**"
   → **「单件乐器」≠「单音」**：一台钢琴的复调录音是可以的；但**成品流行歌/含鼓/交响乐明确不行**。这与我们「复调输入」的定位边界高度一致，可直接引用为行业共识。
3. **★ 速度（一手）**："Analysis of longer recordings is still quite slow (**≈1,5 the length of the recording**)" → **1.5 倍实时**（1 分钟音频要 1.5 分钟）。对比 Klangio GPU 实时因子 0.3。**ScoreCloud 云端分析很慢，是我们 CPU 本地/WASM 路线可攻击的点（需自测）。**
4. **★ 吉他六线谱：不支持（原文）**："Can I create guitar tablature in ScoreCloud?" → "**Unfortunately guitar tablature is not available in ScoreCloud yet**, but we are hoping to be able to implement it in the future."
   → **ScoreCloud 无吉他 TAB。我们首发吉他 + 指板图，在这一维度上是真空白。**
5. **四声部编配**："Can ScoreCloud create a 4-part arrangement from my playing?" → "Yes... **If you are using MIDI input** ScoreCloud analyzes what you are playing and creates a score with **separate voices**."（可编辑 Voice separation）→ 声部分离主要走 MIDI 路径。
6. **自动和弦**："Auto Chords" 在 "Magic Wand" 工具栏下，可为谱面自动生成和弦；和弦符号可经 "Convert to voices" 转为记谱和弦；也可用 overdub 弹入或手写。
7. **DAW 分轨导入**：支持，但效果取决于该轨「单独听是否成音乐」（"if the track 'makes musical sense' on it's own"）。
8. **架构**：Studio / Songwriter / Express **均依赖云端分析与存储**（官方解释订阅制的理由）。PRO 才允许 Studio 本地保存；Express 始终在线存储。
9. **MIDI 延迟问题**：官方承认 performance MIDI 输入受系统延迟影响，建议少开占内存程序、**避免弹很短的连续音符**、用外置声卡或键盘自带音源。→ **[推测]** 浏览器麦克风路径同样会有延迟/量化问题，需设计容错。
10. **★ 版权条款（一手，B 章直接可用）**：FAQ 中**两处重复**同一句："To publish copyrighted material on your My ScoreCloud page or anywhere else, **you need permission from the owner of the material. ScoreCloud will remove any material not permitted upon its exposure.**"
    → 典型「**用户自行取得授权 + 平台见曝即删（notice-and-takedown 变体）**」模式。
11. **★ 用户作品权属（一手）**："Do I own the rights to the music I create in ScoreCloud? **Yes you do.** The terms regarding copyright says that **you own all rights to your music** and that we only have the right to use it for **analysis, technical issues and development**. Read the full Terms of Use (**section 8.2**)."
    → 平台仅保留「分析/技术问题/开发」用途许可。**注意 "development" 措辞宽泛，可能隐含训练用途，需读 ToU 8.2 原文确认。**
12. 无简谱相关任何表述（FAQ 全文未出现 numbered notation / jianpu）。

_其余进行中_

### A2. 和弦识别 / 音轨分离类：Chordify / Moises / LALAL.AI

**本节要点：这三家做的都不是「音符级转谱」。但它们已经占住了「和弦级指法 + 导出」和「分离优先」两块地，是我们差异化论证必须绕开的既有事实。**

#### A2.1 ★ Moises（一手，官方中文功能页）

来源 https://moises.ai/zh/features/chord-finder/ ，分级 **[一手·厂商声明，精度未经独立验证]**。公司 **Moises Systems, Inc.**（music.ai），艺人合作含 **Charlie Puth（首席音乐官）**、Eloy Casagrande（Slipknot）、Cory Henry；官网宣称 **8,000 万音乐人**用户（**厂商声明，未经独立验证**）。有独立专利页 `/zh/patents/`。

**★ 已具备「和弦谱导出」（这条推翻了一个二手说法）**：
> 「**全新功能：和弦谱导出**」
> 「Moises Studio 可将检测到的和弦导出为简洁清晰的和弦谱——**和弦与歌词对应显示，按歌曲乐段排列，顶部标注调性、速度与拍号**。你可以直接从 Moises Studio 项目中将其**导出为网页链接，也可导出为 iReal Pro 或 MusicXML 文件**。」

导出的和弦谱可在浏览器内**移调/编辑**，供乐队成员协作。

> **★ 证据更正（必须记录）**：Songscription 博客（2026-07-01）称「**Moises 明确说过，和弦识别是软件内的功能，没有计划加导出选项**」。**该说法与 Moises 官方现行页面直接矛盾——官方已上线 MusicXML / iReal Pro / 网页链接三种导出。** 判定：**竞品撰写的对比博客不可作为对手能力的事实来源**（利益冲突 + 已过时）。本报告以官方页面为准。

**★ 已具备「吉他指法图」（这是对我们最直接的竞争事实）**：
> 「谱中的和弦图皆会展示**真实可用的指法**，并**根据你的变调夹位置调整**，**列出和弦中的每个音符**。」

- **三档难度**：初级 / 中级 / 高级 的和弦指法。
- **变调夹模式**独立功能页 https://moises.ai/zh/features/guitar-capo-mode/ 。
- → **「和弦级指法 + 变调夹适配 + 难度分级 + MusicXML 导出」这套组合已被一家资金雄厚的在位者做完。** 我们的指法差异化**必须落在「音符级/旋律级指法」而非「和弦指型图」**（见 A5、C3）。

**精度（厂商自认会错，一手逐字）**：
> 「大多数用户认为我们的和弦检测功能相当准确，**但偶尔也会出错。因此，我们也提供手动编辑和弦的选项，以便你修正错误。**」

→ **无量化数字**。**厂商主动承认错误并提供手动修正 = 对我们「极简编辑器」路线的独立佐证**（与 A1.3 Songscription「piano roll 比五线谱更好改错」、A3 Melodyne Note Assignment 同构）。

**复调处理策略（一手逐字）**：
> 「与其他难以处理复杂混音的和弦检测器不同，Moises **可先分离人声、鼓、吉他、贝斯和其他乐器，从而实现更清晰、更准确的和弦检测**。」

→ **分离优先（separation-first）**，与 A4.1 爱扒谱的 6 轨分离完全同路。**[推测] 这已是行业共识架构：先分离降低复调密度，再识别。我们若不做分离，钢琴独奏可直接转，但乐队混音必败。**

**免费额度（一手逐字）**：「免费用户可以对每首歌的**第一分钟**使用和弦检测器，Premium 和 Pro 订阅用户则可无限制使用。」

**产品矩阵**：Moises Play（练习）/ Moises Studio（创作·转换·协作）/ Moises Live / DAW 集成 / VST 插件；iOS·Android·iPad·Web·Desktop 全平台。
**其他能力**（App Store 文案，[二手]）：AI 音频分离（人声/鼓/吉他/贝斯/钢琴/弦乐）、智能节拍器、**AI 歌词转录（英/西/葡/法/意）**、音高控制器、速度转换器。

**★ 对我们的判定**：Moises **不做音符级转谱、不做五线谱、不做简谱、不做跟弹评分**。它做的是「**伴奏制作 + 和弦谱**」。**与我们的重叠面只有「吉他指法」这一项，且是和弦级而非音符级。**

#### A2.2 LALAL.AI（一手，官网首页）

来源 https://www.lalal.ai/ ，curl 直取 HTTP 200（177,933 字节 HTML → 16,320 字符正文），分级 **[一手·厂商声明]**。

**产品定位（官方逐字）**：
> "Starting as a simple, single-purpose tool for vocal removal, LALAL.AI became the **#1 vocal remover** and has since grown into a full suite of audio processing products for casual and professional use."
> "Vocal remover built for pro-level quality. **Powered by AI and transformer technology.**"

**产品线（官网导航，一手）**：Vocal Remover / **Stem Splitter** / Voice Cleaner / Voice Changer / **Voice Cloner** / Echo & Reverb Remover / **Lead/Back Splitter**。
**支持分离的 stem（官方 FAQ 逐字）**："Vocal and Instrumental, Drums, Bass, **Electric Guitar, Acoustic Guitar, Piano, Synthesizer**, Voice and Noise, **String Instruments, and Wind Instruments**."
**★ 新引擎**："**Two New Andromeda Stems Just Landed — Try Guitars and Piano**"，"**Sixth-gen engine. Six years of innovation**"。→ **第六代 Andromeda 引擎，新增吉他与钢琴独立 stem**（厂商声明，无独立评测）。
**平台**：Web + Desktop（**Windows/macOS/Linux**）+ iOS + Android + **VST 插件（DAW 内本地运行）** + **API**。
**输入格式**：音频 MP3/OGG/WAV/FLAC/AIFF/AAC/M4A；**视频 AVI/MP4/MKV/MOV/M4V**。
**输出格式**：默认与输入同格式，可在全量处理前改选。
**质量建议（官方 FAQ，对我们有直接技术参考价值）**：
> "a vocal remover works best when the vocals are clear, the instruments aren't too heavily layered over the voice, and the source audio has minimal distortion or compression artifacts."
> "**dense mixes with reverb, harmonies, and overlapping instruments may be harder to separate cleanly.**"
> "**Try a different neural network.** Click the settings icon … select one of the available neural networks, regenerate the track snippets, and check the quality again."

→ **★ 官方承认「密集混音 + 混响 + 和声 + 乐器重叠」难分离，且提供「换模型重试」机制**。**这与 A3 Melodyne 在失真电吉他/重混响下退化、A1.0 Klangio 基准中 jazz guitar 0.08–0.23 / orchestra 0.06–0.22 全线失败完全一致——三方独立证据指向同一结论：复调密集混音是全行业未解难题。**
→ **「多模型可选 + 片段预览再全量」的交互值得借鉴**（先试听 snippet，满意再花积分跑全曲），与爱扒谱「5 积分/分钟」的计费模型天然契合。

**★ 判定：LALAL.AI 完全不做转谱**（无音符、无和弦、无五线谱、无简谱、无指法）。**它是纯分离工具，是我们的潜在上游而非竞品。** 但其 **Voice Cloner** 与爱扒谱「音色克隆」表明中文竞品已在做无关功能扩张。

#### A2.3 Chordify（★ 官网不可达，仅二手）

> **取数失败声明**：`https://chordify.net/` 与 `https://chordify.net/pages/about` **WebFetch 两次均失败**；`curl -sL --max-time 30` 返回 **http=000 size=0**（连接被重置，与 github.com git 传输被重置属同一类网络故障）。App Store 页面 `id1439355562` **ID 错误**，重定向到通用 Today 页（无有效内容）。**本节全部内容均为二手，未能取得任何一手厂商证据。**

| 项 | 内容 | 分级 |
|---|---|---|
| 核心能力 | 音频 → **和弦序列 + 节拍/小节网格**，与播放同步滚动显示 | [二手]，未追到一手 |
| 输入源 | 本地音频文件 / YouTube / SoundCloud / Deezer 等流媒体链接 | [二手]，未追到一手 |
| 输出 | **吉他和弦图 / 钢琴和弦图 / 尤克里里**，可移调、可简化 | [二手]，未追到一手 |
| 是否音符级转谱 | **否**（只到和弦级） | [二手]，未追到一手 |
| 是否五线谱/简谱 | **否** | [二手]，未追到一手 |
| 定价 | 免费 + Premium 订阅（**具体金额未取得一手，不填**） | 未核实 |

**★ 相关替代一手样本：Chord ai**（App Store 官方文案，[一手·厂商声明]）：
> "**highly accurate chord recognition, beat tracking, voicing and lyrics for any song**"

输入源含**本地音频文件 / SoundCloud / YouTube / 设备麦克风实时**。
→ **「麦克风实时和弦识别」已被实现**。**[推测] 这削弱了我们「浏览器麦克风实时」的新颖性主张——实时本身不是卖点，「实时 + 音符级 + 简谱 + 指法」才是。**

#### A2.4 本节小结（对 A5 的输入）

| 能力 | Chordify | Moises | LALAL.AI |
|---|---|---|---|
| 音轨分离 | ✗ | ✓（6+ stems） | ✓（**11 类，含钢琴/电吉他/木吉他**） |
| 和弦识别 | ✓ | ✓（分离优先） | ✗ |
| **音符级转谱** | **✗** | **✗** | **✗** |
| **五线谱** | ✗ | ✗（仅和弦谱） | ✗ |
| **简谱** | ✗ | ✗ | ✗ |
| **吉他指法图** | ✓ [二手] | **✓ 和弦级 + 变调夹 + 3 难度** | ✗ |
| **音符级指法** | ✗ | **✗** | ✗ |
| 跟弹评分 | ✗ | ✗（Play 是伴奏练习） | ✗ |
| 结构化导出 | ✗ | **✓ MusicXML / iReal Pro / 网页链接** | 仅音频 stem |

**★ 结论：这三家没有一家做「音频→音符级乐谱」。它们证明的是「分离」和「和弦」已商品化，而「音符级 + 记谱」仍是空白——但这个空白在 A1 里已被 ScoreCloud/AnthemScore/Klangio/Songscription/爱扒谱 填了一部分。真正的空白要由 A5 精确界定。**

### A3. Melodyne（Celemony）DNA 复调编辑

**★ 首要区别：Melodyne 是「音频编辑器」，不是「自动转谱器」。** 它的产物是**被修改后的音频**，不是可读谱面。MIDI/谱面只是副产品。把它当竞品对标「转谱精度」是类别错误。

- **官方定位（一手）**：https://www.celemony.com/fr/melodyne/what-is-melodyne — "Melodyne vous donne un accès sans égal à tous les détails musicaux de vos enregistrements et samples – **note par note**... une analyse sophistiquée qui étudie en profondeur vos enregistrements... reconnaît et comprend les relations musicales qu'ils recèlent : **les notes individuelles et leurs caractéristiques, les gammes, les tonalités et les accords, le timing, le tempo, la couleur sonore**. Et avec Melodyne, vous pouvez **éditer** tout cela... Les voix bien sûr, mais aussi tous les types d'instruments, **y compris polyphoniques comme le piano ou la guitare**."
  → 官方明确：**支持复音乐器（钢琴、吉他）**；识别音符个体属性 + 音阶/调性/和弦 + 时序/速度/音色；核心动词是 **éditer（编辑）**。
- **DNA 是专利算法（一手）**：https://www.celemony.com/de/melodyne/melodyne-5-editions — "Melodyne editor enthält die **patentierten DNA-Algorithmen**, mit denen Sie **jedes** Instrument und Sample bearbeiten und beliebig musikalisch umformen können. Nicht nur das Tempo, das Timing und die Melodien – sondern auch die **Harmonien**."
  → **DNA 有专利保护。[推测] 我们若自研复调音符分解，需留意 Celemony 专利族（未做专利检索，见 E）。**
- **三种分析算法（二手·midifan 2009 评测）**：**Melodic（旋律）/ Percussive（打击乐）/ DNA Polyphonic（复音）**。用户须手动选算法；音高探测不一定 100% 准，可用 **Note Assignment 模式**手动指定/修正（典型错误是**八度错位**）。
- **工作流是非实时（一手+二手）**：先 Transfer 录入/分析音频，再在「钢琴卷帘 + 带音高波形」界面逐音编辑。百度百科归纳为「非实时处理架构：先录制分析后编辑」。
- **★ 能导出 MIDI（二手·midifan 评测，2009-11-19）**：https://www.midifan.com/modulearticle-detailview-1843.htm — "你可以导出 DNA 探测出的音符为 MIDI 文件，**包括音高、时长和音量信息**...你完全可以用导出的 MIDI 换上虚拟乐器来替换糟糕的录音，**还有你可以直接生成乐谱**。简而言之这是个很实用的小功能，**不过由于音频里有带瞬时电平的起音，所以 MIDI 文件并不会完全跟音频听起来吻合**。"
  → **即：Melodyne 能出 MIDI，但起音/时值与听感不完全吻合，且不含小节/拍号/调号的记谱层。** 这正是 A1.0 揭示的「音符→乐谱」鸿沟。
- **精度口碑（二手，非量化）**：
  - midifan 评测缺点原文："**如果你需要自然的声音编辑结果，别指望现在的复音模式能达到单音模式的效果**"；"一些说明书里介绍的功能并未实现"。优点：改变复音中单个音的音高来重编乐句、可 remix/声音设计。价格 **349 美元**（2009 年 Melodyne Editor）。
  - CSDN（2026-09-01，**[二手·自媒体]**）："DNA 的识别效果取决于素材的复杂程度。**完全失真的电吉他、鼓组混合的低频、或者空间混响极重的录音，识别精度会快速下降**"；建议用「音符分离工具」切断错误连接、调检测灵敏度。
  - **无任何公开量化精度数据（F1/准确率）**。Celemony 不发布基准。
- 版本沿革（二手·百度百科）：Melodyne 3（2005）引入复音算法；5.1.0 强化 **ARA（Audio Random Access）**集成、多轨同时编辑、**和弦轨内容经 MIDI 导出为 lead sheet**；时间拉伸范围 ±1000%；Quantize Time Macro 自动对齐节奏网格。
- **对我们的启示 [推测]**：Melodyne 验证了「**逐音可编辑的 piano-roll 式界面 + 手动修正八度/分离错误连接**」是专业用户接受的交互范式。我们的「极简谱面编辑器」可借鉴其**「先分析→显示候选音符→用户拖拽修正」**闭环，但**不必做音频重合成**（那是 Melodyne 的护城河，也是它的复杂度来源）。

### A4. 中文市场：扒谱 / 音频转简谱

#### A4.1 ★ 爱扒谱 aibapu.cn — 中文头部扒谱平台，但「音频→简谱」并非直通

来源：https://aibapu.cn/ 官网首页（抓取 2026-11-18）分级 **[一手·官网]**

**主体信息（一手，可核验）**：运营方 **湖南正合元信息科技有限公司**；地址 湖南省长沙市天心区友谊路鑫远杰座2309室；电话 0731-89923071；邮箱 385098930@qq.com；备案 **湘ICP备19016134号-17**。
→ **辟谣**：其 SEO 文章 https://aibapu.cn/news/2554.html 声称「团队由**上海音乐学院与复旦 NLP 实验室**联合组建」「针对中文歌曲深度训练，识别率提升 **27%**」「首次实现简五对照自动排版」「已有 **40 家版权公司**接入旋律相似度检测」。**这些说法与官网工商主体信息不符，且无任何可核验来源，判定为 SEO 营销内容，不采信。** 该站友情链接指向 PaperFace / 蕉稿 / 查必过 / 洽文 / PaperGreat / 笔栈 / MindSea 等**论文写作站群**，[推测] 属同一流量生意矩阵，内容可信度低。

**真实产品矩阵（官网导航，一手）**：一键扒谱 `/transition` · 音轨分离 `/separate` · 五线谱转MIDI `/staff-to-midi` · **简谱制作 `/notation`** · 五线谱制作 `/staff` · 歌曲生成 `/text-to-audio` · 音色克隆 `/text-to-speech` · 五线谱库 `/resource`

**★ 关键判断：扒谱与简谱是两个割裂的功能，简谱不是扒谱的输出格式。**
- **一键扒谱输出（官网原文）**："上传 MP3、WAV、MP4 等音视频，AI 识别其中的旋律与乐器，输出**五线谱 PDF 与 MIDI**；**吉他、贝斯另可导出 GP5**。"（FAQ 补充含 **MusicXML**）
- **简谱制作（官网原文）**："**在线编辑简谱**，支持音符、歌词与**多声部编排**，可**导入 MusicXML/MXL 乐谱进行校订**，通过变速试听辅助核对，导出分页 PDF 或 PNG 图片，满足教学与排练用谱需求。"
- **★ 其自家博客明确承认需二次导入（一手，2026-11-16 / 2026-11-14）**：
  - https://aibapu.cn/news/4897.html ："爱扒谱一键扒谱输出五线谱PDF、MusicXML和MIDI，吉他与贝斯另有GP5；**要简谱须把 MusicXML 导入电脑版简谱工作台编辑**。**页面未声明识别准确率，校对不可省略**。"
  - https://aibapu.cn/news/4893.html ："提交后可取回五线谱PDF、MusicXML和MIDI...**要简谱还需把 MusicXML 导入电脑版简谱工作台**。结果是**待核对的初稿，不是人工校对后的成品**。"
  → **结论：中文头部平台目前做不到「音频 → 简谱」一键直通；且简谱工作台仅电脑版。这正是我们 Web 端「五线谱+简谱双输出」的可攻击缺口。**

**★ 复调能力：实质是「先分离、再单乐器扒谱」（一手 FAQ 原文）**
- "直接上传多乐器混合音频做单乐器打谱，导致识别准确率偏低，纠正方法：**先使用平台音轨分离功能提取对应乐器的独立音轨，再上传进行扒谱操作**。"
- "上传的音频尽量保持清晰无杂音，**避免多轨乐器声音叠加**，可最大程度保障识别准确率。"
- 音轨分离能力：人声/伴奏两轨，或单独提取 **钢琴、吉他、贝斯、鼓、弦乐、管乐（6 类）**。
→ **它的「多声部」靠源分离（source separation）实现，不是复调转录。与 Moises/LALAL 同类思路。**

**精度声明（厂商声明，未经独立验证，且自相矛盾）**：FAQ 多处称「**平均识别率可达 96.3%**」（/faq/4956、4957、4952、4948、4949），**无任何方法学、测试集、指标定义**；而自家博客 /news/4897.html 却说「**页面未声明识别准确率**」。→ **96.3% 判定为营销数字，不采信。**

**计费与限制（一手）**：
- 扒谱 / 音轨分离：**5 积分/分钟**，不足 1 分钟按 1 分钟计；注册赠 **5 积分**（≈1 分钟）
- 五线谱转 MIDI：**1 积分/页**，失败退还；**只接受可编辑五线谱 PDF，扫描件/拍照/手写谱不受理**
- **简谱制作本身免费，但转谱仍计费**
- 输入：MP3 / MP4 / WAV / M4A / FLAC；**单文件 ≤100MB、时长 ≤10 分钟**
- **★ 文件与结果 7 天后删除**（/news/4895.html）→ 短留存策略，B4 可参照
- 分销：邀请好友返佣 **30%**，订单 7 日后结算，累计满 **50 元**自动打款支付宝
- 已有法律文本：**《曲谱投稿与版权协议》`/score-submission-agreement`**、《音色克隆授权协议》`/voice-cloning-agreement`、《用户隐私协议》`/user-privacy`（**待抓取，B4 直接可用**）
- 目标场景自述：琴行教学（PDF+MIDI 课件双格式）、翻唱伴奏、乐器进阶练习（分轨跟练）、原创配乐
- 用户证言（一手站点但属营销文案）："偶尔有几个音识别得不太准，手动改一下也还好"（音乐学院学生）；"主要拿来把吉他轨单独抽出来，跟着原声一句一句扒"（吉他爱好者）→ **[推测] 真实用户行为是「分轨 + 逐句人工核对」，不是「一键出成品」。**

#### A4.2 其他中文工具（多为二手，可信度分级标注）

| 名称 | 声称能力 | 简谱? | 证据分级 |
|---|---|---|---|
| **反谱** miaogaichong.com | 浏览器上传 MP3/WAV/MP4，AI 识别音高/节奏/调号；**官方宣称识别率 99%**；PDF 五线谱 + MusicXML；吉他/贝斯另出 **Guitar Pro GP5**；内置人声分离与音轨分离 | 未提及 | **[二手·头条号测评，2026-07-11]**，99% 为厂商声明，未核实 |
| **有谱**（微信小程序） | "**自动简化复杂和声，输出适合新手练习的简易简谱**，去除晦涩变化音"；免费基础转写不限短音频次数；导出图片简谱 | **是（仅简谱）** | **[二手·头条号，2026-08-05]**。自述局限："**仅支持简谱输出，无五线谱、吉他六线谱，不支持多轨分离**" → **单旋律简化路径，非复调** |
| **弹琴吧吉他钢琴谱** | 吉他+钢琴曲谱库；**"在播放乐谱时，软件底端显示对应钢琴键盘或者吉他琴颈，弹奏有亮灯贴心提示"** | 有简谱曲谱 | **[二手·豌豆荚应用介绍，2023-06-25]** ★ **这就是我们「指法/键位高亮」的现成先例，详见 C2** |
| **EOP 简谱大师** | 简谱打谱/编辑，MIDI 导入（有「MIDI导入显示不全」问题） | 是（打谱，非转录） | **[二手·B站教程标题]** |
| **易谱** | 简谱制作 | 是（打谱） | **[二手·B站教程标题]** |
| **MuseScore 简谱插件** | 五线谱→简谱；B站有「五线谱转简谱只用1款开源免费软件完成」「MuseScore 3简谱插件」「musescore简谱版本」 | 是（转换） | **[二手·B站]**，开源实现已核实，见 A4.3 |
| **Capella Audio2Score Pro 5** | 音频转谱，中文教程圈热推，主打古典 | 未核实 | **[二手·B站标题]** |
| **音壳音乐学院** | 教学 + 音频转简谱 | 声称是 | **[二手·ZOL 问答，可信度低]** |
| **魔音工坊 / 随身谱 / ScoreCleanse** | 音频转简谱 | 声称是 | **[二手·ZOL 问答匿名回答，可信度极低，未核实]** |
| **扒谱助手 apk**（个人开发者） | 边听 MP3/m4a 边**手动**点钢琴键输入简谱，可保存/试听 txt 简谱 | 是（手动） | **[一手·CSDN 开发者自述，2021-09-06]** → **非自动转录，是手动记谱辅助** |

#### A4.3 ★ 简谱开源生态（GitHub API 实测，一手）

方法：`api.github.com/search/repositories?q=jianpu`（total **301**）与 `q=numbered+musical+notation`（total **67**），抓取 2026-11-18。**许可证字段来自 GitHub API 的 `license.spdx_id`，一手。**

**可直接用于「MusicXML/JSON → 简谱渲染」的库（我们的关键上游）**：

| 仓库 | Stars | 许可证 | 说明 |
|---|---|---|---|
| **flufy3d/JianpuRender** | 16 | **Apache-2.0** | "A lightweight **TypeScript** library that renders Jianpu (numbered notation) **from MusicXML or JSON to SVG**" ★ **最契合我们 Web + Rust 管线** |
| **lzh9102/musicxml_to_jianpu** | 55 | **MIT** | "Create JianPu notation from MusicXML" |
| **ssb22/jianpu-ly** | 132 | **Apache-2.0** | 用 Lilypond 排印简谱 |
| **nybbs2003/lilypond-Jianpu** | 26 | **Apache-2.0** | Lilypond 简谱显示插件 |
| **madderscientist/jpFun** | 36 | **Apache-2.0** | 函数式简谱排版脚本语言 |
| **bgArray/NumberedMusicalNotationLib** | 3 | **Apache-2.0** | 简谱编码库 |
| **felixhao28/react-jianpu** | 84 | **None（无许可证）** | React 简谱渲染器 ★ **无许可证 = 保留所有权利，不可直接用** |
| **mattuylee/numerical-notation-editor** | 41 | **GPL-3.0** | Web 所见即所得在线简谱编辑器 ★ **GPL 传染风险，见 B6** |
| **sirsoweird/jianpu-plugin** | 33 | None | MuseScore QML 插件，在上方谱表加简谱 |
| **Mind-Ext/MuseScore-Integer-Notation** | 15 | GPL-3.0 | MuseScore 数字/简谱插件 |
| **acow/EasyJianpuPlugin** | 11 | GPL-3.0 | MuseScore 简谱插件 |
| **Akane0721/OrpheusNet** | 40 | MIT | **简谱 OMR**（图像→简谱） |
| **lodebar2026/dolce** | 96 | NOASSERTION | 简谱+五线谱编辑/识谱/排版，图片/PDF 本地离线 OMR |
| **madderscientist/je_score_operator** | 101 | None | je 简谱处理：转调/播放/制谱/MIDI 提取 |
| **raypu-stacksmith/Staff-to-Numbered-Musical-Notation-Conversion-Engine** | 0 | None | "Converts **full piano sheet music** into cleanly typeset numbered notation (Jianpu)" ★ **复调钢琴谱→简谱，正是我们的难点** |
| **A-passing-of-MOHS/Tin-Whistle-Numbered-Musical-Notation-Generator** | 4 | None | "Simple whistle **fingering diagram** generator" ★ **简谱+指法图结合的先例（锡笛）** |
| **yetist/jianpu-spec** | 28 | None | 简谱脚本规范 |
| **Linho1219/open-fanqie** | 40 | MIT | 番茄简谱开源实现 |
| **journey-ad/jianpu** | 53 | MIT | Web Audio API 把数字简谱转钢琴曲（**示范音播放可借鉴**） |
| **Hadron67/quick-midi** | 20 | MIT | 简谱→MIDI |
| **xPanZuo/x-Vacle** | 23 | OFL-1.1 | 简谱字体 |
| **RWinslow/jianpu-ascii-font** | 45 | NOASSERTION | 简谱 ASCII 连字字体 |

**★ 判断（我的推理）**：**「简谱渲染」在开源界已是成熟商品件**（Apache-2.0/MIT 的 MusicXML→SVG 库现成），**不构成技术壁垒，也不构成差异化**。真正的难点与差异化在于：
1. **复调钢琴谱 → 简谱的排版语义**（简谱本质是单旋律记谱法，多声部需分行/分声部标记，`raypu-stacksmith/...` 仅 0 star 说明无人做好）；
2. **音频 → 结构化谱面（小节/拍号/调号/量化）**（A1.0 已证明这是全行业瓶颈）；
3. **指法生成 + 教学闭环**（见 C3）。
→ **简谱是「中文市场准入必需项」，不是「护城河」。差异化必须押在 2+3。**

### A5. 关键判断题：「复调自动转谱 + 简谱输出 + 指法教学」有没有人同时做到？

#### A5.1 先把三个能力定义成可判定的标准（避免用模糊词自欺）

| 能力 | 判定标准（必须全部满足才算「做到」） |
|---|---|
| **① 复调自动转谱** | 输入**含多个同时发声音符**的音频（钢琴双手 / 吉他指弹 / 乐队混音），**无需人工逐音输入**，输出**带节奏量化与小节线的结构化乐谱**（MIDI 不算，piano roll 不算，和弦序列不算） |
| **② 简谱输出** | 从**同一份音频或同一份结构化谱**，**自动**生成**数字简谱**（1234567 + 高低八度点 + 减时线 + 附点 + 小节线），**无需用户手动导入桌面软件再排版** |
| **③ 指法教学** | (a) **音符级**指法标注（吉他弦-品 / 钢琴指号），**不是和弦指型图**；且 (b) **有「跟弹判定」**——听用户弹、判对错、给反馈 |

#### A5.2 全量对照矩阵（依据 A1–A4、B6、C1–C3 已核验证据）

| 竞品 | ①复调转谱 | ②简谱 | ③a音符级指法 | ③b跟弹判定 | 三项同时？ |
|---|---|---|---|---|---|
| **Klangio**（A1.0） | ✓ 复调，Score F1 0.67（**厂商基准，未经独立验证**） | ✗ | ✗ | ✗ | **否** |
| **AnthemScore**（A1.2/A1.3） | ✓ 复调（**忽略 offset，时值靠猜**） | ✗ | ✗ | ✗ | **否** |
| **ScoreCloud**（A1.6/A1.7） | ✓ 复调（**麦克风复调需 PLUS/PRO，文件导入需 PRO**） | ✗ | **✗ 官方明写「guitar tablature is not available」** | ✗ | **否** |
| **Songscription**（A1.4） | ✓ 单乐器准；**Multi-Instrument 仍 beta** | ✗ | ✗ | **△ Anything Piano 在做** | **否** |
| **Melody Scanner**（A1.5） | **✗ 官方明写「Currently only solo instruments are supported」** | ✗ | ✗ | ✗ | **否** |
| **Melodyne**（A3） | **✗ 是编辑器不是转谱器** | ✗ | ✗ | ✗ | **否** |
| **Chordify**（A2.3） | ✗ 只到和弦级 | ✗ | ✗ 和弦图 | ✗ | **否** |
| **Moises**（A2.1） | ✗ 只到和弦级 | ✗ | **✗ 是和弦指型图 + 变调夹 + 3 难度** | ✗ | **否** |
| **LALAL.AI**（A2.2） | ✗ 纯分离 | ✗ | ✗ | ✗ | **否** |
| **爱扒谱**（A4.1） | ✓ 分离优先 + 五线谱/MIDI/MusicXML/GP5 | **✗ 须把 MusicXML 导入「电脑版简谱工作台」手动编辑** | ✗ | ✗ | **否** |
| **有谱小程序**（A4.2） | **✗ 自动简化和声** | ✓ 仅简谱 | ✗ | ✗ | **否** |
| **反谱 / EOP简谱大师 / 易谱**（A4.2） | 部分（**99% 属营销话术，不采信**） | 部分 | ✗ | ✗ | **否** |
| **弹琴吧**（C2.3） | ✗ 曲库 playback | ✗ | **△ 播放时键盘/琴颈亮灯** | ✗ | **否** |
| **Yousician**（C1.3） | ✗ 固定曲库 | ✗ | △ 下落音符 | **✓ 麦克风实时** | **否** |
| **Simply Piano**（C1.3） | ✗ 固定曲库 | ✗ | △ | **✓ 麦克风 + Wait Mode** | **否** |
| **flowkey**（C1.3） | ✗ 固定曲库 | ✗ | **△ 真人手部视频（非算法）** | **✓ 麦克风 + MIDI** | **否** |
| **Skoove**（C1.3） | ✗ 固定曲库 | ✗ | ✗ | **✓ 自适应** | **否** |
| **Tonic**（C1.3） | ✗ 固定曲库 | ✗ | **△ TAB/五线谱并行 + stem 静音** | ✓ | **否** |
| **Tomplay**（C1.3） | ✗ 固定曲库 | ✗ | **✓ 自动指法/弓法标记** | **✓ AI 伴奏跟随** | **否** |
| **MuseScore Learn**（C1.3） | **✗ 谱须已存在于 musescore.com** | ✗ | ✗ | **✓ 任意谱挂麦克风评分** | **否** |
| **小叶子智能陪练**（C2.1） | ✗ 正版固定曲库 | ✗ | △ 名师视频示手型 | **✓ 弹对变绿/弹错卡住/5秒后提示** | **否** |
| **VIP陪练 / 小马AI**（C2.2） | ✗ | ✗ | ✗ | ✓ | **否** |
| **★ TabForge**（C3.4，MIT，7★） | **✓ Demucs→Basic Pitch→量化→小节线** | **✗** | **✓ Viterbi 弦-品 + 钉住重排** | **✗ 无麦克风输入** | **否（差②与③b）** |
| **★ TART**（C3.2，ISMIR 2026） | ✓ 吉他专用 | ✗ | **✓ 弦-品 + 技法，端到端 Tab F1 仅 54.08%** | ✗ | **否** |
| **我们（规划）** | ✓ 目标 | ✓ 目标 | ✓ 目标 | ✓ 目标 | **目标：是** |

#### A5.3 ★ 第一层答案：**没有任何一家同时做到三项。**

**但「没人做」本身不构成差异化。** 必须回答用户的第二问：**是真没人做，还是各自太难/需求太窄？**

#### A5.4 ★★ 第二层答案：逐项拆解「为什么没人做」

**① 复调自动转谱 —— 真的难，但已被重资产玩家占住，不是空白**

证据（全部已核验）：
- **A1.0 Klangio 2026 基准（130 clips / 13 sets）**：最好的 Score F1 也只有 **0.67**；**raw note F1 0.72–0.82 而 score F1 0.19–0.67** → **差距在记谱不在音高**；**bar F1：Klangio 0.72 vs 开源 0.10–0.17**；**jazz guitar 0.08–0.23、orchestra 0.06–0.22 全线失败**；**MuScriptor 的 beat tracker 在 117/130 个片段回退到默认速度**。
- **A1.3 AnthemScore 作者自述（一手）**：「**I trained the CNN to find which notes start in each region and ignored offsets… I assume that every note ends when the next note begins**」→ **时值是猜的**。
- **C3.2 TART（一手 arXiv）**：吉他端到端 Tab F1 **54.08%**。
- **A2.2 LALAL.AI 官方 FAQ（一手）**：「**dense mixes with reverb, harmonies, and overlapping instruments may be harder to separate cleanly**」。
- **A3 Melodyne（二手评测）**：失真电吉他/鼓混低频/重混响下精度快速退化。

→ **判定：这一项「太难」是真的，但难的是「达到出版级」，不是「达到可用级」。** A1.0 已证明 **piano 0.63–0.76、fingerstyle 0.89–0.94 是可用区间**——**正好是我们的两个首发乐器。**
→ **且这一项不是空白**：Klangio（有 GEMA PLAI 授权）、AnthemScore（v6 + 新 Web 版）、Songscription、爱扒谱、MuScriptor（Kyutai）都在做。**我们进入的是一个已有在位者的红海，且我们的开源栈精度更低（B6.4）。**

**② 简谱输出 —— 技术上不难，是「需求地理隔离」造成的空白**

证据：
- **A4.3 GitHub 核验**：`flufy3d/JianpuRender`（16★，**Apache-2.0**，TS，MusicXML/JSON→SVG）、`lzh9102/musicxml_to_jianpu`（55★，MIT）、`ssb22/jianpu-ly`（132★，Apache-2.0）等 → **MusicXML→简谱渲染是已商品化的能力，不是技术壁垒。**
- **A1.2/A1.4/A1.5/A1.7**：AnthemScore、Songscription、Melody Scanner、ScoreCloud **全部无简谱**（逐一核验）。
- **A4.1 爱扒谱自家博客（一手）**：「**要简谱须把 MusicXML 导入电脑版简谱工作台编辑**」→ **中文头部扒谱工具也没打通自动简谱。**
- **A4.2 有谱小程序**：**只做简谱，但自动简化和声、无五线谱、无 TAB、无分离** → **简谱需求真实存在，但现有供给是「阉割版」。**

→ **判定：这一项空白的原因是「需求只在中国，而中国团队不做复调转谱；西方团队做复调转谱但没中国市场动机」。是地理/产业隔离，不是技术难。**
→ **★ 因此：简谱是「本地化必需项」，不是「护城河」。** 任何竞品只要想进中国市场，**几周内就能用 Apache-2.0 库加上简谱**。**我们不能把公司押在「别人没有简谱」上。**
→ **真正有壁垒的子问题是 A4.3 已指出的：「复调钢琴 → 简谱的排版语义」**（双手如何分行、和弦如何在数字简谱里堆叠、跨小节连线、装饰音）。**开源库大多只处理单旋律**（`raypu-stacksmith/Staff-to-Numbered-Musical-Notation-Conversion-Engine` 0★ 且 **None 许可**，说明这块确实少人做）。**这才是简谱层唯一可能的技术壁垒。**

**③ 指法教学 —— 必须拆成三层，三层各有在位者**

| 子层 | 在位者 | 我们的空间 |
|---|---|---|
| **和弦级指型图** | **Moises**（真实可用指法 + 变调夹适配 + 3 难度 + MusicXML/iReal Pro 导出，A2.1 一手） | **已被占满，不要进** |
| **音符级指法算法** | **TabForge**（Viterbi over hand positions，GuitarSet 调参，钉住重排，MIT，C3.4）；**TART**（学术 SOTA，端到端 54%） | **算法已公开且 MIT，不是壁垒**；**但「中文简谱 + 指法」的组合无人做** |
| **跟弹判定 + 教学闭环** | **Yousician / Simply / flowkey / Skoove / Tonic / Tomplay / MuseScore Learn / 小叶子 / VIP陪练**（C1、C2） | **全部依赖固定曲库** |

→ **判定：这一项「需求太窄」是假的——中文陪练市场年费 ¥1680–2899（C2.1，二手电商），海外 $119.99–179.99/年（C1.3，二手），需求与付费意愿都很强。**
→ **真正的原因是「产业分工」：教学厂商不买转谱技术，因为固定曲库已够用，且转谱精度不可控会毁掉教学体验。**

#### A5.5 ★★★ 第三层答案：真正的障碍是一条「正确率鸿沟」

**这是本次调研最重要的推理，也是 A5 的核心结论。**

**鸿沟的两端（数字全部来自已核验证据）**：
- **教学层要求的谱面正确率：接近 100%。** 因为跟弹判定是「拿目标谱去比对用户弹奏」（C1.0）。**目标谱错一个音，用户弹对了反而被判错** → 新手会立刻崩溃、卸载。**flowkey/Simply/小叶子 全部用人工编曲的正版曲库来保证这一点**（C1.5、C2.1「正版电子曲谱」）。
- **自动转谱实际能达到的正确率：50%–70%。** Score F1 最好 0.67（A1.0），吉他端到端 Tab F1 54.08%（C3.2），开源栈 bar F1 0.10–0.17（A1.0）。

**→ 鸿沟 = 30–50 个百分点。**

**为什么没人跨这条鸿沟（我的推理）**：
1. **教学厂商的解法是「绕过去」**：花钱买曲库 + 人工编曲。**这是重资产，但正确率 100%。** 它们没有动机去碰转谱。
2. **转谱厂商的解法是「不承诺教学」**：卖工具给**会识谱的人**（编曲者、扒谱爱好者），**让专业用户自己校对**。**AnthemScore 的 tap-downbeats + 似然滑杆、Songscription 的 piano-roll 编辑器、Melodyne 的 Note Assignment、爱扒谱的「校对不可省略」——全部是同一个逻辑：把校对责任交给有能力的人。**
3. **★ 于是「转谱 + 教学」的组合卡在一个死结上：教学的目标用户是新手，而新手恰恰是最没有能力校对谱的人。** 让一个连五线谱都怕（C4 P2「豆芽菜」）的人去改 AI 转错的谱，**是反人性的**。
4. **这就是为什么三项没人同时做——不是任何一项太难，也不是需求太窄，而是「①的输出质量」与「③的输入要求」之间，缺一个「新手也能完成的校对环节」。**

#### A5.6 ★★★★ 我们的差异化支点：不是「三合一」，而是「自演奏录音让校对变得可行」

**★ 关键洞察（我的推理，这是整个差异化论证的承重墙）**：

**「用户自己弹的录音」这个输入，从根本上改变了校对任务的性质。**

| | 固定曲库 App 的场景 | 我们的场景 |
|---|---|---|
| 用户面对的音乐 | **陌生的新歌** | **他自己刚弹的东西** |
| 用户脑中的参照 | 无（只有谱面） | **听觉记忆 + 肌肉记忆 + 运动意图** |
| 发现转谱错误的能力 | **极低**（不知道对的应该是什么） | **极高**（「我刚才明明弹的是这个音」） |
| 校对所需技能 | 需要识谱能力 | **只需要「听出不对」+ 在指板/键盘上点一下** |
| 校对动机 | 弱（谱是别人给的） | **强（这是自己的演奏记录，有情感所有权）** |

**→ 因此：TabForge 的「点一个音 → 在虚拟指板上选新位置 → 指法搜索围绕你的钉住点重排周围音」（C3.4 一手）这个交互，在「自演奏」场景下第一次变得对新手可用。** 用户不需要懂五线谱，他只需要**听回放、发现不对、在指板图上点正确的位置**。**这是「图形化 + 听觉反馈」的校对，不是「记谱学」的校对。**

**→ 我们的极简编辑器因此不是「补救技术缺陷的妥协」，而是「差异化得以成立的核心机制」。** 它填平了 A5.5 的鸿沟。

**★ 三个支撑证据**：
1. **C1.0（Songscription 一手自述）**：「App 知道你應該彈哪些音，只需要檢查你有沒有彈出來……**這比完整轉譜容易得多**」→ **跟弹判定对谱面错误的容忍度高于我们的直觉**：只要用户把谱改到「自己认可」，判定就自洽（**他弹的和谱一致就算对**）。**★ 这意味着教学闭环的正确率标准可以从「客观 100%」降为「用户主观认可」——鸿沟被重新定义了。**
2. **C3.4（TabForge 一手）**：calibration loop「hear something wrong — hit 🚩 and keep listening; edit notes on the virtual fretboard」+「export your corrected version as reference MIDI」→ **已有人把「听校」做成产品闭环。**
3. **A2.1（Moises 一手）**：「偶尔也会出错。因此，我们也提供手动编辑和弦的选项」→ **在位者自己承认「自动 + 手动修正」是行业常态。**

#### A5.7 ★ 差异化成立性的最终判定

**判定：差异化「成立，但脆弱，且护城河不在功能组合」。**

**成立的理由（可证伪）**：
1. **矩阵证明无人在位**（A5.2，24 家逐一核验）。
2. **障碍被识别且被我们的输入形态化解**（A5.5→A5.6）：**自演奏录音让新手能校对，从而打通「转谱→教学」。**
3. **需求真实**：中文扒谱有付费运营者（爱扒谱，ICP 备案 + 积分制 + 投稿分成，A4.1/B4.2）；简谱有专门小程序（有谱，A4.2）；陪练有 ¥1680+/年 的付费（C2.1）。
4. **技术可达**：B6.4 的干净栈全部许可证已核验；C3 的 Viterbi 指法无需训练；C1.1 的跟弹判定是纯 DSP。**「Rust + CPU + 不自训练」约束下可行。**
5. **首发乐器正好落在可用精度区间**：A1.0 的 piano 0.63–0.76、fingerstyle 0.89–0.94。

**脆弱的理由（必须写进风险登记）**：
| 威胁 | 证据 | 时间窗 |
|---|---|---|
| **★ TabForge 已实现 ~80%，MIT，只差简谱 + 跟弹 + 中文** | C3.4 一手 README | **极短。加简谱只需接一个 Apache-2.0 库（A4.3）** |
| **Songscription Anything Piano 已在做「录音→钢琴谱→跟弹」** | C1.5 [二手·竞品自述] | 已在路上 |
| **MuseScore Learn 已给任意谱挂麦克风评分，只差「音频→谱」** | C1.3 [二手] | 大厂，随时可补 |
| **Moises 已有分离 + 和弦指法 + MusicXML 导出，只差音符级** | A2.1 一手 | 资金雄厚（Charlie Puth 任首席音乐官） |
| **AnthemScore v6 已出 Web 版，直接撞我们的形态** | A1.2 | 已发生 |
| **简谱是商品化能力，不是壁垒** | A4.3 | 立即 |
| **键盘/指板高亮在中国已有（弹琴吧）** | C2.3 | 已发生 |
| **我们的开源栈精度低于在位者（MuScriptor 权重 NC 不可用）** | B6.1/B6.4 | 结构性劣势 |

**★ 因此真正的护城河候选（按强度排序，我的推理）**：
1. **★★「自演奏 → 听校 → 指法 → 跟弹」的完整 UX 闭环**，尤其是**让不懂记谱的人能改谱**的交互设计。**这是设计壁垒，不是代码壁垒，难被 MIT 仓库复制。**
2. **★ 复调钢琴 → 简谱的排版语义**（双手分行、和弦堆叠、跨小节连线）。**A4.3 证明这块开源供给几乎为零且许可不明。**
3. **★ 中文成人/兴趣向定位**（避开小叶子/ VIP陪练 的琴童考级主场，C2.5）。
4. **☆ 渠道与分发**。**TabForge 只有 7★ 说明「做出来」≠「有人用」。** [推测] 这个赛道的真实瓶颈可能是分发而非技术。

**★ 需求是否太窄的反证与诚实标注**：
- **反证**：上述付费证据表明三个子需求各自都成立。
- **但「三者的交集」有多大，本次未检索到任何量化数据。** **未检索到「既想扒自己的演奏、又要简谱、又要学指法」的人群规模调查。** 这是 A5 判断中**最大的未验证假设**，已列入 E。
- **[推测] 交集人群画像**：中国成人吉他/钢琴自学爱好者，会弹一点但识谱弱，想把自己即兴/翻弹记录下来并照着练。**这个人群真实存在（百度贴吧/小红书大量「求扒谱」「自己弹的怎么记下来」类内容），但规模与付费意愿未验证。**
- **★ 建议的最小验证动作（不写代码）**：先做一个**「录音→简谱+五线谱→可听校」**的极薄原型投放到吉他/钢琴自学社群，**只测一个指标：用户是否愿意花时间校对**。**若不愿意，A5.6 的承重墙倒塌，整个差异化不成立。** 这比先做指法算法重要得多。

---

## B. 版权与法律风险

### B1. 商业录音转谱：著作权归属与平台责任

#### B1.1 一手法条原文（已逐条核对条号）

**来源**：《中华人民共和国著作权法》全文，共产党员网（中共中央组织部主办）转载 https://www.12371.cn/2023/08/12/ARTI1691822019254110.shtml
**版本**：1990-09-07 通过；2001、2010 两次修正；**2020-11-11 第十三届全国人大常委会第二十三次会议第三次修正**（现行有效，2021-06-01 施行）。
**分级 [一手·法规原文]**（政府/党媒官方转载，非商业法律数据库）。交叉核对：最高人民法院公报 http://gongbao.court.gov.cn/Details/cd3760ef0abbb8ab05e3aeaf9084ca.html （该页为**旧版**，条号不同，勿混用）。

**第十条第一款（与本任务直接相关的项，逐字）**：
- **（五）复制权**："即以印刷、复印、拓印、录音、录像、翻录、翻拍、**数字化**等方式将作品制作一份或者多份的权利；"
- **（六）发行权**："即以出售或者赠与方式向公众提供作品的原件或者复制件的权利；"
- **（九）表演权**："即公开表演作品，以及用各种手段公开播送作品的表演的权利；"
- **（十二）信息网络传播权**："即以有线或者无线方式向公众提供，使公众可以在其选定的时间和地点获得作品的权利；"
- **（十四）改编权**："即改变作品，创作出具有**独创性**的新作品的权利；"
- **（十六）汇编权**："即将作品或者作品的片段通过选择或者编排，汇集成新作品的权利；"

**第十二条（署名推定，2020 新增/改写）**："在作品上署名的自然人、法人或者非法人组织为作者，且该作品上存在相应权利，**但有相反证明的除外**。作者等著作权人可以向国家著作权主管部门认定的登记机构办理作品登记。与著作权有关的权利参照适用前两款规定。"

**第十三条（演绎作品）**："改编、翻译、注释、整理已有作品而产生的作品，其著作权由改编、翻译、注释、整理人享有，**但行使著作权时不得侵犯原作品的著作权**。"

**第十六条（双重许可）**："使用改编、翻译、注释、整理、汇编已有作品而产生的作品进行**出版、演出和制作录音录像制品**，应当取得**该作品的著作权人和原作品的著作权人**许可，并支付报酬。"

**第二十三条（保护期 → 公有领域判断）**："自然人的作品，其发表权、本法第十条第一款第五项至第十七项规定的权利的保护期为**作者终生及其死亡后五十年**，截止于作者死亡后第五十年的12月31日……"

**★ 第二十四条（合理使用，含前置三步检验）**：
> "在下列情况下使用作品，可以不经著作权人许可，不向其支付报酬，**但应当指明作者姓名或者名称、作品名称，并且不得影响该作品的正常使用，也不得不合理地损害著作权人的合法权益**：
> **（一）为个人学习、研究或者欣赏，使用他人已经发表的作品；**
> ……
> **（六）为学校课堂教学或者科学研究，翻译、改编、汇编、播放或者少量复制已经发表的作品，供教学或者科研人员使用，但不得出版发行；**
> ……
> （九）免费表演已经发表的作品，该表演未向公众收取费用，也未向表演者支付报酬，且不以营利为目的；
> ……
> 前款规定适用于对与著作权有关的权利的限制。"

**第五十三条（民事+行政+刑事）**：侵权行为「同时损害公共利益的」，由主管著作权部门责令停止、警告、没收违法所得、没收并无害化销毁侵权复制品**以及主要用于制作侵权复制品的材料、工具、设备**；违法经营额 5 万元以上的可并处 **1–5 倍罚款**；不足 5 万或难以计算的可并处 **25 万元以下罚款**；构成犯罪的追究刑责。其中**第（一）项**："未经著作权人许可，**复制、发行**、表演、放映、广播、汇编、**通过信息网络向公众传播**其作品的，本法另有规定的除外；"

**第五十四条（赔偿）**：按权利人实际损失或侵权人违法所得；难以计算的参照权利使用费。**"对故意侵犯著作权……情节严重的，可以在按照上述方法确定数额的一倍以上五倍以下给予赔偿。"**（惩罚性赔偿）难以计算时法院判 **500 元以上 500 万元以下**法定赔偿；赔偿含维权合理开支；**举证妨碍**时法院可参考权利人主张定赔；可责令销毁侵权复制品及主要用于制造的工具设备且不予补偿。

**★★ 第五十九条（举证责任倒置 —— 对我们最关键的一条）**：
> "**复制品的出版者、制作者不能证明其出版、制作有合法授权的**，复制品的发行者或者视听作品、计算机软件、录音录像制品的复制品的出租者不能证明其发行、出租的复制品有合法来源的，**应当承担法律责任**。
> **在诉讼程序中，被诉侵权人主张其不承担侵权责任的，应当提供证据证明已经取得权利人的许可，或者具有本法规定的不经权利人许可而可以使用的情形。**"

→ **含义：一旦被诉，「我没侵权」不是由原告证明，而是由被告（用户/平台）自证「有许可」或「属合理使用」。** 这直接决定了产品必须**留存授权/来源证据**，而不是仅写一句免责声明。

#### B1.2 「扒谱所得乐谱」的法律定性：复制件，还是演绎作品？

**结论（我的推理，基于 B1.1 一手条文 + B2.1 法院口径）：忠实还原旋律的扒谱产物是「复制件」，不是「演绎作品」；只有加入独创性编配的部分才可能构成演绎作品，且即便构成也须双重许可。**

**推理链**：
1. **改编权的构成要件是「独创性」。** 第十条第（十四）项明文："改变作品，创作出具有**独创性**的新作品"。**把同一旋律从「声音」换成「符号」，旋律本身（音高序列+节奏）没有改变，没有新增独创性表达** → 不落入改编权。
2. **复制权的构成要件是「制作一份或多份」，且明文包含「数字化」。** 第十条第（五）项列举的方式是开放式的（「等方式」），**记谱形式的转换属于把作品「固定」到另一载体**，落入复制权。
3. **法院口径与上述文义一致。** B2.1 闵行法院用的是「将涉案歌曲的旋律**还原**成曲谱」+「侵害……**复制权和发行权**」，**通篇未提改编权、未认定演绎作品**，且明确驳回「付出劳动/校正错误」抗辩。
4. **第十三条不是「扒谱者取得版权」的通道。** 该条保护的是「改编、翻译、注释、**整理**」产生的作品。有人主张扒谱属「整理」→ 但：
   - 「整理」在著作权法语境指对**已有作品**（如古籍、散乱手稿）的梳理，且产物须有独创性；
   - 即便认定扒谱谱为「整理作品」，第十三条后半句「**行使著作权时不得侵犯原作品的著作权**」+ **第十六条双重许可**仍然锁死：**未经原曲著作权人许可，不得出版/演出/制作录音录像**。
   - **所以「我有整理版权」不能对抗「我侵了原曲复制权」。这正是闵行案被告抗辩失败的原因。**
5. **分界线（我的推测，需个案判断）**：
   - **纯还原旋律/和声/节奏** → 复制件，无新权利。
   - **重新编配（改和声、改织体、改调、改编成简易版/指弹版、加前奏间奏）** → 新增部分可能有独创性，构成**演绎作品**；但**行使**仍须原曲许可（第十三条+第十六条）。
   - **公有领域曲目（作者死亡超 50 年，第二十三条）** → 扒谱不侵犯原曲著作权；**但注意：录音制品本身另有「录音制作者权」与「表演者权」，保护期不同（第五十条/第五十一条，本次未逐条核对，见 E）。** 用商业录音做输入仍可能触及录音制作者权。
   - **「有谱」小程序那种「自动简化复杂和声、去除变化音」** → **属改编**，落入改编权，**风险高于纯还原**，不是低于。这点反直觉，须在产品文案上避免宣传「自动简化=更安全」。

#### B1.3 三方责任分配：用户 / 平台 / 工具提供方

**一手依据**：《信息网络传播权保护条例》（2006-05-18 国务院令第 468 号公布，**第二十七条：本条例自 2006 年 7 月 1 日起施行**；2013 修订），青岛市人民政府官网政府公报全文 http://www.qingdao.gov.cn/zwgk/zdgk/fgwj/zcwj/zfgb/n2006_9/202109/t20210906_3268329.shtml 。分级 **[一手·行政法规原文，政府官网]**（curl 直取 HTTP 200，79,704 字节；WebFetch 因 https→http→https 重定向环失败，改用 curl 成功）。

**★ 第二十二条（信息存储空间避风港，五个条件必须同时满足，逐字）**：
> "网络服务提供者为服务对象提供信息存储空间，供服务对象通过信息网络向公众提供作品、表演、录音录像制品，并具备下列条件的，不承担赔偿责任：
> **（一）明确标示该信息存储空间是为服务对象所提供，并公开网络服务提供者的名称、联系人、网络地址；**
> **（二）未改变服务对象所提供的作品、表演、录音录像制品；**
> **（三）不知道也没有合理的理由应当知道服务对象提供的作品、表演、录音录像制品侵权；**
> **（四）未从服务对象提供作品、表演、录音录像制品中直接获得经济利益；**
> **（五）在接到权利人的通知书后，根据本条例规定删除权利人认为侵权的作品、表演、录音录像制品。**"

**第二十三条（搜索/链接避风港）**："……在接到权利人的通知书后，根据本条例规定断开与侵权的……链接的，不承担赔偿责任；**但是，明知或者应知所链接的……侵权的，应当承担共同侵权责任。**"

**第二十条（自动接入/自动传输）**：须「**未选择并且未改变所传输的**作品、表演、录音录像制品」+「向指定的服务对象提供……并防止指定的服务对象以外的其他人获得」。
**第二十一条（系统缓存）**：须「未改变自动存储的」+「不影响原网络服务提供者掌握服务对象获取该作品……的情况」+「原提供者修改/删除/屏蔽时，根据技术安排自动予以修改/删除/屏蔽」。
**第十四条**：权利人书面通知须含①姓名/名称、联系方式、地址 ②要求删除或断开链接的侵权内容**名称和网络地址** ③**构成侵权的初步证明材料**；权利人对通知真实性负责。
**第十五条**：接到通知后**应当立即删除**或断开链接，**并同时将通知书转送服务对象**；服务对象网络地址不明无法转送的，**应当在信息网络上公告通知书内容**。
**第十六条**：服务对象可提**反通知**（真实身份/联系方式/地址 + 要求恢复的内容名称与网络地址 + **不构成侵权的初步证明材料**）。
**第十七条**：接到反通知后**应当立即恢复**被删除内容或恢复链接，**并将反通知转送权利人**；**权利人不得再通知删除或断开链接**。
**第二十四条**：**错误通知**致错误删除/断链给服务对象造成损失的，**权利人承担赔偿责任**。
**第二十五条**：平台无正当理由拒绝或拖延提供涉嫌侵权服务对象的姓名/名称、联系方式、网络地址，由著作权行政管理部门警告；情节严重**没收主要用于提供网络服务的计算机等设备**。
**第十九条（行政责任，节选）**：含「**通过信息网络提供他人的作品、表演、录音录像制品，获得经济利益的**」等情形 → 责令停止侵权、没收违法所得，并可处罚款；情节严重可没收主要用于提供网络服务的计算机等设备；构成犯罪追究刑责。

**★ 三方责任推导（我的推理，基于上述一手条文）**：

| 主体 | 行为 | 法律定性 | 依据 |
|---|---|---|---|
| **用户** | 上传商业录音 → 得谱 → **仅自己练习/欣赏，不传播** | 大概率落入**第二十四条第（一）项「为个人学习、研究或者欣赏」**合理使用；须满足首句三前置条件 | 著作权法第二十四条 |
| **用户** | 把扒来的谱**公开发布/出售/商业教学** | **直接侵权**：复制权 +（发行权 或 信息网络传播权）。**这正是闵行案的确切情形** | 著作权法第十条(五)(六)(十二)、第五十三条(一)；B2.1 |
| **平台（我们）** | 提供转谱算力，**结果只回传该用户本人、不公开、不建分享站** | **不构成「为服务对象提供信息存储空间供其向公众提供」**，第二十二条**不适用（也无需适用）**。更接近**第二十条自动传输**：未选择内容 + 只向指定服务对象提供 + 防止他人获得 | 条例第二十条 |
| **平台（我们）** | 若上线**公开曲谱库 / 用户投稿分享 / 站内搜索他人作品** | **立刻切换到第二十二条**，五条件须全满足；第（四）项与**下载分成/会员制**存在直接冲突 | 条例第二十二条 |
| **平台（我们）** | **明知或应知**用户在扒商业录音仍提供便利（首页展示「周杰伦热门金曲一键扒谱」、按歌名推荐、缓存热门结果复用给他人） | 可能构成**帮助侵权 / 共同侵权**（「明知或应知」标准） | 条例第二十三条但书；民法典第 1169 条（**未取一手原文，见 E**） |
| **上游开源模型作者** | 发布通用转谱模型/权重 | **技术中立**，无特定侵权指向时一般不担责 | [推测]，**未检索到相关判例** |

**★ 三条对我们最关键的设计结论（我的推理）**：
1. **「不公开、不分享、只回传本人」是最强的结构性避险**——它让我们停在第二十条（自动传输）而非第二十二条（存储空间）。**一旦上线「曲谱广场/社区投稿」，法律地位立刻恶化一个量级。** **一手佐证**：爱扒谱把版权协议**只挂在「五线谱库投稿」路径上**，明确写「本协议适用于您向爱扒谱五线谱库投稿、展示及提供曲谱下载的行为」「仅浏览本站或同意隐私协议不代表同意投稿授权」——**说明连中文竞品自己都把「私有转谱」和「公开投稿」当作两套法律 regime 处理**（详见 B4.2）。
2. **按分钟/按次收费本身不必然击穿避风港**——第二十条**没有**「未获经济利益」这一条件，只有第二十二条第（四）项才有。**所以「私有转谱 + 收费」比「公开曲谱库 + 免费下载分成」更安全。** 这点反直觉，应写进产品决策。
3. **「未选择并且未改变所传输的」有解释风险**：我们的 AI **确实改变了内容形态**（音频→乐谱）。[推测] 严格说我们是「加工」而非「传输」，**第二十条能否类推适用存在不确定性，未检索到判例**。**因此不能把第二十条当护身符，必须叠加 B4 的合同 + 技术 + 留存措施。**

**★ 行政/刑事风险量级（著作权法第五十三条、第五十四条，一手）**：
- 第五十三条(一)「未经著作权人许可，复制、发行、表演、放映、广播、汇编、通过信息网络向公众传播其作品的」→ 民事 + **损害公共利益时行政**：没收违法所得、没收销毁侵权复制品**及主要用于制作侵权复制品的材料、工具、设备**；违法经营额 ≥5 万元 → **1–5 倍罚款**；不足 5 万或难以计算 → **25 万元以下罚款**；构成犯罪追刑责。
- **「主要用于制作侵权复制品的材料、工具、设备」**——[推测] 对 SaaS 而言可能指向**服务器/GPU 集群**，这是比赔偿金更致命的经营中断风险。
- 第五十四条：实际损失/违法所得/权利使用费 → **故意 + 情节严重可 1–5 倍惩罚性赔偿**；法定赔偿 **500 元–500 万元**；含维权合理开支；**举证妨碍时参考权利人主张**；可责令销毁复制品及工具设备且不予补偿。
- **★ 第五十九条（举证责任倒置，逐字）**：「复制品的出版者、制作者不能证明其出版、制作有合法授权的，复制品的发行者……不能证明……有合法来源的，应当承担法律责任。**在诉讼程序中，被诉侵权人主张其不承担侵权责任的，应当提供证据证明已经取得权利人的许可，或者具有本法规定的不经权利人许可而可以使用的情形。**」→ **免责声明不产生举证效力；必须留存「这是用户自演奏/已授权/公有领域」的证据链。**

### B2. 中国判例与监管口径

#### B2.1 ★★ 上海闵行法院「直播间扒谱卖谱」案（八音制谱 / 小雨 v. 钻石老爹，《野猫迪斯科》）

**这是本次调研找到的、唯一一条与「扒谱」直接对应、且有法院官方口径的中国司法案例。**

- **发布主体**：**上海市闵行区人民法院官方澎湃号**（认证信息："上海市闵行区人民法院官方澎湃号"，userId 6898904），栏目「法槌·音符」系列普法短视频。
- **发布时间**：**2025-05-22 13:18**（datePublished `2025-05-22T05:18:02Z`，dateModified `2025-05-22T08:28:15Z`），IP 属地上海，标注「原创」。
- **一手 URL（法院官方账号发布页）**：https://m.thepaper.cn/newsDetail_forward_30860580
- **原始出处（法院微信公众号）**：http://mp.weixin.qq.com/s?__biz=MzU3OTg5NTY1MQ==&mid=2247573857&idx=1&sn=8a7e04d07e29d0edfea717d4a2b53e76
- **同源转载（二手，内容一致）**：https://m.163.com/dy/article/K06274EQ0514R9OJ.html · https://k.sina.cn/article_1686546714_6486a91a02002seei.html · http://m.toutiao.com/group/7507158439689454115/

**证据分级说明（重要）**：本文是**法院自己撰写并发布的普法稿**，属 **[一手·法院官方口径]**，但**不是判决书原文**。**未检索到案号、判决日期、判赔金额、当事人真实姓名/公司全称**（文中「八音制谱」「钻石老爹」「小雨」均为普法视频化名，演员表显示由闵行法院商事审判庭知产团队干警出演）。→ **案号与判决书：未检索到。** 因此本条的效力是「法院对同类行为的公开法律评价」，而非「可引用的生效裁判」。

**案情（原文摘录）**：
> "八音制谱官方直播间主播小雨正在向观众推销曲谱集，称该曲谱集由专业团队制作，包含热门歌曲《野猫迪斯科》。直播中有人质疑说《野猫迪斯科》作曲者是钻石老爹，八音制谱有无钻石老爹的授权？**然而工作人员却未予重视**。后来八音制谱被钻石老爹告上法庭。法庭上，小雨辩称**曲谱是团队整理且花费精力校正错误，付出了劳动，有权卖曲谱**……"

**提出的问题（原文）**："对他人发行的音乐进行扒谱并对外销售是否侵权？"

**法官释法（原文，逐字）**：
> "扒谱卖谱可不是'音乐爱好者的福利'！
> **原告在第一次发布歌曲的时候就已经标注了词曲作者是原告。被告在后制作曲谱，并且没有提供证据证明涉案歌曲的旋律由其创作。**
> 对此，法院认为原告是涉案歌曲曲谱的著作权人，**被告未经原告许可，将涉案歌曲的旋律还原成曲谱，并且还制作书籍对外销售的行为侵害了原告音乐作品的复制权和发行权。**"

**★ 三条可直接用于产品决策的推论（我的推理，基于上述原文）**：
1. **「扒谱还原旋律」被认定为侵犯复制权，而不是改编权。** 法院用词是「将旋律**还原**成曲谱」+「**复制权**和发行权」，**未提改编权、未认定演绎作品**。→ **把音频里的旋律写成谱 = 著作权法第十条第（五）项意义上的「复制」**（该项明确列举「**数字化**」方式）。**「换了一种记谱形式」不构成独创性，因此不产生新的演绎作品著作权。**
2. **「我花了劳动/校正了错误」不是抗辩。** 被告的核心抗辩正是「团队整理 + 花费精力校正错误 + 付出劳动」，法院未采纳。→ **中国不承认「额头出汗」（sweat of the brow）原则。我们若在营销中说「AI 帮你精校，所以谱是你的」，法律上站不住。**
3. **署名是权属推定的关键证据。** 法院明确以「原告首次发布时已标注词曲作者」+「被告举证不能」作为认定基础。→ 对应现行法**第十二条**的署名推定（见 B1）。**对产品的含义：用户上传的音频若带原唱/原曲 metadata，平台更容易被认定「明知」。**

**法院给出的合规口诀（原文）**：
> "直播间里卖曲谱，版权意识要筑牢。**扒谱不是创作品，原曲版权要记牢。想把乐谱变商品，授权许可先拿到。**尊重原创守规矩，合法经营没烦恼。"
> "当我们在直播间为'独家曲谱'心动时，别忘了问一句：'**版权授权在哪里？**'"

**文中引用的法条（原文照录）**：《中华人民共和国著作权法》**第十条**（完整 17 项人身权+财产权，含第（五）复制权「以印刷、复印、拓印、录音、录像、翻录、翻拍、**数字化**等方式将作品制作一份或者多份的权利」、第（六）发行权「以出售或者赠与方式向公众提供作品的原件或者复制件的权利」、第（十二）信息网络传播权、第（十四）改编权「即改变作品，创作出具有**独创性**的新作品的权利」）；以及**第十二条**「改编、翻译、注释、整理已有作品而产生的作品，其著作权由改编、翻译、注释、整理人享有，但行使著作权时不得侵犯原作品的著作权。」

**★ 核对发现的引用瑕疵（我的核对，一手比对）**：该普法稿引用的**第十条文本是 2020 修正版**（第（七）项用「**视听作品**」、第（十三）项用「以摄制**视听作品**的方法」，均为 2020 版用语；2010 版作「电影作品和以类似摄制电影的方法创作的作品」），**但它把演绎作品条款写成「第十二条」，这是 2010 版的条号**。经比对现行《著作权法（2020 修正）》，**演绎作品条款是第十三条**，第十二条已改为**署名推定 + 作品登记**条款。
→ **引用该普法稿时须自行更正条号，否则会被对方律师指出引用失效法条。** 一手核对来源见 B1.1。

#### B2.2 其他检索到的口径（均为二手，无判例）

| 来源 | 口径 | 分级 |
|---|---|---|
| https://m.66law.cn/question/answer/76195783.html | 扒谱若加入**独创性编配**（节奏/和声改编）**可能构成演绎作品**；但未经许可商用仍侵权；个人学习/研究/欣赏属**合理使用**；**公有领域作品扒谱不产生新权利**；未经许可扒受保护作品侵犯**复制权** | **[二手·律师问答平台，未追到一手]** |
| https://zhidao.baidu.com/question/1842881825940900260.html | 「'扒谱'是指通过听觉或软件识别旋律并记录乐谱的行为……将无形旋律转化为音乐符号，**固定在载体上，符合著作权法中的'复制'概念**。因此，'扒谱'属于音乐作品的**复制行为**。」个人学习=合理使用；**培训机构或个人将扒来的乐谱用于商业教学或出售、上传网络时，可能侵犯复制权和发行权**；提及**互联网平台的避风港原则**；并区分**词曲版权 / 表演者权 / 录音录像制作者权**三层权利 | **[二手·百度知道，但与 B2.1 法院口径一致，可作交叉印证]** |
| https://www.huichenglawyer.com/pufaku/264315.html | 三要素判断：①目的与用途（个人学习 vs 商业发表）②是否取得许可 ③是否对作品完整性/市场价值造成实质损害 | **[二手·律所普法稿]** |
| https://m.toutiao.com/a1876865180676108/ | **实质性相似**须先过滤不受保护的思想/公有素材/有限表达；最高法强调**整体判断，不能机械数音符个数**；「相似度百分比」不可靠；同一题材独立创作可各自享有著作权 | **[二手·自媒体转述最高法口径，未追到一手司法解释原文]** |
| https://blog.csdn.net/weixin_28487433/article/details/170606098 （2026-11-11） | 个人学习/练习扒谱无碍；**公开发布扒带谱可能侵犯词曲版权与编曲版权，尤其标注「官方」「原版」时**；建议限于学习交流范围或做改编处理 | **[二手·CSDN 自媒体]** |

**★ 明确声明：除 B2.1 外，未检索到任何以「自动转谱工具/软件提供方」为被告的中国判例；未检索到任何针对「AI 扒谱」的专门监管文件或行政处罚案例。** 相关搜索词：「扒谱 著作权」「音乐 扒谱 侵权 判例」「自动转谱 版权」「AI 扒谱 侵权」「曲谱 平台 帮助侵权」。→ **工具提供方的责任边界在中国尚无直接判例可循，只能从一般规则推导（见 B1.3）。**

### B3. 用户自演奏录音的风险差异

**结论：风险显著降低，但不是零。差异来自「输入侧权利层数」与「输出侧去向」两个独立维度，必须分开看。**

#### B3.1 输入侧：权利层数对照（推理基于 B1.1 一手条文）

| 输入类型 | 涉及的权利层 | 风险 |
|---|---|---|
| **用户自弹自己的原创曲** | 用户同时是词曲作者 + 表演者 + 录音制作者，**三权合一** | **最低，无第三方权利** |
| **用户自弹他人歌曲（cover）** | ①**原曲词曲著作权仍属原作者**（第十条）②用户享有表演者权 ③用户享有录音制作者权；**④原版录音制作者权不涉及**（未使用原版录音） | **中。比上传商业录音少一层，但词曲这一层完全没少** |
| **上传商业录音（原唱原版）** | ①词曲著作权 ②表演者权 ③**录音制作者权**（第五十三条第（四）项明文保护「未经录音录像制作者许可，复制、发行、通过信息网络向公众传播其制作的录音录像制品」） | **最高，三层叠加** |
| **公有领域曲目 + 用户自演奏** | 词曲已过保护期（第二十三条：自然人作品 = 作者终生 + 死后 50 年）；表演者权/录音制作者权归用户 | **最低，最干净的场景** |

**★ 关键澄清（纠正一个流行误解）**：很多人以为「我自己弹的就不侵权」。**错。** 自弹他人歌曲，**旋律仍是他人作品**，还原成谱仍是**复制他人音乐作品**——这正是 B2.1 闵行案的裁判要旨（「将涉案歌曲的旋律还原成曲谱」侵害**复制权**）。**「自演奏」消除的是录音制作者权/表演者权那一层，不是词曲著作权那一层。**

**★ 公有领域的陷阱（一手佐证，爱扒谱协议逐字）**：「**原曲保护期届满，不代表后续改编、编配、封面或出版物版式等相关权利一并失效。**」→ 用贝多芬原曲安全，但用**某出版社的校订版/某人的编配版**作为参考或输入，仍可能侵权（第十三条演绎作品 + 版式设计权）。

#### B3.2 输出侧：去向才是决定性的

- **只给自己看/练** → 第二十四条第（一）项「为个人学习、研究或者欣赏，使用他人已经发表的作品」。**「扒自己弹的琴来练指法」几乎完美契合该项立法目的**，是合理使用最典型的适用场景。
- **发布到平台曲谱库 / 社交媒体 / 卖谱 / 商业教学** → **合理使用立刻失效**，回到复制权 + 信息网络传播权侵权，**与输入是不是自演奏无关**。闵行案被告正是「制作书籍对外销售」。
- **课堂教学**：第二十四条第（六）项「为学校课堂教学或者科学研究，翻译、改编、汇编、播放或者**少量复制**已经发表的作品，供教学或者科研人员使用，**但不得出版发行**」→ **注意「学校课堂教学」限定，商业琴行/线上付费课程不当然适用**（[推测]，未检索到直接判例）。

#### B3.3 合理使用的三个前置条件（第二十四条首句，一手逐字）

> "……可以不经著作权人许可，不向其支付报酬，**但应当指明作者姓名或者名称、作品名称，并且不得影响该作品的正常使用，也不得不合理地损害著作权人的合法权益。**"

**产品含义（我的推测）**：
1. 谱面导出应**自动带原曲词曲作者署名栏**（哪怕留空待填）——既是法定要求，也是「个人学习」抗辩的书面证据。
2. 「不得影响正常使用」= **伯尔尼三步检验法**的国内落地。**若我们提供「一键扒整张专辑 + 导出可印刷出售级 PDF」，会被论证为替代正版曲谱市场** → 合理使用抗辩被削弱。**反之「带错音的初稿 + 必须人工校对 + 仅供练习」的定位天然更契合。**
3. **★ A1.0/A1.3/A4.1 已证明「AI 转谱必须人工校对」是技术事实**（AnthemScore 作者自述忽略 offset、爱扒谱自家博客承认「校对不可省略」）。**这个技术缺陷在法律上是资产**：它让产物更像「学习笔记」而非「正版曲谱替代品」。**文案应如实强调「初稿/需校对」，不要吹「成品级/出版级」。**

**未解**：表演者权（第三十九条附近）、录音制作者权（第四十四条附近）的具体权项与保护期本次**未逐条核对一手原文**，见 E。

### B4. 业界规避做法与中国对应机制

#### B4.1 海外做法（一手/厂商声明）

| 做法 | 证据 | 分级 |
|---|---|---|
| **平台自己买曲库版权**（最根本的解法） | TT Lab 深度评测：「**Song licensing — flowkey and Yousician license popular songs and legally provide scores**」，并把它列为付费 App 能对抗 YouTube/ChatGPT 的四大理由之一 https://ttlab.hopto.org/blog/culture/2026-05-16-ai-music-education-practice-apps-2026-yousician-simply-piano-flowkey-skoove-trala-fender-play-tonic-tomplay-deep-dive?lang=en | [二手·技术博客] |
| **明示版权立场 + 通知删除** | ScoreCloud 官方 FAQ 含版权声明与 notice-and-removal 表述 https://scorecloud.com/support/ | [一手·厂商声明] |
| **向集体管理组织付费** | Klangio 官网列 **GEMA PLAI** 许可合作（AI 训练/生成的集体许可试点） https://klang.io/ | [一手·厂商声明] |
| **专利护城河而非版权** | Moises 有独立 `/zh/patents/` 页；Celemony 官方德文版明写「**die patentierten DNA-Algorithmen**」（已获专利的 DNA 算法） https://www.celemony.com/de/editions | [一手·厂商声明] |
| **结果短留存** | 爱扒谱：**上传文件与转换结果 7 天后删除**（见 B4.2） | [一手·厂商声明] |

**★ 推理**：海外头部教学 App 走的是**「先买版权，再做教学」**的重资产路线。**我们「不买曲库、让用户自带音频」的路线，本质是把版权成本外部化给用户**——这在法律上可行（B3.2 个人学习），但**商业上意味着我们永远无法提供「热门歌曲官方谱」**，产品叙事必须绕开这一点（见 A5）。

#### B4.2 ★ 中文对标一手样本：爱扒谱《曲谱投稿与版权协议》

来源 https://aibapu.cn/score-submission-agreement ，**版本：2026-10-30**，服务方 **湖南正合元信息科技有限公司**，联系 385098930@qq.com / 0731-89923071。分级 **[一手·厂商法律文本]**。
（**取数方法说明**：`curl` 直取该路径返回 **http=000 size=0**（连接被重置），改用 **WebFetch 成功**；与 chordify.net 的不可达属同一类网络故障，但本站 WebFetch 可用。）

**这份协议的价值在于：它几乎逐条把中国法条翻译成了商业条款，是我们可直接对标的现成模板。**

**① 把闵行案裁判要旨写进了合同（第一条，逐字）**：
> 「**自行扒谱、排版或使用 AI 工具处理，不当然取得原作品的发布和销售权利。**」
> 「购买曲谱、获得文件或标注来源，不等于取得再传播或销售许可；**免费分享也不当然免除授权要求**。」
> 「请保留**创作底稿、授权书、许可合同**等可核实材料，确保授权的用途、地域、期限和收费方式覆盖本次投稿，不得伪造证明或冒充作者。」

→ **这是「扒谱 ≠ 创作」在中国商业实践中已被明确认知的直接一手证据**，与 B2.1 法院口径完全一致。**第三条对应著作权法第五十九条举证责任倒置。**

**② 授权范围严格限定（第二条，逐字要点）**：
> 「该许可为**非独占许可，不转移作品著作权**，且不得超出您实际拥有的权利范围。」
> 「本次许可的地域范围为**全球**；如您仅取得特定地域许可，请勿直接投稿。」
> 「**本协议不包含将投稿内容用于 AI 模型训练、独立对外转授权或其他与本次曲谱发布无关用途的授权**；未明确许可的权利仍由相应权利人保留。」
> 「用户下载或购买**不代表取得再销售、公开传播、商业演出等额外权利**。」

→ **「不含 AI 训练授权」是 2026 年中文平台的新标配条款**。**对我们双重相关**：(a) 我们承诺「不自训练」，天然与该条款兼容，可作为营销信任点；(b) **若将来想用用户投稿微调模型，必须另行取得明示授权**，现有模板不够。

**③ 通知—删除—转送—反通知—恢复（第五条，逐字要点）**：
> 「权利人可通过下方联系方式提交侵权通知，说明**真实身份及联系方式、具体作品名称和链接、涉嫌侵权事实，并提供初步权利证明**；代理投诉还应提供代理权限证明。」
> 「平台收到符合法律要求的通知后，应依法及时采取**删除、屏蔽、断开链接**等必要措施，并**向投稿人转送**相关通知；**知道或应当知道侵权时，亦应依法采取必要措施**。」
> 「投稿人认为不存在侵权的，可提交包含真实身份信息、具体作品及链接、不侵权理由和初步证据的**书面声明申请复核**。平台依法转送声明，并根据适用法律及投诉、诉讼等进展决定是否恢复相关内容，**不以投稿人的单方保证作为自动恢复依据**。」
> 「**错误通知、恶意投诉或虚假声明造成损害的，依法承担相应责任。**」

→ **对应条例第十四/十五/十六/十七条**（B1.3 已录一手原文）。
→ **★ 一处值得注意的偏差（我的推理）**：条例第十七条写的是接到反通知「**应当立即恢复**」，而爱扒谱写「**根据适用法律及投诉、诉讼等进展决定是否恢复**，不以投稿人的单方保证作为自动恢复依据」。**这更贴近《民法典》第 1196 条的「转送 + 合理期限内未收到投诉或诉讼通知 → 及时终止措施」结构**，而非 2006 年条例的「立即恢复」。**[推测] 实务中平台普遍采用民法典口径以给自己留缓冲；两者张力未检索到司法解释明确统一，见 E。**

**④ ★ 平台从他人作品下载中直接抽成（页面内嵌配置，一手技术证据）**：
WebFetch 返回的页面尾部含 Nuxt 运行时配置（`window.__NUXT__`），其中 `sysConfig` 明文：
```
score_integral_trade_rate: "0.8"   // 积分交易分成
score_cash_trade_rate:     "0.7"   // 现金交易分成（投稿人得 70%）
cash_limit:                "50"    // 提现门槛 ¥50
distribution_first_rate:   "0.3"   // 邀请返佣 30%
gift_integrals:            "5"     // 注册送 5 积分
```
→ **平台从每笔现金售谱中抽走约 30%。这构成条例第二十二条第（四）项「未从服务对象提供作品……中直接获得经济利益」的反面。**
→ **★ 结论（我的推理）：爱扒谱的「五线谱库」在法律上无法满足信息存储空间避风港的第（四）项，因此不能主张免赔；它只能靠「通知—删除」+「投稿人权利保证」+「向投稿人追偿」来降低实际赔付。第六条正是这么写的：「您的违法违约行为给平台造成损失的，平台可依法主张赔偿」。**
→ **对我们的直接启示：不要做「售谱分成」。一旦分成，避风港第（四）项即告失守。**

**⑤ 责任边界写得克制（第六条，逐字）**：
> 「平台接收投稿、审核通过或提供收费下载，**不代表对作品权属、商业使用许可或收益作出保证**。」
> 「本协议**不排除或限制法律规定不得免除的责任，不将平台的法定义务转嫁给投稿人**，不限制任何一方依法享有的投诉、索赔和诉讼权利。」

→ **这是合规的写法**：纯免责霸王条款（「一切责任由用户承担」）在中国法下无效。**我们写用户协议时应照此口径，不要写「本平台不承担任何侵权责任」。**

**⑥ 协议只覆盖「投稿」，不覆盖「私有转谱」（首部逐字）**：
> 「本协议适用于您向爱扒谱**五线谱库投稿、展示及提供曲谱下载**的行为……**仅浏览本站或同意隐私协议不代表同意投稿授权**。」
> 「每次投稿均需由您**主动勾选确认**本协议；未确认时不能提交发布。**未提交发布前的文件上传不代表您已授予公开传播或销售许可**。」

→ **一手佐证 B1.3 结论 1：中文竞品自己就把「私有转谱」与「公开投稿」分成两套法律 regime。**

#### B4.3 中国对应机制清单（可直接落地）

| 机制 | 法条依据（一手） | 我们应做的动作 |
|---|---|---|
| **通知—删除—转送—反通知—恢复** | 条例第十四–十七条；民法典第 1195–1196 条（**未取一手，见 E**） | 公示**权利人投诉通道**（邮箱 + 表单），要求三要素；建 SLA；保留转送与恢复记录 |
| **明示服务提供者身份** | 条例第二十二条(一) | 页脚公示**公司名/联系人/网络地址 + ICP 备案号**（爱扒谱已照做：湘ICP备19016134号-17） |
| **不改变用户内容** | 条例第二十二条(二)、第二十条(一) | **不做「自动美化/自动补全成成品谱」的默认行为**；改动须用户显式触发 |
| **不从用户内容直接获利** | 条例第二十二条(四) | **不做售谱分成、不做曲谱库付费下载**；订阅费对应「算力/工具」而非「内容」 |
| **不明知不应知** | 条例第二十二条(三)、第二十三条但书 | **不做热门歌曲推荐/歌名搜索/结果跨用户复用缓存**；不宣传「一键扒周杰伦」 |
| **举证责任倒置应对** | 著作权法第五十九条 | **留存输入来源声明**（自演奏/已授权/公有领域三选一勾选）+ 时间戳 + 处理日志；导出谱面带署名栏 |
| **合理使用边界** | 著作权法第二十四条(一)及首句 | 默认**私有、水印「练习初稿」、限本人下载**；导出 PDF 不含「出版级」营销措辞 |
| **短留存** | 无强制，但降低「应知」与取证面 | 对标爱扒谱 **7 天删除**；我们可更短（如 24–72 小时），并写明 |
| **技术措施与权利管理信息** | 著作权法第五十三条(六)(七) | **绝不提供「去 DRM/去水印/去版权标识」功能**；不删除输入音频/谱面中的权利管理电子信息 |
| **行政查处配合** | 条例第二十五条 | 建立依法提供涉嫌侵权用户资料的流程（拒绝/拖延可致没收设备） |

### B5. 判断题：主打「自弹→转谱→学指法」能否天然绕开版权风险？

**判断：能绕开「最高危的那一层」，但不能「天然」绕开全部。准确表述是——它把我们从「内容传播者」降级为「工具提供者」，把绝大多数使用场景推进合理使用区间；但残余风险集中在四个可被产品设计消除或放大的点上。**

#### B5.1 支持「能绕开」的推理链（每步附依据）

1. **输入侧少一层权利**：自演奏录音不含原版录音制作者权与表演者权（B3.1）。→ 依据著作权法第五十三条(一)与(四)的区分。
2. **输出侧不进入传播**：结果只回传本人、不公开、不分享 → **不触发信息网络传播权（第十条(十二)）**，也不触发发行权（第十条(六)）。→ 剩下的只有「复制」这一个动作。
3. **该「复制」落入合理使用**：第二十四条第（一）项「为个人学习、研究或者欣赏，使用他人已经发表的作品」。**「扒自己弹的琴来学指法」在目的、对象、范围三项上都与该项高度吻合**：目的是学习、对象是已发表作品、范围是个人。
4. **不替代原作品市场**：产物是**需人工校对的初稿**（A1.0/A1.3/A4.1 技术事实），且**带指法教学标注**——这与市售「正版曲谱」是**不同产品**，不构成三步检验法下的「影响正常使用」。
5. **平台侧不落入存储空间避风港的严苛条件**：无公开分享 → 第二十二条不适用 → **第（四）项「未直接获利」的陷阱被结构性绕开**（B1.3 结论 2、B4.2④）。
6. **有中文一手商业实践佐证**：爱扒谱把版权协议**只挂在投稿路径**，私有转谱路径不要求授权确认（B4.2⑥）。**说明这条路线在中国已被实际运营者采用。**

#### B5.2 ★ 残余风险（不能靠「自弹」二字自动消除）

| # | 残余风险 | 为什么「自弹」挡不住 | 严重度 | 缓解 |
|---|---|---|---|---|
| **R1** | **用户自弹的仍是他人词曲** | 旋律著作权不因演奏者改变而转移；闵行案被告也是「团队整理、付出劳动」，抗辩被驳 | **中**（私有学习场景下被合理使用覆盖；一旦外传即高） | 输入来源三选一勾选 + 导出署名栏 + 默认水印「练习初稿」 |
| **R2** | **★ 用户谎报来源：把商业录音说成「自演奏」** | 我们的麦克风入口与文件导入入口**在技术上无法区分**「现场自弹」与「播放原唱对着录」。这是**最现实的漏洞** | **高** | ①麦克风实时入口**默认不落地原始音频**（只留特征/结果）②文件导入路径**单独要求来源声明**③**不做跨用户结果缓存复用**（否则「应知」成立）④对明显原唱特征（人声+完整编曲）做提示而非拦截 |
| **R3** | **产品诱导侵权** | 若首页/广告出现「一键扒任意热门歌曲」「周杰伦曲谱自由」，即构成「明知或应知」的**教唆/帮助**证据 | **高** | 营销口径严格限定「记录你自己的演奏」「整理你的即兴」「把哼唱变成谱」；**禁用歌名/艺人名做 SEO 与推荐** |
| **R4** | **功能外溢：分享/曲谱库/售谱** | 任何一次「分享到朋友圈」「上传到曲谱广场」都把场景从第二十四条(一)推到第十条(十二)；售谱分成再击穿第二十二条(四) | **高** | **MVP 不做公开分享与曲谱库**；若做，必须完整实现 B4.3 全套机制且**不分成** |
| **R5** | **「个人学习」被商业化稀释** | 若我们的用户主体是**付费琴行/线上陪练老师**，用工具批量产谱发给学生，则「个人」与「学校课堂教学」两项都不成立（第二十四条(六)限「学校课堂教学」且「不得出版发行」） | **中** | ToS 明确禁止机构批量转授；机构版走**授权曲库**或**仅限机构自有作品** |
| **R6** | **举证责任倒置** | 第五十九条：**主张不侵权者须自证**「已获许可」或「属法定不经许可情形」。**免责声明不产生举证效力** | **中** | 留存来源声明 + 时间戳 + 处理日志 + 「仅供个人练习」输出标记，形成**可举证的证据链** |
| **R7** | **上游模型许可证/训练数据** | 与用户行为无关，是**我们自己的**风险（GPL 传染、CC-BY-NC 权重、数据集商用限制） | **中–高** | 见 **B6** 逐项核验清单 |

#### B5.3 最终判断与优先级

- **「自弹→转谱→学指法」是当前可见最优的版权站位**，但它是**「设计出来的安全」，不是「天然的安全」**。安全性来自 **R2/R3/R4 三项产品约束**，而不是来自「自弹」这个标签。
- **最该先做的三件事（按性价比排序）**：
  1. **MVP 彻底不做公开分享/曲谱库/售谱分成**（消除 R4，成本≈0，收益最大）。
  2. **输入来源声明 + 留存**（应对 R1/R6，成本低，且是第五十九条下唯一有效的抗辩资产）。
  3. **营销与 SEO 口径审查**（消除 R3；**注意 A4.1 已发现爱扒谱用「扒谱神器/免费扒谱软件」做关键词并伪造精度背书——我们不要复制这套打法**）。
- **不能对外宣称「零版权风险」**。正确表述：「**本产品用于记录与整理用户本人的演奏，输出为需校对的学习初稿，仅供个人练习使用**」。

### B6. 开源模型许可证传染风险清单

> **核验方法说明（一手）**：GitHub REST API `api.github.com/repos/{owner}/{repo}` 本次全部返回 **HTTP 403「API rate limit exceeded for 112.64.54.102」**（未认证 IP 限额耗尽）。改用两条可用路径：① **`raw.githubusercontent.com/{repo}/{branch}/LICENSE` 取许可证原文**（注意分支名 `main` vs `master` vs `develop` 需逐个试）；② **`github.com/{repo}` HTML 页面内嵌 JSON 的 `"license":{"spdxId":...}` 字段**。**两者交叉验证。⚠ 未使用任何 `mcp__github__*` 工具，未使用 `search/code` API，未执行 `git clone`。**

#### B6.1 ★★ 逐项核验结果（全部一手 LICENSE 原文或官方 README）

| 组件 | 用途 | 许可证（一手） | 版权行 | Stars | 商用判定 |
|---|---|---|---|---|---|
| **MuScriptor（代码）** | 多乐器 AMT | **MIT** | `Copyright (c) 2026 Kyutai x Mirelo` | 1,989 | ✅ 代码可商用 |
| **★★ MuScriptor（权重）** | 同上 | **CC BY-NC 4.0** | README 明示「**non-commercial use**」 | — | **❌ 禁止商用。致命。** |
| **★ YourMT3 / YourMT3+** | 多乐器 AMT | **GPL-3.0** | GPLv3 全文（35,149 字节）；页面 JSON `"spdxId":"GPL-3.0"` | — | **⚠ 强传染。见 B6.2** |
| **Basic Pitch（Spotify）** | 单/复音 AMT | **Apache-2.0** | `Copyright 2022 Spotify AB` | — | ✅ 可商用（含专利授权） |
| **MT3（Google Magenta）** | 多乐器 AMT | **Apache-2.0** | 页面 JSON `"spdxId":"Apache-2.0"` | 1,776 | ✅ 可商用 |
| **★ beat_this（CPJKU）** | **节拍/_downbeat_ 跟踪** | **MIT** | `Copyright (c) 2024 Institute of Computational Perception, JKU Linz, Austria` | — | ✅ **可商用。这是我们量化瓶颈的关键组件** |
| **Demucs（Meta）** | 音源分离 | **MIT** | 页面 JSON `"spdxId":"MIT"` | 10,416 | ✅ 代码可商用（**权重另核，见 B6.3**） |
| **Spleeter（Deezer）** | 音源分离 | **MIT** | `Copyright (c) 2019-present, Deezer SA.` | — | ✅ 同上 |
| **librosa** | 特征/onset/tempo | **ISC** | 页面 JSON `"spdxId":"ISC"` | 9,010 | ✅ 可商用（等价 MIT） |
| **music21** | MusicXML/记谱 | **BSD-3-Clause** | `Copyright (c) 2006-2026 Michael Scott Asato Cuthbert` | 2,626 | ✅ 可商用 |
| **★ alphaTab** | **浏览器渲染 GP/MusicXML + 播放** | **MPL-2.0** | `alphaTab is licensed under MPL-2.0. Copyright © 2025, Daniel Kuschny and Contributors` | 1,934 | ✅ **可商用，但文件级 copyleft。见 B6.2** |
| **★ VexFlow** | 浏览器五线谱渲染 | **MIT（实际原文）** | `Copyright (c) 2010 Mohit Muthanna Cheppudira` | 4,405 | ✅ 可商用。**⚠ GitHub 徽章显示 `NOASSERTION/Other`，但 LICENSE 原文是标准 MIT——徽章不可信，必须读原文** |
| **★ PyGuitarPro** | .gp3/.gp4/.gp5 读写 | **LGPL-3.0** | 页面 JSON `"spdxId":"LGPL-3.0"` | 374 | ⚠ **弱传染，见 B6.2** |
| **GuitarSet（代码仓库）** | 吉他六线谱标注数据集 | **MIT**（`marl/GuitarSet`） | 页面 JSON | — | ✅ 代码 MIT；**⚠ 数据集本体在 Zenodo，许可另核（B6.3）** |
| **TART（论文）** | 吉他弦-品分配 SOTA | **论文 CC-BY-4.0**；**代码许可未核实** | arXiv 2609.11904，ISMIR 2026 | — | ⚠ **未找到官方代码仓库，见 C3** |

**MuScriptor 官方 README 许可证段落（逐字，一手）** — https://github.com/muscriptor/muscriptor ：
> "The code in this repository is released under the **MIT license**."
> "The model weights, published on HuggingFace, are released under the **CC BY-NC 4.0 license (non-commercial use)**."
> "The MuseScore General SoundFont downloaded for playback is distributed under its own (**MIT**) license."

**MuScriptor 其他一手事实**：README 自称「**It's the most accurate open-source transcription model**」（**厂商声明，未经独立验证**；且与 A1.0 Klangio 基准中 MuScriptor Score F1 仅 0.29 存在张力——**两者测的不是同一指标/同一数据集，不可直接互斥**）。论文 **arXiv 2607.08168v2**，作者 Simon Rouard、Michael Krause、Axel Roebel、Carl-Johann Simon-Gabriel、Alexandre Défossez（Kyutai × Mirelo）。官方托管演示 `muscriptor.kyutai.org`。
**[二手]** 规格 small 103M / medium 307M（默认）/ large 1.4B；训练数据 150 万合成 MIDI + 17 万真实音乐 + 300 首 RL；**下载权重需 HuggingFace 账号 + HF_TOKEN 鉴权（gated model）**；**分词器暂不支持力度（velocity）信息**（来源 https://openi.cn/319241.html 、https://www.aipuzi.cn/ai-news/muscriptor.html ，**未追到一手论文核对**）。

#### B6.2 ★ 传染机制辨析（我的推理，法律部分未追到判例）

**① CC BY-NC 4.0（MuScriptor 权重）——最致命，且最容易被忽略**
- **「代码 MIT」不等于「模型可商用」。** 权重是**独立授权的作品**，NC 条款直接禁止商业使用。
- **我们的整个产品是商业 Web 服务 → 用 MuScriptor 官方权重推理即构成商用 → 违约。**
- **「只把模型放服务端、不分发权重」不能规避**：NC 限制的是**使用行为**，不是分发行为。**[推测] 这与 GPL 的「分发触发」逻辑完全不同，切勿混淆。**
- **绕过路径（均需成本）**：(a) 联系 Kyutai/Mirelo 谈商业授权；(b) **只用 MIT 代码 + 自己训练权重**——**但这违反我们「不自训练」的既定约束**；(c) **改用 Apache-2.0 的 Basic Pitch / MT3**（精度更低，见 A1.0）。
- **★ 结论：MuScriptor 在本项目的约束下不可用。这是本次调研对技术选型最硬的一条否决。**

**② GPL-3.0（YourMT3）——触发条件是「分发」，不是「网络使用」**
- **GPL-3.0 ≠ AGPL-3.0。** GPL-3.0 的 copyleft 由**分发（conveying）**触发；**纯 SaaS 通过网络提供服务不构成 conveying**，因此**不强制开源我们的服务端代码**。**[推测·通说，未追到判例]**
- **但**：(a) 若我们发布**桌面版/移动版本地二进制**并链接 GPL 代码 → **必须以 GPL-3.0 开放整个组合作品的源码**；(b) 若把 GPL Python 代码**翻译/移植成 Rust 并静态编入我们的二进制** → **[推测] 构成衍生作品，分发即传染**；(c) **通过子进程调用独立 GPL 程序 + 管道通信**，[推测] 通常被认为是「聚合」而非「衍生」，但**边界模糊，未检索到明确判例**。
- **★ 结论：Web-only MVP 下 YourMT3 风险可控；一旦做本地/离线版，风险立刻升级。建议 MVP 直接排除。**

**③ MPL-2.0（alphaTab）——文件级 copyleft，最友好**
- **只要求「被修改的 MPL 文件本身」以 MPL-2.0 公开**，**不传染我们自己写的文件**。
- **SaaS 不触发分发义务**；即使分发桌面版，也只需公开修改过的 alphaTab 源文件。
- **★ 结论：alphaTab 是浏览器端渲染 GP/MusicXML + 播放的最佳许可选择。强烈推荐。**

**④ LGPL-3.0（PyGuitarPro）——弱传染，看链接方式**
- LGPL 允许**动态链接/作为库调用**而不传染主程序，但要求**用户能替换该库**（提供目标文件或可重链接机制）。
- **Python `import` 通常被视为动态链接** → [推测] 主程序不必开源，但**分发桌面版时须满足可替换性**。
- **SaaS 场景无分发 → 无义务。**
- **★ 结论：可用，但若做桌面打包（PyInstaller 冻结）需额外注意——冻结后的二进制是否满足「可替换」存在争议，未检索到判例。**

**⑤ Apache-2.0（Basic Pitch / MT3）——最安全**
- 含**明示专利授权**与**专利报复终止条款**；要求保留 NOTICE 与变更声明。
- **★ 结论：本项目转谱核心的首选许可类型。**

#### B6.3 ★ 已知陷阱清单（必须逐项核验，不能只看仓库徽章）

| # | 陷阱 | 本次实证 | 核验动作 |
|---|---|---|---|
| **T1** | **代码与权重分别授权** | **MuScriptor：代码 MIT / 权重 CC BY-NC 4.0** | **必须单独打开 HuggingFace 模型页读 license 字段与 gated 条款** |
| **T2** | **GitHub 许可证徽章误判** | **VexFlow 徽章 `NOASSERTION/Other`，LICENSE 原文实为 MIT** | **一律取 `raw.githubusercontent.com/.../LICENSE` 原文，不采信徽章** |
| **T3** | **分支名不统一导致取不到文件** | `muscriptor` 用 `master`、`basic-pitch` 用 `main`、`alphaTab` 用 `develop`；`magenta/mt3` 的 `LICENSE` 在 `main` 返回 404 | **main/master/develop 逐个试；404 不等于无许可证** |
| **T4** | **仓库无 LICENSE = 默认全版权保留** | A4.3 已发现 **felixhao28/react-jianpu（84★）None**、**madderscientist/je_score_operator（101★）None**、**raypu-stacksmith/Staff-to-Numbered…（0★）None**、**sirsoweird/jianpu-plugin（33★）None** | **None/NOASSERTION 一律视为「不可用」，除非取得作者书面授权** |
| **T5** | **GPL 简谱库污染** | A4.3：**mattuylee/numerical-notation-editor（41★）GPL-3.0**、**Mind-Ext/MuseScore-Integer-Notation（15★）GPL-3.0**、**acow/EasyJianpuPlugin（11★）GPL-3.0** | **简谱渲染只用 Apache-2.0/MIT：flufy3d/JianpuRender（Apache-2.0）、lzh9102/musicxml_to_jianpu（MIT）、ssb22/jianpu-ly（Apache-2.0）** |
| **T6** | **数据集许可 ≠ 代码许可** | **GuitarSet 仓库 MIT，但数据本体在 https://zenodo.org/record/3371780 ，README 未写数据许可** | **必须去 Zenodo/官网读数据集许可；MAESTRO、GAPS、Slakh、MusicNet 同理** |
| **T7** | **★ 上游污染下游：MIT 项目里塞了 NC/GPL 模型** | **TabForge 整体 MIT，但其 README 明写路由到「MuScriptor, YourMT3+, GAPS, Basic Pitch」——即 MIT 外壳内含 CC-BY-NC 权重与 GPL-3.0 代码** | **⚠ 绝不能因为「某开源项目是 MIT」就认为它的整条管线可商用。必须逐层拆到权重。** |
| **T8** | **SoundFont / 音色库单独授权** | MuScriptor README：MuseScore General SoundFont 为 **MIT**（需单独确认版本） | **示范音频用的音色库须单独核验；商用音色库常有限制** |
| **T9** | **预训练权重的训练数据合法性** | MuScriptor [二手] 称用 17 万首真实音乐训练；AnthemScore 用 3000 个 MIDI 合成 250 万样本（A1.3，一手） | **[推测] 用真实商业录音训练的权重，其输出是否构成演绎作品存在不确定性；合成 MIDI 训练的路径法律上更干净。未检索到判例。** |
| **T10** | **模型 gated 条款含额外限制** | MuScriptor 需 HF 账号 + HF_TOKEN | **gated 模型常在点击同意时附加条款，须截图留存** |

#### B6.4 ★ 推荐的「干净」技术栈（我的推理，全部许可证已一手核验）

| 层 | 选型 | 许可证 | 备注 |
|---|---|---|---|
| 音源分离 | **Demucs** 或 **Spleeter** | MIT | 权重须另核（T6）；CPU 推理慢，需实测 |
| 音符转谱 | **Basic Pitch** | Apache-2.0 | **唯一既安全又轻量的复音 AMT**；精度低于 MuScriptor（A1.0 note F1 未列，需自测） |
| 备选转谱 | **MT3** | Apache-2.0 | T5X 框架，CPU 部署重 |
| **节拍/下拍** | **beat_this** | **MIT** | **★ 直击 A1.0 证明的真正瓶颈（bar F1 0.10–0.17）** |
| 特征/onset/tempo | **librosa** | ISC | 或 Rust 自研 DSP |
| 调性检测 | **Krumhansl-Schmuckler**（算法，非代码） | 公有算法 | TabForge 已用此法（一手 README） |
| **指法** | **Viterbi over hand positions**（自研） | 自有 | **TabForge `core/fingering` 声称「0 deps」，算法可借鉴；GuitarSet 用于调参需核数据许可** |
| 量化/记谱 | **music21** | BSD-3-Clause | 或 Rust 自研 |
| **浏览器渲染** | **alphaTab** | **MPL-2.0** | GP + MusicXML + 播放光标，一站式 |
| 五线谱渲染备选 | **VexFlow** | MIT（原文） | 徽章误判为 Other |
| **简谱渲染** | **flufy3d/JianpuRender** | **Apache-2.0** | MusicXML/JSON → SVG，最契合 Web（A4.3） |
| GP 导出 | **PyGuitarPro** | LGPL-3.0 | Web-only 无分发义务 |
| **跟弹判定** | **YIN/pYIN + Spectral Flux + DTW（Rust 自研）** | 自有 | **纯 DSP，无权重，无许可风险（C1.1）** |

**★ 一句话结论：在「不自训练 + 商用 + CPU」三重约束下，MuScriptor 与 YourMT3 都应排除；可行栈是 Basic Pitch(Apache-2.0) + beat_this(MIT) + Demucs(MIT) + alphaTab(MPL-2.0) + JianpuRender(Apache-2.0) + 自研 Viterbi 指法 + 自研 DSP 跟弹判定。代价是转谱精度低于 Klangio 基准里的 MuScriptor，必须靠「用户提示 + 极简编辑器 + 跟弹闭环」补回来。**

---

## C. 乐器教学层可借鉴做法

### C1. Yousician / Simply Piano / Flowkey / Skoove

**★ 本节直接回答用户的核心问题：「跟弹判定」是怎么做的（麦克风音高检测？MIDI 输入？）。**

#### C1.0 ★★ 最重要的技术洞察：跟弹判定 ≪ 完整转谱

**一手佐证（竞品自述，已披露利益关系）** — Songscription 博客 https://www.songscription.ai/tw/blog/piano-app-that-listens-to-you-play （2026-09-04），分级 **[二手·竞品撰写，利益冲突已披露]**：
> 「**App 知道你應該彈哪些音，只需要檢查你有沒有彈出來，不必從頭辨認整段音樂。這比完整轉譜容易得多，準確度也比許多人預期的高。**」

**推理（我的）**：这是一个**根本性的问题降级**：
| | 完整转谱（A2S） | 跟弹判定（score following） |
|---|---|---|
| 输入 | 任意音频 | 音频 + **已知目标谱** |
| 输出 | 音符序列 + 节奏 + 调号 + 拍号 + 小节线 | **「弹对/弹错/早了/晚了」二值或标量** |
| 搜索空间 | 88 键 × 时间 × 复调组合，**无先验** | **候选集已被目标谱限定** |
| 需要节奏量化/小节线？ | **需要（A1.0 已证明这是真正瓶颈）** | **不需要**（用 DTW 对齐即可，容忍自由速度） |
| 需要调性/拍号检测？ | 需要 | **不需要** |
| 错一个音的代价 | 谱面错误，用户可见 | 评分偏差，可容忍 |

→ **★ 战略含义：我们应当把「跟弹判定」作为教学层的第一功能，而不是把「转谱精度」作为第一功能。** 因为前者技术上容易得多、用户价值即时可感、且**不依赖我们尚未解决的记谱量化瓶颈**。**即使转谱只有 60 分，跟弹判定仍能做到 90 分——只要用户先在极简编辑器里把谱改对。** 这正好把「极简编辑器」从「补救措施」升级为「闭环必需环节」。

#### C1.1 ★ 跟弹判定的技术管线（五阶段）

来源：TT Lab 深度评测第 15 节 "How AI feedback works — pitch, onset, DTW"，https://ttlab.hopto.org/blog/culture/2026-05-16-ai-music-education-practice-apps-2026-yousician-simply-piano-flowkey-skoove-trala-fender-play-tonic-tomplay-deep-dive?lang=en （作者 Youngju Kim，2026-05-16，23 分钟阅读），分级 **[二手·技术博客]**。

> **⚠ 可靠性警示（我的核查）**：该博客称「**2021 年 11 月 Apple 以逾 4 亿美元收购 JoyTunes（Simply Piano）**」。**此说法本次未能取得任何一手佐证，且与已知事实存疑（Apple 同期收购的是古典音乐流媒体 Primephonic，2021-08）。** 故本报告**将该博客整体降级为「二手·部分事实存疑」**，其**技术管线描述与产品交互描述**因可与其他来源交叉印证而采用，**收购/融资/下载量等商业数字一律不采信**。

**五阶段管线**：
1. **预处理**：噪声门（noise gate）、高/低通滤波、重采样至 **16 kHz 单声道**。
2. **音高检测（pitch detection）**：
   - **YIN** — de Cheveigné & Kawahara 2002，doi **10.1121/1.1458024**（自相关改进，差函数 + 累积均值归一化）
   - **pYIN** — YIN 的概率化版本，输出多候选 + 置信度
   - **CREPE** — Kim et al. 2018（Cornell），**arXiv 1802.06182**，深度卷积网络直接回归音高（以 cents 为单位）
   - 传统**自相关（autocorrelation）**
3. **起音检测（onset detection）**：**librosa `onset.onset_detect`**、**Spectral Flux**（频谱通量）。
4. **★ 谱面—音频对齐：DTW（Dynamic Time Warping，动态时间规整）** — 把「用户实际弹的音符序列」与「目标谱音符序列」做非线性时间对齐，**从而容忍用户速度不稳、停顿、重复**。
5. **评分**：音符准确度 + 时值/节奏偏差 + 力度 → 星级 / 百分比。

**★ 对我们 Rust + CPU 栈的可行性判断（我的推理）**：
- **YIN / 自相关 / Spectral Flux / DTW 全部是纯 DSP + 动态规划，无神经网络，CPU 上极快，Rust 实现难度低。** → **教学层可以完全绕开「需要 pretrained 模型」的约束，自研即可，不违反「不自训练」原则。**
- **CREPE 是神经网络**（需权重），若要用则落入 B6 许可证核验范围。**[推测] MVP 用 YIN/pYIN 足够，CREPE 可后置。**
- **复调跟弹判定比单音难**：YIN 本质是单音基频估计。**钢琴双手复弹时，麦克风路径的音高检测会退化**（见 C1.2 Songscription 一手论述）。**→ 钢琴复调跟弹应优先走 MIDI/WebMIDI，吉他单音旋律线走麦克风。**

#### C1.2 ★ 麦克风 vs MIDI：一手对比论述

Songscription 博客（同 C1.0 来源，[二手·竞品自述]）逐字：
> 「**MIDI 更準確，因為鍵盤會直接回報按了哪個鍵、什麼時候按下，以及彈奏力度。麥克風偵測靠的是推估，同時彈很多音、延音踏板踩得多、背景有雜音，或鋼琴嚴重走音時，準確度都會下降。只是學彈歌曲，這個差距通常影響不大。如果要給彈奏評分或追蹤練習紀錄，就值得接 MIDI 線。**」

**→ 四个明确的麦克风退化条件（可直接写进我们的用户提示文案）**：①同时弹很多音（复调）②延音踏板踩得多 ③背景杂音 ④钢琴严重走音。
**→ 分级建议**： casual 学歌 = 麦克风够用；**打分/练习记录 = 建议接 MIDI**。

**★ 浏览器可行性（我的推理）**：Chrome/Edge 支持 **Web MIDI API**（`navigator.requestMIDIAccess`），**无需安装任何东西即可读电钢琴 MIDI**。**这是我们 Web 形态相对原生 App 的一个真实优势**：flowkey/Simply 需要 App + 线，我们**浏览器直接接 USB-MIDI**。**⚠ 但 Safari/Firefox 不支持 Web MIDI（需核实，见 E），且 iOS 浏览器无 Web MIDI → 移动端仍须麦克风路径。**

#### C1.3 逐家产品对照

| 产品 | 判定输入 | 谱面形态 | ★ 关键交互 | 定价（[二手]，未核实） |
|---|---|---|---|---|
| **Simply（原 Simply Piano）** | **手机内置麦克风**，声学钢琴无需 MIDI | **大音符横向流动** | **弹对变绿**；**Wait 模式：进度停住直到弹对下一个音** | $14.99/月，$119.99/年，7 天试用 |
| **flowkey** | 麦克风 + **MIDI（Yamaha CLP / Roland HP / Kawai）** | **★ 谱面 + 真人钢琴家手部视频同屏** | **Wait Mode + Slow Mode（50%/75%）** | $19.99/月，$119.99/年 |
| **Skoove** | 麦克风 + MIDI | 谱面 | **自适应 AI：学习进度 + 错误模式 → 自动推荐下一课** | $19.99/月，$119.88/年，7 天试用 |
| **Yousician** | **麦克风实时**（吉他/贝斯/尤克里里/钢琴/声乐 6 轨） | **★ 音符从上往下落（节奏游戏式）** | **音符旁出现星级**；周挑战 + 好友分数 | $19.99/月，$179.99/年家庭版 |
| **Tonic**（Yousician 姊妹 App，2023） | 麦克风 | **★ 吉他看 TAB / 钢琴看五线谱，同一首歌并行** | **★ stem 分离练习：静音你自己的那一轨** | $14.99/月，约 3,000 首 |
| **Tomplay** | 麦克风 | **★ 谱面 + 自动指法/弓法标记** | **AI 伴奏跟随用户速度**（"machine accompanist"） | $9.99/月，$79.99/年，约 45,000 份谱 |
| **★ MuseScore Learn** | **麦克风** | musescore.com 上任意谱 | **★ 2024 年新增：打开任意谱进入 learn 模式，自动挂上节拍引导 + 麦克风评分** | Free / $6.99 |
| **Trala**（小提琴，2017，Perlman 顾问） | 麦克风 | 谱面 + 音高曲线 | **★ 以 cents 显示偏差：「20 cents flat」「30 cents sharp」** | $14.99/月 |
| **Fender Play** | 弱 AI 评分 | 视频为主 | Path 式（Pop/Rock/Blues/Country/Folk），3–5 分钟视频 | $9.99/月，$89.99/年 |
| **Synthesia** | MIDI | **下落音符（事实标准）** | 「YouTube 上一半钢琴教学视频基于 Synthesia」[二手] | — |
| **Soundslice** | — | **谱面 + 音频同步** | 教师可嵌入 | $10 |

**Yousician 官方一手文案**（https://yousician.com/ ，[一手·厂商声明]）：
> "Our award-winning technology **listens to you play** and gives instant feedback on your **accuracy and timing**."

App Store 官方文案（[一手·厂商声明]）：
> "**Listens to you play your Acoustic or Electric guitar (using phone/tablet microphone)** - Gives you instant feedback on how you play (**correct chord / note**…)"
> "**requires no additional equipment**"

→ **「无需额外设备」是麦克风路线的核心营销点**，也是我们浏览器麦克风路线应继承的叙事。

**Simply Piano 官方/评测交叉描述**（TT Lab，[二手·部分事实存疑]）：
> "the phone built-in microphone listens to the piano and **extracts pitch**. It works with acoustic pianos **without a MIDI connection**. Large notation flows across the screen, and **notes turn green when the learner plays them correctly**. In '**wait**' mode the progress **halts until the learner plays the next note**."

**Cleverpoint AI 评估（2023）**：不只判对错，而是给出「**你的时值晚了 0.1 秒**」「**你的左右手不平衡**」这类具体反馈。
**Prologue 课例**：音符涂绿/红，节奏落后时进度条等待，结算页显示「**Accuracy 88%, Timing 92%**」+ 3 星。
**课程结构**：5 分钟一课，树状（Piano Basics → Essentials I → Pop Chords I）。
**弱点**：进阶/古典曲库薄。

**flowkey 关键描述**（TT Lab，[二手]）：
> "**Score + hand video** — a single screen shows the score alongside a video of a **real pianist hand**. The learner can **watch which finger presses which key**."
> "**MIDI support — accuracy jumps dramatically when connected to a digital piano over MIDI**."

柏林 2014，**约 1,500 首歌**，每首多难度版本（beginner/intermediate/advanced）。定位「已经会弹一点的人」。

#### C1.4 ★★ 对我们最有价值的四条可借鉴做法

1. **★ Wait Mode（等待模式）是全行业通用的新手脚手架。** Simply Piano / flowkey 都有。**原理：进度停在当前音，直到用户弹对才前进。** → **这把「节奏压力」从新手身上完全移除**，直接对应 C4 的「节奏跟不上」痛点。**我们的实现成本极低（DTW 对齐 + 阻塞推进），应作为教学层第一个功能。**
2. **★ 谱面 + 真人手部视频同屏（flowkey）。** 这是「指法教学」最朴素也最有效的形态——**不需要算法，只需要视频**。**[推测] 我们 MVP 可以用「预录的指法示范视频/动画」替代「实时指法算法」，先验证需求再做算法。** 这比 C3 的 HMM/遗传算法路线便宜一个数量级。
3. **★ 自动指法/弓法标记（Tomplay）+ 谱面与 TAB 并行（Tonic）。** → **「同一份音乐，吉他看 TAB/指板图，钢琴看键盘高亮」已被 Tonic 实现**。**我们的「双乐器视图」不是新颖点，但「从用户自己的录音生成」是新颖点**（Tonic 只有固定曲库）。
4. **★★ MuseScore Learn（2024）是与我们概念最接近的既有物。** 它把**麦克风评分自动挂到 musescore.com 上任意一份谱**，「把免费乐谱变成学习工具」。**→ 它证明了「任意谱 + 跟弹评分」这条路可行且已被大厂验证；但它缺的是「音频→谱」这一环（谱必须已存在于 musescore.com）。我们的完整闭环「录音→谱→校对→指法→跟弹」比它多两环。**

#### C1.5 ★ 固定曲库的根本局限（我们差异化的最强论据）

Songscription 博客（[二手·竞品自述]）逐字：
> 「**靠固定曲庫的 App，只能對照自家編曲者已經寫好的歌曲來偵測彈奏……訂閱之前，先在曲庫裡找你真正想彈的那首歌。如果沒有，麥克風再準也幫不上忙。**」

**→ 这是对所有 C1 玩家（Yousician/Simply/flowkey/Skoove/Tonic/Tomplay）的统一批评，且出自竞品之口，利益冲突已披露。**
**→ 我们的「任意音频 → 谱 → 跟弹」正好补上这个缺口：用户想练的任何歌、任何自己的即兴、任何老师布置的冷门曲目，都能进入练习闭环。**
**⚠ 但必须诚实标注反面**：Songscription 自己也在做 **Anything Piano**（「从录音生成钢琴声部，再检测你的弹奏」）——**说明这个缺口已被至少一家竞品看见并动手**。**我们的时间窗不是无限的。**（详见 A5）

#### C1.6 AI 反馈的能力边界（C4 输入）

TT Lab 结语（[二手]）：
> "The subtleties a human teacher would catch — **posture, expression, interpretation** — are still hard for AI to capture."

**→ 手型/姿势、音乐表现、诠释处理，AI 仍难捕捉。** 这界定了我们教学层**不该承诺**的东西（见 C4）。

### C2. 中国：弹琴吧 / VIP陪练 / 小叶子

> **取证说明**：本节**未取得任何一家的一手官方产品文档**（官网多为 JS 渲染或需登录）。来源为百度百科/夸克百科、应用商店聚合页、教师评测博客、淘宝商品页。**全部标注 [二手]，商业数字与「全球首创」类表述一律不采信为事实。**

#### C2.1 ★ 小叶子智能陪练（中文市场最直接的对标）

| 项 | 内容 | 来源与分级 |
|---|---|---|
| **★ 跟弹判定机制** | 「小叶子智能陪练的**琴音识别技术能够实时纠错**。在识谱功能中，**孩子弹对音符就变绿，弹错会卡住，直到孩子弹对为止**。」 | 教师评测 https://m.itouchtv.cn/article/03f8d904a1f248668d74abfddbf24f05 （来源标注「金融界百家号」，作者「大理雅美湾」）[二手·教师评测] |
| **★★ 防依赖设计（极值得借鉴）** | 「有很多家长担心这个功能会让孩子产生依赖性，其实这一点，小叶子也有考虑到，所以**孩子弹错后，系统会等待 5 秒，然后才会提示正确的音，以及琴键位置**。」 | 同上 [二手] |
| 评分维度 | 「AI 对演奏进行**多维度评分，包括音准、节奏、完整性**等，并提供问题分析与改进建议」 | 夸克百科 https://baike.quark.cn/baike?id=b77e81b3885b4b25ab1bc45a092581ae [二手·百科] |
| 自适应 | 「内置自适应系统，根据演奏表现智能生成练琴计划，实现『**哪里弱练哪里**』」 | 同上 [二手] |
| 输入方式 | 「支持主流品牌钢琴与电钢琴，**无需预约或外接设备**，用户可通过手机或平板随时开启练琴」→ **[推测] 即麦克风路径，与 Simply Piano 同** | 同上 [二手] |
| **曲库** | 「覆盖从《小汤普森》到十级的全阶段**正版电子曲谱**」+ 主流考级机构最新考级曲目 | 同上 [二手]。**★「正版」二字是 B4 的中文实证：中文头部玩家也走「买版权」路线** |
| **★ 手型/指法教学** | 「设考级专区，提供**多机位、全角度名师示范视频，展示手型、指法等细节**，并配套音基题库」 | 同上 [二手]。**★ 与 flowkey「谱面+真人手部视频」完全同构——中外一致采用「视频示范」而非「算法生成指法」** |
| 游戏化 | 「全网练琴排行榜……完成任务可获得**音符奖励，用于兑换虚拟礼品**」 | 同上 [二手] |
| 代言/背书 | 郎朗代言；「清华团队、国内外钢琴教育专家联合打造」；2020 网易「年度影响力在线教育品牌」；2020 中国乐器行业「科技之星」 | 教师评测 [二手]。**「全球 AI 智能陪练的开创者」属营销话术，不采信** |
| 教材合作 | 「去年还和**上海音乐出版社**准备一起发布全球首个 **AI 互动版钢琴教材**」 | 教师评测 [二手]，**未追到一手出版公告** |
| 价格 | 淘宝在售「小叶子智能陪练年卡 **¥1680 / ¥2498 / ¥2499**」；另有博客称「¥2899/年」 | https://www.taobao.com/list/product/小叶子陪练.htm [二手·电商]。**⚠ 价格区间混乱，官方定价未取得，不作为决策依据** |
| 客服 | 400-029-2609；微信公众号「小叶子钢琴」 | 应用商店聚合页 https://sj.qq.com/topic/200414597 [二手] |

**★ 三条对我们最重要的启示（我的推理）**：
1. **「弹对变绿 / 弹错卡住」在中国已是标配**，不是差异化。**我们的 Wait Mode 只是追平，不是领先。**
2. **「弹错后等 5 秒再提示正确音 + 琴键位置」是极精妙的教学设计**——它把「即时反馈」与「防止依赖」调和了。**这个 5 秒延迟参数值得我们直接采纳并做成可调。** 它解决的正是 C4 中「家长/老师最恨的依赖性问题」。
3. **小叶子有「正版曲谱库」这个我们没有的资产**。**所以我们绝不能与它比曲库，只能比「用户自带音频」这个它做不到的入口。**

#### C2.2 VIP陪练 / 小马AI陪练

| 项 | 内容 | 分级 |
|---|---|---|
| 资本变动 | 「**2022 年，小音咖集团完成了对 VIP陪练 的全资收购**」 | 百度百科「乐器陪练」 https://baike.baidu.com/item/乐器陪练/57206000 [二手·百科]，**未追到一手公告** |
| 产品矩阵 | 「**小马AI陪练是 VIP陪练旗下**、由 AI 人工智能团队和国内外知名钢琴老师联合研发的一款钢琴智能陪练 APP」 | https://s.pianyi-sjczk.com/m/zj-35997 [二手·聚合站，可靠性低] |
| 定位 | 真人 1v1 陪练起家，后转 AI | [二手] |
| 行业技术口径 | 「**AI 智能纠错技术基于深度神经网络，可实时识别演奏中的错音、节奏不准及卡顿等问题，并进行纠正与评分**」 | 百度百科「乐器陪练」[二手·百科]。**⚠ 与 C1.1 的 DSP+DTW 管线描述不同；[推测] 百科表述笼统，实际可能混合方案，未追到一手技术文档** |
| 行业起点 | 「自 **2016 年前后**兴起」；覆盖钢琴/小提琴/古筝 | 同上 [二手] |

#### C2.3 弹琴吧

| 项 | 内容 | 分级 |
|---|---|---|
| **★ 已实现键盘/琴颈高亮** | 「**在播放乐谱时，软件底端显示对应钢琴键盘或者吉他琴颈，弹奏有亮灯贴心提示**」 | A4 已录，弹琴吧官方/下载站文案 [一手·厂商声明] |
| 社区/共创 | 「弹琴吧（**曲谱共创**）」「弹琴吧社区合奏（免费解锁）」 | https://www.yeyulingfeng.com/419798.html [二手·SEO 博客，可靠性低] |
| 定位 | 兴趣启蒙 / 社区互动 / 曲谱库 | 同上 [二手] |

**★ 判定：弹琴吧的「播放时键盘/琴颈亮灯」= 我们规划的「钢琴键高亮 / 吉他指板图」的既有实现。这个功能在中国不新颖。** 但它是**「播放既有曲谱时」的高亮**，**不是「从用户录音生成谱后」的高亮**——差别在入口，不在显示。

#### C2.4 其他中文玩家（低可靠性来源，仅列存在性）

| 产品 | 一句话 | 来源分级 |
|---|---|---|
| **来音智能陪练 / 来音小提琴** | 「已支持钢琴、小提琴练习实时纠错……**完全免费无广告**」；发行商**北京夕航科技有限公司**，**京ICP备18026356号21A**，包名 `com.xihang.violin` | https://www.picxiaobai.com/az/101538.html [二手·下载站]。**备案号/包名是可核验的硬信息** |
| **大猫AI陪练** | 「经过上万首曲目深度学习……结合英国皇家音乐学院培训中心……教学理念」 | [二手·聚合站]，**营销话术，不采信** |
| **小星星AI陪练** | 「一键生成练琴报告」；淘宝年卡 ¥1333.42 | [二手·聚合站/电商] |
| **西西魔法钢琴** | 剧情激励式兴趣启蒙 | [二手·SEO 博客] |
| **妙音悦钢琴陪练** | 曲谱充值月卡 | [二手·电商] |
| **365音乐陪练** | 真人或 AI 陪练 | 百度百科 [二手] |

> **⚠ 来源可靠性警告（我的核查）**：https://www.yeyulingfeng.com/419798.html 一文声称小叶子能标注「**第15条右手第三拍升Fa偏差0.3秒**」，并引用「**艾瑞咨询《2026儿童音乐教育白皮书》**」「**Sensor Tower 2026**」。**该精度描述过于具体且无可核验出处，引用报告本次未检索到，文末标注「字数：498」——高度疑似 AI 生成的 SEO 内容。本报告仅采用其中「产品存在性」信息，不采用任何精度/价格/排名数字。** 这与 A4.1 爱扒谱 SEO 造假属同一类污染。

#### C2.5 中文教学层小结（对 A5 与产品优先级的输入）

- **中文市场已把「AI 纠错 + 弹对变绿 + 弹错卡住 + 练琴报告 + 游戏化」做成红海。**
- **中文市场的共同前提：固定正版曲库（考级教材）。** 没有任何一家做「用户任意录音 → 谱 → 练」。
- **中文市场的共同缺口：简谱。** 上述所有陪练产品均以五线谱为主（考级要求），**[推测] 成人自学/流行弹唱人群对简谱的需求未被满足**——这与 A4.3「有谱小程序只做简谱但自动简化和声、无五线谱/无 TAB/无分离」形成互补空白。
- **★ 我们的定位应是「成人/兴趣向、自带音频、简谱+五线谱双输出、吉他+钢琴」，而不是「琴童考级陪练」——后者是小叶子/ VIP陪练 的重资产主场，我们无曲库无师资，必败。**

### C3. 吉他指法算法（guitar fingering estimation / tablature arrangement）

#### C3.1 学术名称与问题定义

**标准术语**：
- **guitar fingering estimation / guitar fingering decision**
- **guitar tablature arrangement / automatic tablature generation**
- **string-fret assignment**（弦-品分配，最精确的技术名）
- **playable tablature generation**（强调「可演奏性」约束）
- 钢琴侧对应：**piano fingering estimation / keyboard fingering**

**问题定义（一手，TART 摘要逐字）**：
> "Guitar tablature transcription consists in deducing **the string and the fret number** on which each note should be played to reproduce the actual musical part. This assignment should lead to **playable string-fret combinations throughout the entire track** and, in general, **preserve parsimonious motion between successive combinations**."
> （来源：HuggingFace Daily Papers 检索结果 https://huggingface.co/papers?q=music%20transcription ，[二手·聚合]）

**★ 核心数学结构（我的推理）**：这是一个**序列标注 / 最短路径问题**，不是感知问题：
- 每个 MIDI 音高 → **候选 (弦, 品) 集合**（同一音高在 6 弦吉他上通常有 2–4 个位置）
- 状态 = **「指法 + 手位（hand position）」**
- 代价 = 手位移动距离 + 手指伸展跨度 + 跨弦 + 空弦偏好 + 惯用和弦形状偏好
- 约束 = 最大伸展、同一时刻不可按的冲突品位、把位连续性
- **求解 = Viterbi / HMM / 动态规划 / 遗传算法**

**★ 这对我们极其有利**：
1. **纯组合优化，无需神经网络，无需训练，CPU 上毫秒级** → **完全符合「Rust + CPU + 不自训练」约束。**
2. **输入只需 MIDI 音高序列，不需要音频** → **指法层与转谱精度解耦**。即使转谱有错，指法算法照样跑；用户改一个音，指法重算即可。
3. **代价权重可手工调** → 可做出「初级/中级/高级」三档（**Moises 已验证这是用户可感知的价值维度**，A2.1）。

#### C3.2 ★★ 最新 SOTA：TART（ISMIR 2026）

**[一手·arXiv 摘要页]** https://arxiv.org/abs/2609.11904 （v1，**Submitted 10 Sep 2026**，DOI 10.48550/arXiv.2609.11904，**Comments: ISMIR 2026**，论文许可 CC-BY-4.0）
作者：**Akshaj Gupta, Hwi Joo Park, Andrea Guzman, Shamak Gowda, Samhita Konduri, Jiachen Lian, Robin Netzorg, Gopala Anumanchipalli**

**摘要逐字（关键句）**：
> "AMT for guitar remains limited by three challenges: existing systems often **fail to capture expressive techniques such as slides, bends, and percussive hits**; they often **assign notes to incorrect string-fret combinations**; and they are typically **trained on clean recordings, limiting their generalization to noisy real-world audio**."
> "we propose TART, a **modular four-stage audio-to-tablature pipeline** consisting of **(1) an audio-to-MIDI transcription model, (2) an expressive technique classifier, (3) an audio-conditioned T5 encoder-decoder for string-fret assignment, and (4) an automated tablature generator**."
> "We evaluate TART in a **zero-shot** setting on **GuitarSet, EGDB, and two augmented benchmarks, Noisy GuitarSet and Noisy EGDB**. Averaged across these four benchmarks, TART achieves **81.35% audio-to-MIDI F50 (+6.67 points over the best prior baseline), 71.8% string-fret Tab F1 (+8.5 points over the best prior baseline), and 54.08% end-to-end Tab F1**."
> "To our knowledge, TART is **the first framework to generate guitar tablature with both fingering and expressive technique annotations directly from guitar audio**."

**★ 三个数字的解读（我的推理，非常重要）**：
- **81.35% 音符级 F50** → 音频→MIDI 已经不错。
- **71.8% 弦-品 Tab F1**（**给定正确 MIDI 时**的指法分配）→ **指法算法本身约 7 成正确**。
- **★ 54.08% 端到端 Tab F1** → **两级误差相乘，端到端只剩一半。**
- **→ 结论：即使是最先进的吉他专用管线，「音频→可演奏六线谱」端到端也只有 ~54%。这意味着「自动生成完美指法」在 2026 年仍是未解问题。我们的产品必须假设指法会错，因此「用户可钉住某个音、算法重排周围」的交互不是锦上添花，而是必需品。**（TabForge 已实现此交互，见 C3.4）
- **⚠ 代码可用性未核实**：智源社区页面（https://hub.baai.ac.cn/paper/ae1c80e8-97ef-44bf-a368-0fca10ffe126 ）的 AI 解读称「论文开源代码与噪声增强基准」，但 **arXiv 摘要页无任何代码链接，本次未检索到官方仓库**。**判定：[二手解读，未追到一手]，不采信「已开源」。**
- **⚠ 同源污染警告**：该智源页面的 `related_research` 字段列出「GuitarTabNet (ISMIR 2022)」「Expressive Guitar Transcription via Differentiable Pitch Tracking (IEEE TASLP 2023)」等条目，**本次抽查未能确认其真实存在，疑似 AI 生成的虚构参考文献。本报告不引用该字段任何条目。**

#### C3.3 经典文献谱系（全部 [二手·被引]，未逐篇追到原文）

来源：EURASIP 论文参考文献列表（https://dl.acm.org/doi/ref/10.1186/s13636-022-00237-8 ）与 arXiv 2407.14260 参考文献列表（https://arxiv.org/html/2407.14260 ）。

| 年份 | 文献 | 方法 | 意义 |
|---|---|---|---|
| **1997** | **Parncutt, Sloboda, Clarke, Raekallio, Desain**, "An ergonomic model of keyboard fingering for melodic fragments", *Music Perception* 14(4):341–382, doi **10.2307/40285730** | **人体工学代价模型** | **钢琴指法的奠基工作；「代价函数」思路源头** |
| **2005** | **Tuohy & Potter**, "A genetic algorithm for the automatic generation of playable guitar tablature", *ICMC 2005 Barcelona*, pp. 5–9 | **遗传算法** | **吉他可演奏 TAB 生成的经典起点** |
| **2005** | **Lombardo & Radicioni**, "Guitar Fingering for Music Performance", *ICMC 2005* | 约束/搜索 | 同期独立工作 |
| **2007** | "Automatic Decision of Piano Fingering Based on Hidden Markov Models", *IJCAI 2007* | **HMM + Viterbi** | 摘要逐字：「We represent the **positions and forms of hands and fingers as HMM states** … Optimal fingering decision is thus formulated as **Viterbi search** … models the required efforts in pressing a key with a finger followed by another key with another finger, and in **two-dimensional positioning** of fingers on the piano keyboard with **diatonic and chromatic keys** … **This framework can be extended to polyphonic music containing chords.**」（来源 https://xueshu.baidu.com/usercenter/paper/show?paperid=e63b64e6b2e186adbf62e89e1ec0d6c4 ，[二手·百度学术]，**作者未核实**） |
| **2010** | **Miura, Hirota, Hama et al.**, "Constructing a system for finger-position determination and tablature generation for playing melodies on guitars", *Syst. Comput. Jpn.* 35(6):1019, doi **10.1002/scj.10609** | 系统实现 | 旋律级吉他指法 |
| **2013** | **Hori, Kameoka, Sagayama**, "Input-Output HMM Applied to Automatic Arrangement for Guitars", *Journal of Information Processing* 21(2) | **输入-输出 HMM** | **把「编曲」与「指法」联合建模** |
| **2016** | **Hori & Sagayama**, "Minimax Viterbi Algorithm for HMM-based Guitar Fingering Decision", *ISMIR 2016* | **Minimax Viterbi** | **★ 不追求「平均最优」而追求「最坏情况可接受」——这正是「可演奏性」的正确目标函数** |
| **2022** | **Guan, Zhao, Li**, "Estimation of playable piano fingering by pitch-difference fingering match model", *EURASIP JASMP* 2022(1), doi **10.1186/s13636-022-00237-8**，预印本 **arXiv 2108.09058** | **音高差-指法匹配 + 数据增强** | 钢琴复调指法；含左右手转移概率建模 |
| **2024** | **arXiv 2407.14260**, "Guitar Chord Diagram Suggestion for Western Popular Music" | 和弦图推荐 | **和弦级**（与 Moises 同层），非音符级 |
| **2024** | **TapToTab**: "Video-Based Guitar Tabs Generation using AI and Audio Analysis", ResearchGate 384057458 | **计算机视觉 + 音频** | 从**演奏视频**反推指法（背景减除/Canny/概率 Hough/Sobel 定位指板与按弦手指）；**与我们的音频-only 路线不同，但说明「视频反推指法」是另一条可行路** |
| **2026** | **TART**（见 C3.2） | **音频条件 T5 + 技法分类器** | **当前 SOTA** |

**★ 方法论演进脉络（我的推理）**：**人体工学代价模型（1997）→ 遗传算法（2005）→ HMM/Viterbi（2007–2016）→ 深度学习/T5（2026）**。
**→ 对我们最重要的判断：HMM/Viterbi 这一代方法（2007–2016）已经足够好、且完全不需要训练数据与 GPU。深度学习方法（TART）的增益主要在「技法识别（滑音/推弦/击板）」与「抗噪」，而不是「指法分配」本身。我们 MVP 用 Viterbi 即可，不必追 TART。**

#### C3.4 ★★ 开源实现：TabForge（MIT，本次调研最重要的技术发现之一）

**[一手·官方 README]** https://github.com/rayBastard/tabforge ，**MIT License，7 stars**（页面内嵌 JSON `"license":{"spdxId":"MIT"}`、`"stargazerCount":7`）。

**定位逐字**：
> "Audio (**including tracks from Suno**) → tablature and sheet music. **One codebase — three platforms: laptop, browser, mobile.**"

**架构逐字**：
```
frontend/  the same HTML/JS: window on a laptop, browser tab, phone screen
server/    FastAPI: jobs, progress, file delivery
pipeline   Demucs → Basic Pitch → librosa → fretboard → export
core/      fingering (Viterbi over hand positions) — core, 0 deps
```

**★ 指法核心（Phase 1，逐字）**：
> "`core/fretboard.py`: note → string+fret. **Viterbi with a 'fingering + hand position' state**. Verified: **the C major scale lands in first position, Em/G/C/D chords in open shapes, solos in a compact box**"
> "tunings: **standard, drop D, E♭, DADGAD, open G, 4/5-string bass, ukulele**"

**★ 吉他感知输出（逐字）**：
> "**Viterbi fingering over hand positions (tuned on GuitarSet's human players)**, **automatic tuning fit** (a drop-C# track gets a drop-C# tab), **lead/rhythm split, palm mute, natural harmonics, trills, bends read straight off the audio**."

**★★ 指法编辑器交互（Phase 7，逐字——这正是我们规划的「极简编辑器 + 指法」）**：
> "**the note editor: click any note, pick the string/fret it should live on — the fingering search re-arranges the surrounding notes around your pin; one-step undo**"

**★★ 虚拟乐器高亮（Phase 8，逐字——这正是我们规划的「指板图/键盘高亮」）**：
> "**virtual instruments under the score: a 22-fret fretboard, a keyboard, drum pads — current notes light up during playback, and the fretboard doubles as the note editor** (click a score note, pick its new position right there)"

**★ 记谱/量化能力（逐字，直击 A1.0 认定的瓶颈）**：
> "tempo (**with octave-error correction**), key, time signature — **3/4 waltzes and even mid-track meter changes** land in the score; **bar 1 starts on a real downbeat**; **swing is written as straight 8ths with a shuffle marking, real triplets get tuplets per beat, compound time becomes 12/8**."
> "**key signatures (Krumhansl-Schmuckler key detection)**"
> "**tick-based gp5 export**: note positions ride the detected beat grid, so a Suno track whose tempo breathes no longer drifts into wrong measures"
> "**the beat grid repairs tracker glitches (skipped / phantom beats) and smooths jitter while still following the track's real tempo drift**; rhythm precision (eighths / triplets / sixteenths) is **the user's choice at the transcribe step**"
> "real durations written as **TIED notes across beats and barlines**, small gaps absorbed instead of chopped into rests, **letRing on keys**"

**★ 多引擎路由 + 自建评测（逐字）**：
> "each instrument goes to the best available engine (**MuScriptor, YourMT3+, GAPS, Basic Pitch, a mono-f0 path for bass**) — **measured on a golden corpus with per-note truth; the numbers live in `docs/eval.md`**."

**★ 校准闭环（逐字）**：
> "**A calibration loop**: hear something wrong — hit 🚩 and keep listening; edit notes on the virtual fretboard, **shift octaves or semitones in bulk**, and **export your corrected version as reference MIDI that becomes ground truth for the next version**."

**其他已实现**：两步流程（先分离+分析，每个乐器卡片显示 found/quiet/absent、音域、建议调弦，**只转用户选中的乐器，改选择不重跑 Demucs**）；**未选中 stem 混成伴奏带**（"practice over the rest of the band"）；鼓组按 onset + 频谱分类（kick/snare/hi-hat/tom/crash）→ GM channel 10 打击乐谱；导出 **MIDI / ASCII tab / .gp5（PyGuitarPro）/ MusicXML（music21）**；浏览器端 **alphaTab** 渲染 + 播放光标；**PWA + Service Worker**；Docker + Cloudflare Tunnel；**job TTL + cleanup、上传/时长限制、音频校验、可选 API token**。

**★★★ 对 A5 的致命影响（我的推理）**：
- **TabForge 已经实现了我们规划的绝大部分：音频→分离→转谱→量化→指法→可编辑谱面→指板/键盘高亮→多格式导出→Web/移动。**
- **它没有的三样**：① **简谱输出** ② **麦克风实时跟弹判定/评分** ③ **中文本地化与教学课程层**。
- **它只有 7 stars** → **[推测] 说明「技术上做得到」与「有人用/有人付费」是两件事。这个赛道的瓶颈可能不是技术，而是分发与需求验证。**
- **⚠ 许可证陷阱实证（B6 T7）**：**TabForge 整体 MIT，但路由到 MuScriptor（权重 CC-BY-NC）与 YourMT3+（GPL-3.0）。直接照搬它的管线会同时踩两个雷。** 我们必须把路由表里的这两项换成 Basic Pitch / MT3（Apache-2.0）。
- **★ 它的 `docs/eval.md`（golden corpus + per-note truth）是极有价值的公开评测资产，值得后续单独研读（本次未取，见 E）。**

#### C3.5 其他相关开源

| 项目 | 许可证（一手核验） | 用途 |
|---|---|---|
| **Perlence/PyGuitarPro** | **LGPL-3.0**，374★ | .gp3/.gp4/.gp5 读写；README 明示目标含「**transpose a track without messing the fingering**」；源自 **AlphaTab（Haxe）← TuxGuitar** 的移植链 |
| **CoderLine/alphaTab** | **MPL-2.0**，1,934★ | 浏览器渲染 GP/MusicXML + SoundFont 播放 + 播放光标 |
| **0xfe/vexflow** | **MIT（原文）**，4,405★ | 五线谱渲染（徽章误标 Other，见 B6 T2） |
| **TuxGuitar** | GPL（Java-SWT）[二手] | 多轨 TAB 编辑/播放，可开 GuitarPro/PowerTab/TablEdit |
| **VexTab** | [二手] | 基于 VexFlow 的 TAB 文本 DSL + 网页实时渲染 |
| **A-passing-of-MOHS/Tin-Whistle-Numbered-Musical-Notation-Generator** | **None（不可用）**，4★ | A4.3 已录：**「简谱 + 指法」的既有先例**（锡笛），但无许可证 |

### C4. 新手真实痛点

> **取证说明**：**本次未检索到任何权威量化调查（如音乐学院学报问卷、艾瑞/易观行业报告原文）。** 以下全部来自中文教师博客、教材序言、百度知道/贴吧、陪练产品文案。**分级一律 [二手]，且多为内容营销或 SEO 文本，只能用于「痛点存在性」判断，不能用于「痛点排序/占比」判断。** 凡涉及百分比的数字均标注来源原话，不做推断。

#### C4.1 痛点清单（按证据强度排序）

| # | 痛点 | 证据原话 | 来源 | 分级 |
|---|---|---|---|---|
| **P1** | **★ 识谱慢 / 识谱错 / 反复错同一个音** | 「识谱问题：表现为**识谱反应慢、对表情符号不理解、识谱错误、反复不同错音**」 | https://www.ynyizhong.com/yule/39457.html （琴行教师陪练经验总结） | [二手·教师经验] |
| **P2** | **★ 对五线谱的恐惧（成人尤甚）** | 「很多人害怕学钢琴是从怕识五线谱开始的。那**密密麻麻的『豆芽菜』完全不知所云，吓得半死**。」 | https://m.toutiao.com/answer/6492635466351771918/ 「成人初学者学钢琴最大的困难是什么？」 | [二手·问答] |
| **P3** | **★ 不会数拍子 / 附点音符搞不清** | 「**不会认音符数拍子**……全音符数4拍，二分音符数两拍……**还有就是注意符点音符**……应在原有拍数的基础上，再增加一半的时值」 | 同 P2 | [二手·问答] |
| **P4** | **★ 左右手不协调（合手即崩）** | 「很多人拿到一首曲子，上来就左右手齐开弓，但弹起来**结结巴巴，像老太太的柺杖样一顿一撮**……这就是**没有进行分手练习**的结果」；「先单手分别练习，两手都熟练之后再合起来弹奏，**左右手配合时困难，很可能是单手练习不充分**」 | 同 P2；http://www.lwguitar.com/html/xwpd/jtzx/5274.html 「给成人钢琴初学者的100条建议」 | [二手·教师建议] |
| **P5** | **★ 难点小节反复练仍错** | 「当孩子在练习一首乐曲的时候，**总是在一两个地方遇到节奏或识谱的困难？这些地方即便是经过一遍又一遍反复的练习，问题依然存在！**」→ 解法：「**单独、反复多次地放慢速度练习这些难点小节**，用这种**化整为零**的方法」 | 《钢琴入门难点节奏训练》图书介绍 https://m.dushu.com/book/11738032 | [二手·教材文案] |
| **P6** | **手型/指法错误（翘指、折指、手腕颠）** | 「手掌拱起，五指分开，手指自然下垂，**指尖触键**，整个手是成半圆形」；「**手背要保持平衡，不能向小指方向倾斜**」；「**翘指和折指的问题也主要来源于手指力量小**」；「**手腕始终抬平，不要养成上下颠手腕的习惯**」；「**不少学生，初学新谱搞错了指法**」 | https://tieba.baidu.com/hottopic/browse/hottopic?topic_id=4556267 ；lwguitar 100条建议 | [二手·贴吧/教师] |
| **P7** | **★ 心理紧张 + 弹太快** | 「成人初学者弹琴姿势上的问题，**70%是心理的原因**，从心态上先放松，**不要害怕弹错音**，会缓解大部分问题」；「另外 **30%是弹太快**。一定要**先学会慢练**」 | lwguitar 100条建议第60–61条 | [二手·教师经验]。**⚠ 70%/30% 是作者主观估计，非统计调查，不采信为数据** |
| **P8** | **★ 坚持不下去（三分钟热度）** | 「很多人学琴靠三分钟热度……**每天15分钟专注有效练习，胜过周末一次性无脑苦练3小时**」 | https://m.toutiao.com/article/7681574675708756514/ | [二手·自媒体] |
| **P9** | **家长无法判断对错（陪练盲区）** | 「在识谱环节，**孩子弹错了，家长也不知道正确的音到底是哪个**，会拖慢练琴进度」 | 小叶子教师评测（C2.1） | [二手·教师评测] |
| **P10** | **★ 即时提示导致依赖** | 「有很多家长担心这个功能会让孩子产生依赖性」→ 小叶子用「**弹错后等待 5 秒才提示**」化解 | 同 P9 | [二手]。**★ 这是「痛点被产品解决」的完整案例，最值得抄** |
| **P11** | **只练按键不懂音乐** | 「绝大多数初学者……全程只练指法、练手型、练熟练度，**完全忽略乐理、节奏、乐感**……他们弹琴，是『**照着谱子按键**』」 | toutiao 同 P8 | [二手·自媒体] |
| **P12** | **背谱但不识谱（假会）** | 「孩子在学习中，可以将学过的一首曲子从头到尾背谱下来，**但是单独指出其中的某个音符的时候，孩子不能说出**」 | https://m.renrendoc.com/paper/189474570.html 「初学钢琴孩子如何突破识谱难关」 | [二手·文档站] |
| **P13** | **AI 抓不到的东西** | "The subtleties a human teacher would catch — **posture, expression, interpretation** — are still hard for AI to capture." | TT Lab（C1.6） | [二手·技术博客] |

#### C4.2 ★ 痛点 → 产品功能映射（我的推理，这是本节的核心产出）

| 痛点 | 我们该做的功能 | 技术难度 | 是否已有竞品实现 |
|---|---|---|---|
| **P1/P2 识谱恐惧** | **★ 简谱输出**（数字 1234567 直接对应 do re mi，无需线间记忆）+ **五线谱/简谱同屏对照** + **点击音符发「唱名」人声** | **低**（简谱渲染已商品化，A4.3） | **西方全部无简谱；中文陪练全部以五线谱为主 → 真空白** |
| **P3 数拍子** | **Wait Mode（弹对才前进）** + **Slow Mode 50%/75%** + 节拍器 + 拍号/小节线高亮 | **低**（DSP+DTW，C1.1） | Simply/flowkey/小叶子已有 → **追平项** |
| **P4 左右手不协调** | **★ 左右手分轨 mute/solo + 分手练习模式**（先只练左手，右手静音伴奏） | **低**（TabForge 已有 per-track mute/solo；Tonic 已有 stem 练习） | 已有，但**「从用户自己的录音分出手」是新的** |
| **P5 难点小节** | **★ 小节级 loop + 自动标记「你反复错的小节」+ 针对性慢练** | **中**（需 DTW 对齐 + 错误统计） | **小叶子「哪里弱练哪里」已有**；**但基于用户自转谱的没有** |
| **P6 手型/指法** | **指法数字标注 + 指板图/键盘高亮 + 手位提示**；**手型本身用视频示范，不用算法** | 指法**低**（Viterbi，C3）；手型**不做** | 弹琴吧高亮已有；flowkey/小叶子用**真人视频** |
| **P7 紧张+太快** | **默认慢速起步 + 无评判的「练习模式」（不打分）+ 弹错不惩罚** | **低**（产品策略） | [推测] 多数产品一上来就打分，反向加剧紧张 |
| **P8 坚持** | **5 分钟一课 + 每日练习记录 + 星级/进度可视化** | 低 | 全行业标配 |
| **P9 家长盲区** | **★ 练琴报告（错音清单 + 节奏偏差 + 完整性）** | 中 | 小叶子/小星星已有 |
| **P10 依赖** | **★ 弹错后延迟 N 秒（默认 5 秒，可调）再提示正确音 + 键位** | **极低** | **小叶子已有，直接采纳** |
| **P11 不懂音乐** | 调性/和弦标注 + 简易乐理提示 | 中 | Tomplay/Moises 部分有 |
| **P12 假会** | **★ 「随机抽音认读」小测验**（点谱上任意音，让用户唱/弹） | 低 | 陪练笔硬件已有（C4.1 P12 来源），**软件端少见** |
| **P13 手型/表现** | **明确不承诺**。文案写「本产品不纠正手型与音乐表现，建议配合真人老师」 | — | — |

#### C4.3 ★ 教学层最该先做什么（结论）

**排序依据：痛点强度 × 实现成本 × 差异化程度。**

1. **★★ 第一优先：Wait Mode + 延迟 5 秒提示 + 简谱/五线谱同屏。**
   - 理由：直击 P1/P2/P3/P10 四个最强痛点；**技术上全是低成本 DSP + 已商品化的简谱渲染**；**「简谱 + 跟弹」这个组合在中外竞品中均未出现**（西方无简谱，中文陪练无简谱且无自转谱）。
   - **★ 关键：这一步不依赖转谱精度。** 用户先在极简编辑器里把谱改对，跟弹判定就能工作（C1.0）。**它把我们的技术短板绕过去了。**
2. **★ 第二优先：小节级 loop + 左右手/分轨 mute-solo。** 直击 P4/P5，成本低，TabForge/Tonic 已验证形态。
3. **第三优先：指法标注（Viterbi）+ 指板/键盘高亮 + 「钉住一个音重排周围」。** 直击 P6，但**弹琴吧/Moises/TabForge 已有类似物，差异化弱**，且端到端指法精度只有 ~54%（C3.2），**必须配编辑器**。
4. **不做**：手型矫正、音乐表现评分、真人陪练、考级曲库。**这些是重资产/不可解项（P13）。**

---

## D. 逐条证据台账

_进行中_

---

## E. 未解问题

_进行中_

---

## F. 推测清单

_进行中_