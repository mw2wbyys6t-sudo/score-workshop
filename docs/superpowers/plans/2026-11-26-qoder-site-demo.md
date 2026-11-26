# Qoder Site 可玩演示版实施计划

规格：`docs/superpowers/specs/2026-11-26-qoder-site-demo-design.md`

## Global Constraints

- 不提交 Git。
- 本地完整版既有功能与 Rust API 保持可用。
- Site 模式不伪造上传识别、服务端指法或 MusicXML。
- 只声明当场测量结果；发布产物最终必须 `published: true`。
- 一个实现代理顺序执行，不并行改同一工作区。

## Task 1：站点能力与入口纯逻辑（TDD）

Files:
- Create `web/src/lib/siteMode.ts`
- Create `web/src/lib/siteMode.test.ts`
- Create `web/src/components/SiteLanding.tsx`
- Create `web/src/components/SiteLanding.test.tsx`
- Create `web/src/Workbench.tsx`（原 App 工作台逻辑）
- Rewrite `web/src/App.tsx`（入口、hash、懒加载）

步骤：
1. 为 `siteCapabilities(isDemo)`、`resolveSiteEntry(hash, isDemo)` 写 RED。
2. 实现纯函数至 GREEN。
3. SiteLanding RED：标题、CTA、线上限制说明、语义 landmark。
4. 实现基础 SiteLanding 至 GREEN。
5. 迁移原工作台到 Workbench；App 保留类型 re-export。
6. 跑全量前端测试与 build。

## Task 2：动漫首页与整体 UI

Files:
- Modify `web/src/components/SiteLanding.tsx`
- Modify `web/src/styles.css`
- Modify `web/src/theme.ts`
- Modify `web/src/components/AppShell.tsx`
- Modify `web/src/components/Header.tsx`
- Create `web/public/site/hero-band.webp`（原创）

步骤：
1. 生成并压缩原创动漫录音棚插画；无文字、无外部角色。
2. 首页 hero、能力卡、版本差异说明、页脚与响应式。
3. 新增 `--site-*` 根变量；首页、AppShell、Header、播放条消费。
4. 工作台减少固定空白、统一卡片节奏、桌面/移动布局。
5. 运行 CSS 守卫、组件测试、build。
6. 浏览器验证首页/工作台桌面与 390px。

## Task 3：Site 精简真实采样资产

Files:
- Create `web/scripts/build-site-assets.mjs`
- Create `web/scripts/build-site-assets.test.mjs`
- Output staging `web/qoder-site-public/`

步骤：
1. 读四乐器 manifest；按音高间隔选择真实样本，保留力度层和 RR。
2. ffmpeg 转码为浏览器兼容压缩格式；重写 groups/checksums。
3. 复制 GLB、favicon、hero 和许可文件。
4. 写出 `F:/tmp/chuangyue-qoder-site-assets.json`：原始/保留数量、总字节、间隔、转码参数。
5. 校验每个引用文件存在、checksum 可复算；失败 exit 非 0。

## Task 4：演示模式功能边界

Files:
- Modify `web/src/Workbench.tsx`
- Modify `web/src/components/Toolbar.tsx`
- Modify `web/src/components/Header.tsx`
- Generate `web/src/score/jasmineFingering.json`
- Test relevant components/pure guards

步骤：
1. Site 模式禁用上传、麦克风、MusicXML、后端项目同步；保留本地保存。
2. 禁用控件给出原因，不发 `/api/` 请求。
3. 内置曲加载静态预计算指法；编辑后不沿用过期指法。
4. 首页/工作台显示线上演示标识。
5. 测试 + 全量回归。

## Task 5：Site 构建与本地验收

Files:
- Create `web/vite.site.config.ts`
- Create `web/scripts/build-qoder-site.mjs`
- Modify `web/package.json`
- Modify `.gitignore`
- Output `web/qoder-site-dist/`

步骤：
1. Site 构建使用 `qoder-site-public`、`qoder-site-dist`；标准 build 不变。
2. 跑站构建，检查输出资源、SPA、无 API 请求。
3. 本地静态预览验证首页 → `#studio` → 播放/切换/MIDI → 功能限制提示。
4. 记录包体、采样数、截图与日志到 `F:/tmp/chuangyue-qoder-site-*`。

## Task 6：Qoder Site 初始化、发布与线上验收

步骤：
1. `open_design_workbench`（projectPath=web，pages=/ 与 /#studio，capabilities）。
2. `update_design_workbench` developing/completed。
3. `prepare_site`（webDirectory=`qoder-site-dist`，spa 按实际需要）。
4. 处理大小/功能声明 blocker；不伪造 ready。
5. `publish_site`，轮询 `get_publish_status` 至 `published: true`。
6. `show_publish_confirmation`，使用 deliveryMarkdown 交付。
7. 线上地址抽查首页、工作台、静态资源；记录任何未验证项。

## 验收命令

- `npm --prefix "F:/自动编码器/web" test`
- `npm --prefix "F:/自动编码器/web" run build`
- `npm --prefix "F:/自动编码器/web" run build:site:samples`
- `npm --prefix "F:/自动编码器/web" run build:site`
- 浏览器：本地 Site 预览与 Qoder 发布地址。
