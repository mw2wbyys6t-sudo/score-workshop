import type { MusicalScore, ScoreElement } from "../types";

function el(pitches: number[], div: number, type: string, rest = false): ScoreElement {
  return {
    pitches,
    duration_divisions: div,
    note_type: type,
    dots: 0,
    is_rest: rest,
    tie_start: false,
    tie_stop: false,
    chord: false,
    tuplet: null,
  };
}

// 示例：C 大调音阶（四分）+ 一个 C 大三和弦（全小节）
export const MOCK_SCORE: MusicalScore = {
  time_sig: { beats: 4, beat_type: 4 },
  key_fifths: 0,
  divisions: 12,
  meter_source: "default",
  parts: [
    {
      id: "P1",
      name: "Piano",
      measures: [
        {
          number: 1,
          elements: [el([60], 12, "quarter"), el([62], 12, "quarter"), el([64], 12, "quarter"), el([65], 12, "quarter")],
        },
        {
          number: 2,
          elements: [el([67], 12, "quarter"), el([69], 12, "quarter"), el([71], 12, "quarter"), el([72], 12, "quarter")],
        },
        { number: 3, elements: [el([60, 64, 67], 48, "whole")] },
      ],
    },
  ],
};