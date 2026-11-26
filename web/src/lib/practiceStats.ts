// Phase 7：练习进度统计（纯函数）。输入判定事件序列，输出连击/命中率/覆盖度。
// late/early 属于容忍模式下的成功判定（音高正确、时机偏出窗口），计入命中率与连击。

export type JudgmentResult = "hit" | "miss" | "late" | "early";

export interface JudgmentEvent {
  result: JudgmentResult;
  /** 该次判定的和弦覆盖度 0..1（单音=1，和弦部分命中<1）；缺省不参与覆盖度均值。 */
  coverage?: number;
}

export interface PracticeStats {
  total: number;
  hits: number;
  misses: number;
  late: number;
  early: number;
  /** 成功判定（hit+late+early）/ 总判定；无判定为 0。 */
  hitRate: number;
  /** 当前连续成功数（miss 清零）。 */
  streak: number;
  bestStreak: number;
  /** 携带 coverage 事件的均值；无携带事件为 0。 */
  coverage: number;
}

export function summarize(events: readonly JudgmentEvent[]): PracticeStats {
  let hits = 0;
  let misses = 0;
  let late = 0;
  let early = 0;
  let streak = 0;
  let bestStreak = 0;
  let coverageSum = 0;
  let coverageCount = 0;
  for (const event of events) {
    if (event.result === "miss") {
      misses += 1;
      streak = 0;
    } else {
      if (event.result === "hit") hits += 1;
      else if (event.result === "late") late += 1;
      else early += 1;
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
    }
    if (event.coverage != null) {
      coverageSum += event.coverage;
      coverageCount += 1;
    }
  }
  const total = events.length;
  const successes = hits + late + early;
  return {
    total,
    hits,
    misses,
    late,
    early,
    hitRate: total === 0 ? 0 : successes / total,
    streak,
    bestStreak,
    coverage: coverageCount === 0 ? 0 : coverageSum / coverageCount,
  };
}