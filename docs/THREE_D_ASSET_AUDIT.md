# Three.js / 3D 资产审查

- 日期：2026-11-26
- 范围：四乐器 GLB、Blender 源、R3F 交互、模型节点契约、采样映射、Phase A/B 验收门。
- 约束：只使用自建或明确商业许可资产；不把模型校验称为真人外观/交互验收。

## 1. 资产来源与许可

### 已实现

- 吉他、钢琴、贝斯、架子鼓 GLB 均由项目内 Blender Python 脚本程序化生成。
- 真实录音采样来自 Meta-open-sound、Growlybass、Big Rusty Drums；`web/public/samples/LICENSE.txt` 记录 CC0-1.0 与来源。
- 构建脚本固定 archive SHA-256、记录 source/version/license、输出 provenance 与逐文件 checksums，见 `scripts/build-sample-assets.py:28`、`:239`、`:323`。

### 已自动验证

- 1297 个 FLAC 全量通过 SHA-256、PCM、sample rate、channels 校验。
- provenance 的总字节数与实际文件汇总一致：955,749,092 bytes。
- 本轮 GLB 摘要见 `F:/tmp/chuangyue-3.0-current-asset-summary.json`。

### 待真人验收

- 用户批准四模型外观、材质、比例、灯光与舞台呈现。
- 用户批准贝斯 pad mapping 与 3D 点击手感。

### 尚未实现

- 原创动漫角色/乐队成员模型与动作资产。
- 完整 SFZ 处理等价、外部商业模型采购或部署。

### 存在风险

- “程序化自建”不等于视觉质量已获用户批准。
- 采样许可不自动覆盖未来新增角色、贴图、音乐或模型；每个新增资产必须单独登记。

## 2. 模型与节点契约

| 乐器 | 当前模型 | 已验证契约 | 交互范围 |
|---|---|---|---|
| 吉他 | `guitar.glb`，739,860 bytes | 六弦、22 品、音孔/琴桥/琴颈/琴头/弦钮；有限 bounds | 指板点击、弦动画、指号/高亮 |
| 钢琴 | `piano.glb`，137,360 bytes | 88 keys，MIDI 21–108，节点 `key_<midi>` | 键盘点击、按键动画、指号 |
| 贝斯 | `bass.glb`，648,568 bytes | 74 objects / 74 meshes；4 弦、24 品、必需节点/材质 | 3D 可演奏 MIDI 28–67；采样只 33–67 |
| 架子鼓 | `drum_kit.glb`，2,532,116 bytes | 124 objects / 124 meshes；9 physical nodes、鼓皮/镲片方向 | 9 节点映射 11 articulations |

### 已自动验证

- Blender validator 对 bass/drums 检查必需节点、材质、有限 bounds、正向 extents、贝斯弦/品位置、鼓皮/镲片方向；本轮 errors 为空。
- 日志：`F:/tmp/chuangyue-3.0-current-model-validation.log`。
- 贝斯纯契约见 `web/src/lib/bass.ts:1`；鼓契约见 `web/src/lib/drumKit.ts:1`。

### 待真人验收

- 在真实屏幕尺寸与触控下确认点击区域、旋转/缩放冲突、遮挡与命中反馈。

### 尚未实现

- 一个共享 `EnsembleStage`、共享相机/灯光、四模型同场。
- WebGL 不可用时的完整交互 fallback；WebGPU 仅可作为后续可选优化。

### 存在风险

- 当前 `InstrumentStage` 四分支各自 `<Canvas>`，见 `web/src/components/InstrumentStage.tsx:88`、`:101`、`:116`、`:140`。
- 多 Canvas 不能称为完整乐队舞台，也增加上下文与渲染管理复杂度。

## 3. 贝斯交互边界

### 已实现

- 4 弦空弦 MIDI `[28,33,38,43]`，24 品，scale 16，string spacing 0.6，fretboard width 2.2，见 `web/src/lib/bass.ts:1`。
- 3D 可演奏范围 MIDI 28–67；真实采样范围 33–79，见 `web/src/lib/bass.ts:40`、`:55`。
- 3D UI  audition strip 覆盖 16 个代表音，见 `web/src/components/InstrumentStage.tsx:53`、`:129`。
- MIDI 28–32 拒绝创建 Player，并返回精确提示，见 `web/src/lib/bass.ts:59`。

### 已自动验证

- 弦/品坐标、string 选择、可演奏范围、禁用提示与贝斯采样选择测试通过。
- 当前整体前端 170 tests 通过。

### 待真人验收

1. 真人在同一页面会话点击有效贝斯品。
2. 试听 33–67。
3. 点击 28–32 时确认不出声且消息准确。
4. 确认快速重复触发不异常中断。
5. Stop 后无残留 voice。

### 尚未实现

- 贝斯 TAB、完整转录、教学联动、跟弹评分。

### 存在风险

- 指板存在不等于采样存在；必须保持 28–32 的显式拒绝，不能用合成 fallback 冒充贝斯采样。
- 3D 28–67 与 bank 33–79 的范围不同，后续统一事件模型必须保留校验。

## 4. 架子鼓交互边界

### 已实现

- 9 physical nodes：底鼓、军鼓、四个 tom、hi-hat、ride、crash，见 `web/src/lib/drumKit.ts:36`。
- 11 articulations：hi-hat 的 closed/loose-closed/open 共享同一 physical node，见 `web/src/lib/drumKit.ts:22`。
- 每次鼓击有独立 id/timestamp，重叠 retrigger 可叠加动画，见 `web/src/lib/drumKit.ts:64`。
- 真实采样通过 piece/technique 查找，未知组合明确报错，见 `web/src/lib/drumKit.ts:48`。

### 已自动验证

- 节点映射、未知奏法、cone fallback、hit amplitude 与前端测试通过。
- 346 个鼓采样全量校验通过。
- 历史 NaN cone 缺陷已修为 `[radius * 0.2, 0.11, 64, 1]`，见 `web/src/lib/drumKit.ts:60`。

### 待真人验收

1. 真人点击全部 9 个 physical nodes。
2. 试听全部 11 种 articulations。
3. 明确区分 closed/loose-closed/open hi-hat。
4. 快速 retrigger 不打断前一个 voice。
5. Stop 清除 voices 与 room tails。
6. 批准 pad 布局与模型外观。

### 尚未实现

- 鼓谱、鼓事件播放、多轨同步、教学联动。

### 存在风险

- UI 暴露 11 articulations 不等于 11 个物理节点；测试与文案必须区分。
- 动画由真实 hit 驱动，不得改成与音频无关的循环动画。

## 5. 音频与模型联动

### 已实现

- 每件乐器有独立 route：guitar、piano、bass、kick、snare、tom、hi-hat、ride、crash。
- Player → route input → raw / processed dry / room send → 共享安全 master。
- 默认 `natural`，支持 `raw`、`room`；切换不重载采样、不重置 round-robin、不停止 Transport。
- Stop 停止/释放 voices、取消 Transport、重置 room，避免旧尾音重现。

### 已自动验证

- 音色图、preset 参数、输出上限 `0.8912509381337456`、stop 顺序与 stale-load cleanup 测试通过。
- 采样 SHA/PCM 全量通过。

### 待真人验收

- Phase A 真人听感门仍未通过，尤其是“自然”默认预设。
- 必须由真人在同一浏览器会话确认真实设备上的听感。

### 尚未实现

- SFZ 麦克风混合、EQ、limiter、mute groups、keyswitches、velocity curves 完整复现。

### 存在风险

- 不得声称完整 SFZ 等价或“绝对相同”的声音；目前只能声称原始录音 PCM 保真转换与播放链路可自动验证。

## 6. 舞台整合审查

### 已实现

- 单乐器切换、模型加载、active notes/fingering 驱动、点击发声。
- 浅色专业工作台；移动端单列。

### 已自动验证

- 初始页面 1 Canvas；390px 配置下文档宽度 392px，无横向溢出。
- 桌面与移动截图见 `F:/tmp/chuangyue-3.0-browser-evidence.json`。

### 待真人验收

- 四模型同场的比例、相机取景、灯光、点击优先级与性能。
- WebGL 失败时的降级体验。

### 尚未实现

- `EnsembleStage`、`EnsembleTransport`、共享事件总线、轨道静音/独奏、乐队成员动画。

### 存在风险

- 视觉升级不能遮挡乐谱、不能降低可读性，也不能用四个独立 Canvas 拼成“完整舞台”作为完成证明。

## 7. 资产门结论

- **自动门通过**：当前四 GLB 结构/契约与 1297 FLAC 完整性通过。
- **真人门未通过**：Phase A 听感与 Phase B 外观/交互仍保持开放。
- **3.0 舞台门未开始**：统一虚拟乐队架构与实现尚未存在。
