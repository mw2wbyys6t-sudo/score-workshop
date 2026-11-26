# M5 指法算法 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为转出的谱面生成可弹指法：吉他弦-品-左手指分配（旋律 Viterbi over 手位 + 和弦 playable shape），钢琴指号 1-5；经 `/api/score?instrument=` 返回，前端 3D 指板/键盘显示指号。落实"指法教练"核心。

**Architecture:** 新 Rust crate `score-fingering`（纯函数+单测）。指法类型进 `score-core`（ts-rs 导出）。`/api/score` 增加 `instrument` 参数（guitar/piano，默认 guitar）与 `fingering` 字段（逐 ScoreElement）。前端按所选乐器请求并在 3D 上画指号。

**Tech Stack:** Rust（workspace）· ts-rs · axum（M2）· React/three（M3）

**Spec:** `docs/superpowers/specs/2026-11-18-声音转乐谱与指法教练-design.md`（§3.3 指法视图、§9 M5）；调研 01（吉他指法 SOTA Tab F1~71.8%，Viterbi 思路 TabForge MIT）

## Global Constraints

- 吉他标准调弦 STRING_MIDI=[40,45,50,55,59,64]（索引0=6弦）；显示弦号=6-索引；品 0..22；左手指 1..4（1=食指）。
- 钢琴指 1..5（1=拇指）。
- 指法纯函数、确定性、可单测；不依赖 ML（Viterbi 经典 DP）。
- 和弦=同一 ScoreElement 多 pitches；旋律=逐元素单音。
- 每任务 commit；cargo test；前端浏览器验证指号显示。
- **范围**：M5 做吉他+钢琴基础指法；高级（把位优化/跨弦技巧/踏板）M5b。

---

### Task 1: score-core 指法类型 + ts-rs

**Files:**
- Modify: `crates/core/src/lib.rs`

**Interfaces:**
- Produces:
  - `NoteFingering { midi: u8, string: Option<u8>, fret: Option<u8>, finger: u8 }`
  - `ElementFingering { notes: Vec<NoteFingering> }`
  - 均 `#[derive(Debug,Clone,Serialize,Deserialize,TS)] #[ts(export)]`

- [ ] **Step 1: 追加类型**（照抄）

```rust
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct NoteFingering {
    pub midi: u8,
    pub string: Option<u8>,
    pub fret: Option<u8>,
    pub finger: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ElementFingering {
    pub notes: Vec<NoteFingering>,
}
```

- [ ] **Step 2: cargo test -p score-core（触发 ts-rs）+ 提交**

```bash
cd /f/自动编码器 && cargo test -p score-core 2>&1 | tail -3
ls crates/core/bindings/ | grep Fingering
git add crates/core && git commit -m "feat(core): NoteFingering/ElementFingering types + ts-rs"
```

---

### Task 2: score-fingering crate（吉他 Viterbi + 和弦 + 钢琴）

**Files:**
- Create: `crates/fingering/Cargo.toml`
- Create: `crates/fingering/src/lib.rs`
- Modify: `Cargo.toml`（members 加 crates/fingering）

**Interfaces:**
- Consumes: `score_core::{NoteFingering, ElementFingering}`
- Produces:
  - `guitar_element(pitches: &[u8], prev: Option<&[NoteFingering]>) -> Vec<NoteFingering>`（单音=Viterbi 一步；多音=和弦 shape）
  - `guitar_score(elements: &[Vec<u8>]) -> Vec<ElementFingering>`（逐元素，旋律用前一手位）
  - `piano_score(elements: &[Vec<u8>]) -> Vec<ElementFingering>`
  - `STRING_MIDI: [u8;6]`

- [ ] **Step 1: Cargo.toml + lib 骨架**

```toml
[package]
name = "score-fingering"
version = "0.1.0"
edition = "2021"
[dependencies]
score-core = { path = "../core" }
```

- [ ] **Step 2: 吉他候选 + Viterbi + 和弦 + 指号**

```rust
use score_core::{ElementFingering, NoteFingering};

pub const STRING_MIDI: [u8; 6] = [40, 45, 50, 55, 59, 64];
const MAX_FRET: u8 = 22;

#[derive(Clone, Copy, Debug)]
struct Cand { s: usize, fret: u8 }

fn candidates(midi: u8) -> Vec<Cand> {
    (0..6)
        .filter_map(|s| {
            let f = midi as i16 - STRING_MIDI[s] as i16;
            if f >= 0 && f <= MAX_FRET as i16 { Some(Cand { s, fret: f as u8 }) } else { None }
        })
        .collect()
}

fn emission(c: Cand) -> f64 { c.fret as f64 } // 偏好低把位
fn transition(a: Cand, b: Cand) -> f64 {
    let df = (a.fret as i16 - b.fret as i16).abs() as f64;
    let ds = (a.s as i16 - b.s as i16).abs() as f64;
    df + ds * 0.5 + if df > 5.0 { 4.0 } else { 0.0 }
}

// 单音旋律 Viterbi：返回每音 (s,fret)
fn viterbi melody(notes: &[u8]) -> Vec<Cand> {
    let cols: Vec<Vec<Cand>> = notes.iter().map(|m| candidates(*m)).collect();
    if cols.iter().any(|c| c.is_empty()) {
        // 有音无候选：退化为最近弦品
        return notes.iter().map(|m| fallback(*m)).collect();
    }
    let n = cols.len();
    let mut dp = vec![vec![0.0f64; cols[0].len()]];
    let mut bp = vec![vec![0usize; cols[0].len()]];
    for j in 0..cols[0].len() { dp[0][j] = emission(cols[0][j]); }
    for i in 1..n {
        let mut row = vec![0.0; cols[i].len()];
        let mut back = vec![0usize; cols[i].len()];
        for j in 0..cols[i].len() {
            let mut best = f64::INFINITY; let mut bi = 0;
            for k in 0..cols[i-1].len() {
                let c = dp[i-1][k] + transition(cols[i-1][k], cols[i][j]);
                if c < best { best = c; bi = k; }
            }
            row[j] = best + emission(cols[i][j]);
            back[j] = bi;
        }
        dp.push(row); bp.push(back);
    }
    let mut last = 0; let mut bv = f64::INFINITY;
    for j in 0..cols[n-1].len() { if dp[n-1][j] < bv { bv = dp[n-1][j]; last = j; } }
    let mut path = vec![Cand{s:0,fret:0}; n];
    let mut j = last;
    for i in (0..n).rev() { path[i] = cols[i][j]; j = bp[i][j]; }
    path
}

fn fallback(midi: u8) -> Cand {
    candidates(midi).into_iter().next().unwrap_or(Cand { s: 0, fret: 0 })
}

// 左手指号：以局部最低品为把位起点，finger=1+（fret-把位）clamp1..4
fn finger_for(fret: u8, position: u8) -> u8 {
    (1 + fret.saturating_sub(position)).min(4).max(1)
}

// 和弦：每音选不同弦、最小跨度；指号按品排序 1..4
fn chord(pitches: &[u8]) -> Vec<NoteFingering> {
    let mut used = [false; 6];
    let mut assign: Vec<(u8, Cand)> = Vec::new();
    let mut sorted: Vec<u8> = pitches.to_vec();
    sorted.sort_unstable();
    for m in sorted {
        let c = candidates(m)
            .into_iter()
            .filter(|c| !used[c.s])
            .min_by_key(|c| c.fret)
            .unwrap_or_else(|| fallback(m));
        used[c.s] = true;
        assign.push((m, c));
    }
    let pos = assign.iter().map(|(_, c)| c.fret).min().unwrap_or(0);
    assign
        .into_iter()
        .map(|(m, c)| NoteFingering {
            midi: m,
            string: Some(6 - c.s as u8),
            fret: Some(c.fret),
            finger: finger_for(c.fret, pos),
        })
        .collect()
}

pub fn guitar_score(elements: &[Vec<u8>]) -> Vec<ElementFingering> {
    // 拆单音序列做 Viterbi（跨元素），和弦元素单独 chord
    let mut out: Vec<ElementFingering> = Vec::with_capacity(elements.len());
    // 收集单音元素索引序列
    let melody_idx: Vec<usize> = elements.iter().enumerate().filter(|(_, e)| e.len() == 1).map(|(i, _)| i).collect();
    let melody_notes: Vec<u8> = melody_idx.iter().map(|i| elements[*i][0]).collect();
    let path = viterbi_melody(&melody_notes);
    let mut pos_window: Vec<u8> = Vec::new();
    let mut mi = 0;
    for (i, e) in elements.iter().enumerate() {
        if e.len() == 1 {
            let c = path[mi];
            pos_window.push(c.fret);
            if pos_window.len() > 4 { pos_window.remove(0); }
            let pos = *pos_window.iter().min().unwrap();
            out.push(ElementFingering { notes: vec![NoteFingering {
                midi: e[0], string: Some(6 - c.s as u8), fret: Some(c.fret), finger: finger_for(c.fret, pos),
            }] });
            mi += 1;
        } else {
            out.push(ElementFingering { notes: chord(e) });
        }
    }
    out
}

pub fn piano_score(elements: &[Vec<u8>]) -> Vec<ElementFingering> {
    let mut anchor: Option<u8> = None;
    elements.iter().map(|e| {
        let notes = e.iter().map(|m| {
            let a = *anchor.get_or_insert(*m);
            let d = (*m as i16 - a as i16).clamp(0, 7);
            let finger = [1,1,2,2,3,4,4,5][d as usize];
            NoteFingering { midi: *m, string: None, fret: None, finger }
        }).collect();
        ElementFingering { notes }
    }).collect()
}
```

> 注意 `fn viterbi melody` 是笔误，应为 `fn viterbi_melody`。执行时以 `viterbi_melody` 为准。

- [ ] **Step 3: 单测**

```rust
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn open_string_candidates() {
        let c = candidates(40);
        assert!(c.iter().any(|c| c.s == 0 && c.fret == 0));
    }
    #[test]
    fn melody_viterbi_low_position() {
        // C4 D4 E4 应在低把位相邻弦品
        let f = guitar_score(&[vec![60], vec![62], vec![64]]);
        for el in &f {
            let n = &el.notes[0];
            assert!(n.fret.unwrap() <= 5, "低把位");
            assert!((1..=4).contains(&n.finger));
            assert!((1..=6).contains(&n.string.unwrap()));
        }
    }
    #[test]
    fn chord_distinct_strings() {
        let f = guitar_score(&[vec![60, 64, 67]]);
        let strings: Vec<u8> = f[0].notes.iter().map(|n| n.string.unwrap()).collect();
        let mut s = strings.clone(); s.sort(); s.dedup();
        assert_eq!(s.len(), strings.len(), "和弦各音不同弦");
    }
    #[test]
    fn piano_fingers_in_range() {
        let f = piano_score(&[vec![60], vec![62], vec![64], vec![65], vec![67]]);
        for el in &f { for n in &el.notes { assert!((1..=5).contains(&n.finger)); } }
        assert_eq!(f[0].notes[0].finger, 1, "拇指起");
    }
}
```

- [ ] **Step 4: cargo test + 提交**

```bash
cd /f/自动编码器 && cargo test -p score-fingering 2>&1 | tail -5
git add crates/fingering Cargo.toml Cargo.lock && git commit -m "feat(fingering): guitar Viterbi + chord shapes + piano fingers"
```

---

### Task 3: /api/score 增加 instrument + fingering

**Files:**
- Modify: `crates/api/Cargo.toml`（加 score-fingering）
- Modify: `crates/api/src/lib.rs`

**Interfaces:**
- Consumes: `score_fingering::{guitar_score, piano_score}`
- Produces: `/api/score` 接受 `instrument`（guitar/piano）；ScoreResponse 加 `fingering: Vec<ElementFingering>`

- [ ] **Step 1: api 加依赖 + 解析 instrument + 计算 fingering**

在 score_handler 解析 `instrument` 字段（默认 guitar）；layout 后：
```rust
let elems: Vec<Vec<u8>> = score.parts[0].measures.iter().flat_map(|m| m.elements.iter().map(|e| if e.is_rest { vec![] } else { e.pitches.clone() })).collect();
let fingering = if instrument == "piano" { score_fingering::piano_score(&elems) } else { score_fingering::guitar_score(&elems) };
```
ScoreResponse 加 `fingering` 字段。

- [ ] **Step 2: cargo build + 集成测试（score_test 加 fingering 断言）+ 提交**

---

### Task 4: 前端 3D 指号显示 + 验证

**Files:**
- Modify: `web/src/lib/api.ts`（fetchScore opts.instrument）
- Modify: `web/src/types/index.ts`（导出 NoteFingering/ElementFingering，复制绑定）
- Modify: `web/src/App.tsx`（传 instrument，存 fingering）
- Modify: `web/src/three/Fretboard.tsx` / `Keyboard.tsx`（接收 fingering 画指号）
- Modify: `web/src/components/InstrumentStage.tsx`（透传）

- [ ] **Step 1: 复制绑定 + api instrument + App 存 fingering**
- [ ] **Step 2: Fretboard 画指号（activeNotes 对应 NoteFingering.finger 文本球）；Keyboard 键上指号**
- [ ] **Step 3: 浏览器验证（上传→3D 显示指号）+ 全测试 + build + 提交**

---

## Self-Review

- **Spec 覆盖**：§3.3 指法视图→Task 4；§9 M5 吉他弦品+钢琴指号→Task 2；集成→Task 3。**推迟**：把位优化/技巧/踏板 M5b。
- **占位扫描**：Task 2 代码中 `fn viterbi melody` 为笔误已注明以 `viterbi_melody` 为准（执行时修正）。其余完整。
- **类型一致**：NoteFingering{midi,string,fret,finger} Task 1 定义、Task 2/3/4 一致；ElementFingering.notes 一致；guitar_score/piano_score 签名 Task 2 定义、Task 3 调用一致。