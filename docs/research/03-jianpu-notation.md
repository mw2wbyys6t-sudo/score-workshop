# 简谱（Jianpu / Numbered Notation）渲染开源实现与记法规则调研

> 状态：进行中（四个已知项目已深挖完毕，新发现项目与规则查证继续）。
> 产品背景：Web 录音转录 → 五线谱 + 简谱双谱面 → 极简编辑器（改音高/时值/删音）→ 每音指法（吉他指板/钢琴键位）。转录内核 Rust，前端 Web，复调输入。
> 证据分级：【读】= 读到源码/README/许可证原文；【转】= 二手转述；【推】= 推测。
> 调研日期：2026-11-18（GitHub API + raw 文件 + WebFetch/WebSearch，只读）。
> 注：调研中途 GitHub 未认证 core API 限流（60/h），后续改用 raw.githubusercontent.com 直取文件（不限流）+ WebFetch。

## 0. 核心结论（初版，随调研更新）

**原先「简谱没有成熟前端库、必须自写」的预判被部分推翻：**
1. **flufy3d/JianpuRender**（Apache-2.0，TS，npm `jianpurender`，16 star，2026-09 活跃）：浏览器端 SVG 简谱渲染，**有 onNoteClick 回调 + 播放高亮 + 滚动跟随 + SVG 导出**，输入是 MIDI 音高 + 四分音符时间轴的 JSON（与转录输出天然对接），支持移调首调（movable-do）、中途变调/变拍、歌词、**延音线（长音跨拍/跨小节自动切分生成）**。缺：**和弦视觉叠置**（模型层有和弦语义，但渲染时各音同位重叠——源码证实，见 §2.1）、圆滑线、独立多声部、还原号、小调调式；**无 MusicXML 导入**（仓库描述夸大，源码只有 JSON 输入 + SVG 输出）。→ **最接近产品交互需求的渲染基座候选，fork 后需补和弦叠置/圆滑线/多声部**。
2. **lodebar2026/dolce（悦谱）**（MIT，TS，2026-11 活跃，96 star）：完整的简谱+五线谱编辑器（可视化改音高/时值/删音、多声部、OMR、试听、导出 MIDI/MusicXML/PDF），自研 **123 格式 = 简谱的 ABC 方言**（有 56KB 完整规范文档）。→ **编辑器交互与数据模型的直接参考/可借代码（MIT）**，甚至可作为竞品对标。
3. **ssb22/jianpu-ly**（Apache-2.0，2026-11 活跃）：记法覆盖最全（和弦/多声部/连音符/反复/跳房子/力度/装饰音/吉他 chord 名/指法），但渲染依赖 LilyPond（桌面二进制），输出 PDF/SVG 为静态图形，**无按音符交互**。→ 适合做「出版级导出」后端管线或规则对照基准，不适合做交互谱面。
4. **felixhao28/react-jianpu**：**无许可证文件（默认版权保留，不可直接商用）**，2017 年停更，React.createClass 老 API，固定 C 大调编号（调号仅显示不参与移调）、无和弦/多声部/还原号、无点击事件（仅 highlight prop）。→ 玩具级，仅可参考 SVG 画法，不可复用代码。
5. **规则权威来源找到了：GB/T 46845—2025《音乐曲谱出版 简谱 通用规范》**（2025-12-02 发布、2026-04-01 实施，79/80 页，现行，定价 119 元；姊妹标准 GB/T 46846—2025 五线谱；人民音乐出版社等起草，参考李重光《简谱乐理知识》等）。yetist/jianpu-spec 仓库有逐项对照文档（条款号级）。简谱记法有国标可依，不必只靠教学资料。**国标全文付费墙未读到，条款内容靠目录+第三方解读+对照文档【转】，6.2.7「各调中音1记谱音位」表是最大未解点（见 §7）。**
6. **新发现两个重要轮子**：①**madderscientist/jpFun**（Apache-2.0，TS，36 star，**push 2026-11-18 调研当天**）：Typst 风格函数式 DSL 排版引擎，**和弦自下而上叠置 + 临时多声部 + @jpfun/convert（MIDI JSON/MusicXML→源码）+ editor-tools 谱面导航**，记法覆盖强（反复/跳房子/八度号/力度/震音/倚音/琶音/歌词槽位对齐）；②**Yptrsd/linglun**（**Rust**，Unlicense）：文本→PDF 简谱排版，Pest 解析 + SMuFL 字体 + pdf-writer，带 --daemon 实时预览协议——**找到了 Rust 简谱实现**，适合导出管线借鉴。另有 lteian/jianpu-md（TS 零依赖，打印级 SVG + **拖拽改音高/时值/八度的编辑交互** + 二胡指法弓法记号）直接对标产品编辑器需求。

**仍需自写/补齐的块**：Rust 侧内部模型 → 简谱语义映射（可参考 MIT 的 musicxml_to_jianpu + Apache 的 JianpuRender 模型层规则）；渲染基座的**和弦视觉叠置**（JianpuRender 缺陷）、圆滑线、独立多声部（钢琴双手/吉他复调）、还原号、小调（6=X）；**每音指法层（吉他指板/钢琴键位联动）所有现成项目都没有，全自写**（jianpu-md 二胡指法记号 + GB/T 7.11 可参考规则）。

## 1. 四个已知项目深挖

### 1.1 felixhao28/react-jianpu —— 玩具级，无许可证，不可商用
- 元信息【读】：84 star，JavaScript/CoffeeScript，master，创建 2015-05-22，最后 push **2017-02-22**（停更约 9 年），未归档。https://github.com/felixhao28/react-jianpu
- **许可证【读】：仓库完整文件树中无 LICENSE 文件，package.json 无 license 字段 → 默认版权保留（All Rights Reserved），不可直接商用/修改分发**。只能看画法思路。
- 输入格式【读 README+源码】：`<Jianpu song={song} sectionsPerLine={4} alignSections highlight={note}/>`；`song = {melody:[note], time:{upper,lower}, key:{left,right}}`；note = `{pitch:{base:MIDI号(60=C4), accidental:-2..2}, duration:整数(8=四分，即32分音符为单位), options:{slur:"start"|"end"}, lyrics:{exists,content,hyphen}}`；休止 = pitch.base=-1。
- 记法覆盖【读 react-jianpu.coffee 全文 443 行】：
  - 八度：**上下加点**（SVG circle），以 C4 为无点基准，每八度一个点 ✔
  - 增时线（右侧横线，每条+1拍）✔、减时线（下方横线，8分1条/16分2条/32分3条）✔、附点（右侧圆点，支持双附点）✔
  - 升降号：♯/♭/♯♯/♭♭ 文本画在数字**左侧**（x=-5 vs 数字 x=10）✔；**无还原号 ♮**（accidental=0 不画）✘
  - 圆滑线：options.slur start/end → 三次贝塞尔弧线，**仅小节内配对，跨小节丢失**；无延音线语义 ✘
  - 小节线 ✔、终止双线 ✔；**无反复记号** ✘
  - 歌词（音符下方，连字符）✔；拍号/调号以文本 `1=C 4/4` 显示 ✔
  - **无和弦、无多声部**（melody 是单音平铺数组）✘；无连音符/倚音/力度 ✘
- **关键缺陷【读源码】：编号固定 C 大调**——`analyser.pitch` 用 `diff = pitch.base - c4` 查表，调号 key 只用于显示文本和 demo 播放移调，**渲染数字不随调号变（非首调）**。1=G 时 G4 会显示成 5 而不是 1。产品要用必须重写映射。
- 音符定位/高亮/点击【读】：有 `highlight` prop（**对象引用相等**比较）画高亮矩形，demo 用于播放同步；**组件无 onClick/事件回调**，但输出是每音一个 `<g transform>` 的 SVG，fork 后加事件容易。
- 完成度【读】：demo 含文本 markup 解析器（M/T/C/L 四行格式：主旋律/时值线/控制线/歌词线，`<`>` 八度切换、`-` 增时、`.` 附点、`#`/`b` 前置变音），audiosynth 播放。源码有 bug（如 `nDots 2` 缺冒号、e2/f2 常量错值）。依赖 React.createClass（React ≤15，16 已移除）、CoffeeScript、jQuery（demo）。dist 预编译 UMD 18KB。
- 维护信号【读 issues】：4 个 issue，最新 2025-10 是用户推荐别的项目（gitee jianpudaniu/jianpu_demo）；issue#2 提到 github.com/jianpu/musje-123-notation 记法提案。作者无回应。
- 结论：**不可站在它上面**。价值 = SVG 元素画法参考 + 确认「按音符高亮」可行。

### 1.2 lzh9102/musicxml_to_jianpu —— MIT 规则映射可移植，但输出是文本不是图
- 元信息【读】：55 star，MIT（LICENSE 原文已读，Copyright 2018 Che-Huai Lin），Python，master，最后 push 2022-11-23，有 CI。https://github.com/lzh9102/musicxml_to_jianpu
- 功能【读 README+reader.py 386行+writer.py 443行】：MusicXML（.musicxml/.mxl 压缩均支持）→ **两种文本格式**：①番茄简谱脚本（jianpu99 grammar，.jps）②jianpu-ly 文本（.jly）。**不直接出图片/SVG**——需下游渲染器（番茄编辑器或 LilyPond）。
- 转换覆盖【读】：音符/休止/升降（含调号内变音与还原号逻辑）/延音线/多 part（每 part 单声部）/弱起/速度/标题作者/反复小节线/Segno/Coda/D.S./颤音/滑音/三连音（读取 time-modification）。
- **和弦处理【读】：默认把和弦塌缩成单音**——`chooseChordTonic` 取「弦号最小」的音（面向吉他 TAB）；`keep_chords` 选项有拼写 bug（`keep_cords`）实际不生效；README 明说 all parts must be monophonic。→ **复调产品不能直接用，需自己处理 chord**。
- 限制【读 README】：不支持曲中变调号/变拍号。
- **规则映射（可移植到 Rust，MIT）【读 writer.py】**：
  - 首调实现 = **先把全曲移调到 C 大调再编号**（getTransposeOffsetToC：调主音 degree≤6 则 -degree，否则 12-degree），C→1 D→2 …；调号头仍写原调（1=G）。
  - 八度标记：移调后 octave≥4 → `'`×(octave-4)，否则 `,`×(4-octave)。**无点基准 = 移调后的第4八度（C4-B4）**。
  - 时值递归：<四分 → 时值×2 递归 + 减时线（99 用后缀 `/`，ly 用前缀 q/s/d/h）；=四分 → 裸数字；=1.5四分 → 附点 `.`；>1.5四分 → 减一拍递归 + 增时线 ` -`。**二分=「1 -」、附点二分=「1 - -」（两条增时线，不是线+点）、全=「1 - - -」**。
  - 延音线 → 两种格式都写成 `( )`（与圆滑线同形，**语义丢失**：jianpu-ly 里 () 是圆滑线、~ 才是延音线）。
  - 三连音：99 写 `(y …)`；ly 写 `3[ … ]`（**硬编码三连音**，其他比例会错）。
  - 排版：每行 2-4 小节自适应（按音符密度），多 part 按 Q1:/Q2: 分行对齐。
- 结论：**规则映射值得抄（MIT、简单、有测试）**，但代码本身（Python+lxml）不进产品；和弦/延音线/变拍缺陷需自补。

### 1.3 ssb22/jianpu-ly —— 记法最全，Apache-2.0，但绑定 LilyPond
- 元信息【读】：132 star，Apache-2.0（LICENSE 11357B 全文在库），Python 单文件 151KB，master，最后 push **2026-11-17（活跃）**，pip install jianpu-ly。https://github.com/ssb22/jianpu-ly
- 用法【读 README】：`jianpu-ly < input.txt > out.ly`，再 `lilypond out.ly` 出 PDF（LilyPond 可出 SVG/PNG）。兼容 LilyPond 2.20/2.22/2.24。实验性 MusicXML 导入（`jianpu-ly piece.xml`，含 MuseScore octave-shift  written/sounding 音高歧义处理选项）。
- 输入文本格式【读 README 全文】：`1 2 3 4 5 6 7 1'`；变音 `#1 b2`（前后皆可）；八度 `1,, 1, 1 1' 1''`（'高,低），`8 9` = 1' 2' 快捷；`< >` 移动基准八度；时值 `s1 q1 1 d1 h1`（16/8/4/32/64分）或 `1\ 1\\`；附点 `.`；二分 `1 -`、附点二分 `1 - -`、全 `1 - - -`；拍号 `4/4`（弱起 `4/4,8`）；调号 `1=Bb`（大调）/`6=F#`（小调）；速度 `4=85`；歌词 `L:`/中文 `H:`（自动一字一音、多段词）；**吉他和弦名 `chords=c2. g:7 c` + 指板图 `frets=guitar` + 罗马数字 `ChordsRoman`**；多声部 `NextPart`、多乐章 `NextScore`、**五线谱对照 `WithStaff`**；连音符 `3[ q1 q1 q1 ]`；倚音 `g[#45] 1`；**和弦 `,135'`（逗号前缀=叠置和弦）、琶音 `arpUp 135`**；D.C./D.S./Segno/Coda/Fine；反复 `R{ } A{ 2 | 3 }`（跳房子）、小节反复 `R4{ }`；延音线 `~`、圆滑线 `( )`；二胡指法 `Fr=0`、滑音/泛音/震音/力度/延长号/排练号/多小节休止 `R*8`/文字标注；印尼 not angka 风格 `angka`；`--unicode-approx` 出 Unicode 近似文本。
- 渲染质量【转+推】：走 LilyPond 专业排版引擎（README 称 lyric spacing/slurs/beams 等能力直接适用）；官网有示例（待看）。**Web 可用性：只能服务端渲染**（Rust 后端调 lilypond 二进制，~百 MB 依赖、GPL、每次数百 ms-秒级），输出 SVG 是纯图形路径，**无按音符语义 ID/点击**（LilyPond point-and-click 仅 PDF）。→ 不适合交互谱面，适合导出/打印管线。
- 结论：**记法规则的活字典 + 出版级导出备选**。其输入语法可作为内部文本交换格式参考；和弦/多声部/吉他 chord 支持证明这些记法在简谱中真实存在。

### 1.4 journey-ad/jianpu —— 已归档的「数字简谱」播放器，非标准简谱
- 元信息【读】：53 star，MIT（LICENSE 在库），HTML/JS，默认分支 gh-pages，**archived=true**，最后 push 2018-09-11。https://github.com/journey-ad/jianpu
- 本质【读 README+jianpu.js 待读】：Web Audio API 把「数字简谱」文本弹成钢琴曲（piano.wav 采样）。**不渲染谱面**。
- 输入格式【读 README】：自创简化格式——1-7；**固定 C 大调**；半音 `#` 前置（无降号）；高八度 `[1]`、再高 `[[1]]`；低八度 `(1)`、再低 `((1))`；空格/换行/`-` = 休止一个单位时值。**无节奏记法**（每音等长，靠休止凑节奏）、无小节/调号/连线。README 自述「仅保留音调，不记录旋律（节奏）信息」。
- 可复用性：解析器 ~4KB 极简，但格式**非标准简谱**（括号代点、无时值），对产品价值低；仅可作「用户快速哼唱输入」的备选 DSL 参考。
- 结论：不是渲染轮子，解析器不值得复用（格式太弱）。

### 1.5 对照表

| 项目 | 许可证 | 语言/形态 | 活跃度 | 输入 | 输出 | 首调移调 | 和弦/多声部 | 连线 | 点击/高亮 | 产品可用性 |
|---|---|---|---|---|---|---|---|---|---|---|
| react-jianpu | **无许可证** | CoffeeScript/React≤15 | 2017 停更 | JSON(MIDI+32分单位) | SVG | ✘(固定C) | ✘ | 圆滑线(小节内) | 高亮✔/点击✘ | 仅参考画法 |
| musicxml_to_jianpu | MIT | Python CLI | 2022 | MusicXML | .jps/.jly 文本 | ✔(移调到C) | ✘(塌缩单音) | 延音→()语义丢 | — | 规则映射可移植 |
| jianpu-ly | Apache-2.0 | Python→LilyPond | **2026-11 活跃** | 自研文本/MusicXML(实验) | .ly→PDF/SVG | ✔ | ✔(和弦,135/NextPart) | ✔(~与()) | ✘(静态) | 导出管线/规则字典 |
| journey-ad/jianpu | MIT | JS/WebAudio | 2018 归档 | 自创数字文本 | 音频 | ✘(固定C) | ✘ | ✘ | — | 价值低 |
| **JianpuRender**(新发现) | **Apache-2.0** | **TS/npm** | **2026-09 活跃** | **JSON(MIDI+四分时间轴)/MusicXML** | **SVG(+导出)** | **✔** | **和弦✔/独立多声部✘** | **✘** | **✔✔(onNoteClick+高亮+滚动)** | **渲染基座候选** |
| **dolce**(新发现) | **MIT** | **TS/Web+Tauri** | **2026-11 活跃** | 123/ABC/MusicXML/MIDI/图片OMR | 谱面/PDF/PNG/MIDI/MusicXML | ✔ | ✔(和音[13]/&声部/V:多声部/钢琴双谱表) | ✔ | ✔(点选双向定位) | **编辑器参考/借代码** |

## 2. 其他项目搜索结果（待填）
- 关键词：简谱 / numbered notation / numbered musical notation / jianpu render；Rust 实现？更完整 JS/TS？

## 3. MuseScore 简谱支持 / 插件（待填）
- 商业软件（简谱大师、Everyone Piano、作曲大师）：不开源，仅可参考呈现规则。

## 4. MusicXML / MEI / ABC 对简谱的表达能力（待填）

## 5. 简谱记法规则完整清单（待填，逐条带依据）
- 5.1 音级与休止符
- 5.2 八度：上下加点 vs 减八线/增八线（重点查证）
- 5.3 时值：增时线/减时线/附点
- 5.4 升降号位置（前/后）、还原号、中西惯例差异
- 5.5 拍号与调号
- 5.6 连音线/延音线/圆滑线
- 5.7 小节线/终止线/反复记号
- 5.8 多声部/和弦
- 5.9 吉他简谱八度惯例
- 5.10 排版：小节数/间距/歌词对齐

## 6. 自写部分工作量与难点（待填）

## 7. 矛盾与未解问题（待填）

## 8. 推测清单（待填）