// Phase 7：渐进变速训练器（纯状态机）。起始 rate → 目标 rate，每成功循环 +step。
// 成功/失败由调用方判定（如：本循环跟弹无错音且≥1命中）；本模块只做确定性状态迁移。

export interface TrainerConfig {
  startRate: number;
  targetRate: number;
  step: number;
}

export interface TrainerState {
  startRate: number;
  targetRate: number;
  step: number;
  currentRate: number;
  successes: number;
  failures: number;
  /** 在目标速度成功完成一遍后 true。 */
  done: boolean;
}

export const DEFAULT_TRAINER_CONFIG: TrainerConfig = { startRate: 0.5, targetRate: 1, step: 0.25 };
export const RATE_MIN = 0.25;
export const RATE_MAX = 2;
export const STEP_MIN = 0.05;
export const STEP_MAX = 0.5;

function sanitizeRate(value: number | undefined, fallback: number): number {
  if (value == null || !Number.isFinite(value)) return fallback;
  return Math.min(RATE_MAX, Math.max(RATE_MIN, value));
}

export function initTrainer(config: Partial<TrainerConfig> = {}): TrainerState {
  const startRate = sanitizeRate(config.startRate, DEFAULT_TRAINER_CONFIG.startRate);
  const targetRate = Math.max(startRate, sanitizeRate(config.targetRate, DEFAULT_TRAINER_CONFIG.targetRate));
  const rawStep = config.step != null && Number.isFinite(config.step) ? config.step : DEFAULT_TRAINER_CONFIG.step;
  const step = Math.min(STEP_MAX, Math.max(STEP_MIN, rawStep));
  return { startRate, targetRate, step, currentRate: startRate, successes: 0, failures: 0, done: false };
}

/** 完成一遍循环：成功→+step（封顶目标），在目标速度成功→done；失败→保持当前速度。 */
export function loopCompleted(state: TrainerState, success: boolean): TrainerState {
  if (state.done) return state;
  if (!success) return { ...state, failures: state.failures + 1 };
  if (state.currentRate >= state.targetRate) {
    return { ...state, successes: state.successes + 1, done: true };
  }
  return {
    ...state,
    successes: state.successes + 1,
    currentRate: Math.min(state.targetRate, state.currentRate + state.step),
  };
}

/** 训练进度 0..1：当前速度在起始→目标区间的位置；done=1；区间为 0 时未完成=0。 */
export function trainerProgress(state: TrainerState): number {
  if (state.done) return 1;
  const span = state.targetRate - state.startRate;
  if (span <= 0) return 0;
  return Math.min(1, Math.max(0, (state.currentRate - state.startRate) / span));
}