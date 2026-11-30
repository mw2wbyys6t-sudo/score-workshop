// IndexedDB 项目持久化（docs/VIRTUAL_BAND_ARCHITECTURE.md §4.5 第一阶段）。
// 纯 wrapper：依赖注入 IDBFactory 便于单测 mock；保存/恢复均经 validateMusicProject
// 校验版本、轨道引用、事件 ID、tick 范围与 mixer 值，损坏数据明确报错不静默接受。
import { validateMusicProject, type MusicProject } from "./musicIr";

export interface ProjectSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export type ProjectSort = "updated" | "title";

export function filterAndSortProjects(
  projects: ProjectSummary[],
  query: string,
  sort: ProjectSort,
): ProjectSummary[] {
  const needle = query.trim().toLocaleLowerCase("zh-CN");
  return projects
    .filter((project) => project.title.toLocaleLowerCase("zh-CN").includes(needle))
    .sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title, "zh-CN");
      const aTime = Date.parse(a.updatedAt);
      const bTime = Date.parse(b.updatedAt);
      return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
    });
}

export function selectMostRecentProject(projects: ProjectSummary[]): ProjectSummary | null {
  let latest: ProjectSummary | null = null;
  let latestTime = Number.NEGATIVE_INFINITY;
  for (const project of projects) {
    const parsed = Date.parse(project.updatedAt);
    const time = Number.isFinite(parsed) ? parsed : 0;
    if (!latest || time > latestTime) {
      latest = project;
      latestTime = time;
    }
  }
  return latest;
}

export interface ProjectDbDependencies {
  indexedDB?: IDBFactory;
  dbName?: string;
}

export interface LegacyMigrationMarker {
  key: string;
  fingerprint: string;
}

export interface ProjectDb {
  save(project: MusicProject): Promise<void>;
  load(id: string): Promise<MusicProject | null>;
  list(): Promise<ProjectSummary[]>;
  remove(id: string): Promise<void>;
  readMigrationMarker(key: string): Promise<string | null>;
  commitMigration(project: MusicProject, marker: LegacyMigrationMarker): Promise<void>;
}

const DB_NAME = "score-workshop-projects";
const STORE = "projects";
const METADATA_STORE = "metadata";
const DB_VERSION = 2;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createProjectDb(deps: ProjectDbDependencies = {}): ProjectDb {
  const dbName = deps.dbName ?? DB_NAME;
  let dbPromise: Promise<IDBDatabase> | null = null;

  const openDb = (): Promise<IDBDatabase> => {
    if (dbPromise) return dbPromise;
    let pending!: Promise<IDBDatabase>;
    pending = new Promise<IDBDatabase>((resolve, reject) => {
      const factory = deps.indexedDB ?? globalThis.indexedDB;
      if (!factory) {
        reject(new Error("当前环境不支持 IndexedDB"));
        return;
      }
      let settled = false;
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        reject(error instanceof Error ? error : new Error(String(error)));
      };
      let request: IDBOpenDBRequest;
      try {
        request = factory.open(dbName, DB_VERSION);
      } catch (error) {
        fail(error);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
        if (!db.objectStoreNames.contains(METADATA_STORE)) db.createObjectStore(METADATA_STORE, { keyPath: "key" });
      };
      request.onblocked = () => fail(new Error("IndexedDB 升级被其他标签页阻塞，请关闭其他使用本站点的页面后重试"));
      request.onerror = () => fail(request.error ?? new Error("IndexedDB 打开失败"));
      request.onsuccess = () => {
        const db = request.result;
        if (settled) {
          db.close();
          return;
        }
        settled = true;
        db.onversionchange = () => {
          db.close();
          if (dbPromise === pending) dbPromise = null;
        };
        resolve(db);
      };
    });
    dbPromise = pending;
    pending.catch(() => {
      if (dbPromise === pending) dbPromise = null;
    });
    return pending;
  };

  const withTransaction = async <T>(
    stores: string[],
    mode: IDBTransactionMode,
    fn: (tx: IDBTransaction) => IDBRequest<T> | IDBRequest<T>[] | void,
  ): Promise<T> => {
    const opening = openDb();
    const db = await opening;
    return new Promise<T>((resolve, reject) => {
      let tx: IDBTransaction;
      try {
        tx = db.transaction(stores, mode);
      } catch (error) {
        const closed = error instanceof Error
          && (error.name === "InvalidStateError" || /connection is closed|连接已关闭/i.test(error.message));
        if (dbPromise === opening) {
          dbPromise = null;
          if (!closed) db.close();
        }
        if (closed) {
          reject(new Error("IndexedDB 连接已关闭，请重试"));
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        const failure = new Error(`IndexedDB 事务创建失败：${message}`);
        (failure as Error & { cause?: unknown }).cause = error;
        reject(failure);
        return;
      }
      let result: T | undefined;
      let settled = false;
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        reject(error instanceof Error ? error : new Error(String(error)));
      };
      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        resolve(result as T);
      };
      tx.onerror = () => fail(tx.error ?? new Error("IndexedDB 事务失败"));
      tx.onabort = () => fail(tx.error ?? new Error("IndexedDB 事务已中止"));
      try {
        const requests = fn(tx);
        const pending = requests ? (Array.isArray(requests) ? requests : [requests]) : [];
        pending.forEach((request, index) => {
          request.onsuccess = () => { if (index === 0) result = request.result; };
          request.onerror = () => fail(request.error ?? new Error("IndexedDB 操作失败"));
        });
      } catch (error) {
        fail(error);
        tx.abort();
      }
    });
  };

  const withStore = <T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
    withTransaction([STORE], mode, (tx) => fn(tx.objectStore(STORE)));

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
    async readMigrationMarker(key) {
      const value = await withTransaction<unknown>([METADATA_STORE], "readonly", (tx) => tx.objectStore(METADATA_STORE).get(key));
      if (value === undefined || value === null) return null;
      if (!isRecord(value) || typeof value.fingerprint !== "string") throw new Error("迁移标记数据无效");
      return value.fingerprint;
    },
    async commitMigration(project, marker) {
      const errors = validateMusicProject(project);
      if (errors.length > 0) throw new Error(`项目数据无效：${errors.join("；")}`);
      if (!marker.key || !marker.fingerprint) throw new Error("迁移标记数据无效");
      await withTransaction([STORE, METADATA_STORE], "readwrite", (tx) => [
        tx.objectStore(STORE).put(project),
        tx.objectStore(METADATA_STORE).put({ key: marker.key, fingerprint: marker.fingerprint }),
      ]);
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