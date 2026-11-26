# Phase B：贝斯与架子鼓可演奏 3D 设计规格

- 日期：2026-11-25
- 状态：路线已批准，用户已授权进入实现
- 适用范围：前端 3D 资产、交互、采样触发与验收
- 不适用范围：Rust 后端、转谱 API、采样文件内容、TAB、鼓事件模型与跟弹评分

## 1. 背景与阶段边界

创乐工坊已有吉他与钢琴的 Three.js / React Three Fiber 可演奏模型，以及四乐器共用的真实采样播放链路。贝斯和架子鼓目前只有 HTML 试听按钮，没有 3D 场景。

用户已明确选择：

1. 贝斯和架子鼓直接做成可演奏 3D，而不是静态展示。
2. 使用自建 Blender GLB 资产与 R3F 命名节点拾取的路线 1。

本次用户授权提前开始 Phase B；这不改变 Phase A 的状态。Phase A 仍为“待听感确认 / 需修订”，真人听感门仍未通过。Phase B 的自动化结果不得被解释为 Phase A 音色已验收。

## 2. 目标

Phase B 必须交付：

- 自建、可编辑、可重复生成的四弦 24 品贝斯 GLB。
- 自建、可编辑、可重复生成的完整架子鼓 GLB。
- 两种乐器在现有 3D 舞台中可旋转观察、可点击发声。
- 贝斯指板按真实品丝位置映射 MIDI 与弦号。
- 架子鼓 9 个物理部件覆盖现有 11 个采样演奏法。
- 踩镲在模型旁提供“闭 / 松闭 / 开”三个明确演奏法按钮。
- GLB 加载失败时，程序化模型仍保持可演奏。
- 采样加载或播放失败时显示错误，绝不回退到合成音源。
- 自动化测试、模型契约检查、浏览器布局检查和真人交互验收。

## 3. 非目标

Phase B 明确不做：

- 贝斯 TAB。
- 贝斯指法算法或指法面板。
- 架子鼓事件模型、鼓谱、MIDI 鼓轨编辑器。
- 架子鼓跟弹判定或评分。
- Rust、HTTP、转谱、导出或现有吉他/钢琴 API 改动。
- 新增、替换、重采样或修改 FLAC 采样。
- 用转调、拉伸采样或合成器填补不存在的音域。
- Git 提交、推送、重置、清理、储藏或分支删除。
- 无关脏文件、未跟踪文件或 Phase A 未完成工作的覆盖。

## 4. 总体架构

```text
InstrumentStage
  ├─ Bass 分支
  │   ├─ StudioEnv + Canvas + OrbitControls
  │   ├─ BassModel
  │   │   ├─ useGLTF("/models/bass.glb")
  │   │   ├─ 命名节点拾取：string_0..3
  │   │   ├─ 透明指板代理面：按 x/z 映射弦与品
  │   │   ├─ 程序化贝斯降级模型
  │   │   └─ 成功发声后的弦振动反馈
  │   └─ 现有 MIDI 试听按钮：保留到采样高音区的辅助入口
  │
  └─ Drums 分支
      ├─ StudioEnv + Canvas + OrbitControls
      ├─ 踩镲演奏法按钮：闭 / 松闭 / 开
      ├─ DrumKitModel
      │   ├─ useGLTF("/models/drum_kit.glb")
      │   ├─ 9 个物理部件命名节点拾取
      │   ├─ 程序化架子鼓降级模型
      │   └─ 成功发声后的逐次击打动画
      └─ 现有 11 个 HTML 鼓件试听按钮：保留键盘与无障碍入口
```

音频链路保持不变：

- 贝斯音符继续走 `player.playNote` → `sampleBank.playSample`。
- 架子鼓继续走 `sampleBank.playDrumSample`。
- 两者继续使用 Phase A 的九路由 EQ、压缩、混响和 -1 dB 安全母带链。
- 模型只负责拾取、映射和视觉反馈，不创建 Tone.js 音源。

## 5. 贝斯模型与音域契约

### 5.1 物理模型

- 类型：四弦 Jazz Bass 风格。
- 弦数：4。
- 品数：24。
- 标准调弦，内部索引 0 为最粗最低音弦：

```ts
const BASS_STRING_MIDI = [28, 33, 38, 43] as const;
```

- 显示弦号：`string: 1..4`，1 为最细最高音 G 弦，4 为最粗最低音 E 弦。
- 内部字符串节点：`string_0..3`，0 为最低音 E 弦。
- 品位节点：`fret_1..24`。
- 品位标记节点：`marker_3`、`marker_5`、`marker_7`、`marker_9`、`marker_12a`、`marker_12b`、`marker_15`、`marker_17`、`marker_19`、`marker_21`、`marker_24a`、`marker_24b`。
- 模型包含琴体、琴颈、指板、24 根品丝、琴枕、琴桥、下弦枕、拾音器、旋钮、琴头与 2+2 弦钮。
- 使用 Principled BSDF 材质与倒角几何；不使用外部贴图或第三方模型。

### 5.2 坐标与拾取

- 沿用现有吉他模型的方向：琴枕位于 `x = 0`，琴颈沿正 X 延伸，琴体位于正 X 端。
- Blender 保持 Z-up，导出使用 `export_yup=True`。
- Three.js 坐标映射为 `(x, y, z) = (Blender.x, Blender.z, -Blender.y)`。
- 品位位置使用现有吉他相同的物理公式，但缩放长度由实现计划固定为贝斯弦长：

```ts
fretPosition(fret) = scale - scale / 2 ** (fret / 12)
```

- 指板代理面覆盖 `x = 0` 到第 24 品末端，并覆盖四根弦的 Z 范围。
- 拾取 Z 时选择距离最近的弦；拾取 X 时选择左闭右开的品位区间。
- `x < 0`、`x >= fretPosition(24)` 或不在弦范围内时不触发音符。
- 琴弦节点本身也可点击；代理面与琴弦节点使用同一套 `bassStringFret` 结果，避免两套映射漂移。

### 5.3 MIDI 可演奏范围

| 范围 | 3D 指板 | 采样播放 | 行为 |
| --- | --- | --- | --- |
| MIDI 28–32 | 物理上存在 | 无采样 | 禁用发声并显示明确原因；不转调、不合成 |
| MIDI 33–67 | 物理上可覆盖 | 有采样 | 点击指板或试听按钮可发声 |
| MIDI 68–79 | 24 品四弦模型不可覆盖 | 有采样 | 不扩展到 3D 指板；试听仅限现有 HTML 按钮实际列出的音高 |

实现必须提供：

```ts
bassStringFret(midi: number): { string: number; fret: number } | null
canPlayBassMidi(midi: number): boolean
bassMidiAt(stringIndex: number, fret: number): number
bassStringZ(stringIndex: number): number
```

约束：

- `bassStringFret(33..67)` 全部返回非空，并优先选择高弦上的较小品位。
- `bassStringFret(28..32)` 可以返回物理弦品，但 `canPlayBassMidi` 必须为 `false`。
- `canPlayBassMidi` 仅对整数 MIDI 33–67 返回 `true`。
- 非整数、NaN、无穷值、低于 28 或高于 79 均不触发播放。
- 现有 `BASS_NOTES` HTML 试听条原样保留，作为已列出音高的辅助入口；Phase B 不承诺连续覆盖 68–79。

### 5.4 反馈与错误

- `onPick` 改为 `Promise<boolean>`：`true` 表示采样播放已成功启动，`false` 表示未播放。
- 指板高亮可以使用当前 `activeNotes`；弦振动反馈只在 `onPick` 返回 `true` 后启动。
- 连续点击不同音符时，每次触发使用独立事件编号；后一次不得清空前一次尚未结束的视觉反馈。
- MIDI 28–32 点击时，在现有错误区显示：

> 该音在 3D 指板上存在，但贝斯采样从 MIDI 33 开始，暂不发声。

- 不创建 `Tone.Player`，不调用播放函数，也不使用合成器替代。

## 6. 架子鼓模型与演奏法契约

### 6.1 物理模型

一套完整架子鼓包含：

- 底鼓：1。
- 军鼓：1。
- 通鼓：4。
- 踩镲：1 个物理镲片组。
- 叮叮镲：1。
- 吊镲：1。
- 鼓棒、鼓凳、镲片支架、踏板与必要连接件。

鼓皮、鼓腔、压圈、耳轴、镲片、镲帽、支架使用不同 PBR 材质。鼓皮朝向观众侧，镲片保持水平。所有资产均为项目脚本自建，不引用商业采样包中的模型或贴图。

### 6.2 物理节点与采样映射

9 个可交互物理节点：

```text
pad_kick
pad_snare
pad_tom_22
pad_tom_18
pad_tom_15
pad_tom_14
cymbal_hi_hat
cymbal_ride
cymbal_crash
```

11 个采样演奏法：

| 物理节点 | piece | technique | 中文名 |
| --- | --- | --- | --- |
| `pad_kick` | `kick` | `center` | 底鼓 |
| `pad_snare` | `snare` | `center-top` | 军鼓 |
| `pad_tom_22` | `tom` | `22-center` | 高通鼓 |
| `pad_tom_18` | `tom` | `18-center` | 中通鼓 |
| `pad_tom_15` | `tom` | `15-center` | 低通鼓 |
| `pad_tom_14` | `tom` | `14-center` | 落地通鼓 |
| `cymbal_hi_hat` | `hi-hat` | `closed` | 闭镲 |
| `cymbal_hi_hat` | `hi-hat` | `loose-closed` | 松闭镲 |
| `cymbal_hi_hat` | `hi-hat` | `open` | 开镲 |
| `cymbal_ride` | `ride` | `bow` | 叮叮镲 |
| `cymbal_crash` | `crash` | `bow` | 吊镲 |

实现必须提供单一数据源：

```ts
DRUM_ARTICULATIONS
DRUM_PHYSICALS
getDrumArticulation(piece: string, technique: string)
getDrumPhysical(nodeName: string)
```

约束：

- `DRUM_ARTICULATIONS` 的长度必须为 11。
- `DRUM_PHYSICALS` 的长度必须为 9。
- 除踩镲的 3 个演奏法共享 `cymbal_hi_hat` 外，每个物理节点只对应一个演奏法。
- 节点名、采样清单键和音色路由必须使用同一份常量映射，不重复硬编码三份。
- 现有 11 个 HTML 试听按钮保留，键盘用户和无障碍用户仍可直接触发全部演奏法。

### 6.3 踩镲交互

- Canvas 旁提供三个语义按钮：`闭`、`松闭`、`开`。
- 当前选中项使用 `aria-pressed` 表达。
- 点击 3D 踩镲时，使用当前选中的 technique 调用 `onDrum("hi-hat", technique)`。
- 切换 technique 本身不发声，不加载采样，不重置其他鼓件状态。
- HTML 试听按钮直接使用各自 technique，不依赖当前踩镲选择。

### 6.4 击打动画

- `onDrum` 改为 `Promise<boolean>`；只有成功启动采样后才开始动画。
- 每个物理节点保存独立击打事件，至少包含物理节点 ID、事件序号和开始时间。
- 同一个鼓件快速连续触发时，新事件不得删除或覆盖旧事件的音频尾音。
- 动画由 R3F `useFrame` 的性能时钟驱动，不依赖单个布尔值。
- 鼓皮使用短促位移与回弹；镲片使用轻微倾斜和衰减。
- 每个击打事件独立衰减并到期清理；同一节点的新事件不得提前删除仍在衰减的旧事件，不建立 Phase D 的全局鼓事件模型。
- 音频失败时不播放击打动画，错误仍由 `App` 显示，绝不回退合成音源。

## 7. 组件与文件契约

计划新增：

```text
tools/model_common.py
tools/model_bass.py
tools/model_drum_kit.py
tools/validate_phase_b_models.py
web/public/models/bass.glb
web/public/models/drum_kit.glb
web/src/lib/bass.ts
web/src/lib/drumKit.ts
web/src/three/BassModel.tsx
web/src/three/DrumKitModel.tsx
```

计划修改：

```text
web/src/components/InstrumentStage.tsx
web/src/App.tsx
web/src/styles.css
```

测试新增：

```text
web/src/lib/bass.test.ts
web/src/lib/drumKit.test.ts
```

职责：

- `model_common.py`：共享材质、倒角、圆柱、导出和坐标辅助函数。
- `model_bass.py` / `model_drum_kit.py`：只负责各自几何、命名和导出。
- `validate_phase_b_models.py`：在 Blender 内重新导入两个 GLB，检查节点、材质、包围盒和轴朝向。
- `bass.ts` / `drumKit.ts`：纯 TypeScript 映射与常量，不依赖 Three.js、Tone.js 或 React。
- `BassModel.tsx` / `DrumKitModel.tsx`：GLB 加载、程序化降级、拾取和视觉反馈。
- `InstrumentStage.tsx`：乐器 Canvas 分支、踩镲选择器和现有试听入口。
- `App.tsx`：播放成功/失败返回值与明确错误信息。
- `styles.css`：仅新增 3D 分支和踩镲选择器所需布局规则。

## 8. 模型生成与资产约束

- 使用已验证的便携 Blender 4.2.0 无头运行，不使用 pip `bpy`。
- 输出固定为：
  - `web/public/models/bass.glb`
  - `web/public/models/drum_kit.glb`
- 输出路径由脚本相对于仓库根目录解析，不再依赖新的绝对路径常量。
- 每次导出后重新导入 GLB 验证；不得只检查“文件存在”。
- GLB 必须包含可读节点名和 Principled BSDF 材质。
- 两个模型都必须有非零、有限的包围盒，且 Three.js 中主长度轴符合第 5、6 节坐标约定。
- 资产来源为脚本自建，不附带第三方模型许可要求。
- 不修改 `web/public/samples/**`；采样清单与文件哈希在验收前后必须一致。

## 9. 降级与错误处理

### 9.1 GLB 加载失败

- `BassModel` 和 `DrumKitModel` 必须提供同坐标、同节点拾取逻辑的程序化模型。
- 程序化模型允许简化外观，但不得减少可交互弦、品、鼓件或采样演奏法。
- GLB 错误边界只切换视觉模型，不改变音频路由。
- 不删除或替换现有 HTML 试听按钮。

### 9.2 采样失败

- 清单缺失、校验失败、缓冲区缺失、非法 velocity、未知鼓件或播放失败都沿用现有 `sampleBank` 错误路径。
- 错误显示在现有 Toolbar 错误区。
- 不创建临时合成器，不静默成功，不把视觉动画当成音频成功证据。

### 9.3 运行状态

- 切换乐器继续停止当前播放并重置舞台交互状态。
- 贝斯和架子鼓不改变 `activeInstrument` 的全局职责，也不改变 Transport 编排。
- 跟弹功能仍仅适用于现有转谱乐器，Phase B 不扩展其范围。

## 10. 测试策略

### 10.1 纯逻辑测试

`bass.test.ts` 必须覆盖：

- 标准调弦四根空弦 MIDI 为 28、33、38、43。
- 品位单调递增，0 品为琴枕。
- MIDI 33–67 每个整数都能找到弦品。
- 高弦优先，较小品位优先。
- MIDI 28–32 物理可定位但禁止播放。
- 33–67 全部允许播放。
- 非整数、NaN、无穷值和越界值被拒绝。
- 品位边界使用左闭右开，模型末端之外返回空。

`drumKit.test.ts` 必须覆盖：

- 恰好 11 个演奏法。
- 恰好 9 个物理节点。
- 踩镲 3 个 technique 共用一个节点。
- 其他 8 个节点各只有一个 technique。
- 每个 articulation 都能映射到现有 `ToneRoute`。
- 未知节点、未知 piece 或未知 technique 明确失败。

### 10.2 模型契约测试

使用 Blender 无头脚本重新导入两个 GLB，并验证：

- 必需节点全部存在。
- `string_0..3` 与 `fret_1..24` 数量正确。
- 9 个鼓件节点全部存在。
- 材质均为 Principled BSDF。
- 包围盒有限且非零。
- 贝斯主长度沿 Three.js X 轴。
- 架子鼓鼓皮正面朝向 Three.js +Z，镲片平面平行于 Three.js XZ 平面。

### 10.3 回归测试

- 运行完整 Vitest。
- 运行完整前端 TypeScript / Vite build。
- 运行 `git diff --check`，只接受既有换行警告，不接受新增空白错误。
- 不运行或修改 Rust 测试作为 Phase B 的必要条件，因为本次没有 Rust 改动。

## 11. 浏览器与真人验收

### 11.1 自动浏览器检查

在真实页面中检查：

- 切换到贝斯与架子鼓时 Canvas 出现，旧 HTML 分支被替换。
- `bass.glb` 与 `drum_kit.glb` 网络请求成功，且没有模型加载错误。
- 分别阻断两个 GLB 请求时，程序化贝斯和架子鼓仍渲染出相同可交互节点，并保持音频入口可用。
- 两个模型在默认相机中完整入镜，不被舞台边缘裁切。
- 贝斯选择 33–67 内音符时显示正确弦品；28–32 显示禁用错误。
- 架子鼓 9 个物理部件均可命中；踩镲三种 technique 使用各自采样键。
- 快速重复点击同一鼓件不会停止前一个音频声音。
- 390 px 宽度下无横向溢出，Canvas、选择器和试听按钮不互相遮挡。
- 停止播放后没有旧音频尾音重新出现。

自动浏览器点击只能验证 UI 行为，不得替代真实用户激活音频的硬门。

### 11.2 真人交互检查

取得同页面会话中的一次真实用户点击后，使用探针验证：

- 贝斯至少触发 4 根弦的有效音符，MIDI 28–32 不创建 Player。
- 11 个鼓件演奏法都创建了对应采样 Player，而不是合成节点。
- 每种踩镲 technique 命中正确 articulation。
- 音色预设切换不重新加载采样、不重置轮转游标、不停止 Transport。

真人听感仍按 Phase A 的默认“自然”预设验收。Phase B 通过交互检查不等于“真实音色”已获用户确认。

### 11.3 截图与证据

至少保存：

- 贝斯 3D 默认视图。
- 贝斯有效音符高亮。
- 架子鼓 3D 默认视图。
- 踩镲 technique 选择状态。
- 390 px 贝斯布局。
- 390 px 架子鼓布局。

完整命令输出、网络证据、模型契约报告和截图证据保存在 `F:/tmp/` 或项目截图目录；不得截断诊断输出。

## 12. 验收标准

Phase B 只有在以下条件全部满足时才能标记完成：

1. 两个 GLB 由自建脚本生成，并通过 Blender 重新导入契约检查。
2. 贝斯 24 品四弦模型、4 根弦节点和 24 个品位节点齐全。
3. 贝斯 MIDI 33–67 可演奏；28–32 明确禁用；68–79 不扩展到 3D 指板，只保留现有 HTML 按钮实际列出的高音试听入口。
4. 架子鼓 9 个物理部件覆盖 11 个采样演奏法。
5. 踩镲“闭 / 松闭 / 开”按钮和 3D 镲片点击行为一致。
6. GLB 失败时程序化模型仍可演奏；采样失败时不合成、不静默。
7. 快速重复鼓件触发不互相覆盖。
8. 纯逻辑测试、模型契约测试、完整 Vitest、Vite build 和差异检查全部通过。
9. 桌面与 390 px 浏览器布局通过，模型完整入镜且控件不重叠。
10. 真实用户完成音频激活与交互确认。
11. 采样文件与清单哈希未变化，Rust 与转谱 API 未变化。
12. 未创建 Git 提交，未覆盖无关脏文件或未跟踪文件。

## 13. Phase A 未完成事项

以下事项保持原状态，Phase B 不得将其标为完成：

- Phase A Task 6 真实用户点击门尚未完成。
- 四乐器与 11 鼓件采样音频探针尚未执行。
- 默认“自然”预设的真人听感尚未确认。
- Phase A 状态保持“待听感确认 / 需修订”。

若 Phase B 的实施或验收发现 Phase A 的具体缺陷，按“任务途中发现的缺陷当批修掉”处理，但不得把未测量的听感或性能结果补写成通过。
