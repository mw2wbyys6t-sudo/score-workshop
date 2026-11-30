import { useSyncExternalStore } from "react";
import type { ProjectRepository } from "./ProjectRepository";

/** React 仅订阅仓库状态；持久化操作仍归仓库所有。 */
export function useProjectLibrary(repository: ProjectRepository) {
  const saveState = useSyncExternalStore(
    repository.subscribeSave,
    repository.getSaveState,
    repository.getSaveState,
  );
  return {
    saveState,
    save: repository.save,
    load: repository.load,
    list: repository.list,
    remove: repository.remove,
    commitLegacyMigration: repository.commitLegacyMigration,
    markDirty: repository.markDirty,
  };
}
