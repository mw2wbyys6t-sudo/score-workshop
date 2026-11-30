import { describe, expect, it } from "vitest";
import { buildTargets, classifyOnset, durationWithinTolerance, feed, initFollow, progress, rearmFollow } from "./follow";
import type { BeatInfo, MusicalScore, ScoreElement } from "../types";

function el(pitches: number[], is_rest = false): ScoreElement {
  return { pitches, duration_divisions: 12, note_type: "quarter", dots: 0, is_rest, tie_start: false, tie_stop: false, chord: pitches.length > 1, tuplet: null };
}
function score(): MusicalScore {
  return {
    time_sig: { beats: 4, beat_type: 4 }, key_fifths: 0, divisions: 12, meter_source: "user",
    parts: [{ id: "P1", name: "Guitar", measures: [
      { number: 1, elements: [el([60]), el([62, 67]), el([], true)] },
      { number: 2, elements: [el([64])] },
    ] }],
  };
}

describe("follow", () => {
  it("targets = top note per non-rest element in order", () => {
    const t = buildTargets(score());
    expect(t.map((x) => x.midi)).toEqual([60, 67, 64]);
  });
  it("hit advances + combo; wrong attack misses without advancing", () => {
    const t = buildTargets(score());
    let s = initFollow();
    s = feed(s, t, 60, 1000);
    expect(s.index).toBe(1); expect(s.hits).toBe(1); expect(s.combo).toBe(1);
    s = feed(s, t, 65, 1300); // wrong attack
    expect(s.misses).toBe(1); expect(s.combo).toBe(0); expect(s.index).toBe(1);
    s = feed(s, t, 67, 1600); // hit
    expect(s.index).toBe(2); expect(s.hits).toBe(2);
    s = feed(s, t, 64, 1900);
    expect(s.done).toBe(true);
    expect(progress(s, t)).toBe(1);
  });
  it("silence does not change state", () => {
    const t = buildTargets(score());
    let s = feed(initFollow(), t, 60, 1000);
    const before = s;
    s = feed(s, t, null, 1200);
    expect(s.index).toBe(before.index); expect(s.hits).toBe(before.hits);
  });
  it("cooldown prevents double-count of sustained note", () => {
    const t = buildTargets(score());
    let s = feed(initFollow(), t, 60, 1000);
    s = feed(s, t, 60, 1100); // same midi within cooldown, index already advanced to 1 (target 67) -> not a hit
    expect(s.hits).toBe(1);
  });
});

// ---- Phase 7：音高 + 节奏/时值容忍 + 复音覆盖 ----

function timedScore(): MusicalScore {
  return {
    time_sig: { beats: 4, beat_type: 4 }, key_fifths: 0, divisions: 12, meter_source: "user",
    parts: [{ id: "P1", name: "Guitar", measures: [
      { number: 1, elements: [el([60]), el([62, 67])] },
      { number: 2, elements: [el([64])] },
    ] }],
  };
}
const beat60: BeatInfo = { beats: [], downbeats: [], bpm: 60, beats_per_bar: 4 };

describe("classifyOnset window boundaries", () => {
  it("classifies delta inside the inclusive window as hit", () => {
    expect(classifyOnset(0, 250)).toBe("hit");
    expect(classifyOnset(250, 250)).toBe("hit");
    expect(classifyOnset(-250, 250)).toBe("hit");
  });
  it("classifies delta outside the window as late/early", () => {
    expect(classifyOnset(251, 250)).toBe("late");
    expect(classifyOnset(-251, 250)).toBe("early");
    expect(classifyOnset(1000, 250)).toBe("late");
    expect(classifyOnset(-1000, 250)).toBe("early");
  });
});

describe("durationWithinTolerance ratio boundaries", () => {
  it("accepts held durations inside the inclusive ratio band", () => {
    expect(durationWithinTolerance(500, 500, 0.5)).toBe(true);
    expect(durationWithinTolerance(250, 500, 0.5)).toBe(true); // 下边界含
    expect(durationWithinTolerance(750, 500, 0.5)).toBe(true); // 上边界含
  });
  it("rejects held durations outside the band", () => {
    expect(durationWithinTolerance(249, 500, 0.5)).toBe(false);
    expect(durationWithinTolerance(751, 500, 0.5)).toBe(false);
  });
  it("treats non-positive expected duration as unconstrained", () => {
    expect(durationWithinTolerance(10, 0, 0.5)).toBe(true);
  });
});

describe("buildTargets with beat", () => {
  it("keeps top-note midi order and exposes chord pitches", () => {
    const t = buildTargets(timedScore(), beat60);
    expect(t.map((x) => x.midi)).toEqual([60, 67, 64]);
    expect(t[1].pitches).toEqual([62, 67]);
    expect(t[0].pitches).toEqual([60]);
  });
  it("computes startSec/durationSec from bpm and divisions", () => {
    const t = buildTargets(timedScore(), beat60);
    expect(t.map((x) => x.startSec)).toEqual([0, 1, 2]);
    expect(t.every((x) => x.durationSec === 1)).toBe(true);
  });
  it("scales timing by playback rate", () => {
    const t = buildTargets(timedScore(), beat60, 0.5);
    expect(t.map((x) => x.startSec)).toEqual([0, 2, 4]);
  });
  it("omits timing without a usable beat (backward compatible)", () => {
    const t = buildTargets(timedScore());
    expect(t.every((x) => x.startSec == null && x.durationSec == null)).toBe(true);
  });
});

describe("feed rhythm judgment", () => {
  it("labels on-time onsets as hit and advances", () => {
    const t = buildTargets(timedScore(), beat60);
    let s = feed(initFollow(), t, null, 1000); // 时钟起点 = 首次 feed
    s = feed(s, t, 60, 1000);
    s = feed(s, t, 62, 2000);
    expect(s.last).toBe("hit");
    expect(s.hits).toBe(2);
    expect(s.late).toBe(0);
    expect(s.early).toBe(0);
  });
  it("labels late onsets, still advances in tolerant mode", () => {
    const t = buildTargets(timedScore(), beat60);
    let s = feed(initFollow(), t, null, 1000);
    s = feed(s, t, 60, 1000);
    s = feed(s, t, 62, 2600); // 期望 2000，偏晚 600ms > 250ms
    expect(s.last).toBe("late");
    expect(s.late).toBe(1);
    expect(s.hits).toBe(2);
    expect(s.index).toBe(2);
  });
  it("labels early onsets, still advances in tolerant mode", () => {
    const t = buildTargets(timedScore(), beat60);
    let s = feed(initFollow(), t, null, 1000);
    s = feed(s, t, 60, 1000);
    s = feed(s, t, 62, 1600); // 期望 2000，偏早 400ms
    expect(s.last).toBe("early");
    expect(s.early).toBe(1);
    expect(s.hits).toBe(2);
    expect(s.index).toBe(2);
  });
  it("honors a configurable onset window", () => {
    const t = buildTargets(timedScore(), beat60);
    let s = feed(initFollow(), t, null, 1000);
    s = feed(s, t, 60, 1000);
    s = feed(s, t, 62, 1600, { onsetWindowMs: 500 });
    expect(s.last).toBe("hit");
    expect(s.early).toBe(0);
  });
  it("strict mode counts out-of-window onsets as miss without advancing", () => {
    const t = buildTargets(timedScore(), beat60);
    let s = feed(initFollow(), t, null, 1000);
    s = feed(s, t, 60, 1000);
    s = feed(s, t, 62, 2600, { strictRhythm: true });
    expect(s.last).toBe("late");
    expect(s.misses).toBe(1);
    expect(s.hits).toBe(1);
    expect(s.index).toBe(1);
    s = feed(s, t, 62, 2700, { strictRhythm: true }); // 持续同音不重复计 miss
    expect(s.misses).toBe(1);
  });
  it("without target timing keeps pure pitch behavior", () => {
    const t = buildTargets(score());
    let s = feed(initFollow(), t, 60, 99999);
    expect(s.last).toBe("hit");
    expect(s.late).toBe(0);
    expect(s.early).toBe(0);
  });
});

describe("feed polyphonic coverage", () => {
  it("accepts any chord tone and records partial coverage", () => {
    const t = buildTargets(timedScore(), beat60);
    let s = feed(initFollow(), t, null, 1000);
    s = feed(s, t, 60, 1000);
    s = feed(s, t, 62, 2000); // 和弦 [62,67] 的低音命中
    expect(s.hits).toBe(2);
    expect(s.index).toBe(2);
    expect(s.history[1].coverage).toBe(0.5);
  });
  it("records full coverage for single-note targets", () => {
    const t = buildTargets(timedScore(), beat60);
    const s = feed(initFollow(), t, 60, 1000);
    expect(s.history[0].coverage).toBe(1);
  });
  it("wrong attack records zero coverage", () => {
    const t = buildTargets(timedScore(), beat60);
    let s = feed(initFollow(), t, 60, 1000);
    s = feed(s, t, 65, 1300);
    expect(s.history[1]).toEqual({ result: "miss", coverage: 0 });
  });
});

describe("feed duration statistics", () => {
  it("counts a released note held within tolerance as duration ok", () => {
    const t = buildTargets(timedScore(), beat60);
    let s = feed(initFollow(), t, null, 1000);
    s = feed(s, t, 60, 1000); // 期望时值 1000ms
    s = feed(s, t, null, 1500); // 持音 500ms = 下边界
    expect(s.durationOk).toBe(1);
    expect(s.durationOff).toBe(0);
    s = feed(s, t, null, 1800); // 已结算，不重复计数
    expect(s.durationOk).toBe(1);
  });
  it("counts too-short and too-long holds as duration off", () => {
    const t = buildTargets(timedScore(), beat60);
    let s = feed(initFollow(), t, null, 1000);
    s = feed(s, t, 60, 1000);
    s = feed(s, t, 62, 1200); // 下一音攻击结算上一音：持音 200ms < 500ms
    expect(s.durationOff).toBe(1);
    s = feed(s, t, null, 4000); // 62 持音 2800ms > 1500ms
    expect(s.durationOff).toBe(2);
  });
  it("honors a configurable duration ratio", () => {
    const t = buildTargets(timedScore(), beat60);
    let s = feed(initFollow(), t, null, 1000);
    s = feed(s, t, 60, 1000);
    s = feed(s, t, null, 1200, { durationRatio: 0.9 }); // 200ms ≥ 100ms 下界
    expect(s.durationOk).toBe(1);
  });
});

// ---- 循环边界重开：保留累计统计，只清空单遍进度 ----

function oneNoteScore(): MusicalScore {
  return {
    time_sig: { beats: 4, beat_type: 4 }, key_fifths: 0, divisions: 12, meter_source: "user",
    parts: [{ id: "P1", name: "Guitar", measures: [{ number: 1, elements: [el([60])] }] }],
  };
}

function repeatedNoteScore(): MusicalScore {
  return {
    time_sig: { beats: 4, beat_type: 4 }, key_fifths: 0, divisions: 12, meter_source: "user",
    parts: [{ id: "P1", name: "Guitar", measures: [{ number: 1, elements: [el([60]), el([60])] }] }],
  };
}

describe("rearmFollow cumulative passes", () => {
  it("keeps cumulative hits across two one-note passes with a rate-scaled target change", () => {
    const slow = buildTargets(oneNoteScore(), beat60, 1);
    let s = feed(initFollow(), slow, null, 1000);
    s = feed(s, slow, 65, 1200); // 错音
    s = feed(s, slow, 60, 1500); // 偏晚命中，单遍完成
    expect(s.hits).toBe(1);
    expect(s.misses).toBe(1);
    expect(s.late).toBe(1);
    expect(s.done).toBe(true);
    const fast = buildTargets(oneNoteScore(), beat60, 0.5);
    expect(fast[0].durationSec).toBe(2); // rate 缩放后的新目标
    s = rearmFollow(s);
    expect(s.index).toBe(0);
    expect(s.done).toBe(false);
    s = feed(s, fast, null, 5000);
    s = feed(s, fast, 60, 5000);
    expect(s.hits).toBe(2);
    expect(s.misses).toBe(1);
    expect(s.late).toBe(1);
    expect(s.early).toBe(0);
    expect(s.done).toBe(true);
    expect(s.history.map((h) => h.result)).toEqual(["miss", "late", "hit"]);
  });

  it("clears per-pass index/done/seen/onset/origin/cooldown and combo without losing cumulative data", () => {
    const t = buildTargets(timedScore(), beat60);
    let s = feed(initFollow(), t, null, 1000);
    s = feed(s, t, 60, 1000);
    s = feed(s, t, 62, 1100); // 新攻击结算上一音；和弦低音进入 seen，但仍在冷却内
    expect(s.seen).toEqual([62]);
    expect(s.hits).toBe(1);
    expect(s.combo).toBe(1);
    expect(s.durationOff).toBe(1);
    expect(s.lastHitOnsetMs).toBeNull();
    const before = JSON.stringify(s);
    const r = rearmFollow(s);
    expect(JSON.stringify(s)).toBe(before); // 纯函数：不改输入
    expect(r.index).toBe(0);
    expect(r.done).toBe(false);
    expect(r.seen).toEqual([]);
    expect(r.onsetMs).toBeNull();
    expect(r.originMs).toBeNull();
    expect(r.lastHitAt).toBe(0);
    expect(r.last).toBeNull();
    expect(r.combo).toBe(0);
    expect(r.hits).toBe(1);
    expect(r.misses).toBe(0);
    expect(r.bestCombo).toBe(1);
    expect(r.durationOk).toBe(0);
    expect(r.durationOff).toBe(1);
    expect(r.history).toEqual(s.history);
    expect(r.history).not.toBe(s.history);
    expect(r.lastHitOnsetMs).toBeNull();
    expect(r.lastHitExpectedMs).toBeNull();
  });

  it("does not settle an unfinished held note as a completed duration", () => {
    const t = buildTargets(timedScore(), beat60);
    let s = feed(initFollow(), t, null, 1000);
    s = feed(s, t, 60, 1000); // 持音尚未释放
    expect(s.lastHitOnsetMs).toBe(1000);
    expect(s.lastHitExpectedMs).toBe(1000);
    const r = rearmFollow(s);
    expect(r.durationOk).toBe(0);
    expect(r.durationOff).toBe(0);
    expect(r.lastHitOnsetMs).toBeNull();
    expect(r.lastHitExpectedMs).toBeNull();
    const later = feed(r, t, null, 9000);
    expect(later.durationOk).toBe(0);
    expect(later.durationOff).toBe(0);
  });

  it("clears the hit cooldown so a loop boundary can count the sustained target again", () => {
    const t = buildTargets(repeatedNoteScore(), beat60);
    let s = feed(initFollow(), t, null, 1000);
    s = feed(s, t, 60, 1000);
    s = feed(s, t, 60, 1100); // 冷却内持续同音不重复计数
    expect(s.hits).toBe(1);
    const again = feed(rearmFollow(s), t, 60, 1100);
    expect(again.hits).toBe(2);
    expect(again.combo).toBe(1);
    expect(again.bestCombo).toBe(1);
  });

  it("rearming a fresh state equals a fresh state", () => {
    expect(rearmFollow(initFollow())).toEqual(initFollow());
  });
});
