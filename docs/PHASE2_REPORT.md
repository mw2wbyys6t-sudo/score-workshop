# Phase 2 实施报告（吉他高模 PBR 重制）

- 日期：2026-11-23 · 分支 m0-baseline · 来源：**Blender 4.2 无头自建**（许可自有，无外部无授权资产）。
- 资产：`web/public/models/guitar.glb`（739,860 B，含嵌入木纹贴图）。脚本 `tools/model_guitar.py` 可复现。

## 已完成
1. 琴体：bezier 真实原声轮廓（上下 bout+腰）+ solidify 厚度 + bevel 圆边；云杉面板**程序化木纹贴图**+清漆 coat；音孔+罗圈+琴桥+下弦枕。
2. 琴颈：锥形玫瑰木颈+ebony 指板+22 金属品丝+骨琴枕+品位点（12 品双点）。
3. 琴头：独立 angled 琴头+3+3 金属弦钮+钮帽。
4. 六根独立命名弦 `string_0..5`（金属 PBR，半径递减），品丝 `fret_1..22`。
5. 材质：PBR（spruce/rosewood/ebony/metal/string/bone/rosette），金属度/粗糙度/清漆分层。
6. Three.js：GuitarModel 改用 glb PBR 材质（弃 toon），每弦 clone 独立高亮（emissive）+拨弦微振；InstrumentStage 加 **RoomEnvironment PMREM 环境反射**（无外部 HDR 下载）+主光。
7. 坐标映射不变：x=品轴、z=弦距，拾取代理面+弦点击→(弦,品)→MIDI，指号标记保留。

## 验证
- `tsc` 0 错、34 前端测试过；浏览器截图确认高模渲染（琴体/木纹/音孔/品丝/弦钮/6 弦）。
- glb 含嵌入贴图，Node 无浏览器图像 API 解析受限（预期），以浏览器渲染为准。

## 未完成 / 遗留
- Phase 3：钢琴 88 键独立 GLB（现仍程序化 Keyboard）。
- 性能：品丝/弦可进一步 InstancedMesh；当前面数适中、单纹理 256²，draw call 可控。
- 木纹为程序化生成贴图，非扫描真实木材；如需更高真实感可换授权扫描纹理。

## 风险
- 模型许可：自建，安全。环境反射用 RoomEnvironment（three 自带，MIT），无网络资产。