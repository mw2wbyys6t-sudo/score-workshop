// IndexedDB 项目持久化（docs/VIRTUAL_BAND_ARCHITECTURE.md §4.5 第一阶段）。
// 纯 wrapper：依赖注入 IDBFactory 便于单测 mock；保存/恢复均经 validateMusicProject
// 校验版本、轨道引用、事件 ID、tick 范围与 mixer 值，损坏数据明确报错不静默接受。
import { validateMusicProject, type MusicProject } from "./musicIr";

export interface ProjectSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface ProjectDbDependencies {
  indexedDB?: IDBFactory;
  dbName?: string;
}

export interface ProjectDb {
  save(project: MusicProject): Promise<void>;
  load(id: string): Promise<MusicProject | null>;
  list(): Promise<ProjectSummary[]>;
  remove(id: string): Promise<void>;
}

const DB_NAME = "score-workshop-projects";
const STORE = "projects";
const DB_VERSION = 1;

export function createProjectDb(deps: ProjectDbDependencies = {}): ProjectDb {
  const dbName = deps.dbName ?? DB_NAME;
  let dbPromise: Promise<IDBDatabase> | null = null;

  const openDb = (): Promise<IDBDatabase> => {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const factory = deps.indexedDB ?? globalThis.indexedDB;
      if (!factory) {
        reject(new Error("当前环境不支持 IndexedDB"));
        return;
      }
      let request: IDBOpenDBRequest;
      try {
        request = factory.open(dbName, DB_VERSION);
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB 打开失败"));
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
    return dbPromise;
  };

  const withStore = async <T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await openDb();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = fn(tx.objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB 操作失败"));
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB 事务失败"));
    });
  };

  return {
    async save(project) {
      const errors = validateMusicProject(project);
      if (errors.length > 0) throw new Error(`项目数据无效：${errors.join("；")}`);
      await withStore("readwrite", (store) => store.put(project));
    },
    async load(id) {
      const value = await withStore<unknown>("readonly", (store) => store.get(id));
      if (value === undefined || value === null) return null;
      const errors = validateMusicProject(value);
      if (errors.length > 0) throw new Error(`项目数据无效：${errors.join("；")}`);
      return value as MusicProject;
    },
    async list() {
      const all = await withStore<unknown[]>("readonly", (store) => store.getAll());
      return all
        .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
        .map((item) => ({
          id: typeof item.id === "string" ? item.id : "",
          title: typeof item.title === "string" ? item.title : "",
          updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : "",
        }));
    },
    async remove(id) {
      await withStore("readwrite", (store) => store.delete(id));
    },
  };
}

let defaultDb: ProjectDb | undefined;
export function getProjectDb(): ProjectDb {
  return (defaultDb ??= createProjectDb());
}

export function saveProjectToDb(project: MusicProject): Promise<void> {
  return getProjectDb().save(project);
}
export function loadProjectFromDb(id: string): Promise<MusicProject | null> {
  return getProjectDb().load(id);
}
export function listDbProjects(): Promise<ProjectSummary[]> {
  return getProjectDb().list();
}
export function removeDbProject(id: string): Promise<void> {
  return getProjectDb().remove(id);
}