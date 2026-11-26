# M2 量化与落谱 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 M1 输出的 `NoteEvent[] + beats` 量化到拍格、按拍号分小节、处理和弦/延音线/休止，产出 `MusicalScore` IR（score-core 扩展 + ts-rs）并导出可被标准解析器读取的 MusicXML；新增 `score-quantize` crate 与 API `/api/score`。

**Architecture:** `score-quantize` 三个纯函数模块：`grid`（拍点分段线性插值 + onset/时值吸附）、`layout`（事件分段 → 小节/和弦/延音线/休止）、`musicxml`（手写 MusicXML 子集导出）。`score-core` 扩展 MusicalScore IR。导出用 `musicxml` crate（dev-dep）做往返解析校验。API 新增 `/api/score`（multipart 音频 + 可选 meter/subdivision → MusicalScore JSON + 可选 MusicXML）。

**Tech Stack:** Rust 1.98.1 · score-core/score-transcribe/score-beat（M1）· ts-rs 12.0 · musicxml 1.1.2（**仅 dev-dep 校验**）· axum 0.8 · serde/serde_json

**Spec:** `docs/superpowers/specs/2026-11-18-声音转乐谱与指法教练-design.md`（§3.3 三层 IR、§9 M2）；M0 实测 `m0/reports/m0-report.md`

## Global Constraints

- 工作目录 `F:\自动编码器`，分支 `m0-baseline`。workspace target 在根 `target/`。
- **M0 发现：拍号自动推断弱（持续和弦 1/7 判对）。meter 必须可外部传入/推翻**——`/api/score` 接受 `beats_per_bar` 参数；缺省时用 beat-this 推断值，但 IR 里标记 `meter_source: "inferred"|"user"`。
- **divisions=12**（每四分音符 12 份）：同时整除 4 细分（16 分=3 份）与 3 细分（三连音=4 份），保证时值为整数份。
- **subdivision ∈ {3,4,6,12}**（12 的因子），默认 4。3=三连音网格。
- 量化/布局/导出全是**纯函数、零 IO**，可脱离 Web 单测。
- **M2 布局范围（诚实声明）**：和弦感知单声部——同 onset 音合并为和弦（公共时值取最长），跨小节延音线，间隙补休止。**独立节奏的多声部分离（如钢琴双手不同节奏）推迟到 M2b**；M2 对复杂复调产出近似。
- MusicXML 导出**手写子集**（divisions/key/time/clef/note/pitch/duration/type/dots/chord/tie/rest/time-modification），用 `musicxml::read_score_data_partwise` 往返校验。**省略 DOCTYPE**（避免解析器拉外部 DTD）。
- 每任务结束 commit，每笔可编译；`feat:`/`test:`/`refactor:` 前缀。
- **推迟**：调号检测（M2 默认 C 大调 fifths=0）、多声部分离（M2b）、谱面渲染（M3）。

---

### Task 1: score-core 扩展 MusicalScore IR

**Files:**
- Modify: `crates/core/src/lib.rs`（追加类型）
- Create: `crates/core/tests/score_ir_test.rs`

**Interfaces:**
- Consumes: 无（M1 已有 NoteEvent 等）
- Produces（后续任务依赖这些精确类型）:
  - `TimeSig { beats: u32, beat_type: u32 }`
  - `ScoreElement { pitches: Vec<u8>, duration_divisions: u32, note_type: String, dots: u32, is_rest: bool, tie_start: bool, tie_stop: bool, chord: bool, tuplet: Option<Tuplet> }`
  - `Tuplet { actual: u32, normal: u32, start: bool, stop: bool }`
  - `Measure { number: u32, elements: Vec<ScoreElement> }`
  - `Part { id: String, name: String, measures: Vec<Measure> }`
  - `MusicalScore { time_sig: TimeSig, key_fifths: i32, divisions: u32, meter_source: String, parts: Vec<Part> }`
  - 全部 `#[derive(Debug, Clone, Serialize, Deserialize, TS)] #[ts(export)]`

- [ ] **Step 1: 追加类型到 core/src/lib.rs**

```rust
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TimeSig { pub beats: u32, pub beat_type: u32 }

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Tuplet { pub actual: u32, pub normal: u32, pub start: bool, pub stop: bool }

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ScoreElement {
    pub pitches: Vec<u8>,
    pub duration_divisions: u32,
    pub note_type: String,
    pub dots: u32,
    pub is_rest: bool,
    pub tie_start: bool,
    pub tie_stop: bool,
    pub chord: bool,
    pub tuplet: Option<Tuplet>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Measure { pub number: u32, pub elements: Vec<ScoreElement> }

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Part { pub id: String, pub name: String, pub measures: Vec<Measure> }

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct MusicalScore {
    pub time_sig: TimeSig,
    pub key_fifths: i32,
    pub divisions: u32,
    pub meter_source: String,
    pub parts: Vec<Part>,
}
```

- [ ] **Step 2: 写 IR 测试**

`crates/core/tests/score_ir_test.rs`：

```rust
use score_core::{Measure, MusicalScore, Part, ScoreElement, TimeSig};

#[test]
fn score_serde_roundtrip() {
    let s = MusicalScore {
        time_sig: TimeSig { beats: 4, beat_type: 4 },
        key_fifths: 0,
        divisions: 12,
        meter_source: "user".into(),
        parts: vec![Part {
            id: "P1".into(), name: "Piano".into(),
            measures: vec![Measure {
                number: 1,
                elements: vec![ScoreElement {
                    pitches: vec![60, 64, 67], duration_divisions: 12,
                    note_type: "quarter".into(), dots: 0, is_rest: false,
                    tie_start: false, tie_stop: false, chord: false, tuplet: None,
                }],
            }],
        }],
    };
    let json = serde_json::to_string(&s).unwrap();
    let back: MusicalScore = serde_json::from_str(&json).unwrap();
    assert_eq!(back.parts[0].measures[0].elements[0].pitches, vec![60, 64, 67]);
    assert_eq!(back.divisions, 12);
}
```

- [ ] **Step 3: 跑测试 + 检查 ts-rs 导出**

```bash
cd /f/自动编码器 && cargo test -p score-core 2>&1 | tail -4
ls crates/core/bindings/ | grep -E "MusicalScore|Measure|ScoreElement"
```

Expected: 测试过；生成 MusicalScore.ts / Measure.ts / ScoreElement.ts / Part.ts / TimeSig.ts / Tuplet.ts。

- [ ] **Step 4: 提交**

```bash
git add crates/core
git commit -m "feat(core): MusicalScore IR (measures/elements/tuplet) + ts-rs"
```

---

### Task 2: score-quantize — 拍格插值与吸附

**Files:**
- Create: `crates/quantize/Cargo.toml`
- Create: `crates/quantize/src/lib.rs`
- Create: `crates/quantize/src/grid.rs`
- Modify: `Cargo.toml`（members 加 `crates/quantize`）

**Interfaces:**
- Consumes: `score_core::NoteEvent`
- Produces:
  - `score_quantize::grid::interp_beat(t_sec: f64, beats: &[f32]) -> f64`（分段线性插值，返回拍位置）
  - `score_quantize::grid::snap_onset(beat: f64, subdivision: u32) -> f64`
  - `score_quantize::grid::snap_duration(dur_beats: f64, subdivision: u32) -> f64`（吸附到标准时值）
  - `score_quantize::QuantizedNote { onset_beat: f64, duration_beats: f64, midi: u8 }`
  - `score_quantize::quantize(notes: &[NoteEvent], beats: &[f32], subdivision: u32) -> Vec<QuantizedNote>`

- [ ] **Step 1: Cargo.toml + lib.rs**

`crates/quantize/Cargo.toml`：

```toml
[package]
name = "score-quantize"
version = "0.1.0"
edition = "2021"

[dependencies]
score-core = { path = "../core" }

[dev-dependencies]
musicxml = "1.1"
```

`crates/quantize/src/lib.rs`：

```rust
pub mod grid;
pub mod layout;
pub mod musicxml;

use score_core::NoteEvent;

#[derive(Debug, Clone, PartialEq)]
pub struct QuantizedNote {
    pub onset_beat: f64,
    pub duration_beats: f64,
    pub midi: u8,
}

pub fn quantize(notes: &[NoteEvent], beats: &[f32], subdivision: u32) -> Vec<QuantizedNote> {
    let mut out: Vec<QuantizedNote> = notes
        .iter()
        .map(|n| {
            let on = grid::interp_beat(n.onset, beats);
            let off = grid::interp_beat(n.offset, beats);
            let onset_beat = grid::snap_onset(on, subdivision);
            let duration_beats = grid::snap_duration((off - on).max(0.0), subdivision);
            QuantizedNote { onset_beat, duration_beats, midi: n.midi }
        })
        .collect();
    out.sort_by(|a, b| a.onset_beat.total_cmp(&b.onset_beat).then(a.midi.cmp(&b.midi)));
    out
}
```

> `layout`/`musicxml` 模块在 Task 3/4 创建；本任务先把 lib.rs 里这两行注释掉（`// pub mod layout;` `// pub mod musicxml;`），Task 3/4 打开。

- [ ] **Step 2: 写 grid.rs**

```rust
/// 分段线性插值：秒 → 拍位置。beats[i] 对应拍 i。
/// t 在首拍前/末拍后用首/末区间外推。beats 须 ≥2 且递增。
pub fn interp_beat(t_sec: f64, beats: &[f32]) -> f64 {
    assert!(beats.len() >= 2, "need >=2 beats");
    let b: Vec<f64> = beats.iter().map(|x| *x as f64).collect();
    if t_sec <= b[0] {
        return (t_sec - b[0]) / (b[1] - b[0]);
    }
    let n = b.len();
    if t_sec >= b[n - 1] {
        return (n - 1) as f64 + (t_sec - b[n - 1]) / (b[n - 1] - b[n - 2]);
    }
    let i = b.partition_point(|x| *x <= t_sec) - 1;
    i as f64 + (t_sec - b[i]) / (b[i + 1] - b[i])
}

/// onset 吸附到 1/subdivision 拍网格。
pub fn snap_onset(beat: f64, subdivision: u32) -> f64 {
    let s = subdivision as f64;
    (beat * s).round() / s
}

/// 时值吸附到标准时值（拍）。subdivision=4 用直分网格；=3 用三连音网格。
pub fn snap_duration(dur_beats: f64, subdivision: u32) -> f64 {
    let candidates: Vec<f64> = if subdivision == 3 {
        vec![1.0 / 3.0, 2.0 / 3.0, 1.0, 4.0 / 3.0, 2.0, 8.0 / 3.0, 4.0]
    } else {
        vec![0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0]
    };
    let d = dur_beats.max(candidates[0]);
    candidates
        .into_iter()
        .min_by(|a, b| (a - d).abs().total_cmp(&(b - d).abs()))
        .unwrap()
}
```

- [ ] **Step 3: 写 grid 单元测试（先失败再通过）**

`crates/quantize/src/grid.rs` 末尾追加：

```rust
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interp_regular_grid() {
        let beats = [0.0f32, 0.5, 1.0, 1.5, 2.0];
        assert!((interp_beat(0.0, &beats) - 0.0).abs() < 1e-9);
        assert!((interp_beat(0.5, &beats) - 1.0).abs() < 1e-9);
        assert!((interp_beat(0.25, &beats) - 0.5).abs() < 1e-9);
        assert!((interp_beat(1.25, &beats) - 2.5).abs() < 1e-9);
    }

    #[test]
    fn interp_extrapolates_edges() {
        let beats = [0.5f32, 1.0, 1.5];
        assert!((interp_beat(0.0, &beats) - (-1.0)).abs() < 1e-9);
        assert!((interp_beat(2.0, &beats) - 3.0).abs() < 1e-9);
    }

    #[test]
    fn interp_tempo_change() {
        // 前慢后快：0→1s 一拍，1→1.5s 一拍
        let beats = [0.0f32, 1.0, 1.5];
        assert!((interp_beat(0.5, &beats) - 0.5).abs() < 1e-9);
        assert!((interp_beat(1.25, &beats) - 1.5).abs() < 1e-9);
    }

    #[test]
    fn snap_onset_sixteenth() {
        assert!((snap_onset(0.13, 4) - 0.25).abs() < 1e-9);
        assert!((snap_onset(0.37, 4) - 0.5).abs() < 1e-9);
    }

    #[test]
    fn snap_onset_triplet() {
        assert!((snap_onset(0.34, 3) - 1.0 / 3.0).abs() < 1e-9);
    }

    #[test]
    fn snap_duration_standard() {
        assert!((snap_duration(0.9, 4) - 1.0).abs() < 1e-9);
        assert!((snap_duration(0.6, 4) - 0.5).abs() < 1e-9);
        assert!((snap_duration(1.4, 4) - 1.5).abs() < 1e-9);
        assert!((snap_duration(0.01, 4) - 0.25).abs() < 1e-9); // 下限
    }

    #[test]
    fn snap_duration_triplet() {
        assert!((snap_duration(0.33, 3) - 1.0 / 3.0).abs() < 1e-9);
        assert!((snap_duration(0.67, 3) - 2.0 / 3.0).abs() < 1e-9);
    }
}
```

- [ ] **Step 4: 跑测试 + 提交**

```bash
cd /f/自动编码器 && cargo test -p score-quantize grid 2>&1 | tail -5
git add crates/quantize Cargo.toml Cargo.lock
git commit -m "feat(quantize): beat-grid interpolation + onset/duration snapping (straight+triplet)"
```

Expected: 7 grid 测试过。

---

### Task 3: score-quantize — 布局（小节/和弦/延音线/休止）

**Files:**
- Create: `crates/quantize/src/layout.rs`
- Modify: `crates/quantize/src/lib.rs`（打开 `pub mod layout;`）

**Interfaces:**
- Consumes: `score_quantize::QuantizedNote`、`score_core::{MusicalScore, Part, Measure, ScoreElement, TimeSig, Tuplet}`
- Produces:
  - `score_quantize::layout::layout(notes: &[QuantizedNote], beats_per_bar: u32, meter_source: &str) -> MusicalScore`
  - 内部：`duration_to_type(dur_beats, subdivision) -> (note_type, dots, Option<Tuplet>)`（pub(crate)，供 musicxml 复用）

布局算法（和弦感知单声部，事件分段）：
1. 收集所有 onset/offset 边界 → 排序去重 → 分段。
2. 每段确定发声音高集合（和弦）或休止；段时值 = 边界差。
3. 合并相邻同音高集合段（减少不必要延音线）。
4. 按 beats_per_bar 切小节；跨小节的音 split + tie_start/tie_stop。
5. 每段时值（拍）→ divisions（×12，整数）→ note_type/dots/tuplet。

- [ ] **Step 1: 写 layout.rs**

```rust
use crate::QuantizedNote;
use score_core::{Measure, MusicalScore, Part, ScoreElement, TimeSig, Tuplet};

const DIVISIONS: u32 = 12;

/// 时值（拍）→ (note_type, dots, tuplet)。subdivision 由 dur 是否为 1/3 倍数推断。
pub(crate) fn duration_to_type(dur_beats: f64) -> (String, u32, Option<Tuplet>) {
    // 三连音判定：dur*3 接近整数且 dur*2 不接近整数（即 1/3 网格而非 1/4）
    let is_triplet = ((dur_beats * 3.0).round() - dur_beats * 3.0).abs() < 1e-6
        && ((dur_beats * 4.0).round() - dur_beats * 4.0).abs() > 1e-6;
    let normal = if is_triplet { dur_beats * 1.5 } else { dur_beats };
    let (ty, dots) = match normal.round() as i32 {
        // 以四分音符=1 拍映射标准时值（含附点）
        _ if (normal - 4.0).abs() < 1e-6 => ("whole", 0),
        _ if (normal - 3.0).abs() < 1e-6 => ("half", 1),
        _ if (normal - 2.0).abs() < 1e-6 => ("half", 0),
        _ if (normal - 1.5).abs() < 1e-6 => ("quarter", 1),
        _ if (normal - 1.0).abs() < 1e-6 => ("quarter", 0),
        _ if (normal - 0.75).abs() < 1e-6 => ("eighth", 1),
        _ if (normal - 0.5).abs() < 1e-6 => ("eighth", 0),
        _ if (normal - 0.25).abs() < 1e-6 => ("16th", 0),
        _ => ("quarter", 0), // 兜底（理论上吸附后不会到这）
    };
    let tuplet = if is_triplet {
        Some(Tuplet { actual: 3, normal: 2, start: true, stop: true })
    } else {
        None
    };
    (ty.to_string(), dots, tuplet)
}

struct Seg { start: f64, end: f64, pitches: Vec<u8> }

pub fn layout(notes: &[QuantizedNote], beats_per_bar: u32, meter_source: &str) -> MusicalScore {
    let bpb = beats_per_bar.max(1) as f64;
    // 1. 边界
    let mut bounds: Vec<f64> = Vec::new();
    for n in notes {
        bounds.push(n.onset_beat);
        bounds.push(n.onset_beat + n.duration_beats);
    }
    bounds.sort_by(|a, b| a.total_cmp(b));
    bounds.dedup_by(|a, b| (*a - *b).abs() < 1e-9);
    if bounds.len() < 2 {
        return empty_score(beats_per_bar, meter_source);
    }
    // 2. 分段 + 发声集合
    let mut segs: Vec<Seg> = Vec::new();
    for w in bounds.windows(2) {
        let (s, e) = (w[0], w[1]);
        let mid = (s + e) / 2.0;
        let mut pitches: Vec<u8> = notes
            .iter()
            .filter(|n| n.onset_beat <= mid + 1e-9 && n.onset_beat + n.duration_beats >= mid - 1e-9)
            .map(|n| n.midi)
            .collect();
        pitches.sort_unstable();
        pitches.dedup();
        segs.push(Seg { start: s, end: e, pitches });
    }
    // 3. 合并相邻同集合段
    let mut merged: Vec<Seg> = Vec::new();
    for seg in segs {
        if let Some(last) = merged.last_mut() {
            if last.pitches == seg.pitches && (seg.start - last.end).abs() < 1e-9 {
                last.end = seg.end;
                continue;
            }
        }
        merged.push(seg);
    }
    // 4. 按小节切分 + tie
    let total_beats = merged.last().map(|s| s.end).unwrap_or(0.0);
    let num_measures = (total_beats / bpb).ceil().max(1.0) as u32;
    let mut measures: Vec<Measure> = (1..=num_measures)
        .map(|number| Measure { number, elements: Vec::new() })
        .collect();
    for seg in &merged {
        let mut cur = seg.start;
        while cur < seg.end - 1e-9 {
            let m_idx = (cur / bpb).floor() as usize;
            let m_end = (m_idx as f64 + 1.0) * bpb;
            let piece_end = seg.end.min(m_end);
            let dur_beats = piece_end - cur;
            let divisions = (dur_beats * DIVISIONS as f64).round() as u32;
            if divisions == 0 { cur = piece_end; continue; }
            let (note_type, dots, tuplet) = duration_to_type(dur_beats);
            let tie_start = piece_end < seg.end - 1e-9;
            let tie_stop = cur > seg.start + 1e-9;
            let is_rest = seg.pitches.is_empty();
            // 和弦：第一个音正常，后续音 chord=true（这里每段一个和弦元素，pitches 含全部音）
            measures[m_idx].elements.push(ScoreElement {
                pitches: seg.pitches.clone(),
                duration_divisions: divisions,
                note_type, dots, is_rest, tie_start, tie_stop,
                chord: false, tuplet,
            });
            cur = piece_end;
        }
    }
    // 5. 补休止：每小节总时值应 = bpb*DIVISIONS；不足处在末尾补休止（简化）
    for m in &mut measures {
        let used: u32 = m.elements.iter().map(|e| e.duration_divisions).sum();
        let target = (bpb * DIVISIONS as f64).round() as u32;
        if used < target {
            let rest = target - used;
            let (note_type, dots, _) = duration_to_type(rest as f64 / DIVISIONS as f64);
            m.elements.push(ScoreElement {
                pitches: vec![], duration_divisions: rest, note_type, dots,
                is_rest: true, tie_start: false, tie_stop: false, chord: false, tuplet: None,
            });
        }
    }
    MusicalScore {
        time_sig: TimeSig { beats: beats_per_bar, beat_type: 4 },
        key_fifths: 0,
        divisions: DIVISIONS,
        meter_source: meter_source.to_string(),
        parts: vec![Part { id: "P1".into(), name: "Piano".into(), measures }],
    }
}

fn empty_score(beats_per_bar: u32, meter_source: &str) -> MusicalScore {
    MusicalScore {
        time_sig: TimeSig { beats: beats_per_bar, beat_type: 4 },
        key_fifths: 0, divisions: DIVISIONS, meter_source: meter_source.to_string(),
        parts: vec![Part { id: "P1".into(), name: "Piano".into(), measures: vec![] }],
    }
}
```

> **和弦表示说明**：M2 用「一个 ScoreElement 含多个 pitches」表示和弦（IR 层），MusicXML 导出时（Task 4）拆成首音 + `<chord/>` 后续音。这比在 IR 里用 chord 标志更清晰。`chord` 字段保留供 M3 渲染用，M2 导出时由 pitches 长度决定。

- [ ] **Step 2: 打开 lib.rs 的 layout 模块 + 写测试**

lib.rs 打开 `pub mod layout;`。`crates/quantize/src/layout.rs` 末尾追加：

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use crate::QuantizedNote;

    fn q(onset: f64, dur: f64, midi: u8) -> QuantizedNote {
        QuantizedNote { onset_beat: onset, duration_beats: dur, midi }
    }

    #[test]
    fn four_quarter_chords_one_per_measure() {
        // C 大调三和弦，每小节一个全小节和弦（4 拍），4/4
        let notes = vec![
            q(0.0, 4.0, 60), q(0.0, 4.0, 64), q(0.0, 4.0, 67),
        ];
        let score = layout(&notes, 4, "user");
        assert_eq!(score.parts[0].measures.len(), 1);
        let m = &score.parts[0].measures[0];
        assert_eq!(m.elements.len(), 1);
        assert_eq!(m.elements[0].pitches, vec![60, 64, 67]);
        assert_eq!(m.elements[0].duration_divisions, 48); // 4 拍 ×12
        assert_eq!(m.elements[0].note_type, "whole");
    }

    #[test]
    fn note_crossing_barline_gets_tied() {
        // 一个音从第 1 小节第 3 拍持续到第 2 小节第 1 拍（onset=2, dur=2, 4/4）
        let notes = vec![q(2.0, 2.0, 60)];
        let score = layout(&notes, 4, "user");
        assert_eq!(score.parts[0].measures.len(), 2);
        let m1 = &score.parts[0].measures[0];
        let m2 = &score.parts[0].measures[1];
        // m1: 休止(2拍) + 音(2拍, tie_start)
        let last1 = m1.elements.last().unwrap();
        assert!(last1.tie_start);
        assert_eq!(last1.pitches, vec![60]);
        // m2: 音(2拍, tie_stop) + 休止
        let first2 = &m2.elements[0];
        assert!(first2.tie_stop);
        assert_eq!(first2.pitches, vec![60]);
    }

    #[test]
    fn rest_fills_gap() {
        // 第 1 拍一个四分音，后面 3 拍空 → 补休止
        let notes = vec![q(0.0, 1.0, 60)];
        let score = layout(&notes, 4, "user");
        let m = &score.parts[0].measures[0];
        let total: u32 = m.elements.iter().map(|e| e.duration_divisions).sum();
        assert_eq!(total, 48);
        assert!(m.elements.iter().any(|e| e.is_rest));
    }

    #[test]
    fn triplet_duration_type() {
        let (ty, dots, tup) = duration_to_type(1.0 / 3.0);
        assert_eq!(ty, "eighth");
        assert_eq!(dots, 0);
        assert!(tup.is_some());
        assert_eq!(tup.unwrap().actual, 3);
    }

    #[test]
    fn straight_duration_type() {
        assert_eq!(duration_to_type(1.0).0, "quarter");
        assert_eq!(duration_to_type(1.5).0, "quarter");
        assert_eq!(duration_to_type(1.5).1, 1);
        assert_eq!(duration_to_type(0.75).0, "eighth");
        assert_eq!(duration_to_type(2.0).0, "half");
    }
}
```

- [ ] **Step 3: 跑测试 + 提交**

```bash
cd /f/自动编码器 && cargo test -p score-quantize layout 2>&1 | tail -6
git add crates/quantize
git commit -m "feat(quantize): event-segment layout — measures/chords/ties/rests + tuplet types"
```

Expected: 5 layout 测试过。

---

### Task 4: score-quantize — MusicXML 导出 + 往返校验

**Files:**
- Create: `crates/quantize/src/musicxml.rs`
- Modify: `crates/quantize/src/lib.rs`（打开 `pub mod musicxml;`）

**Interfaces:**
- Consumes: `score_core::MusicalScore`
- Produces: `score_quantize::musicxml::to_musicxml(score: &MusicalScore) -> String`

- [ ] **Step 1: 写 musicxml.rs**

```rust
use score_core::MusicalScore;
use std::fmt::Write;

fn pitch_xml(midi: u8) -> String {
    let names = ["C", "C", "D", "D", "E", "F", "F", "G", "G", "A", "A", "B"];
    let alters = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
    let pc = (midi % 12) as usize;
    let octave = (midi / 12) as i32 - 1;
    let mut s = String::from("<pitch>");
    let _ = write!(s, "<step>{}</step>", names[pc]);
    if alters[pc] != 0 { let _ = write!(s, "<alter>{}</alter>", alters[pc]); }
    let _ = write!(s, "<octave>{}</octave></pitch>", octave);
    s
}

pub fn to_musicxml(score: &MusicalScore) -> String {
    let mut x = String::new();
    x.push_str("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
    x.push_str("<score-partwise version=\"4.0\">\n");
    x.push_str("  <part-list>\n");
    for p in &score.parts {
        let _ = write!(x, "    <score-part id=\"{}\"><part-name>{}</part-name></score-part>\n", p.id, p.name);
    }
    x.push_str("  </part-list>\n");
    for p in &score.parts {
        let _ = write!(x, "  <part id=\"{}\">\n", p.id);
        for (mi, m) in p.measures.iter().enumerate() {
            let _ = write!(x, "    <measure number=\"{}\">\n", m.number);
            if mi == 0 {
                let _ = write!(x,
                    "      <attributes><divisions>{}</divisions><key><fifths>{}</fifths></key>\
                     <time><beats>{}</beats><beat-type>{}</beat-type></time>\
                     <clef><sign>G</sign><line>2</line></clef></attributes>\n",
                    score.divisions, score.key_fifths, score.time_sig.beats, score.time_sig.beat_type);
            }
            for e in &m.elements {
                if e.is_rest {
                    let _ = write!(x, "      <note><rest/><duration>{}</duration>", e.duration_divisions);
                    if !e.note_type.is_empty() { let _ = write!(x, "<type>{}</type>", e.note_type); }
                    for _ in 0..e.dots { x.push_str("<dot/>"); }
                    x.push_str("</note>\n");
                    continue;
                }
                for (pi, midi) in e.pitches.iter().enumerate() {
                    x.push_str("      <note>");
                    if pi > 0 { x.push_str("<chord/>"); }
                    x.push_str(&pitch_xml(*midi));
                    let _ = write!(x, "<duration>{}</duration>", e.duration_divisions);
                    if e.tie_start { x.push_str("<tie type=\"start\"/>"); }
                    if e.tie_stop { x.push_str("<tie type=\"stop\"/>"); }
                    if !e.note_type.is_empty() { let _ = write!(x, "<type>{}</type>", e.note_type); }
                    for _ in 0..e.dots { x.push_str("<dot/>"); }
                    if let Some(t) = &e.tuplet {
                        let _ = write!(x, "<time-modification><actual-notes>{}</actual-notes><normal-notes>{}</normal-notes></time-modification>", t.actual, t.normal);
                    }
                    if e.tie_start || e.tie_stop {
                        x.push_str("<notations>");
                        if e.tie_stop { x.push_str("<tied type=\"stop\"/>"); }
                        if e.tie_start { x.push_str("<tied type=\"start\"/>"); }
                        x.push_str("</notations>");
                    }
                    x.push_str("</note>\n");
                }
            }
            x.push_str("    </measure>\n");
        }
        x.push_str("  </part>\n");
    }
    x.push_str("</score-partwise>\n");
    x
}
```

- [ ] **Step 2: 打开 lib.rs musicxml 模块 + 写往返校验测试**

lib.rs 打开 `pub mod musicxml;`。`crates/quantize/tests/musicxml_test.rs`：

```rust
use score_core::{Measure, MusicalScore, Part, ScoreElement, TimeSig};
use score_quantize::musicxml::to_musicxml;

fn sample_score() -> MusicalScore {
    MusicalScore {
        time_sig: TimeSig { beats: 4, beat_type: 4 },
        key_fifths: 0, divisions: 12, meter_source: "user".into(),
        parts: vec![Part {
            id: "P1".into(), name: "Piano".into(),
            measures: vec![Measure {
                number: 1,
                elements: vec![
                    ScoreElement { pitches: vec![60, 64, 67], duration_divisions: 12,
                        note_type: "quarter".into(), dots: 0, is_rest: false,
                        tie_start: false, tie_stop: false, chord: false, tuplet: None },
                    ScoreElement { pitches: vec![], duration_divisions: 36,
                        note_type: "half".into(), dots: 1, is_rest: true,
                        tie_start: false, tie_stop: false, chord: false, tuplet: None },
                ],
            }],
        }],
    }
}

#[test]
fn musicxml_roundtrip_parses() {
    let xml = to_musicxml(&sample_score());
    // 用标准 musicxml 解析器往返校验（dev-dep）
    let parsed = musicxml::read_score_data_partwise(xml.as_bytes().to_vec())
        .expect("生成的 MusicXML 应能被标准解析器读取");
    assert_eq!(parsed.part.len(), 1);
    assert_eq!(parsed.part[0].measure.len(), 1);
}

#[test]
fn musicxml_has_chord_and_rest() {
    let xml = to_musicxml(&sample_score());
    assert!(xml.contains("<chord/>"), "三和弦应含 chord 标志");
    assert!(xml.contains("<rest/>"), "应含休止");
    assert!(xml.contains("<divisions>12</divisions>"));
}

#[test]
fn quantize_then_layout_then_export_roundtrip() {
    // 端到端：量化 → 布局 → 导出 → 解析
    let notes = vec![
        score_core::NoteEvent { onset: 0.0, offset: 2.0, midi: 60, amplitude: 0.8 },
        score_core::NoteEvent { onset: 0.0, offset: 2.0, midi: 64, amplitude: 0.8 },
        score_core::NoteEvent { onset: 0.0, offset: 2.0, midi: 67, amplitude: 0.8 },
    ];
    let beats = [0.0f32, 0.5, 1.0, 1.5, 2.0];
    let q = score_quantize::quantize(&notes, &beats, 4);
    let score = score_quantize::layout::layout(&q, 4, "user");
    let xml = to_musicxml(&score);
    let parsed = musicxml::read_score_data_partwise(xml.as_bytes().to_vec()).unwrap();
    assert_eq!(parsed.part[0].measure.len(), 1);
}
```

> `musicxml::read_score_data_partwise` 返回 `ScorePartwise`，其字段名（`part`/`measure`）以 crate 实际定义为准；若字段名不同，按 docs.rs `elements::ScorePartwise` 调整断言（核心是"能解析 + part/measure 数量正确"）。

- [ ] **Step 3: 跑测试（首次拉 musicxml dev-dep）+ 提交**

```bash
cd /f/自动编码器 && cargo test -p score-quantize --test musicxml_test 2>&1 | tail -8
git add crates/quantize Cargo.lock
git commit -m "feat(quantize): MusicXML export + roundtrip validation via musicxml crate"
```

Expected: 3 测试过（若 ScorePartwise 字段名不符，按实际调整断言后重跑）。

---

### Task 5: API /api/score + 集成测试 + 语料验证

**Files:**
- Modify: `crates/api/Cargo.toml`（加 score-quantize 依赖）
- Modify: `crates/api/src/lib.rs`（加 /api/score 路由 + handler）
- Create: `crates/api/tests/score_test.rs`

**Interfaces:**
- Consumes: `score_transcribe::transcribe_wav`、`score_beat::{beats_wav, models_present}`、`score_quantize::{quantize, layout::layout, musicxml::to_musicxml}`
- Produces: `POST /api/score`（multipart：audio 必填，beats_per_bar/subdivision/format 可选）→ `Json<ScoreResponse>`，`ScoreResponse { score: MusicalScore, musicxml: Option<String>, beat: Option<BeatInfo> }`

- [ ] **Step 1: api Cargo.toml 加依赖**

`crates/api/Cargo.toml` `[dependencies]` 加 `score-quantize = { path = "../quantize" }`。

- [ ] **Step 2: lib.rs 加 ScoreResponse + 路由 + handler**

在 `app()` 的 Router 加 `.route("/api/score", post(score_handler))`。追加：

```rust
#[derive(serde::Serialize)]
struct ScoreResponse {
    score: score_core::MusicalScore,
    musicxml: Option<String>,
    beat: Option<score_core::BeatInfo>,
}

async fn score_handler(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Result<Json<ScoreResponse>, ApiError> {
    let mut audio_bytes: Option<bytes::Bytes> = None;
    let mut params = score_core::TranscribeParams::default();
    let mut beats_per_bar: Option<u32> = None;
    let mut subdivision: u32 = 4;
    let mut want_xml = false;
    while let Some(field) = multipart.next_field().await? {
        let name = field.name().unwrap_or("").to_string();
        match name.as_str() {
            "audio" => audio_bytes = Some(field.bytes().await?),
            "amp" => { if let Ok(v) = field.text().await?.parse::<f32>() { params.amp_threshold = v; } }
            "merge_ms" => { if let Ok(v) = field.text().await?.parse::<f64>() { params.merge_gap_ms = v; } }
            "beats_per_bar" => { if let Ok(v) = field.text().await?.parse::<u32>() { beats_per_bar = Some(v); } }
            "subdivision" => { if let Ok(v) = field.text().await?.parse::<u32>() { if [3,4,6,12].contains(&v) { subdivision = v; } } }
            "format" => { if field.text().await? == "musicxml" { want_xml = true; } }
            _ => {}
        }
    }
    let bytes = audio_bytes.ok_or(ApiError(StatusCode::BAD_REQUEST, "missing 'audio' field".into()))?;
    let tmp = TempWav(std::env::temp_dir().join(format!("sw-score-{}-{}.wav",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos())));
    std::fs::write(&tmp.0, &bytes)?;
    let path = tmp.0.to_str().ok_or(ApiError(StatusCode::INTERNAL_SERVER_ERROR, "temp path not utf-8".into()))?;

    let notes = score_transcribe::transcribe_wav(path, &params)?;
    let beat = if state.models_available {
        Some(score_beat::beats_wav(path, &state.mel_model, &state.beat_model)?)
    } else { None };

    // meter：用户传入优先；否则用推断值；再否则默认 4
    let (bpb, meter_source) = match beats_per_bar {
        Some(v) => (v, "user"),
        None => match &beat {
            Some(b) if b.beats_per_bar >= 1 => (b.beats_per_bar, "inferred"),
            _ => (4, "default"),
        },
    };
    let beats_vec: Vec<f32> = beat.as_ref().map(|b| b.beats.clone()).unwrap_or_default();
    let score = if beats_vec.len() >= 2 {
        let q = score_quantize::quantize(&notes, &beats_vec, subdivision);
        score_quantize::layout::layout(&q, bpb, meter_source)
    } else {
        // 无拍点：用 BPM 估计构造均匀网格（fallback）
        let bpm = beat.as_ref().map(|b| b.bpm).filter(|x| *x > 0.0).unwrap_or(120.0);
        let spb = 60.0 / bpm as f64;
        let max_t = notes.iter().map(|n| n.offset).fold(0.0f64, f64::max);
        let n_beats = (max_t / spb).ceil() as usize + 2;
        let grid: Vec<f32> = (0..n_beats).map(|i| (i as f64 * spb) as f32).collect();
        let q = score_quantize::quantize(&notes, &grid, subdivision);
        score_quantize::layout::layout(&q, bpb, meter_source)
    };
    let musicxml = if want_xml { Some(score_quantize::musicxml::to_musicxml(&score)) } else { None };
    Ok(Json(ScoreResponse { score, musicxml, beat }))
}
```

- [ ] **Step 3: 写集成测试**

`crates/api/tests/score_test.rs`：

```rust
use axum::{body::Body, http::Request};
use tower::ServiceExt;

fn fixture(name: &str) -> String {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../m0cli/tests/fixtures").join(name).to_string_lossy().into_owned()
}
fn models_dir() -> String {
    std::env::var("M0_BEAT_MODELS").unwrap_or_else(|_| "models".to_string())
}
fn multipart(fields: &[(&str, &str)], file: Option<(&str, &str, &[u8])>) -> Vec<u8> {
    let b = "XBOUNDARY";
    let mut out = Vec::new();
    for (k, v) in fields {
        out.extend_from_slice(format!("--{b}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n").as_bytes());
    }
    if let Some((name, fname, data)) = file {
        out.extend_from_slice(format!("--{b}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"{fname}\"\r\nContent-Type: audio/wav\r\n\r\n").as_bytes());
        out.extend_from_slice(data);
        out.extend_from_slice(b"\r\n");
    }
    out.extend_from_slice(format!("--{b}--\r\n").as_bytes());
    out
}

#[tokio::test]
async fn score_endpoint_returns_measures_and_xml() {
    let app = score_api::app(&models_dir());
    let wav = std::fs::read(fixture("beat.wav")).unwrap();
    let body = multipart(&[("beats_per_bar", "4"), ("format", "musicxml")], Some(("audio", "beat.wav", &wav)));
    let req = Request::builder().method("POST").uri("/api/score")
        .header("content-type", "multipart/form-data; boundary=XBOUNDARY")
        .body(Body::from(body)).unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 200);
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap();
    let v: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(v["score"]["meter_source"], "user");
    assert_eq!(v["score"]["time_sig"]["beats"], 4);
    assert!(v["score"]["parts"][0]["measures"].as_array().unwrap().len() >= 1);
    let xml = v["musicxml"].as_str().unwrap();
    assert!(xml.contains("<score-partwise"));
    // 往返校验
    musicxml::read_score_data_partwise(xml.as_bytes().to_vec()).expect("API 输出的 MusicXML 应可解析");
}
```

> api 的 `[dev-dependencies]` 加 `musicxml = "1.1"`（供测试往返校验）。

- [ ] **Step 4: 跑测试 + 全量回归 + 提交**

```bash
cd /f/自动编码器
M0_BEAT_MODELS="/f/tmp/btprobe/models" cargo test -p score-api --test score_test 2>&1 | tail -6
M0_BEAT_MODELS="/f/tmp/btprobe/models" cargo test --workspace 2>&1 | grep -E "test result: ok|FAILED|error\[" | head -20
git add crates/api Cargo.lock
git commit -m "feat(api): /api/score endpoint — quantize+layout+MusicXML, meter overridable"
```

Expected: score_test 过；workspace 全绿。

---

## Self-Review（写作时自查）

- **Spec 覆盖**：设计 §3.3 层② MusicalScore → Task 1；§9 M2「量化流水线 + 拍→小节落谱 + MusicXML 导出」→ Task 2/3/4；M0「meter 可推翻」→ Task 5 `beats_per_bar` 参数 + `meter_source`；三连音 → grid snap_duration(3) + duration_to_type tuplet。**推迟项明示**：调号检测（默认 C）、多声部分离（M2b）、渲染（M3）。
- **占位扫描**：无 TBD/TODO；代码块均可运行。Task 4 注明 ScorePartwise 字段名以 crate 实际为准（唯一需执行时核对处）。
- **类型一致性**：`QuantizedNote{onset_beat,duration_beats,midi}` Task 2 定义、Task 3/5 使用一致；`layout(notes,beats_per_bar,meter_source)` Task 3 定义、Task 5 调用一致；`to_musicxml(&MusicalScore)` Task 4 定义、Task 5 调用一致；`ScoreElement` 字段 Task 1 定义、Task 3 构造、Task 4 消费一致；divisions=12 全程一致。
- **已知风险**：① musicxml crate 的 ScorePartwise 字段名需执行时核对（Task 4 已注明）；② 事件分段布局对复杂复产出近似（已诚实声明 M2 范围）；③ duration_to_type 兜底分支理论上吸附后不触发，但保留以防浮点边界。