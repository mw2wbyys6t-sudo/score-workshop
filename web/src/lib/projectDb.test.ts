import { describe, expect, it } from "vitest";
import * as projectDb from "./projectDb";
import { createProjectDb, selectMostRecentProject } from "./projectDb";
import { musicalScoreToProject, type MusicProject } from "./musicIr";
import type { MusicalScore } from "../types";

const NOW = "2026-11-27T00:00:00.000Z";

function sampleProject(id = "proj-1"): MusicProject {
  const score: MusicalScore = {
    time_sig: { beats: 4, beat_type: 4 },
    key_fifths: 0,
    divisions: 12,
    meter_source: "user",
    parts: [{ id: "P1", name: "Guitar", measures: [{ number: 1, elements: [{ pitches: [60], duration_divisions: 48, note_type: "whole", dots: 0, is_rest: false, tie_start: false, tie_stop: false, chord: false, tuplet: null }] }] }],
  };
  return musicalScoreToProject(score, null, "guitar", { id, title: `项目 ${id}`, now: NOW }).project;
}

interface FakeReq {
  result?: unknown;
  error?: Error | null;
  onsuccess: ((ev: { target: FakeReq }) => void) | null;
  onerror: ((ev: { target: FakeReq }) => void) | null;
  onblocked?: ((ev: { target: FakeReq }) => void) | null;
  onupgradeneeded?: ((ev: { oldVersion: number; newVersion: number }) => void) | null;
}

function fakeReq(): FakeReq {
  return { result: undefined, error: null, onsuccess: null, onerror: null, onblocked: null, onupgradeneeded: null };
}

export function createFakeIndexedDB() {
  const databases = new Map<string, { version: number; stores: Map<string, Map<string, unknown>> }>();
  const controls = {
    hold: false,
    blockNextOpen: false,
    failNextOpen: false,
    abortNextAfterSuccess: false,
    failNextTransaction: null as Error | null,
    failNextPutStore: "",
    pending: [] as Array<() => void>,
  };
  const opened: Array<{ closeCount: number; onversionchange: (() => void) | null }> = [];

  function makeStore(
    map: Map<string, unknown>,
    keyPath: string,
    stage: (key: string, value: unknown, exists: boolean) => void,
    readStaged: (key: string) => { found: boolean; value: unknown } | undefined,
    storeName: string,
    afterSuccess: () => void = () => {},
    afterError: () => void = () => {},
  ) {
    const op = (fn: () => unknown, finish: (result: unknown) => void, request: FakeReq): FakeReq => {
      setTimeout(() => {
        try {
          const result = fn();
          request.result = result;
          finish(result);
          request.onsuccess?.({ target: request });
          afterSuccess();
        } catch (error) {
          request.error = error as Error;
          request.onerror?.({ target: request });
          afterError();
        }
      }, 0);
      return request;
    };
    const keyOf = (value: unknown) => (value as Record<string, unknown>)[keyPath] as string;
    return {
      put: (value: unknown) => {
        const req = fakeReq();
        if (controls.failNextPutStore === storeName) {
          controls.failNextPutStore = "";
          setTimeout(() => {
            req.error = new Error(`put failed: ${storeName}`);
            req.onerror?.({ target: req });
            afterError();
          }, 0);
          return req;
        }
        return op(() => {
          const key = keyOf(value);
          stage(key, structuredClone(value), true);
          return key;
        }, () => {}, req);
      },
      get: (key: string) => op(() => {
        const pending = readStaged(key);
        return pending?.found ? structuredClone(pending.value) : map.has(key) ? structuredClone(map.get(key)) : undefined;
      }, () => {}, fakeReq()),
      getAll: () => op(() => [...map.values()].map((value) => structuredClone(value)), () => {}, fakeReq()),
      delete: (key: string) => op(() => {
        stage(key, undefined, false);
        return undefined;
      }, () => {}, fakeReq()),
    };
  }

  function makeDb(db: { version: number; stores: Map<string, Map<string, unknown>> }) {
    const connection = { closeCount: 0, onversionchange: null as (() => void) | null };
    opened.push(connection);
    return {
      get closed() { return connection.closeCount > 0; },
      get onversionchange() { return connection.onversionchange; },
      set onversionchange(handler: (() => void) | null) { connection.onversionchange = handler; },
      objectStoreNames: { contains: (name: string) => db.stores.has(name) },
      createObjectStore: (name: string, opts: { keyPath: string }) => {
        const store = new Map<string, unknown>();
        db.stores.set(name, store);
        return makeStore(store, opts.keyPath, () => {}, () => undefined, name);
      },
      transaction: (storeOrNames: string | string[], _mode?: IDBTransactionMode) => {
        if (connection.closeCount > 0) throw new Error("InvalidStateError: database connection is closed");
        if (controls.failNextTransaction) {
          const error = controls.failNextTransaction;
          controls.failNextTransaction = null;
          throw error;
        }
        const names = Array.isArray(storeOrNames) ? storeOrNames : [storeOrNames];
        const staged = names.map((name) => {
          const store = db.stores.get(name);
          if (!store) throw new Error(`no store ${name}`);
          return { name, store, writes: new Map<string, { value: unknown; exists: boolean }>() };
        });
        let requestCount = 0;
        let completed = false;
        let aborted = false;
        const tx = {
          oncomplete: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onabort: null as (() => void) | null,
          error: null as Error | null,
          objectStore: (name: string) => {
            const entry = staged.find((item) => item.name === name);
            if (!entry) throw new Error(`no store ${name}`);
            return makeStore(entry.store, name === "projects" ? "id" : "key", (key, value, exists) => {
              entry.writes.set(key, { value, exists });
            }, (key) => {
              const write = entry.writes.get(key);
              return write ? { found: write.exists, value: write.value } : undefined;
            }, name, () => {
              if (controls.abortNextAfterSuccess) {
                controls.abortNextAfterSuccess = false;
                abort();
                return;
              }
              requestCount -= 1;
              if (requestCount === 0) scheduleComplete();
            }, () => abort());
          },
        };
        const abort = () => {
          if (completed || aborted) return;
          aborted = true;
          tx.error = new Error("transaction aborted");
          tx.onabort?.();
          tx.onerror?.();
        };
        const complete = () => {
          if (completed || aborted) return;
          completed = true;
          for (const entry of staged) for (const [key, write] of entry.writes) {
            if (write.exists) entry.store.set(key, structuredClone(write.value));
            else entry.store.delete(key);
          }
          tx.oncomplete?.();
        };
        const originalObjectStore = tx.objectStore;
        tx.objectStore = (name: string) => {
          const store = originalObjectStore(name);
          return new Proxy(store, {
            get(target, property, receiver) {
              const value = Reflect.get(target, property, receiver);
              if (typeof value !== "function") return value;
              return (...args: unknown[]) => {
                requestCount += 1;
                return value(...args);
              };
            },
          });
        };
        const scheduleComplete = () => {
          const run = () => {
            if (requestCount === 0) complete();
            else controls.pending.push(run);
          };
          if (controls.hold) controls.pending.push(run);
          else setTimeout(run, 0);
        };
        return tx;
      },
      close: () => { connection.closeCount += 1; },
    };
  }

  const factory = {
    open: (name: string, version = 1): FakeReq => {
      const req = fakeReq();
      setTimeout(() => {
        if (controls.failNextOpen) {
          controls.failNextOpen = false;
          req.error = new Error("quota");
          req.onerror?.({ target: req });
          return;
        }
        let db = databases.get(name);
        if (!db) {
          db = { version: 0, stores: new Map() };
          databases.set(name, db);
        }
        const connection = makeDb(db);
        if (controls.blockNextOpen) {
          controls.blockNextOpen = false;
          req.result = connection;
          req.onblocked?.({ target: req });
          setTimeout(() => {
            if (version > db.version) {
              const oldVersion = db.version;
              db.version = version;
              req.onupgradeneeded?.({ oldVersion, newVersion: version });
            }
            req.onsuccess?.({ target: req });
          }, 5);
          return;
        }
        if (version > db.version) {
          const oldVersion = db.version;
          db.version = version;
          req.result = connection;
          req.onupgradeneeded?.({ oldVersion, newVersion: version });
        }
        req.result = connection;
        req.onsuccess?.({ target: req });
      }, 0);
      return req;
    },
  };

  return {
    factory: factory as unknown as IDBFactory,
    databases,
    controls,
    opened,
    release() {
      controls.hold = false;
      const pending = controls.pending.splice(0);
      pending.forEach((finish) => finish());
    },
  };
}

describe("projectDb", () => {
  it("filters by title and sorts by updated time or title", () => {
    expect(projectDb.filterAndSortProjects).toBeTypeOf("function");
    const projects = [
      { id: "a", title: "夜曲", updatedAt: "2026-11-20T08:00:00.000Z" },
      { id: "b", title: "茉莉花练习", updatedAt: "2026-11-27T08:00:00.000Z" },
      { id: "c", title: "茉莉花变奏", updatedAt: "2026-11-25T08:00:00.000Z" },
    ];
    expect(projectDb.filterAndSortProjects(projects, "", "updated").map((p) => p.id)).toEqual(["b", "c", "a"]);
    expect(projectDb.filterAndSortProjects(projects, "茉莉", "title").map((p) => p.id)).toEqual(["c", "b"]);
    expect(projectDb.filterAndSortProjects(projects, "不存在", "updated")).toEqual([]);
  });

  it("selects the most recently updated project independent of list order", () => {
    const items = [
      { id: "old", title: "旧", updatedAt: "2026-11-20T08:00:00.000Z" },
      { id: "new", title: "新", updatedAt: "2026-11-29T08:00:00.000Z" },
      { id: "middle", title: "中", updatedAt: "2026-11-25T08:00:00.000Z" },
    ];
    expect(selectMostRecentProject(items)?.id).toBe("new");
    expect(selectMostRecentProject([])).toBeNull();
  });

  it("preserves optional view metadata, duration, peaks and beat grid", async () => {
    const { factory } = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: factory });
    const project = {
      ...sampleProject(),
      timeSig: { beats: 5, beat_type: 8 },
      keyFifths: -3,
      meterSource: "user",
      viewDivisions: 24,
      durationSeconds: 12.5,
      peaks: [0, 0.5, 1],
      beatGrid: { beats: [0, 0.5], downbeats: [0] },
    };
    await db.save(project);
    expect(await db.load(project.id)).toEqual(project);
  });

  it("does not report save success until the transaction completes", async () => {
    const fake = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: fake.factory });
    fake.controls.hold = true;
    let settled = false;
    const saving = db.save(sampleProject()).then(() => { settled = true; });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(settled).toBe(false);
    fake.release();
    await saving;
    expect(settled).toBe(true);
  });

  it("rejects a save whose request succeeds but transaction aborts", async () => {
    const fake = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: fake.factory });
    fake.controls.abortNextAfterSuccess = true;
    await expect(db.save(sampleProject())).rejects.toThrow(/abort|事务/);
    expect(await db.load(sampleProject().id)).toBeNull();
  });

  it("atomically commits a migrated project and its durable fingerprint", async () => {
    const { factory } = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: factory });
    const project = sampleProject("legacy");
    await db.commitMigration(project, { key: "migration", fingerprint: "abc123" });
    expect(await db.load(project.id)).toEqual(project);
    expect(await db.readMigrationMarker("migration")).toBe("abc123");
  });

  it("rolls back both migration writes when the transaction aborts after request success", async () => {
    const fake = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: fake.factory });
    fake.controls.abortNextAfterSuccess = true;
    await expect(db.commitMigration(sampleProject("legacy"), { key: "migration", fingerprint: "abc123" })).rejects.toThrow(/abort|事务/);
    expect(await db.load("legacy")).toBeNull();
    expect(await db.readMigrationMarker("migration")).toBeNull();
  });

  it("rolls back the project when the migration marker write fails", async () => {
    const fake = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: fake.factory });
    fake.controls.failNextPutStore = "metadata";
    await expect(db.commitMigration(sampleProject("legacy"), { key: "migration", fingerprint: "abc123" })).rejects.toThrow(/put failed|abort|事务/);
    expect(await db.load("legacy")).toBeNull();
    expect(await db.readMigrationMarker("migration")).toBeNull();
  });

  it("preserves version-1 projects while adding the metadata store", async () => {
    const fake = createFakeIndexedDB();
    const project = sampleProject("existing");
    fake.databases.set("score-workshop-projects", {
      version: 1,
      stores: new Map([["projects", new Map([[project.id, project]])]]),
    });
    const db = createProjectDb({ indexedDB: fake.factory });
    expect(await db.load(project.id)).toEqual(project);
    expect(await db.readMigrationMarker("migration")).toBeNull();
    expect(fake.databases.get("score-workshop-projects")?.version).toBe(2);
  });

  it("saves and restores a MusicProject unchanged", async () => {
    const { factory } = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: factory });
    const project = sampleProject();
    await db.save(project);
    const restored = await db.load(project.id);
    expect(restored).toEqual(project);
  });

  it("returns null for a missing project", async () => {
    const { factory } = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: factory });
    expect(await db.load("nope")).toBeNull();
  });

  it("rejects an invalid project before writing", async () => {
    const { factory, databases } = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: factory });
    const bad = { ...sampleProject(), ppq: 96 } as unknown as MusicProject;
    await expect(db.save(bad)).rejects.toThrow(/ppq/);
    expect(databases.size).toBe(0);
  });

  it("rejects corrupted stored data on restore instead of silently accepting", async () => {
    const { factory, databases } = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: factory });
    await db.save(sampleProject());
    const store = databases.get("score-workshop-projects")!.stores.get("projects")!;
    store.set("proj-1", { schemaVersion: 99, id: "proj-1" });
    await expect(db.load("proj-1")).rejects.toThrow(/无效/);
  });

  it("lists saved project summaries and removes projects", async () => {
    const { factory } = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: factory });
    await db.save(sampleProject("a"));
    await db.save(sampleProject("b"));
    const list = await db.list();
    expect(list.map((p) => p.id).sort()).toEqual(["a", "b"]);
    expect(list[0]).toMatchObject({ title: expect.any(String), updatedAt: NOW });
    await db.remove("a");
    expect(await db.load("a")).toBeNull();
    expect((await db.list()).map((p) => p.id)).toEqual(["b"]);
  });

  it("overwrites an existing project on save", async () => {
    const { factory } = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: factory });
    await db.save(sampleProject());
    const updated = { ...sampleProject(), title: "新标题" };
    await db.save(updated);
    expect((await db.load(updated.id))!.title).toBe("新标题");
    expect(await db.list()).toHaveLength(1);
  });

  it("rejects a blocked open clearly, closes its late connection, and retries", async () => {
    const fake = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: fake.factory });
    fake.controls.blockNextOpen = true;
    await expect(db.list()).rejects.toThrow(/阻塞|其他.*标签页/);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fake.opened[0]?.closeCount).toBe(1);
    await db.save(sampleProject("after-block"));
    expect(await db.load("after-block")).toEqual(sampleProject("after-block"));
    expect(fake.opened).toHaveLength(2);
  });

  it("closes on versionchange, fails clearly on the dead connection, and reopens", async () => {
    const fake = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: fake.factory });
    await db.save(sampleProject("before-upgrade"));
    const loading = db.load("before-upgrade");
    fake.opened[0]?.onversionchange?.();
    expect(fake.opened[0]?.closeCount).toBe(1);
    await expect(loading).rejects.toThrow(/关闭|重试/);
    expect(await db.load("before-upgrade")).toEqual(sampleProject("before-upgrade"));
    expect(fake.opened).toHaveLength(2);
  });

  it("preserves a non-closed transaction construction cause, closes the discarded connection, and retries", async () => {
    const fake = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: fake.factory });
    await db.save(sampleProject("before-transaction-error"));
    const original = new Error("NotFoundError: metadata object store is missing");
    fake.controls.failNextTransaction = original;

    const failure = await db.readMigrationMarker("migration").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toContain(original.message);
    expect((failure as Error & { cause?: unknown }).cause).toBe(original);
    expect(fake.opened[0]?.closeCount).toBe(1);
    expect(await db.readMigrationMarker("migration")).toBeNull();
    expect(fake.opened).toHaveLength(2);
    expect(fake.opened[1]?.closeCount).toBe(0);
  });

  it("keeps a newer pending open when an older connection fails its transaction", async () => {
    const fake = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: fake.factory });
    await db.save(sampleProject("before-upgrade"));
    const first = db.load("before-upgrade");
    const firstRejection = expect(first).rejects.toThrow(/关闭|重试/);
    fake.opened[0]?.onversionchange?.();
    const second = db.load("before-upgrade");
    await Promise.resolve();
    const third = db.load("before-upgrade");
    await firstRejection;
    expect(await second).toEqual(sampleProject("before-upgrade"));
    expect(await third).toEqual(sampleProject("before-upgrade"));
    expect(fake.opened).toHaveLength(2);
    expect(fake.opened[1]?.closeCount).toBe(0);
  });

  it("retries after an open failure instead of caching the rejection", async () => {
    const fake = createFakeIndexedDB();
    const db = createProjectDb({ indexedDB: fake.factory });
    fake.controls.failNextOpen = true;
    await expect(db.list()).rejects.toThrow(/quota/);
    await db.save(sampleProject("after-open-error"));
    expect(await db.load("after-open-error")).toEqual(sampleProject("after-open-error"));
    expect(fake.opened).toHaveLength(1);
  });

  it("fails clearly when IndexedDB is unavailable", async () => {
    const db = createProjectDb({ indexedDB: undefined as unknown as IDBFactory });
    await expect(db.save(sampleProject())).rejects.toThrow(/IndexedDB/);
  });
});