import { describe, expect, it } from "vitest";
import { createProjectDb } from "./projectDb";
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
  onupgradeneeded?: ((ev: { oldVersion: number; newVersion: number }) => void) | null;
}

function fakeReq(): FakeReq {
  return { result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
}

export function createFakeIndexedDB() {
  const databases = new Map<string, { version: number; stores: Map<string, Map<string, unknown>> }>();

  function makeStore(map: Map<string, unknown>, keyPath: string) {
    const op = (fn: () => unknown): FakeReq => {
      const req = fakeReq();
      setTimeout(() => {
        try {
          req.result = fn();
          req.onsuccess?.({ target: req });
        } catch (error) {
          req.error = error as Error;
          req.onerror?.({ target: req });
        }
      }, 0);
      return req;
    };
    const keyOf = (value: unknown) => (value as Record<string, unknown>)[keyPath] as string;
    return {
      put: (value: unknown) => op(() => { map.set(keyOf(value), structuredClone(value)); return keyOf(value); }),
      get: (key: string) => op(() => (map.has(key) ? structuredClone(map.get(key)) : undefined)),
      getAll: () => op(() => [...map.values()].map((value) => structuredClone(value))),
      delete: (key: string) => op(() => { map.delete(key); return undefined; }),
    };
  }

  function makeDb(db: { version: number; stores: Map<string, Map<string, unknown>> }) {
    return {
      objectStoreNames: { contains: (name: string) => db.stores.has(name) },
      createObjectStore: (name: string, opts: { keyPath: string }) => {
        const store = new Map<string, unknown>();
        db.stores.set(name, store);
        return makeStore(store, opts.keyPath);
      },
      transaction: (name: string) => {
        const store = db.stores.get(name);
        if (!store) throw new Error(`no store ${name}`);
        return {
          oncomplete: null as (() => void) | null,
          onerror: null as (() => void) | null,
          objectStore: () => makeStore(store, "id"),
        };
      },
      close: () => {},
    };
  }

  const factory = {
    open: (name: string, version = 1): FakeReq => {
      const req = fakeReq();
      setTimeout(() => {
        let db = databases.get(name);
        if (!db) {
          db = { version: 0, stores: new Map() };
          databases.set(name, db);
        }
        if (version > db.version) {
          const oldVersion = db.version;
          db.version = version;
          req.result = makeDb(db);
          req.onupgradeneeded?.({ oldVersion, newVersion: version });
        }
        req.result = makeDb(db);
        req.onsuccess?.({ target: req });
      }, 0);
      return req;
    },
  };

  return { factory: factory as unknown as IDBFactory, databases };
}

describe("projectDb", () => {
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

  it("propagates open failures", async () => {
    const factory = {
      open: () => {
        const req = fakeReq();
        setTimeout(() => {
          req.error = new Error("quota");
          req.onerror?.({ target: req });
        }, 0);
        return req;
      },
    } as unknown as IDBFactory;
    const db = createProjectDb({ indexedDB: factory });
    await expect(db.save(sampleProject())).rejects.toThrow(/quota/);
  });

  it("fails clearly when IndexedDB is unavailable", async () => {
    const db = createProjectDb({ indexedDB: undefined as unknown as IDBFactory });
    await expect(db.save(sampleProject())).rejects.toThrow(/IndexedDB/);
  });
});