/** 帧率无关的指数阻尼；返回值永远落在当前值与目标之间。 */
export function dampValue(current: number, target: number, lambda: number, dt: number): number {
  const safeCurrent = Number.isFinite(current) ? current : 0;
  if (!Number.isFinite(target)) return safeCurrent;
  if (!Number.isFinite(current) || !Number.isFinite(lambda)) return target;
  const safeDt = Number.isFinite(dt) ? Math.min(0.1, Math.max(0, dt)) : 0;
  const amount = 1 - Math.exp(-Math.max(0, lambda) * safeDt);
  return safeCurrent * (1 - amount) + target * amount;
}

export function poseSettled(current: readonly number[], target: readonly number[], epsilon = 0.01): boolean {
  return current.length === target.length && current.every((value, index) => Math.abs(value - target[index]) <= epsilon);
}
