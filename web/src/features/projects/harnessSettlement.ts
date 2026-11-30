export interface CleanupSettlement {
  settled: boolean;
  error: string;
}

export function observeCleanupSettlement(promise: Promise<unknown>, timeoutMs: number): Promise<CleanupSettlement> {
  return new Promise<CleanupSettlement>((resolve) => {
    let finished = false;
    const finish = (outcome: CleanupSettlement) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(outcome);
    };
    const timer = setTimeout(() => finish({ settled: false, error: "cleanup timeout" }), timeoutMs);
    promise.then(
      () => finish({ settled: true, error: "" }),
      (error: unknown) => finish({ settled: true, error: error instanceof Error ? error.message : String(error) }),
    );
  });
}
