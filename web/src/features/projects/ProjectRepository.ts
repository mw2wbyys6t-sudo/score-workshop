import { validateMusicProject, type MusicProject } from "../../lib/musicIr";
import type { ProjectDb, ProjectSummary } from "../../lib/projectDb";
import { LEGACY_MIGRATION_KEY, type LegacyMigrationPlan } from "../../lib/projectStorage";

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
  commitLegacyMigration(plan: LegacyMigrationPlan): Promise<void>;
  cancelPendingReads(): void;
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

/** IndexedDB 是保存权威；远端仅镜像。所有读写按调用顺序串行。 */
export function createProjectRepository(deps: ProjectRepositoryDependencies): ProjectRepository {
  let saveState: ProjectSaveState = { status: "clean", error: null, localSaved: false };
  let version = 0;
  let readGeneration = 0;
  const invalidatedRemoteCaches = new Set<string>();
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
  const discardInvalidatedRemoteCache = async (id: string) => {
    invalidatedRemoteCaches.add(id);
    try {
      await deps.local.remove(id);
      invalidatedRemoteCaches.delete(id);
    } catch {
      // 删除失败时保留标记，后续同 ID 读取不得把失效响应当作本地权威。
    }
  };

  return {
    async save(project) {
      readGeneration += 1;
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
          invalidatedRemoteCaches.delete(project.id);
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

    async commitLegacyMigration(plan) {
      readGeneration += 1;
      if (plan.status !== "ready") throw new Error("迁移计划不可提交");
      try {
        assertValidProject(plan.project);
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
          await deps.local.commitMigration(plan.project, { key: LEGACY_MIGRATION_KEY, fingerprint: plan.fingerprint });
          invalidatedRemoteCaches.delete(plan.project.id);
        } catch (error) {
          const message = `本地迁移失败：${errorMessage(error)}`;
          publishForVersion(currentVersion, { status: "error", error: message, localSaved: false });
          throw new Error(message);
        }
        try {
          await deps.remote?.postProject(plan.project);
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
      const expectedRead = ++readGeneration;
      const readIsCurrent = () => expectedRead === readGeneration;
      return enqueue(async () => {
        let local: MusicProject | null = null;
        if (!invalidatedRemoteCaches.has(id)) {
          try {
            local = await deps.local.load(id);
          } catch (error) {
            if (!readIsCurrent()) return null;
            return failLoad(expectedVersion, `本地读取失败：${errorMessage(error)}`);
          }
        }
        if (!readIsCurrent()) return null;
        if (local) {
          try {
            assertValidProject(local);
          } catch (error) {
            if (!readIsCurrent()) return null;
            return failLoad(expectedVersion, errorMessage(error));
          }
          if (!readIsCurrent()) return null;
          publishForVersion(expectedVersion, { status: "saved", error: null, localSaved: true });
          return local;
        }

        let remote: MusicProject | null;
        try {
          remote = await deps.remote?.fetchProject(id) ?? null;
        } catch (error) {
          if (!readIsCurrent()) return null;
          return failLoad(expectedVersion, `服务器读取失败：${errorMessage(error)}`);
        }
        if (!readIsCurrent() || !remote) return null;
        try {
          assertValidProject(remote);
        } catch (error) {
          if (!readIsCurrent()) return null;
          return failLoad(expectedVersion, errorMessage(error));
        }
        if (!readIsCurrent()) return null;
        try {
          await deps.local.save(remote);
        } catch (error) {
          if (!readIsCurrent()) {
            await discardInvalidatedRemoteCache(id);
            return null;
          }
          return failLoad(expectedVersion, `本地缓存失败：${errorMessage(error)}`);
        }
        if (!readIsCurrent()) {
          await discardInvalidatedRemoteCache(id);
          return null;
        }
        invalidatedRemoteCaches.delete(id);
        publishForVersion(expectedVersion, { status: "saved", error: null, localSaved: true });
        return remote;
      });
    },

    list: () => enqueue(async () => deps.local.list()),

    async remove(id) {
      readGeneration += 1;
      return enqueue(async () => {
        await deps.local.remove(id);
        try {
          await deps.remote?.removeProject?.(id);
        } catch (error) {
          throw new Error(`已从本地 IndexedDB 删除；服务器镜像删除失败：${errorMessage(error)}`);
        }
      });
    },

    cancelPendingReads() {
      readGeneration += 1;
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
