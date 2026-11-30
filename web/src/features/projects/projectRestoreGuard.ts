export interface ProjectRequest {
  readonly mutation: number;
  readonly request: number;
}

export interface ProjectRestoreGuard {
  capture(): ProjectRequest;
  invalidate(): void;
  isCurrent(request: ProjectRequest): boolean;
}

export function createProjectRestoreGuard(): ProjectRestoreGuard {
  let mutation = 0;
  let request = 0;
  return {
    capture() {
      request += 1;
      return { mutation, request };
    },
    invalidate() {
      mutation += 1;
      request += 1;
    },
    isCurrent(captured) {
      return captured.mutation === mutation && captured.request === request;
    },
  };
}
