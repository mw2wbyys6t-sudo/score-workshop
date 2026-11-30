import { loopCompleted, type TrainerState } from "./practiceTrainer";

export interface LoopFollowBaseline {
  hits: number;
  misses: number;
}

export interface LoopFollowInput {
  followOn: boolean;
  trainerOn: boolean;
  hits: number;
  misses: number;
  baseline: LoopFollowBaseline;
  trainer: TrainerState;
}

export interface LoopFollowOutput {
  success: boolean;
  rearm: boolean;
  baseline: LoopFollowBaseline;
  trainer: TrainerState;
  nextRate: number | null;
}

/** 循环边界决策：先按重开前计数判定成功，再决定重开、累计基线与训练器速率。 */
export function advanceLoopFollow(input: LoopFollowInput): LoopFollowOutput {
  const success = !input.followOn || (input.misses === input.baseline.misses && input.hits > input.baseline.hits);
  const trainer = input.trainerOn ? loopCompleted(input.trainer, success) : input.trainer;
  return {
    success,
    rearm: input.followOn,
    baseline: input.followOn ? { hits: input.hits, misses: input.misses } : input.baseline,
    trainer,
    nextRate: input.trainerOn && success && !trainer.done ? trainer.currentRate : null,
  };
}
