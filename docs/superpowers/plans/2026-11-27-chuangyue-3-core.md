# 创乐工坊 3.0 P0 核心实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 统一 EnsembleTransport 的播放状态、多轨项目仓库与保存状态，并让工作台、乐谱编辑、学习模式共享同一个项目数据源和播放器。

**Architecture:** EnsembleTransport 继续复用 player.ts 导出的 Tone.Transport 单例，新增显式状态机、事件订阅、seek/rate/loop 重建调度；ProjectRepository 以 MusicProject 为权威，IndexedDB 本地优先、API 镜像；页面通过 usePlaybackController 与一个 TransportBar 访问同一实例。

**Tech Stack:** React 19.3.1、TypeScript 5.9.2、Vite 8.3.8、Vitest 5.1.1、Tone.js 15.1.22、IndexedDB。

**Spec:** `docs/reviews/chuangyue-3.0-2026-11-27/01-三页面审查报告.md` 至 `08-测试验收清单.md`。

## Global Constraints

- 保留 Rust backend 和现有 guitar/piano transcription/fingering APIs。
- 保留所有 unrelated dirty/untracked 文件。
- 禁止 commit、push、reset、clean、stash、branch deletion 和 destructive overwrite。
- 一个工作树同一时间只允许一个实现代理。
- 只声明当前轮次实测结果。
- 完整诊断输出保存到 `F:/tmp/`。
- 诊断副作用必须精确恢复。
- Git Bash 与 Python 之间使用显式 Windows 路径或 `cygpath -w`。
- 含中文的改写使用 UTF-8 脚本文件。
- 任务中发现的缺陷作为当前任务修复。
- 报告使用“发现、改进、验收”。
- 不虚构性能、成本或音质数字。
- 保持 MusicProject schemaVersion=1、PPQ=480 和现有事件 ID 语义。
- 不新增大型状态管理、3D 或动画依赖。
- 每个任务结束运行目标测试、全量测试和构建；失败时保持任务未完成。

---

## File Structure

- `web/src/lib/ensembleTransport.ts`：播放状态机、纯调度、事件订阅和 Tone.Transport 适配。
- `web/src/lib/ensembleTransport.test.ts`：Transport 状态机、动态可闻性、seek/rate/loop 和事件身份测试。
- `web/src/features/projects/ProjectRepository.ts`：MusicProject 仓库、保存状态、API 镜像和旧数据迁移。
- `web/src/features/projects/ProjectRepository.test.ts`：多轨保存/恢复、失败状态和迁移测试。
- `web/src/features/projects/useProjectLibrary.ts`：React 项目库和当前保存状态。
- `web/src/features/playback/usePlaybackController.ts`：把 EnsembleTransport 状态暴露给页面。
- `web/src/features/playback/TransportBar.tsx`：唯一页面级播放器 UI。
- `web/src/components/Header.tsx`：移除第四个顶级入口，使用统一保存状态。
- `web/src/components/AppShell.tsx`：三页面不同骨架与单一 transport slot。
- `web/src/Workbench.tsx`：项目恢复、保存、播放和页面编排迁移到上述领域边界。
- `web/src/components/Toolbar.tsx`：移除播放/练习控制，保留工作台导入/录音/创作。
- `web/src/components/MixerPanel.tsx`：移除播放和保存/恢复职责。

### Task 1: EnsembleTransport 状态机与事件契约

**Files:**
- Modify: `web/src/lib/ensembleTransport.ts`
- Test: `web/src/lib/ensembleTransport.test.ts`

**Interfaces:**
- Produces:
  - `export type TransportStatus = "idle" | "playing" | "paused" | "stopped" | "ended"`
  - `export interface LoopRange { startTick: number; endTick: number }`
  - `export interface TransportState { status: TransportStatus; tick: number; rate: number; loop: LoopRange | null; error: string | null }`
  - `export type TransportSnapshot = { type: "state"; state: TransportState } | { type: "eventstart" | "eventend"; event: ScheduledEvent }`
  - `ScheduledEvent` 增加 `tick`、`durationTicks`、`articulation?`，保留现有字段。
  - `EnsemblePlayOptions` 增加 `rate?: number`、`loop?: LoopRange | null`，保留 `onActive`、`onEnd`、`startTick`。
  - 实例方法：`pause(): void`、`resume(): void`、`seek(tick: number): void`、`setLoop(range: LoopRange | null): void`、`setRate(rate: number): void`、`subscribe(listener: (snapshot: TransportSnapshot) => void): () => void`、`getState(): TransportState`。
  - `TransportLike` 增加 `pause(): unknown`、`resume(): unknown`。

- [ ] **Step 1: 写状态机和事件身份失败测试**

在 `web/src/lib/ensembleTransport.test.ts` 增加以下测试，并把 mock transport 补齐 `pause`、`resume`：

```ts
it("keeps tick identity and articulation in the schedule", () => {
  const p = project();
  p.tracks[0].events[0] = { ...p.tracks[0].events[0], articulation: "tie-start" };
  const event = eventsToSchedule(p).find((item) => item.eventId === "N1");
  expect(event).toMatchObject({ tick: 0, durationTicks: 480, articulation: "tie-start" });
});

it("pauses without resetting and resumes from the same transport position", async () => {
  const h = harness();
  await h.et.play(project());
  h.transport.seconds = 0.25;
  h.et.pause();
  expect(h.transport.pause).toHaveBeenCalledOnce();
  expect(h.transport.seconds).toBe(0.25);
  expect(h.et.getState()).toMatchObject({ status: "paused", tick: 240 });
  h.et.resume();
  expect(h.transport.resume).toHaveBeenCalledOnce();
  expect(h.et.getState().status).toBe("playing");
});

it("rebuilds the schedule after seek and keeps late callbacks inert", async () => {
  const h = harness();
  await h.et.play(project());
  const stale = h.scheduled.map((item) => item.callback);
  h.et.seek(480);
  expect(h.transport.cancel).toHaveBeenCalled();
  const current = h.scheduled.find((item) => item.time === 0)!;
  current.callback();
  expect(h.dependencies.playSample).toHaveBeenCalledTimes(1);
  expect(h.dependencies.playSample.mock.calls[0][1]).toBe(64);
  stale.forEach((callback) => callback());
  expect(h.dependencies.playSample).toHaveBeenCalledTimes(1);
});

it("scales scheduled seconds by rate without mutating ticks", async () => {
  const h = harness();
  await h.et.play(project(), { rate: 0.5 });
  const second = h.scheduled.find((item) => item.callback !== undefined && item.time === 1)!;
  expect(second).toBeDefined();
  expect(h.et.getState()).toMatchObject({ rate: 0.5 });
  expect(eventsToSchedule(project()).find((item) => item.eventId === "N2")!.tick).toBe(480);
});

it("re-enters the loop range without old callbacks", async () => {
  const h = harness();
  const states: TransportSnapshot[] = [];
  await h.et.play(project(), { loop: { startTick: 0, endTick: 480 } });
  const unsubscribe = h.et.subscribe((snapshot) => states.push(snapshot));
  const boundary = h.scheduled.find((item) => Math.abs(item.time - 0.5) < 1e-9)!;
  boundary.callback();
  expect(states.some((snapshot) => snapshot.type === "state" && snapshot.state.status === "playing" && snapshot.state.tick === 0)).toBe(true);
  expect(h.et.getState().loop).toEqual({ startTick: 0, endTick: 480 });
  unsubscribe();
});

it("lets an initially muted track sound later without replay", async () => {
  const h = harness();
  const p = project();
  p.tracks[0].mixer.mute = true;
  await h.et.play(p);
  const later = h.scheduled.find((item) => item.time === 0.5)!;
  p.tracks[0].mixer.mute = false;
  h.et.applyProject(p);
  later.callback();
  expect(h.dependencies.playSample).toHaveBeenCalledWith("guitar", 64, 90, expect.any(Number), undefined, { route: "guitar" });
});

it("publishes eventstart/eventend with the same event identity", async () => {
  const h = harness();
  const snapshots: TransportSnapshot[] = [];
  h.et.subscribe((snapshot) => snapshots.push(snapshot));
  await h.et.play(project());
  const first = h.scheduled.find((item) => item.time === 0)!;
  first.callback();
  expect(snapshots).toContainEqual(expect.objectContaining({ type: "eventstart", event: expect.objectContaining({ eventId: "N1", tick: 0 }) }));
  const end = h.scheduled.find((item) => Math.abs(item.time - 0.5) < 1e-9)!;
  end.callback();
  expect(snapshots).toContainEqual(expect.objectContaining({ type: "eventend", event: expect.objectContaining({ eventId: "N1" }) }));
});
```

- [ ] **Step 2: 运行目标测试确认 RED**

Run: `npm --prefix "F:/自动编码器/web" test -- src/lib/ensembleTransport.test.ts`

Expected: 新增测试因方法/字段不存在失败；保存完整输出到 `F:/tmp/chuangyue-3-transport-red.log`。

- [ ] **Step 3: 实现最小状态机**

实现以下核心结构，所有公开方法保持单例风格：

```ts
let status: TransportStatus = "idle";
let positionTick = 0;
let rate = 1;
let loop: LoopRange | null = null;
let run = 0;
const listeners = new Set<(snapshot: TransportSnapshot) => void>();

const emit = (snapshot: TransportSnapshot) => {
  for (const listener of listeners) listener(snapshot);
};
const state = (): TransportState => ({ status, tick: Math.round(positionTick), rate, loop, error: playbackError });
```

要求：

1. `play` 预加载并校验所有轨道，创建所有轨道 chain；初始 mute/solo 只控制可闻性，不删除事件身份。
2. 调度使用名义秒除以 `rate` 后的相对秒；`duration` 同比缩放。
3. `pause` 调用 `transport.pause()`；`resume` 调用 `transport.resume()`；二者都不取消已有调度。
4. `seek` 递增 generation、取消旧调度、停止 samples、从目标 tick 重建；playing 保持 playing，paused 保持 paused。
5. `setRate` 先取当前 tick，再通过 seek 重建调度；原始 MusicProject 不变。
6. loop 使用区间终点边界回调 seek 回起点；回调前递增 generation，禁止旧事件再次触发。
7. `subscribe` 立即发送当前 state 快照，返回删除 listener 的函数。
8. `stop` 清理调度、samples、chains，并发布 stopped state。
9. 自然结尾按包含 rest 的所有事件最大 `tick + durationTicks` 计算。
10. `eventstart` 只在触发时轨道可闻；`eventend` 携带同一事件身份。
11. `onActive` 在回调时按最新 mute/solo 过滤，不能让初始静音轨污染高亮。

- [ ] **Step 4: 运行目标测试确认 GREEN**

Run: `npm --prefix "F:/自动编码器/web" test -- src/lib/ensembleTransport.test.ts`

Expected: 全部通过；完整输出保存到 `F:/tmp/chuangyue-3-transport-green.log`。

- [ ] **Step 5: 变异验证**

分别临时注入以下单点缺陷，每次运行目标测试并确认失败后立即恢复：

- pause 后仍允许事件回调发布 eventstart。
- seek 不递增 generation。
- 初始 mute 轨不建立 chain。
- loop 边界不重建调度。
- 非当前轨事件仍驱动 onActive。

保存每次命令、退出码和失败断言到 `F:/tmp/chuangyue-3-transport-mutations.log`。

- [ ] **Step 6: 回归与工作区核对**

Run:

```bash
npm --prefix "F:/自动编码器/web" test
npm --prefix "F:/自动编码器/web" run build
git diff --check
git status --short
```

Expected: 全量测试与构建退出码 0；只修改预期 Transport 文件，保留所有既有 dirty/untracked。

---

### Task 2: 多轨 ProjectRepository 与统一保存状态

**Files:**
- Create: `web/src/features/projects/ProjectRepository.ts`
- Create: `web/src/features/projects/ProjectRepository.test.ts`
- Create: `web/src/features/projects/mergeProjectView.ts`
- Create: `web/src/features/projects/useProjectLibrary.ts`
- Modify: `web/src/lib/projectStorage.ts`
- Test: `web/src/lib/projectStorage.test.ts`
- Modify: `web/src/Workbench.tsx`

**Interfaces:**
- Produces:
  - `export type ProjectSaveStatus = "clean" | "dirty" | "saving" | "saved" | "error"`
  - `export interface ProjectSaveState { status: ProjectSaveStatus; error: string | null; localSaved: boolean }`
  - `export interface ProjectRepositoryDependencies { local: ProjectDb; remote?: { fetchProject(id: string): Promise<MusicProject | null>; postProject(project: MusicProject): Promise<unknown>; removeProject?(id: string): Promise<void> } }`
  - `export interface ProjectRepository { save(project: MusicProject): Promise<void>; load(id: string): Promise<MusicProject | null>; list(): Promise<ProjectSummary[]>; remove(id: string): Promise<void>; getSaveState(): ProjectSaveState; subscribeSave(listener: (state: ProjectSaveState) => void): () => void; markDirty(): void }`
  - `createProjectRepository(deps: ProjectRepositoryDependencies): ProjectRepository`
  - `mergeProjectView(previous: MusicProject, nextView: MusicProject): MusicProject` in `mergeProjectView.ts`; updates visible tracks while preserving hidden tracks, project tempo/markers and matching-track mixer/preset/source.
  - `useProjectLibrary(repository: ProjectRepository)` returns the repository operations plus `saveState`; it uses `useSyncExternalStore` and creates no second persistence owner.
  - `migrateLegacyProject(raw: string | null, now?: string): MusicProject | null` in `projectStorage.ts`; stable ID `legacy-sw-project`, one MusicProject track per MusicalScore part.

- [ ] **Step 1: 写仓库失败测试**

```ts
import { describe, expect, it, vi } from "vitest";
import { createProjectRepository } from "./ProjectRepository";
import { mergeProjectView } from "./mergeProjectView";
import type { ProjectDb } from "../../lib/projectDb";
import { defaultMixer, MUSIC_IR_PPQ, type MusicProject } from "../../lib/musicIr";

function multiTrackProject(): MusicProject {
  return {
    schemaVersion: 1,
    id: "multi",
    title: "多轨项目",
    ppq: MUSIC_IR_PPQ,
    tracks: [
      {
        id: "guitar",
        name: "吉他",
        kind: "guitar",
        events: [{ id: "g1", type: "note", trackId: "guitar", tick: 0, durationTicks: 480, midi: 60, velocity: 100 }],
        mixer: { ...defaultMixer(), pan: -0.25 },
        tonePreset: "natural",
      },
      {
        id: "piano",
        name: "钢琴",
        kind: "piano",
        events: [{ id: "p1", type: "note", trackId: "piano", tick: 240, durationTicks: 240, midi: 64, velocity: 90 }],
        mixer: { ...defaultMixer(), volume: 0.6, mute: true },
        tonePreset: "natural",
      },
    ],
    tempoMap: [{ tick: 0, bpm: 120 }, { tick: 960, bpm: 90 }],
    markers: [{ id: "marker-1", tick: 480, label: "段落" }],
    updatedAt: "2026-11-27T00:00:00.000Z",
  };
}

function fakeLocalDb(): ProjectDb {
  const projects = new Map<string, MusicProject>();
  return {
    async save(project) { projects.set(project.id, structuredClone(project)); },
    async load(id) { const value = projects.get(id); return value ? structuredClone(value) : null; },
    async list() { return [...projects.values()].map(({ id, title, updatedAt }) => ({ id, title, updatedAt })); },
    async remove(id) { projects.delete(id); },
  };
}

it("keeps every track, mixer, tempo and marker after save/load", async () => {
  const repository = createProjectRepository({ local: fakeLocalDb() });
  const project = multiTrackProject();
  await repository.save(project);
  expect(await repository.load(project.id)).toEqual(project);
  expect(repository.getSaveState()).toEqual({ status: "saved", error: null, localSaved: true });
});

it("publishes save states immediately and stops after unsubscribe", () => {
  const repository = createProjectRepository({ local: fakeLocalDb() });
  const listener = vi.fn();
  const unsubscribe = repository.subscribeSave(listener);
  expect(listener).toHaveBeenLastCalledWith({ status: "clean", error: null, localSaved: false });
  repository.markDirty();
  expect(listener).toHaveBeenLastCalledWith({ status: "dirty", error: null, localSaved: false });
  unsubscribe();
  repository.markDirty();
  expect(listener).toHaveBeenCalledTimes(2);
});

it("reports local success when remote mirror fails", async () => {
  const local = fakeLocalDb();
  const repository = createProjectRepository({
    local,
    remote: {
      fetchProject: async () => null,
      postProject: async () => { throw new Error("offline"); },
    },
  });
  await repository.save(multiTrackProject());
  expect(repository.getSaveState()).toMatchObject({ status: "error", localSaved: true });
  expect(repository.getSaveState().error).toContain("已保存到本地 IndexedDB");
  expect(repository.getSaveState().error).toContain("服务器同步失败");
  expect(await repository.load("multi")).toEqual(multiTrackProject());
});

it("reports local failure and never calls the remote mirror", async () => {
  const local = fakeLocalDb();
  local.save = vi.fn(async () => { throw new Error("disk full"); });
  const postProject = vi.fn(async () => {});
  const repository = createProjectRepository({
    local,
    remote: { fetchProject: async () => null, postProject },
  });
  await expect(repository.save(multiTrackProject())).rejects.toThrow("本地保存失败");
  expect(postProject).not.toHaveBeenCalled();
  expect(repository.getSaveState()).toEqual({ status: "error", error: "本地保存失败：disk full", localSaved: false });
});

it("rejects an invalid project before writing locally or remotely", async () => {
  const local = fakeLocalDb();
  const postProject = vi.fn(async () => {});
  const repository = createProjectRepository({
    local,
    remote: { fetchProject: async () => null, postProject },
  });
  const invalid = multiTrackProject();
  invalid.tracks[0].events[0].trackId = "missing-track";
  await expect(repository.save(invalid)).rejects.toThrow("项目数据无效");
  expect(await local.load("multi")).toBeNull();
  expect(postProject).not.toHaveBeenCalled();
  expect(repository.getSaveState()).toEqual({
    status: "error",
    error: expect.stringContaining("项目数据无效"),
    localSaved: false,
  });
});

it("serializes local and remote writes in call order", async () => {
  const backing = fakeLocalDb();
  let finishFirstLocal!: () => void;
  let finishFirstRemote!: () => void;
  let signalFirstRemote!: () => void;
  const firstLocal = new Promise<void>((resolve) => { finishFirstLocal = resolve; });
  const firstRemote = new Promise<void>((resolve) => { finishFirstRemote = resolve; });
  const firstRemoteStarted = new Promise<void>((resolve) => { signalFirstRemote = resolve; });
  let localCalls = 0;
  const local = {
    ...backing,
    save: vi.fn(async (value: MusicProject) => {
      localCalls += 1;
      if (localCalls === 1) await firstLocal;
      await backing.save(value);
    }),
  };
  const remoteOrder: string[] = [];
  let remoteCalls = 0;
  const repository = createProjectRepository({
    local,
    remote: {
      fetchProject: async () => null,
      postProject: async (value) => {
        remoteCalls += 1;
        if (remoteCalls === 1) {
          signalFirstRemote();
          await firstRemote;
        }
        remoteOrder.push(value.title);
      },
    },
  });
  const older = multiTrackProject();
  older.title = "旧版本";
  const newer = multiTrackProject();
  newer.title = "新版本";
  const firstSave = repository.save(older);
  const secondSave = repository.save(newer);
  await Promise.resolve();
  expect(local.save).toHaveBeenCalledTimes(1);
  finishFirstLocal();
  expect(repository.getSaveState().status).toBe("saving");
  await firstRemoteStarted;
  expect(local.save).toHaveBeenCalledTimes(1);
  finishFirstRemote();
  await Promise.all([firstSave, secondSave]);
  expect((await backing.load("multi"))?.title).toBe("新版本");
  expect(remoteOrder).toEqual(["旧版本", "新版本"]);
});

it("publishes a local read failure without claiming a saved project", async () => {
  const local = fakeLocalDb();
  local.load = vi.fn(async () => { throw new Error("database closed"); });
  const repository = createProjectRepository({ local });
  await expect(repository.load("multi")).rejects.toThrow("本地读取失败");
  expect(repository.getSaveState()).toEqual({
    status: "error",
    error: "本地读取失败：database closed",
    localSaved: false,
  });
});

it("rejects invalid remote data instead of making it authoritative", async () => {
  const invalid = multiTrackProject();
  invalid.tracks[1].events[0].trackId = "missing-track";
  const repository = createProjectRepository({
    local: fakeLocalDb(),
    remote: { fetchProject: async (id) => id === "multi" ? invalid : null, postProject: async () => {} },
  });
  await expect(repository.load("multi")).rejects.toThrow("项目数据无效");
  expect(await repository.load("missing")).toBeNull();
});

it("caches a valid remote fallback locally", async () => {
  const local = fakeLocalDb();
  const project = multiTrackProject();
  const repository = createProjectRepository({
    local,
    remote: { fetchProject: async () => project, postProject: async () => {} },
  });
  expect(await repository.load("multi")).toEqual(project);
  expect(await local.load("multi")).toEqual(project);
  expect(repository.getSaveState()).toEqual({ status: "saved", error: null, localSaved: true });
});

it("surfaces a remote cache failure without claiming a local save", async () => {
  const local = fakeLocalDb();
  local.save = vi.fn(async () => { throw new Error("quota exceeded"); });
  const repository = createProjectRepository({
    local,
    remote: { fetchProject: async () => multiTrackProject(), postProject: async () => {} },
  });
  await expect(repository.load("multi")).rejects.toThrow("本地缓存失败");
  expect(repository.getSaveState()).toEqual({ status: "error", error: "本地缓存失败：quota exceeded", localSaved: false });
});

it("updates a visible track without dropping hidden tracks or project timing", () => {
  const previous = multiTrackProject();
  const nextView = structuredClone(previous);
  nextView.tracks = [nextView.tracks[0]];
  nextView.tracks[0].events[0].midi = 62;
  nextView.tempoMap = [{ tick: 0, bpm: 60 }];
  nextView.markers = [];
  const merged = mergeProjectView(previous, nextView);
  expect(merged.tracks.map((track) => track.id)).toEqual(["guitar", "piano"]);
  expect(merged.tracks[0].events[0]).toMatchObject({ midi: 62 });
  expect(merged.tracks[0].mixer).toEqual(previous.tracks[0].mixer);
  expect(merged.tracks[1]).toEqual(previous.tracks[1]);
  expect(merged.tempoMap).toEqual(previous.tempoMap);
  expect(merged.markers).toEqual(previous.markers);
});

it("does not let an older save completion overwrite a newer dirty state", async () => {
  let finishRemote!: () => void;
  const remoteDone = new Promise<void>((resolve) => { finishRemote = resolve; });
  const repository = createProjectRepository({
    local: fakeLocalDb(),
    remote: { fetchProject: async () => null, postProject: () => remoteDone },
  });
  const saving = repository.save(multiTrackProject());
  repository.markDirty();
  finishRemote();
  await saving;
  expect(repository.getSaveState()).toEqual({ status: "dirty", error: null, localSaved: false });
});
```

在 `web/src/lib/projectStorage.ts` 从 `./musicIr` 导入 `musicalScoreToProject`、`validateMusicProject` 与 `MusicProject` 类型（这些符号已在 `musicIr.ts` 导出，不在 `projectStorage.ts` 重复实现），并实现：

```ts
export function migrateLegacyProject(raw: string | null, now = new Date().toISOString()): MusicProject | null {
  const saved = parseSavedProject(raw);
  if (!saved) return null;
  const { project } = musicalScoreToProject(saved.score, saved.beat, saved.instrument, {
    id: "legacy-sw-project",
    title: saved.score.parts[0]?.name ?? "迁移项目",
    now,
  });
  return validateMusicProject(project).length === 0 ? project : null;
}
```

在 `web/src/lib/projectStorage.test.ts` 增加 `validateMusicProject` 与 `migrateLegacyProject` 导入，并增加：

```ts
it("migrates legacy localStorage data into a complete multi-track MusicProject", () => {
  const multiScore = {
    ...score,
    parts: [score.parts[0], { ...score.parts[0], id: "P2", name: "Piano" }],
  };
  const raw = serializeSavedProject({ ...input, score: multiScore });
  const migrated = migrateLegacyProject(raw, "2026-11-27T00:00:00.000Z");
  expect(migrated).toMatchObject({
    schemaVersion: 1,
    id: "legacy-sw-project",
    ppq: 480,
    updatedAt: "2026-11-27T00:00:00.000Z",
  });
  expect(migrated!.tracks).toHaveLength(multiScore.parts.length);
  expect(validateMusicProject(migrated!)).toEqual([]);
});

it("returns null instead of inventing a project from malformed legacy data", () => {
  expect(migrateLegacyProject("{not json")).toBeNull();
  expect(migrateLegacyProject(JSON.stringify({ score: input.score, instrument: "violin" }))).toBeNull();
});
```

- [ ] **Step 2: 运行仓库测试确认 RED**

Run: `npm --prefix "F:/自动编码器/web" test -- src/features/projects/ProjectRepository.test.ts`

Expected: 模块不存在导致失败；输出保存到 `F:/tmp/chuangyue-3-repository-red.log`。

- [ ] **Step 3: 实现仓库**

下面代码块是逻辑清单，必须按 Files 拆成三个模块：`mergeProjectView` 与 `MusicProject` 类型导入放入 `mergeProjectView.ts`；保存状态类型、校验与 `createProjectRepository` 放入 `ProjectRepository.ts`（不导入 React）；`useProjectLibrary` 与 `useSyncExternalStore`、`ProjectRepository` 类型导入放入 `useProjectLibrary.ts`。

```ts
import { useSyncExternalStore } from "react";
import { validateMusicProject, type MusicProject } from "../../lib/musicIr";
import type { ProjectDb, ProjectSummary } from "../../lib/projectDb";

export type ProjectSaveStatus = "clean" | "dirty" | "saving" | "saved" | "error";

export interface ProjectSaveState {
  status: ProjectSaveStatus;
  error: string | null;
  localSaved: boolean;
}

export interface ProjectRepositoryDependencies {
  local: ProjectDb;
  remote?: {
    fetchProject(id: string): Promise<MusicProject | null>;
    postProject(project: MusicProject): Promise<unknown>;
    removeProject?(id: string): Promise<void>;
  };
}

export interface ProjectRepository {
  save(project: MusicProject): Promise<void>;
  load(id: string): Promise<MusicProject | null>;
  list(): Promise<ProjectSummary[]>;
  remove(id: string): Promise<void>;
  getSaveState(): ProjectSaveState;
  subscribeSave(listener: (state: ProjectSaveState) => void): () => void;
  markDirty(): void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function assertValidProject(project: MusicProject): void {
  const errors = validateMusicProject(project);
  if (errors.length > 0) throw new Error(`项目数据无效：${errors.join("；")}`);
}

export function mergeProjectView(previous: MusicProject, nextView: MusicProject): MusicProject {
  const previousIds = new Set(previous.tracks.map((track) => track.id));
  const tracks = previous.tracks.map((previousTrack) => {
    const nextTrack = nextView.tracks.find((track) => track.id === previousTrack.id);
    if (!nextTrack) return previousTrack;
    if (nextTrack.kind !== previousTrack.kind) return nextTrack;
    return {
      ...nextTrack,
      mixer: previousTrack.mixer,
      tonePreset: previousTrack.tonePreset,
      ...(previousTrack.source ? { source: previousTrack.source } : {}),
    };
  });
  tracks.push(...nextView.tracks.filter((track) => !previousIds.has(track.id)));
  return { ...previous, tracks, updatedAt: nextView.updatedAt };
}

export function createProjectRepository(deps: ProjectRepositoryDependencies): ProjectRepository {
  let saveState: ProjectSaveState = { status: "clean", error: null, localSaved: false };
  let version = 0;
  let saveQueue: Promise<void> = Promise.resolve();
  const listeners = new Set<(state: ProjectSaveState) => void>();
  const publish = (next: ProjectSaveState) => {
    saveState = next;
    listeners.forEach((listener) => listener(next));
  };
  const publishForVersion = (expected: number, next: ProjectSaveState) => {
    if (version === expected) publish(next);
  };
  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = saveQueue.then(operation);
    saveQueue = result.then(() => undefined, () => undefined);
    return result;
  };
  const failLoad = (expected: number, message: string): never => {
    publishForVersion(expected, { status: "error", error: message, localSaved: false });
    throw new Error(message);
  };
  return {
    async save(project) {
      try {
        assertValidProject(project);
      } catch (error) {
        const message = errorMessage(error);
        version += 1;
        publish({ status: "error", error: message, localSaved: false });
        throw new Error(message);
      }
      const currentVersion = ++version;
      publish({ status: "saving", error: null, localSaved: false });
      return enqueue(async () => {
        try {
          await deps.local.save(project);
        } catch (error) {
          const message = `本地保存失败：${errorMessage(error)}`;
          publishForVersion(currentVersion, { status: "error", error: message, localSaved: false });
          throw new Error(message);
        }
        try {
          await deps.remote?.postProject(project);
          publishForVersion(currentVersion, { status: "saved", error: null, localSaved: true });
        } catch (error) {
          publishForVersion(currentVersion, {
            status: "error",
            error: `已保存到本地 IndexedDB；服务器同步失败：${errorMessage(error)}`,
            localSaved: true,
          });
        }
      });
    },
    async load(id) {
      const expectedVersion = version;
      return enqueue(async () => {
      let local: MusicProject | null;
      try {
        local = await deps.local.load(id);
      } catch (error) {
        return failLoad(expectedVersion, `本地读取失败：${errorMessage(error)}`);
      }
      if (local) {
        try {
          assertValidProject(local);
        } catch (error) {
          return failLoad(expectedVersion, errorMessage(error));
        }
        publishForVersion(expectedVersion, { status: "saved", error: null, localSaved: true });
        return local;
      }
      let remote: MusicProject | null;
      try {
        remote = await deps.remote?.fetchProject(id) ?? null;
      } catch (error) {
        return failLoad(expectedVersion, `服务器读取失败：${errorMessage(error)}`);
      }
      if (!remote) return null;
      try {
        assertValidProject(remote);
      } catch (error) {
        return failLoad(expectedVersion, errorMessage(error));
      }
      try {
        await deps.local.save(remote);
      } catch (error) {
        return failLoad(expectedVersion, `本地缓存失败：${errorMessage(error)}`);
      }
      publishForVersion(expectedVersion, { status: "saved", error: null, localSaved: true });
      return remote;
      });
    },
    list: () => enqueue(async () => deps.local.list()),
    async remove(id) {
      return enqueue(async () => {
      await deps.local.remove(id);
      try {
        await deps.remote?.removeProject?.(id);
      } catch (error) {
        throw new Error(`已从本地 IndexedDB 删除；服务器镜像删除失败：${errorMessage(error)}`);
      }
      });
    },
    getSaveState: () => saveState,
    subscribeSave(listener) {
      listeners.add(listener);
      listener(saveState);
      return () => { listeners.delete(listener); };
    },
    markDirty() {
      version += 1;
      publish({ status: "dirty", error: null, localSaved: false });
    },
  };
}

export function useProjectLibrary(repository: ProjectRepository) {
  const saveState = useSyncExternalStore(repository.subscribeSave, repository.getSaveState, repository.getSaveState);
  return {
    saveState,
    save: repository.save,
    load: repository.load,
    list: repository.list,
    remove: repository.remove,
    markDirty: repository.markDirty,
  };
}
```

- [ ] **Step 4: 迁移 Workbench 保存职责**

- 用 `useMemo` 创建一个 `ProjectRepository`：本地适配 `getProjectDb()`；仅 `SITE_CAPS.backendProjects` 为真时配置 `fetchProject` 与把 `postProject` 返回值丢弃的 `postProject` 适配器。默认不配置 `removeProject`。
- 用 `useProjectLibrary(repository)` 提供唯一保存状态。删除 `saved`、`mixerSaveState`、`mixerSaveError` 三套独立状态；Header 的 `saved` 由 `!project || saveState.localSaved` 派生，MixerPanel 映射 `clean/dirty → idle`、`saving/saved/error → 同名状态`，错误文案只读 `saveState.error`。
- Header 的 `onSave` 调用 repository.save(project)，不再写 `localStorage["sw-project"]`。`handleProjectSave` 只调用 repository 并刷新作品列表。
- `applyMixer`、`applyPreset`、`applyEdit` 调用 `repository.markDirty()`。谱面派生 effect 在已存在同 id 项目时调用 `mergeProjectView(previous, next)` 并 markDirty；该纯函数保留未出现在当前单轨视图中的其他轨道、原 `tempoMap`、`markers`、同 kind 轨道的 `source`、mixer 与 preset；不得把恢复后的多轨项目重新缩减成单轨。
- `handleProjectLoad` 只调用 repository.load；完整 `restored` 进入 project state，视图仅投影第一轨。repository 已校验数据，Workbench 不维护第二份校验真相。
- 挂载时先 `repository.list()`；只有列表为空才读取旧 `sw-project`，用 `migrateLegacyProject` 转换并保存到 repository，再走同一恢复路径。非法原始字符串保留原样并显示错误；有效旧字符串也不再作为权威存储。StrictMode 下用 `useRef<Promise<void> | null>` 缓存同一个初始化 Promise，并在异步边界检查 mounted ref；不得用“cleanup 置 cancelled 后第二个 effect 又被 ref 挡住”的写法导致 StrictMode 永不恢复。
- 旧 envelope 的 waveform peaks、duration 与 fingering 不属于 MusicProject；不得伪造进 IR。保留原始 localStorage 字符串，视图恢复后明确保持空波形/指法并按现有能力重算。
- `deleteProject` 调用 repository.remove；当前项目被删除时 markDirty。默认只声称删除本地 IndexedDB 项目，不声称删除服务器镜像。
- 现有 `/api/project` 只支持保存/读取/列表，没有删除端点；不得为此修改 Rust API。

- [ ] **Step 5: 运行仓库测试确认 GREEN**

Run: `npm --prefix "F:/自动编码器/web" test -- src/features/projects/ProjectRepository.test.ts src/lib/projectStorage.test.ts`

Expected: 全部通过；日志保存到 `F:/tmp/chuangyue-3-repository-green.log`。

- [ ] **Step 6: 变异与全量回归**

分别临时注入以下单点缺陷，每次运行目标测试并确认失败后立即恢复：

- `load` 只返回 `tracks[0]`，多轨测试必须失败。
- 跳过本地失败保护，本地失败测试必须失败。
- 跳过远端项目校验，损坏远端数据测试必须失败。
- 删除保存版本检查，旧保存完成覆盖 dirty 测试必须失败。
- 去掉保存队列，连续保存乱序测试必须失败。
- 跳过保存前项目校验，非法项目测试必须失败。
- `mergeProjectView` 丢弃未显示轨道，`updates a visible track without dropping hidden tracks or project timing` 测试必须失败。

运行全量测试、构建、`git diff --check` 和 `git status --short`，日志保存到 `F:/tmp/chuangyue-3-p0-task2-regression.log`。只修改 Task 2 列出文件，保留所有既有 dirty/untracked；不提交、不清理。

---

### Task 3: 三页面职责与唯一共享播放器

> 前置门：Task 2 的独立复审必须同时为 SPEC COMPLIANCE PASS 与 CODE QUALITY PASS。Task 3 分 3A（transport 节拍器与循环回调）、3B（三页与 controller）、3C（浏览器与变异验收）连续执行。Task 3 不实现真实摄像头识别、多轨编辑事务、独立 TrackList/Inspector/ProjectDiagnostics 或角色动画；这些仍归后续独立计划。

**Files:**
- Modify: `web/src/lib/ensembleTransport.ts`
- Test: `web/src/lib/ensembleTransport.test.ts`
- Create: `web/src/features/playback/usePlaybackController.ts`
- Test: `web/src/features/playback/usePlaybackController.test.ts`
- Create: `web/src/features/playback/TransportBar.tsx`
- Test: `web/src/features/playback/TransportBar.test.tsx`
- Create: `web/src/features/projects/WorkspaceHome.tsx`
- Test: `web/src/features/projects/WorkspaceHome.test.tsx`
- Create: `web/src/features/learning/LearningWorkspace.tsx`
- Test: `web/src/features/learning/LearningWorkspace.test.tsx`
- Modify: `web/src/components/AppShell.tsx`
- Test: `web/src/components/AppShell.test.tsx`
- Modify: `web/src/components/Header.tsx`
- Test: `web/src/components/Header.test.tsx`
- Modify: `web/src/components/Toolbar.tsx`
- Test: `web/src/components/Toolbar.test.tsx`
- Modify: `web/src/components/MixerPanel.tsx`
- Test: `web/src/components/MixerPanel.test.tsx`
- Modify: `web/src/components/ProjectsView.tsx`
- Test: `web/src/components/ProjectsView.test.tsx`
- Modify: `web/src/styles.css`
- Modify: `web/src/Workbench.tsx`

**Interfaces:**
- 3A 在现有 `TransportState` 上仅增加 `metronome: boolean`；`EnsemblePlayOptions` 增加 `metronome?: boolean`、`beatsPerBar?: number`、`onLoop?: () => void`；实例增加 `setMetronome(enabled: boolean): void`。现有调用不传这些字段时保持关闭节拍器、4/4 重音、无循环回调。
- `MusicProject` 没有 `time_sig` 或 `beat_type`。`beatsPerBar` 由 Workbench 从真实 `MusicalScore` 的 `score?.time_sig.beats ?? 4` 计算后传入。本任务只承诺四分音符点击，`beatsPerBar` 只决定每小节首个 click 的重音；不把 6/8 误报为已支持八分音符点击。
- 3A 点击使用新增可选依赖 `createClick(): MetronomeClick`，默认实现与 `player.ts` 同样使用 Tone Synth；`MetronomeClick` 契约为 `{ volume: { value: number }; triggerAttackRelease(note: string, duration: string, time?: number): unknown; dispose(): void }`。不新增依赖，不创建第二个 Transport。
- `stop()` 只重置位置，不清空 rate/loop/metronome；新 `play()` 显式接收这三个值。`seek/rate/loop/metronome` 重建调度时保留另外三个设置。`onLoop` 在循环边界且 generation 仍有效时调用，随后跳回起点；自然结束仍只调用 `onEnd`。
- 每次重建调度都创建并持有当前 click，旧 click 在新的调度接管前 dispose；`stop/cancel/seek/rate/loop` 均先使旧 generation 失效。pendingPlay 期间 `setMetronome` 必须同步修改 intent.options，不能只 emit 后丢失设置。节拍点击区间为 `[anchorTick, endTick)`，循环终点不重复点击；首 tick 的小节重音按 `Math.round(clickTick / ppq) % beatsPerBar` 计算，tempoMap 变化只改变时间，不改变 tick 身份。
- 3B 精确签名：

```ts
export interface PlaybackController {
  state: TransportState;
  active: ActiveState | null;
  canPlay: boolean;
  durationTick: number;
  play(startTick?: number): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): void;
  seek(tick: number): void;
  setRate(rate: number): void;
  setLoop(range: LoopRange | null): void;
  setMetronome(enabled: boolean): void;
  applyProject(project: MusicProject): void;
  subscribe(listener: (snapshot: TransportSnapshot) => void): () => void;
  transportSeconds(): number;
}

export interface PlaybackCallbacks {
  onActive?: (active: ActiveState) => void;
  onEnd?: () => void;
  onLoop?: () => void;
}

export function usePlaybackController(
  project: MusicProject | null,
  beatsPerBar: number,
  callbacks: PlaybackCallbacks = {},
  transport: EnsembleTransport = ensembleTransport,
): PlaybackController;
```

- Hook 只在 Workbench 顶层调用一次，位于 `view === "projects"` 旧早退逻辑移除之后、任何页面早退之前。切页不能改变 project、controller 或 `ensembleTransport` 单例身份。
- Hook 用 `useState(transport.getState())` 和 `useEffect` 订阅 `type === "state"` 的快照；播放中以 50ms interval 刷新 tick。active 只从 `play` 传入的 `onActive` 回调更新，不另建事件监听或第二套高亮。`notes/drums/byKind` 全空时归一化为 `null`，stop 时立即清空；mute/solo 造成的空 active 同样必须清空。
- Hook 的 `play` 通过 ref 读取最新 project/beatsPerBar/callbacks，播放失败由 transport 的 `state.error` 统一呈现；调用方不得再维护第二套 playbackError。`canPlay = project !== null && projectDurationTick(project) > 0`，错误不永久禁用重试，因为下一次 `play()` 会清空旧错误。空项目、加载失败和 ended 后显式重播的行为必须可区分。
- `projectDurationTick(project)` 是该文件导出的纯函数，取所有 `event.tick + event.durationTicks` 的最大值；无事件返回 0。`seek` 把 tick 钳制到 `[0, durationTick]`，不伪造总长度。
- `TransportBar` 只消费 `controller: PlaybackController`，包含播放/暂停、停止、tick seek、基础速度、当前位置/总 tick 和 `role="alert"` 错误。ended 时主按钮文案为“重播”，idle/stopped 无项目时禁用。上传、录音、创作、导入、保存、节拍器和循环均不得进入该全局组件；节拍器归学习模式练习控制区。
- `AppShell` 保留现有 `render` 测试助手所消费的默认导出，不创建 `renderShell`。新增可选 `learningSidebar`、`cameraCoach`；learn 视图固定输出五个语义区域：`曲目与乐器导航`、`仿真乐器操作演示`、`完整当前乐谱`、`PC 摄像头教练`、`练习反馈`。workspace 不输出这些区域，score 不输出 stage/learn/mixer。
- `WorkspaceHome` 是工作台内部容器，包含快速操作 Toolbar、项目概览、通往乐谱编辑的混音入口和作品库开关，不直接渲染 MixerPanel；`ProjectsView` 增加 `embedded?: boolean`，embedded 时使用 `<section>`、`<h2>`，且顶部返回与空状态“去创作第一个作品”都不渲染。Header 的 `View` 与 NAV 均只保留 `workspace | score | learn`。
- `LearningWorkspace` 编排真实 `FollowPanel`、`PracticePanel`、共享 TransportBar 之外的学习控制及摄像头占位区域。占位文案必须明确“PC 摄像头动作识别将在独立教练阶段启用”，不得显示 mock 视频、假的识别置信度或假动作判定。
- `Toolbar` 重写为工作台快速操作条，仅保留上传、录音、示例、规则创作、解析状态与错误；删除播放、停止、速度、音量、音色、节拍器、循环、拍号和小节控件，也不再 fixed 定位。
- `MixerPanel` 删除 `isPlaying/onPlay/onStop/onSave/onLoad/saveState/saveError`，只保留每轨 volume/pan/mute/solo/preset；原主音量与“全部音色”迁入其编辑器控制区，保存只保留 Header 的唯一入口。
- 结构编辑（音符、节奏、拍号、undo/redo、来源替换）先 `controller.stop()` 再改 project；mixer/preset/name 用 `controller.applyProject(next)` 实时更新。恢复项目同样先 stop。不得让 Hook 对结构变化静默吞错后继续旧调度。
- Workbench 删除 `isPlaying/ensemblePlaying/ensembleNotes/startEnsemble/stopEnsemble/startPlayback/playScore/transportSeconds` 等重复 owner；`player.ts` 的 `playNote/preloadInstrument/setVolume` 仍可保留用于真实试听，但 `playScore/stop/transportSeconds` 不再被 Workbench 调用。
- 播放位置从 `controller.state.tick` 转 `playheadBeats = tick / project.ppq`（无 project 时 null）；波形秒位置用 `tickToSeconds(tick, project.tempoMap, project.ppq)`，seek 用 `secondsToTick(seconds, project.tempoMap, project.ppq)`。不再用 `transportSeconds() * bpm` 猜测 tick。
- 旧 `#studio?...view=projects` 与 `sw-view=projects` 归一化为 workspace，并打开 WorkspaceHome 内作品库；不得继续保留第四个顶级 view。`siteMode.ts` 与 Rust API 不在本任务修改范围。

- [ ] **Step 1: 为 3A 写失败测试**

在 `ensembleTransport.test.ts` 使用现有真实 FakeTransport/FakeChain 测试辅助，先加入以下可执行辅助；`harness` 接收 click factory 并原样放入 dependencies，现有测试不传时默认 factory 返回新的 fake click，metronome 默认关闭因此不改变旧断言：

```ts
function makeFakeClick() {
  const notes: string[] = [];
  return {
    notes,
    volume: { value: 0 },
    triggerAttackRelease: vi.fn((note: string) => { notes.push(note); }),
    dispose: vi.fn(),
  };
}

function advanceTransport(h: ReturnType<typeof harness>, seconds: number) {
  h.transport.seconds = seconds;
  for (const item of [...h.scheduled]) {
    if (item.time <= seconds + 1e-9) item.callback();
  }
}
```

新增以下行为；先确认当前接口缺失导致 RED，不能用 any 绕过：

```ts
it("keeps metronome enabled across stop and schedules accented quarter-note clicks", async () => {
  const h = harness();
  const metronomeProject = project();
  metronomeProject.tracks[0].events.push({
    id: "R2",
    type: "rest",
    trackId: "T1",
    tick: 960,
    durationTicks: 960,
  });
  await h.et.play(metronomeProject, { metronome: true, beatsPerBar: 4 });
  h.et.setMetronome(true);
  h.et.stop();
  expect(h.et.getState().metronome).toBe(true);
  h.et.seek(0);
  await h.et.play(metronomeProject, { metronome: h.et.getState().metronome, beatsPerBar: 4 });
  advanceTransport(h, 1.5);
  expect(h.dependencies.createClick.mock.results.at(-1)?.value.notes).toEqual(["C6", "C5", "C5", "C5"]);
});

it("fires onLoop only at a valid loop boundary and preserves rate/loop/metronome", async () => {
  const onLoop = vi.fn();
  const h = harness();
  await h.et.play(project, { rate: 0.75, loop: { startTick: 0, endTick: 960 }, metronome: true, beatsPerBar: 3, onLoop });
  h.et.setRate(0.5);
  expect(h.et.getState()).toMatchObject({ rate: 0.5, metronome: true, loop: { startTick: 0, endTick: 960 } });
  h.et.pause();
  h.et.seek(480);
  h.et.resume();
  advanceTransport(h, 1);
  expect(onLoop).toHaveBeenCalledTimes(1);
  expect(h.et.getState().tick).toBe(0);
  h.et.stop();
  expect(onLoop).toHaveBeenCalledTimes(1);
});
```

同时增加 tempoMap 中段开启/关闭节拍器、seek 到非小节起点、无项目 setMetronome、pendingPlay 期间切换节拍器、循环终点不重复 click、旧 click dispose 且重建创建新 click、循环中旧 generation 回调不触发 onLoop 的测试。FakeTransport 必须暴露 scheduleOnce 登记的顺序与 seconds，测试消费真实 callback，不只断言 mock 被调用。

- [ ] **Step 2: 运行 3A RED**

Run: `npm --prefix "F:/自动编码器/web" test -- src/lib/ensembleTransport.test.ts`

Expected: 新增测试因 `createClick`/`metronome`/`onLoop` 不存在而失败；完整日志写入 `F:/tmp/chuangyue-3-task3a-red.log`。

- [ ] **Step 3: 实现 3A 最小 transport 补丁**

- `defaultEnsembleDependencies` 增加 `createClick`，实现 Tone Synth 并 `.toDestination()`，volume 初值 -14。
- `getState` 增加 metronome；实例变量保存 metronome 与 beatsPerBar；`stop` 不再清空 rate/loop/metronome/beatsPerBar。
- `rebuildSchedule` 在 loop 边界 callback 中 generation 有效时先调用 `options.onLoop?.()`，再 `seekTo(loop.startTick, "playing")`；回调同步 seek/stop 后仍由 seekTo 的 generation 守卫处理。
- 节拍调度从 `anchorSeconds` 对应 tick 开始，遍历到 `loop ? loop.endTick : naturalDurationTick(project)` 但排除 endTick，按 `tickToSeconds` 与 tempoMap 计算每个四分音符的 seconds；相对调度时间为 `Math.max(0, clickSec - startSec) / rate`。`index = Math.round(clickTick / project.ppq)`，`index % beatsPerBar === 0` 用 C6，否则 C5。click callback 必须重新检查 generation 与当前 metronome。
- `setMetronome` 校验 boolean；pendingPlay 同步更新 intent.options.metronome 后 emit；有 current 且 playing/paused 时以当前 tick 重建；ended/idle/stopped 只 emit，不隐式播放。
- 新 play 从 opts 读取 metronome/beatsPerBar，并允许 Hook 显式保留旧值；onLoop 存入 options。每次 rebuild 创建新 click，清理旧 click 前先使旧 callback 失效；stop/cancel 同样先失效再 dispose。

- [ ] **Step 4: 运行 3A GREEN 与变异**

Run: `npm --prefix "F:/自动编码器/web" test -- src/lib/ensembleTransport.test.ts`

Expected: 全部通过，日志 `F:/tmp/chuangyue-3-task3a-green.log`。逐个变异并恢复：停止时清空 metronome、去掉 tempoMap 分段、循环边界不检查 generation、beatsPerBar 恒为 4。每次相关测试必须失败，最终恢复原 SHA-256；完整日志 `F:/tmp/chuangyue-3-task3a-mutations.log`。

- [ ] **Step 5: 为 3B 写纯逻辑与组件失败测试**

`usePlaybackController.test.ts` 只测导出的纯逻辑，不伪造 Hook 执行：

```ts
it("derives the longest event including trailing rests and handles empty projects", () => {
  expect(projectDurationTick(projectWithLateRest)).toBe(1920);
  expect(projectDurationTick(projectWithoutEvents)).toBe(0);
});

it("clamps seek to the real duration and never invents ticks", () => {
  expect(clampPlaybackTick(-1, 1920)).toBe(0);
  expect(clampPlaybackTick(2400, 1920)).toBe(1920);
  expect(clampPlaybackTick(480, 0)).toBe(0);
});
```

`TransportBar.test.tsx` 用 `renderToStaticMarkup` 加真实 controller stub，覆盖 disabled/playing/paused/ended/error、range 的 min/max/value、rate onChange 和 pause/resume/stop/seek 的真实处理器，并断言节拍器/循环/上传/保存不出现。无 Hook 的组件函数可直接调用以读取 props.onClick/onChange；处理器缺失时必须先 `expect(...).toBeTypeOf("function")`，不得可选链静默跳过。`usePlaybackController.test.ts` 的 `projectWithLateRest/projectWithoutEvents` 必须在本文件内定义完整 `MusicProject` fixture，不能引用不存在的共享 helper。

`Header.test.tsx` 删除四导航断言，新增：

```tsx
it("has exactly three top-level destinations and keeps projects inside workspace", () => {
  const html = render({ view: "workspace" });
  const nav = html.match(/<nav[^>]*aria-label="主导航"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
  expect(nav.match(/class="seg-btn/g)).toHaveLength(3);
  expect(nav).not.toContain("我的作品");
  for (const label of ["工作台", "乐谱编辑", "学习模式"]) expect(nav).toContain(label);
});
```

`AppShell.test.tsx` 使用现有本地 `render(over)`，不得调用 `renderShell`。learn 传入 `learningSidebar`/`cameraCoach`，断言五个 aria-label 各一次、`>TRACKS</div>`/`>CAMERA</div>` 存在、transport 只有一个、EDITOR/MIXER 不出现；workspace/score 不得出现摄像头区域。

`Toolbar.test.tsx` 重写为快速操作测试：上传/录音/demo/compose/status/error 存在，播放/速度/音量/音色/节拍器/循环/拍号/小节与 fixed dock 不存在。`MixerPanel.test.tsx` 删除旧 transport/persistence 测试，新增主音量、全部音色、每轨控制存在且合奏/保存/恢复不存在。`ProjectsView.test.tsx` 增加 embedded `<section>`、无嵌套 main/h1/返回按钮测试。WorkspaceHome/LearningWorkspace 测试真实组合输出，不用同名 DOM 冒充不同页面。

- [ ] **Step 6: 运行 3B RED**

Run: `npm --prefix "F:/自动编码器/web" test -- src/features/playback src/features/projects/WorkspaceHome.test.tsx src/features/learning/LearningWorkspace.test.tsx src/components/Header.test.tsx src/components/AppShell.test.tsx src/components/Toolbar.test.tsx src/components/MixerPanel.test.tsx src/components/ProjectsView.test.tsx`

Expected: 新模块缺失、旧断言与目标契约冲突导致 RED；完整日志 `F:/tmp/chuangyue-3-task3b-red.log`。

- [ ] **Step 7: 实现 controller、TransportBar 与页面容器**

- `usePlaybackController.ts` 实现上述精确接口。`play` 读取 `stateRef.current` 的 rate/loop/metronome 与最新 project；`onEnd` 不自动 stop，transport 已发布 ended；`applyProject` 抛出的结构错误在 Workbench 编辑入口先 stop 避免，Hook 本身不隐藏异常。cleanup 只退订并清 interval，不 stop 单例，避免 StrictMode 重挂载中断播放。
- `TransportBar.tsx` 使用 `controller.state.status` 决定主按钮：playing→pause；paused→resume；ended→`play(0)`；其他→`play(state.tick)`。range `max=controller.durationTick`、`step=1`、`value=Math.min(state.tick, durationTick)`；0 长度禁用。错误使用 `role="alert"`，位置使用 `aria-live="off"` 避免每 50ms 播报。
- `WorkspaceHome.tsx` 的精确 Props 为 `{ toolbar: ReactNode; summary: ReactNode; projects: ReactNode; projectsOpen: boolean; onToggleProjects(): void; onOpenMixer(): void }`；用 `<section aria-label="工作台快速操作">`、`<section aria-label="项目概览">`、`<section aria-label="混音入口">` 区分职责。混音入口按钮真实调用 `onOpenMixer` 切到乐谱编辑，不在此渲染 MixerPanel。作品库只在此容器内切换。
- `LearningWorkspace.tsx` 接收 `sidebar`、`stage`、`score`、`camera`、`feedback`、`metronome`、`onMetronome`；输出五个固定语义区域。摄像头格是明确未启用状态，不调用 `getUserMedia`。
- `AppShell.tsx` learn 使用独立 `learning-layout`，不复用 workspace 两栏；transport 仍在所有页面只渲染一次。CSS 使用现有 token，桌面为 `220px minmax(0, 1fr) minmax(0, 1.2fr) 260px`，feedback 跨列；窄屏按 sidebar→stage→score→camera→feedback 单列，禁止页面级横向溢出。
- `ProjectsView.tsx` embedded 时组件自身使用 `<section className="projects-view">` 且标题降为 h2，不嵌套 main/h1；非 embedded 保留 `<main>`/h1/onBack 的兼容语义。组件根据 `embedded` 条件同时隐藏顶部返回与空状态创作按钮，不新增返回 callback；空状态文案改为在 Header 保存作品。
- `Toolbar.tsx` 删除旧 props 与 import，样式改为普通 flex 快速操作条；保留现有上传/录音能力降级文案和错误 alerts。
- `MixerPanel.tsx` 删除重复 owner；新增 `masterVolume`/`onMasterVolume`/`tonePreset`/`onAllTonePreset`，主音量 range 为 0..1 step .05，全部音色 select 枚举现有 TONE_PRESETS。

- [ ] **Step 8: 接入 Workbench 并删除双播放状态**

- `View` 只使用 Header 的三项；旧 projects hash/saved view 在初始化时映射 workspace，并用初始 `projectsOpen` 打开内部作品库。删除 projects 早退与 `GRID.projects`。
- 顶部调用 `const playback = usePlaybackController(project, score?.time_sig.beats ?? 4, callbacks)`；callbacks 通过 ref 读取最新 follow/trainer/loop 状态。开始播放时沿用现有 `loopFollowSnapshot` 记录 hits/misses；`onLoop` 接管原 `playScore.onEnd` 中训练器完成与变速逻辑，保持“未在跟弹或至少新增 hit 且 misses 不增”的判定，不重置快照；自然 `onEnd` 只清空临时跟随快照，不伪造 loop 完成。
- `handlePlay`：playing→`playback.pause()`；paused→`playback.resume()`；其他→`void playback.play(playback.state.tick)`。`handleStop` 只调用 `playback.stop()` 并清临时状态。快捷键 actions.current.play 指向该函数。
- `applyMixer/applyPreset` 更新 projectRef/state/repository 后调用 `playback.applyProject(next)`；`handleTonePreset` 对全部 project tracks 生成 next 并走同一路径。主音量仍调用现有 `setVolume`，它是采样试听链共享设置，不另建时钟。
- `applyEdit/undo/redo/handleMeterChange/changeInstrument/beginProjectReplacement/restoreProject` 在修改前 `playback.stop()`。上传 refetch 的开始与成功替换同样 stop；来源切换继续使用 Task 2 的新项目身份逻辑。
- `displayNotes` 使用 `playback.active?.notes`，`ensembleNotes` 使用 `playback.active?.byKind`；follow.current 覆盖保持不变。`playheadBeats` 与 waveform 采用 tick/seconds 转换，不再读取 isPlaying/ensemblePlaying/startSec/playhead。
- `loopRange` 变更把 `loopBounds` 的秒边界经 `secondsToTick` 转 tick；只有现有 `loop` 开关为 true 时才调用 `playback.setLoop(convertedRange)`，否则传 null。开关与区间变更都即时调用 setLoop，`loop` 布尔由 `state.loop !== null` 派生；保留 `PracticePanel` 现有 props，训练器/跟弹判定算法不改。
- workspace 的 panels 使用 `<WorkspaceHome ...>`，onOpenMixer 切到 score；learn 的 sidebar 列真实 `project.tracks` 名称/kind/mixer 状态，stage/score/feedback 使用原有真实组件；camera 插明确未启用格，节拍器开关只放在学习练习控制区。score 的 editorPanels 保留 EditPanel/FingeringPanel/ComposePanel/MixerPanel，workspace 不渲染 MixerPanel。
- 所有页面 transport 均为 `<TransportBar controller={playback} />`；Toolbar 只出现在 WorkspaceHome。保存仍只走 Task 2 repository 与 Header。

- [ ] **Step 9: 运行 3B GREEN、类型检查与相关旧测试**

Run: `npm --prefix "F:/自动编码器/web" test -- src/features/playback src/features/projects/WorkspaceHome.test.tsx src/features/learning/LearningWorkspace.test.tsx src/components/Header.test.tsx src/components/AppShell.test.tsx src/components/Toolbar.test.tsx src/components/MixerPanel.test.tsx src/components/ProjectsView.test.tsx`

Expected: 全部通过；日志 `F:/tmp/chuangyue-3-task3b-green.log`。再运行 `npm --prefix "F:/自动编码器/web" run build`，日志 `F:/tmp/chuangyue-3-task3b-build.log`。若既有测试依赖已删除 props，更新的是本任务列出的测试文件，不得用 `as any` 或保留废弃入口掩盖类型错误。

- [ ] **Step 10: 真实浏览器 Hook 与金路径验收**

使用当前源码 Vite 与真实 Chrome，不以静态 markup 代替 Hook 验收。记录每个动作前后 DOM/状态探针、console/network 和截图：

1. 工作台加载《茉莉花》，只有一个 `aria-label="共享播放器"`；播放后切到乐谱编辑，同一 DOM 控件保持 playing 且 tick 连续增长。
2. 暂停至少 2 秒，tick 不变；恢复后 tick 从原值继续，不重播起点。
3. seek 到明确 tick，确认旧事件不发声；用音频采样调用计数/时间戳与可见 tick 共同验证，不凭截图推断发声。
4. 切到学习模式，五个语义区域各一个，作品库/编辑工具不出现，TransportBar 仍一个且状态连续。
5. 在学习模式练习控制区开启 metronome、设置 3/4 或 4/4，验证 C6/C5 顺序与 tempoMap 中段调度；关闭后新调度无 click；workspace/score 的全局 TransportBar 不出现节拍器开关。
6. 设置练习 loop 与 0.75×，跨循环边界后位置回到 loop.startTick，rate/loop/metronome 保留，训练器 onLoop 只触发一次。
7. 播放中切到乐谱编辑，通过 MixerPanel 取消初始静音轨，后续真实事件可发声；修改音符后 transport 先 stopped，不允许旧事件继续；工作台只保留混音入口，不出现 MixerPanel。
8. 作品库从工作台内部打开，搜索/排序/打开/删除可用；旧 `view=projects` 深链回到 workspace 且作品库可见。
9. 390px 与桌面视口分别验证三页，`document.documentElement.scrollWidth <= innerWidth`；键盘 Space/Ctrl+S 与所有按钮有可访问名称。
10. 摄像头区域明确未启用，不请求摄像头权限、不显示假的识别结果。

截图优先保存到 `F:/tmp/chuangyue-3-p0-browser/`；若工具 workspace-root 策略拒绝持久路径，记录拒绝与 inline 检查，不绕过、不声称 PNG 已落盘。完整动作与输出日志 `F:/tmp/chuangyue-3-task3-browser.log`。

- [ ] **Step 11: 变异、全量回归与范围核对**

至少执行以下单点变异，每次目标测试必须失败并在 finally 恢复精确字节：

- Header 恢复第四个顶级入口→Header 测试失败。
- AppShell learn 复用 workspace DOM 或重复 transport→AppShell 测试失败。
- Toolbar 恢复播放/速度或 fixed dock→Toolbar 测试失败。
- MixerPanel 恢复保存/合奏入口→MixerPanel 测试失败。
- `projectDurationTick` 忽略最后一个 rest→纯逻辑测试失败。
- seek 不钳制或空项目返回伪 1→纯逻辑测试失败。
- `stop()` 清空 metronome/loop/rate→3A 测试失败。
- 点击恒用 C5 或恒按 4 拍重音→3A 测试失败。
- 去掉 onLoop generation 检查→3A 测试失败。

运行全量测试、生产构建、`git diff --check`、`git status --short`，完整日志 `F:/tmp/chuangyue-3-p0-final-regression.log`。报告只声明当前运行实测结果；真实设备听感、摄像头识别、后续编辑器事务与角色动画仍为 not-run。禁止 commit/push/reset/clean/stash/checkout 破坏性操作，保留全部无关 dirty/untracked。

---

## 后续独立计划

P0 完成后分别编写并执行：

1. `2026-11-27-chuangyue-3-editor-learning.md`：五线谱点选、多轨编辑事务、共享学习时钟、仿真乐器输入。
2. `2026-11-27-chuangyue-3-camera-coach.md`：MediaPipe 直接依赖、自托管模型/WASM、Worker、摄像头/麦克风生命周期与隐私验收。
3. `2026-11-27-chuangyue-3-character-pilot.md`：紫发吉他手 2.5D MusicEvent 驱动与暂停/seek/loop 验收。

以上计划未完成前，不把摄像头、真实识别、骨骼 3D 或角色事件驱动标记为已实现。
