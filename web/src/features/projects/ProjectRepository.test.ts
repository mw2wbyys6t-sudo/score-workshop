import { describe, expect, it, vi } from "vitest";
import { createProjectRepository } from "./ProjectRepository";
import { mergeProjectView, deriveProjectView } from "./mergeProjectView";
import type { ProjectDb } from "../../lib/projectDb";
import { LEGACY_MIGRATION_KEY } from "../../lib/projectStorage";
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
  const markers = new Map<string, string>();
  return {
    async save(project) { projects.set(project.id, structuredClone(project)); },
    async load(id) { const value = projects.get(id); return value ? structuredClone(value) : null; },
    async list() { return [...projects.values()].map(({ id, title, updatedAt }) => ({ id, title, updatedAt })); },
    async remove(id) { projects.delete(id); },
    async readMigrationMarker(key) { return markers.get(key) ?? null; },
    async commitMigration(project, marker) {
      projects.set(project.id, structuredClone(project));
      markers.set(marker.key, marker.fingerprint);
    },
  };
}

it("commits migration project and marker durably before a delayed remote mirror", async () => {
  const local = fakeLocalDb();
  let releaseRemote!: () => void;
  let remoteStarted!: () => void;
  const started = new Promise<void>((resolve) => { remoteStarted = resolve; });
  const remoteDone = new Promise<void>((resolve) => { releaseRemote = resolve; });
  const repository = createProjectRepository({
    local,
    remote: {
      fetchProject: async () => null,
      postProject: async () => { remoteStarted(); await remoteDone; },
    },
  });
  const project = multiTrackProject();
  const committing = repository.commitLegacyMigration({ status: "ready", project, fingerprint: "raw-sha256" });
  await started;
  expect(await local.load(project.id)).toEqual(project);
  expect(await local.readMigrationMarker(LEGACY_MIGRATION_KEY)).toBe("raw-sha256");
  releaseRemote();
  await committing;
  expect(repository.getSaveState()).toEqual({ status: "saved", error: null, localSaved: true });
});

it("does not call the remote mirror when the atomic local migration aborts", async () => {
  const local = fakeLocalDb();
  local.commitMigration = vi.fn(async () => { throw new Error("transaction aborted"); });
  const postProject = vi.fn(async () => {});
  const repository = createProjectRepository({ local, remote: { fetchProject: async () => null, postProject } });
  await expect(repository.commitLegacyMigration({ status: "ready", project: multiTrackProject(), fingerprint: "raw-sha256" })).rejects.toThrow("transaction aborted");
  expect(await local.load("multi")).toBeNull();
  expect(await local.readMigrationMarker(LEGACY_MIGRATION_KEY)).toBeNull();
  expect(postProject).not.toHaveBeenCalled();
  expect(repository.getSaveState()).toMatchObject({ status: "error", localSaved: false });
});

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

it("invalidates a pending load when its project is removed before resolution", async () => {
  const backing = fakeLocalDb();
  const projectB = multiTrackProject();
  projectB.id = "B";
  await backing.save(projectB);
  let release!: (value: MusicProject | null) => void;
  const pending = new Promise<MusicProject | null>((resolve) => { release = resolve; });
  const local = { ...backing, load: vi.fn(() => pending) };
  const repository = createProjectRepository({ local });
  const loading = repository.load("B");
  const removing = repository.remove("B");
  release(projectB);
  expect(await loading).toBeNull();
  await removing;
  expect(repository.getSaveState()).not.toMatchObject({ status: "saved", localSaved: true });
  expect(await backing.load("B")).toBeNull();
});

it("lets a newer load invalidate older read publication independently of save versions", async () => {
  const backing = fakeLocalDb();
  const projectA = multiTrackProject();
  projectA.id = "A";
  await backing.save(projectA);
  let release!: (value: MusicProject | null) => void;
  const local = {
    ...backing,
    load: vi.fn()
      .mockImplementationOnce(() => new Promise<MusicProject | null>((resolve) => { release = resolve; }))
      .mockResolvedValue(null),
  };
  const repository = createProjectRepository({ local });
  const older = repository.load("A");
  const newer = repository.load("missing");
  await vi.waitFor(() => expect(local.load).toHaveBeenCalledTimes(1));
  release(projectA);
  expect(await older).toBeNull();
  expect(repository.getSaveState()).not.toMatchObject({ status: "saved", localSaved: true });
  expect(await newer).toBeNull();
});

it("cancels pending read publication without changing the current save state", async () => {
  const backing = fakeLocalDb();
  const projectA = multiTrackProject();
  projectA.id = "A";
  await backing.save(projectA);
  let release!: (value: MusicProject | null) => void;
  const pending = new Promise<MusicProject | null>((resolve) => { release = resolve; });
  const local = { ...backing, load: vi.fn(() => pending) };
  const repository = createProjectRepository({ local });
  repository.markDirty();
  const states: Array<{ status: string; error: string | null; localSaved: boolean }> = [];
  const unsubscribe = repository.subscribeSave((state) => states.push(state));
  const loading = repository.load("A");
  repository.cancelPendingReads();
  release(projectA);
  expect(await loading).toBeNull();
  expect(repository.getSaveState()).toEqual({ status: "dirty", error: null, localSaved: false });
  expect(states).toEqual([{ status: "dirty", error: null, localSaved: false }]);
  unsubscribe();
});

it("cancels a pending read failure without publishing its stale error", async () => {
  const backing = fakeLocalDb();
  let reject!: (error: unknown) => void;
  const pending = new Promise<MusicProject | null>((_resolve, rej) => { reject = rej; });
  const repository = createProjectRepository({ local: { ...backing, load: vi.fn(() => pending) } });
  repository.markDirty();
  const loading = repository.load("multi");
  repository.cancelPendingReads();
  reject(new Error("stale database failure"));
  expect(await loading).toBeNull();
  expect(repository.getSaveState()).toEqual({ status: "dirty", error: null, localSaved: false });
});

it("makes a newer save synchronously own reads and silently discard an older pending load", async () => {
  const backing = fakeLocalDb();
  const projectA = multiTrackProject();
  projectA.id = "A";
  projectA.title = "Edited A";
  const projectB = multiTrackProject();
  projectB.id = "B";
  projectB.title = "Pending B";
  await backing.save(projectB);
  let release!: (value: MusicProject | null) => void;
  const pending = new Promise<MusicProject | null>((resolve) => { release = resolve; });
  const local = { ...backing, load: vi.fn(() => pending), save: vi.fn(backing.save) };
  const repository = createProjectRepository({ local });
  const loading = repository.load("B");
  await vi.waitFor(() => expect(local.load).toHaveBeenCalledTimes(1));

  const saving = repository.save(projectA);
  expect(repository.getSaveState()).toEqual({ status: "saving", error: null, localSaved: false });
  expect(local.save).not.toHaveBeenCalled();
  release(projectB);

  expect(await loading).toBeNull();
  await saving;
  expect(repository.getSaveState()).toEqual({ status: "saved", error: null, localSaved: true });
  expect(await backing.load("A")).toEqual(projectA);
  expect(await backing.load("B")).toEqual(projectB);
});

it("keeps a newer save saving-to-saved transition when an older pending load rejects", async () => {
  const backing = fakeLocalDb();
  const projectA = multiTrackProject();
  projectA.id = "A";
  projectA.title = "Edited A";
  let reject!: (error: unknown) => void;
  const pending = new Promise<MusicProject | null>((_resolve, rej) => { reject = rej; });
  const local = { ...backing, load: vi.fn(() => pending) };
  const repository = createProjectRepository({ local });
  const loading = repository.load("B");
  await vi.waitFor(() => expect(local.load).toHaveBeenCalledTimes(1));

  const saving = repository.save(projectA);
  const saveStateAfterCall = repository.getSaveState();
  reject(new Error("stale local read failure"));

  expect(await loading).toBeNull();
  expect(repository.getSaveState()).toEqual(saveStateAfterCall);
  await saving;
  expect(repository.getSaveState()).toEqual({ status: "saved", error: null, localSaved: true });
  expect(await backing.load("A")).toEqual(projectA);
});

it("invalidates pending reads even when a newer save fails validation", async () => {
  const backing = fakeLocalDb();
  const projectB = multiTrackProject();
  projectB.id = "B";
  let release!: (value: MusicProject | null) => void;
  const pending = new Promise<MusicProject | null>((resolve) => { release = resolve; });
  const repository = createProjectRepository({ local: { ...backing, load: vi.fn(() => pending) } });
  const loading = repository.load("B");
  await Promise.resolve();
  const invalid = multiTrackProject();
  invalid.tracks[0].events[0].trackId = "missing-track";
  await expect(repository.save(invalid)).rejects.toThrow("项目数据无效");
  release(projectB);
  await expect(loading).resolves.toBeNull();
  expect(repository.getSaveState()).toMatchObject({ status: "error", localSaved: false });
});

it("invalidates pending reads even when a migration plan cannot be committed", async () => {
  const backing = fakeLocalDb();
  const projectB = multiTrackProject();
  projectB.id = "B";
  let release!: (value: MusicProject | null) => void;
  const pending = new Promise<MusicProject | null>((resolve) => { release = resolve; });
  const local = { ...backing, load: vi.fn(() => pending) };
  const repository = createProjectRepository({ local });
  const loading = repository.load("B");
  await vi.waitFor(() => expect(local.load).toHaveBeenCalledTimes(1));
  await expect(repository.commitLegacyMigration({ status: "invalid" })).rejects.toThrow("迁移计划不可提交");
  release(projectB);
  await expect(loading).resolves.toBeNull();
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

it("does not let a newer same-project load consume an invalidated remote cache write", async () => {
  const backing = fakeLocalDb();
  const stale = multiTrackProject();
  stale.title = "Stale Remote";
  const current = multiTrackProject();
  current.title = "Current Remote";
  let releaseCache!: () => void;
  let cacheStarted!: () => void;
  const cacheGate = new Promise<void>((resolve) => { releaseCache = resolve; });
  const started = new Promise<void>((resolve) => { cacheStarted = resolve; });
  let saves = 0;
  const local = {
    ...backing,
    save: vi.fn(async (value: MusicProject) => {
      saves += 1;
      if (saves === 1) {
        cacheStarted();
        await cacheGate;
      }
      await backing.save(value);
    }),
  };
  let fetches = 0;
  const repository = createProjectRepository({
    local,
    remote: {
      fetchProject: async () => ++fetches === 1 ? stale : current,
      postProject: async () => {},
    },
  });
  repository.markDirty();
  const states: Array<{ status: string; error: string | null; localSaved: boolean }> = [];
  const unsubscribe = repository.subscribeSave((state) => states.push(state));
  const older = repository.load("multi");
  await started;
  const newer = repository.load("multi");
  releaseCache();
  expect(await older).toBeNull();
  expect(states).toEqual([{ status: "dirty", error: null, localSaved: false }]);
  expect(await newer).toEqual(current);
  expect(fetches).toBe(2);
  expect(await backing.load("multi")).toEqual(current);
  expect(states).toEqual([
    { status: "dirty", error: null, localSaved: false },
    { status: "saved", error: null, localSaved: true },
  ]);
  unsubscribe();
});

it("bypasses an undeletable invalidated remote cache on the next load", async () => {
  const backing = fakeLocalDb();
  const stale = multiTrackProject();
  stale.title = "Stale Remote";
  const current = multiTrackProject();
  current.title = "Current Remote";
  let releaseCache!: () => void;
  let cacheStarted!: () => void;
  const cacheGate = new Promise<void>((resolve) => { releaseCache = resolve; });
  const started = new Promise<void>((resolve) => { cacheStarted = resolve; });
  let saves = 0;
  const local = {
    ...backing,
    save: vi.fn(async (value: MusicProject) => {
      saves += 1;
      if (saves === 1) {
        cacheStarted();
        await cacheGate;
      }
      await backing.save(value);
    }),
    remove: vi.fn(async () => { throw new Error("cache cleanup blocked"); }),
    load: vi.fn(backing.load),
  };
  let fetches = 0;
  const repository = createProjectRepository({
    local,
    remote: {
      fetchProject: async () => ++fetches === 1 ? stale : current,
      postProject: async () => {},
    },
  });
  const older = repository.load("multi");
  await started;
  const newer = repository.load("multi");
  releaseCache();
  expect(await older).toBeNull();
  expect(await newer).toEqual(current);
  expect(local.remove).toHaveBeenCalledTimes(1);
  expect(local.load).toHaveBeenCalledTimes(1);
});

it("clears an undeletable invalidated cache marker after an atomic migration succeeds", async () => {
  const backing = fakeLocalDb();
  const stale = multiTrackProject();
  stale.title = "Stale Remote";
  const migrated = multiTrackProject();
  migrated.title = "Migrated Local";
  let releaseCache!: () => void;
  let cacheStarted!: () => void;
  const cacheGate = new Promise<void>((resolve) => { releaseCache = resolve; });
  const started = new Promise<void>((resolve) => { cacheStarted = resolve; });
  let saves = 0;
  const local = {
    ...backing,
    save: vi.fn(async (value: MusicProject) => {
      saves += 1;
      if (saves === 1) {
        cacheStarted();
        await cacheGate;
      }
      await backing.save(value);
    }),
    remove: vi.fn(async () => { throw new Error("cache cleanup blocked"); }),
    load: vi.fn(backing.load),
  };
  let fetches = 0;
  const repository = createProjectRepository({
    local,
    remote: {
      fetchProject: async () => ++fetches === 1 ? stale : null,
      postProject: async () => {},
    },
  });
  const older = repository.load("multi");
  await started;
  const newer = repository.load("multi");
  releaseCache();
  expect(await older).toBeNull();
  expect(await newer).toBeNull();
  expect(local.remove).toHaveBeenCalledTimes(1);

  await repository.commitLegacyMigration({ status: "ready", project: migrated, fingerprint: "raw-sha256" });
  expect(await repository.load("multi")).toEqual(migrated);
  expect(fetches).toBe(2);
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
  const visibleEvent = nextView.tracks[0].events[0];
  if (visibleEvent.type !== "note") throw new Error("expected visible note event");
  visibleEvent.midi = 62;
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

it("adopts edited view metadata while preserving audio analysis", () => {
  const previous = multiTrackProject();
  previous.timeSig = { beats: 4, beat_type: 4 };
  previous.keyFifths = 0;
  previous.meterSource = "ir";
  previous.viewDivisions = 12;
  previous.durationSeconds = 10;
  previous.peaks = [0, 0.5, 1];
  previous.beatGrid = { beats: [0, 0.5], downbeats: [0] };
  const nextView = structuredClone(previous);
  nextView.timeSig = { beats: 3, beat_type: 4 };
  nextView.keyFifths = -2;
  nextView.meterSource = "user";
  nextView.viewDivisions = 24;
  const merged = mergeProjectView(previous, nextView);
  expect(merged).toMatchObject({
    timeSig: nextView.timeSig,
    keyFifths: -2,
    meterSource: "user",
    viewDivisions: 24,
    durationSeconds: 10,
    peaks: [0, 0.5, 1],
    beatGrid: { beats: [0, 0.5], downbeats: [0] },
  });
});

it("synchronizes authoritative tempo only for a same-source derivation", () => {
  const previous = multiTrackProject();
  const nextView = structuredClone(previous);
  nextView.tracks = [nextView.tracks[0]];
  nextView.tempoMap = [{ tick: 0, bpm: 132 }, { tick: 960, bpm: 140 }];
  nextView.markers = [];
  const derived = deriveProjectView(previous, nextView, { synchronizeTempo: true });
  expect(derived.tempoMap).toEqual(nextView.tempoMap);
  expect(derived.tracks.map((track) => track.id)).toEqual(["guitar", "piano"]);
  expect(derived.markers).toEqual(previous.markers);
  expect(deriveProjectView(previous, nextView).tempoMap).toEqual(previous.tempoMap);
});

it("adopts new track metadata when the instrument kind changes while retaining hidden tracks after reload", async () => {
  const previous = multiTrackProject();
  previous.tracks[0].mixer = { volume: 0.35, pan: 0.4, mute: true, solo: true };
  previous.tracks[0].tonePreset = "room";
  previous.tracks[0].source = { kind: "audio", ref: "authorized-source.wav" };
  const nextView = structuredClone(previous);
  nextView.updatedAt = "2026-11-28T00:00:00.000Z";
  nextView.tempoMap = [{ tick: 0, bpm: 132 }];
  nextView.tracks = [{
    ...structuredClone(nextView.tracks[0]),
    name: "Piano",
    kind: "piano",
    events: [{ id: "new-p1", type: "note", trackId: "guitar", tick: 0, durationTicks: 480, midi: 72, velocity: 90 }],
    mixer: defaultMixer(),
    tonePreset: "natural",
  }];
  delete nextView.tracks[0].source;
  const derived = deriveProjectView(previous, nextView, { synchronizeTempo: true });
  expect(derived.id).toBe(previous.id);
  expect(derived.updatedAt).toBe(nextView.updatedAt);
  expect(derived.tempoMap).toEqual(nextView.tempoMap);
  expect(derived.tracks.map((track) => track.id)).toEqual(["guitar", "piano"]);
  expect(derived.tracks[0]).toEqual(nextView.tracks[0]);
  expect(derived.tracks[0].source).toBeUndefined();
  expect(derived.tracks[1]).toEqual(previous.tracks[1]);
  const repository = createProjectRepository({ local: fakeLocalDb() });
  await repository.save(derived);
  expect(await repository.load(previous.id)).toEqual(derived);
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

it("derives an unrelated replacement without retaining old project identity or hidden tracks", () => {
  const previous = multiTrackProject();
  const replacement = structuredClone(previous);
  replacement.id = "replacement";
  replacement.title = "新谱面";
  replacement.tempoMap = [{ tick: 0, bpm: 75 }];
  replacement.markers = [];
  replacement.tracks = [replacement.tracks[0]];
  replacement.tracks[0].mixer = defaultMixer();
  replacement.tracks[0].tonePreset = "natural";
  delete replacement.tracks[0].source;

  expect(deriveProjectView(previous, replacement)).toEqual(replacement);
});

it("still preserves hidden tracks when deriving the current restored project", () => {
  const previous = multiTrackProject();
  const nextView = structuredClone(previous);
  nextView.tracks = [nextView.tracks[0]];
  expect(deriveProjectView(previous, nextView).tracks).toHaveLength(2);
});
