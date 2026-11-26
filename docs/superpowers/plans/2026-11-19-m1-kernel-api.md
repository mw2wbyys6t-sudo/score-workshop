# M1 内核产品化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 M0 的测量工具 `m0cli` 重构为可复用的 Rust 内核库（`score-transcribe` / `score-beat`）+ 共享类型契约（`score-core`，ts-rs 导出 TS）+ axum 上传/转录 HTTP API（`score-api`），让"音频进 → 结构化音符+拍点出"成为可被前端调用的服务。

**Architecture:** 四个 crate：`score-core`（IR 类型 + serde + ts-rs）、`score-transcribe`（basic-pitch-rs 封装 + 后处理）、`score-beat`（beat-this 封装 + BPM/拍号 + EOF 修整）、`score-api`（axum，multipart 上传 → 调两库 → JSON）。`m0cli` 重构为依赖这些库的薄 CLI，测试保持绿。领域逻辑纯函数、零 IO 框架依赖。

**Tech Stack:** Rust 1.98.1 · axum 0.8.9（`multipart`,`json`,`tokio` features）· ts-rs 12.0.1 · tokio 1.54.1（`rt-multi-thread`,`macros`,`net`）· basic-pitch-rs 0.2.0 · beat-this 1.1.0 · hound 3.5 · serde/serde_json 1 · tower 0.5（dev，`util`）

**Spec:** `docs/superpowers/specs/2026-11-18-声音转乐谱与指法教练-design.md`（§3 架构、§5 选型）；M0 实测见 `m0/reports/m0-report.md`

## Global Constraints

- 工作目录 `F:\自动编码器`，分支 `m0-baseline`（M1 继续在此分支，或新建 `m1-kernel`，执行时定）。
- **M0 实测默认参数：`amp_threshold=0.45, merge_gap_ms=30.0`**（`TranscribeParams::default()`），作为 API 默认值，可被请求参数覆盖。
- **BPM / 拍号是估计值**，API 原样返回，前端/编辑器后续可推翻（M3/M4）；本计划不做量化。
- crate 命名：目录 `crates/{core,transcribe,beat,api}`，包名 `score-{core,transcribe,beat,api}`，lib 名 `score_{core,transcribe,beat,api}`。
- Python 一律 `PYTHONUTF8=1`、路径 `F:/...`；Rust workspace target 在**根目录** `target/`（不是 crate 子目录）。
- 模型不入库：beat 模型经 `scripts/download-models.sh` 拉到 `models/`；API 从 `BEAT_MODELS_DIR`（默认 `models`）读取，缺失时 `beat=None` 优雅降级。
- 每个任务结束 commit；提交信息 `feat:`/`refactor:`/`test:`/`chore:` 前缀；每笔提交须可编译。
- **明确推迟（不在 M1）**：异步任务状态机、SSE 进度、音频资产持久化、局部重转录、量化/落谱（M2）、CORS（M3 前端接入时加）、共享模型状态优化（M1b）。

---

### Task 1: score-core — IR 类型契约 + ts-rs 导出

**Files:**
- Create: `crates/core/Cargo.toml`
- Create: `crates/core/src/lib.rs`
- Modify: `Cargo.toml`（workspace members 加 `crates/core`）

**Interfaces:**
- Consumes: 无
- Produces（后续所有 crate 依赖这些精确类型）:
  - `score_core::NoteEvent { onset: f64, offset: f64, midi: u8, amplitude: f32 }`
  - `score_core::BeatInfo { beats: Vec<f32>, downbeats: Vec<f32>, bpm: f32, beats_per_bar: u32 }`
  - `score_core::TranscribeParams { amp_threshold: f32, merge_gap_ms: f64 }`，`Default` = `{0.45, 30.0}`
  - `score_core::TranscriptionResult { notes: Vec<NoteEvent>, beat: Option<BeatInfo>, params: TranscribeParams }`
  - 全部 `#[derive(Debug, Clone, Serialize, Deserialize, TS)] #[ts(export)]`

- [ ] **Step 1: 写 Cargo.toml 与类型**

`crates/core/Cargo.toml`：

```toml
[package]
name = "score-core"
version = "0.1.0"
edition = "2021"

[dependencies]
serde = { version = "1", features = ["derive"] }
ts-rs = "12.0"
```

`crates/core/src/lib.rs`：

```rust
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct NoteEvent {
    pub onset: f64,
    pub offset: f64,
    pub midi: u8,
    pub amplitude: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct BeatInfo {
    pub beats: Vec<f32>,
    pub downbeats: Vec<f32>,
    pub bpm: f32,
    pub beats_per_bar: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TranscribeParams {
    pub amp_threshold: f32,
    pub merge_gap_ms: f64,
}

impl Default for TranscribeParams {
    fn default() -> Self {
        // M0 实测最优操作点（m0/reports/m0-report.md §1）
        Self { amp_threshold: 0.45, merge_gap_ms: 30.0 }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TranscriptionResult {
    pub notes: Vec<NoteEvent>,
    pub beat: Option<BeatInfo>,
    pub params: TranscribeParams,
}
```

- [ ] **Step 2: workspace 加成员**

`Cargo.toml`（根）的 `members` 改为 `["crates/m0cli", "crates/core"]`。

- [ ] **Step 3: 写导出测试（验证 ts-rs 生成 + serde 往返）**

`crates/core/tests/contract_test.rs`：

```rust
use score_core::{NoteEvent, TranscribeParams, TranscriptionResult};

#[test]
fn default_params_match_m0() {
    let p = TranscribeParams::default();
    assert_eq!(p.amp_threshold, 0.45);
    assert_eq!(p.merge_gap_ms, 30.0);
}

#[test]
fn serde_roundtrip() {
    let r = TranscriptionResult {
        notes: vec![NoteEvent { onset: 0.01, offset: 1.0, midi: 60, amplitude: 0.72 }],
        beat: None,
        params: TranscribeParams::default(),
    };
    let json = serde_json::to_string(&r).unwrap();
    let back: TranscriptionResult = serde_json::from_str(&json).unwrap();
    assert_eq!(back.notes.len(), 1);
    assert_eq!(back.notes[0].midi, 60);
    assert!(back.beat.is_none());
}
```

> `serde_json` 需作 dev-dependency：在 `crates/core/Cargo.toml` 加 `[dev-dependencies] serde_json = "1"`。

- [ ] **Step 4: 跑测试（触发 ts-rs 导出）**

```bash
cd /f/自动编码器 && cargo test -p score-core 2>&1 | tail -6
ls crates/core/bindings/
```

Expected: 2 测试过；`crates/core/bindings/` 下生成 `NoteEvent.ts`、`BeatInfo.ts`、`TranscribeParams.ts`、`TranscriptionResult.ts`。

- [ ] **Step 5: 检查生成的 TS 内容**

```bash
cat crates/core/bindings/NoteEvent.ts crates/core/bindings/TranscriptionResult.ts
```

Expected: `export type NoteEvent = { onset: number, offset: number, midi: number, amplitude: number, };` 且 `TranscriptionResult` 的 `beat: BeatInfo | null`。

- [ ] **Step 6: 提交**

```bash
git add crates/core Cargo.toml Cargo.lock
git commit -m "feat(core): IR types with serde + ts-rs contract (M0 default params)"
```

---

### Task 2: score-transcribe 库 + m0cli 转录重构

**Files:**
- Create: `crates/transcribe/Cargo.toml`
- Create: `crates/transcribe/src/lib.rs`
- Modify: `Cargo.toml`（members 加 `crates/transcribe`）
- Modify: `crates/m0cli/Cargo.toml`（依赖改为 score-transcribe/score-core，移除 basic-pitch-rs/hound）
- Modify: `crates/m0cli/src/transcribe.rs`（改为薄封装）
- Modify: `crates/m0cli/src/main.rs`（transcribe 分支用 TranscribeParams）
- Modify: `crates/m0cli/tests/transcribe_test.rs`（用 core 字段名）

**Interfaces:**
- Consumes: `score_core::{NoteEvent, TranscribeParams}`（Task 1）
- Produces:
  - `score_transcribe::transcribe_wav(path: &str, params: &TranscribeParams) -> Result<Vec<NoteEvent>, Box<dyn Error>>`
  - `score_transcribe::filter_and_merge(notes: Vec<basic_pitch::NoteEvent>, params: &TranscribeParams) -> Vec<NoteEvent>`
  - `score_transcribe::read_mono_22050(path: &str) -> Result<Vec<f32>, Box<dyn Error>>`（pub，供 API/测试复用）

- [ ] **Step 1: 写 Cargo.toml**

`crates/transcribe/Cargo.toml`：

```toml
[package]
name = "score-transcribe"
version = "0.1.0"
edition = "2021"

[dependencies]
score-core = { path = "../core" }
basic-pitch-rs = "0.2.0"
hound = "3.5"
```

workspace `members` 加 `"crates/transcribe"`。

- [ ] **Step 2: 写 lib（从 m0cli 迁移逻辑，输出 core 类型）**

`crates/transcribe/src/lib.rs`：

```rust
use basic_pitch as bpp;
use basic_pitch::constants::AUDIO_SAMPLE_RATE;
use score_core::{NoteEvent, TranscribeParams};
use std::error::Error;

pub fn transcribe_wav(path: &str, params: &TranscribeParams) -> Result<Vec<NoteEvent>, Box<dyn Error>> {
    let audio = read_mono_22050(path)?;
    let transcriber = bpp::BasicPitch::new()?;
    let transcription = transcriber.transcribe(&audio)?;
    Ok(filter_and_merge(transcription.notes, params))
}

/// 上游 NoteEvent → core NoteEvent，按 amp 过滤（八度幽灵），同音高相邻段合并。
pub fn filter_and_merge(notes: Vec<bpp::NoteEvent>, params: &TranscribeParams) -> Vec<NoteEvent> {
    let mut kept: Vec<NoteEvent> = notes
        .into_iter()
        .filter(|n| n.amplitude >= params.amp_threshold)
        .map(|n| NoteEvent { onset: n.start_s, offset: n.end_s, midi: n.pitch, amplitude: n.amplitude })
        .collect();
    kept.sort_by(|a, b| a.midi.cmp(&b.midi).then(a.onset.total_cmp(&b.onset)));
    let mut out: Vec<NoteEvent> = Vec::new();
    for n in kept {
        if let Some(last) = out.last_mut() {
            if last.midi == n.midi && (n.onset - last.offset).abs() < params.merge_gap_ms / 1000.0 {
                last.offset = last.offset.max(n.offset);
                last.amplitude = last.amplitude.max(n.amplitude);
                continue;
            }
        }
        out.push(n);
    }
    out.sort_by(|a, b| a.onset.total_cmp(&b.onset));
    out
}

pub fn read_mono_22050(path: &str) -> Result<Vec<f32>, Box<dyn Error>> {
    let mut reader = hound::WavReader::open(path)?;
    let spec = reader.spec();
    let channels = usize::from(spec.channels);
    let interleaved: Vec<f32> = match spec.sample_format {
        hound::SampleFormat::Float => reader.samples::<f32>().collect::<Result<_, _>>()?,
        hound::SampleFormat::Int => {
            let scale = 1.0 / f64::from(1_u32 << (spec.bits_per_sample - 1));
            reader.samples::<i32>().map(|s| s.map(|s| (f64::from(s) * scale) as f32)).collect::<Result<_, _>>()?
        }
    };
    let mono: Vec<f32> = if channels == 1 {
        interleaved
    } else {
        interleaved.chunks_exact(channels).map(|f| f.iter().sum::<f32>() / channels as f32).collect()
    };
    if spec.sample_rate == AUDIO_SAMPLE_RATE {
        return Ok(mono);
    }
    let ratio = AUDIO_SAMPLE_RATE as f64 / spec.sample_rate as f64;
    let out_len = (mono.len() as f64 * ratio).ceil() as usize;
    Ok((0..out_len).map(|i| {
        let c = i as f64 / ratio;
        let idx = c.floor() as usize;
        let frac = (c - idx as f64) as f32;
        let a = mono[idx.min(mono.len() - 1)];
        let b = mono[(idx + 1).min(mono.len() - 1)];
        a + (b - a) * frac
    }).collect())
}
```

- [ ] **Step 3: 重构 m0cli 转录为薄封装**

`crates/m0cli/Cargo.toml` 依赖改为：

```toml
[dependencies]
score-core = { path = "../core" }
score-transcribe = { path = "../transcribe" }
score-beat = { path = "../beat" }
serde_json = "1"
```

> `score-beat` 在 Task 3 创建；本步骤先只加 `score-core`/`score-transcribe`/`serde_json`，Task 3 再加 `score-beat`。移除 `basic-pitch-rs`、`hound`、`serde`（不再直接用）。

`crates/m0cli/src/transcribe.rs` 改为：

```rust
pub use score_transcribe::{filter_and_merge, read_mono_22050, transcribe_wav};
```

`crates/m0cli/src/main.rs` 的 transcribe 分支改为构造 `TranscribeParams`：

```rust
Some("transcribe") => {
    let path = args.get(1).expect("usage: m0cli transcribe <wav> [amp] [merge_ms]");
    let amp: f32 = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(0.45);
    let merge_ms: f64 = args.get(3).and_then(|s| s.parse().ok()).unwrap_or(30.0);
    let params = score_core::TranscribeParams { amp_threshold: amp, merge_gap_ms: merge_ms };
    match m0cli::transcribe::transcribe_wav(path, &params) {
        Ok(notes) => {
            for n in &notes {
                println!("{{\"onset\":{:.4},\"offset\":{:.4},\"midi\":{},\"amplitude\":{:.4}}}",
                    n.onset, n.offset, n.midi, n.amplitude);
            }
            eprintln!("NOTE_COUNT {}", notes.len());
        }
        Err(e) => { eprintln!("ERROR {e}"); exit(1); }
    }
}
```

- [ ] **Step 4: 更新 m0cli 转录测试用 core 字段名**

`crates/m0cli/tests/transcribe_test.rs` 改为：

```rust
use score_core::TranscribeParams;
use std::path::Path;

fn fixture(name: &str) -> String {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures").join(name).to_string_lossy().into_owned()
}

#[test]
fn chords_filtered_matches_truth_exactly() {
    let params = TranscribeParams { amp_threshold: 0.45, merge_gap_ms: 100.0 };
    let notes = m0cli::transcribe::transcribe_wav(&fixture("chords.wav"), &params).unwrap();
    assert_eq!(notes.len(), 6, "应恰好 6 音: {:?}", notes.iter().map(|n| n.midi).collect::<Vec<_>>());
    let mut pitches: Vec<u8> = notes.iter().map(|n| n.midi).collect();
    pitches.sort_unstable();
    assert_eq!(pitches, vec![60, 64, 65, 67, 69, 72]);
    let mut on: Vec<f64> = notes.iter().map(|n| n.onset).collect();
    on.sort_by(|a, b| a.total_cmp(b));
    for (i, expect) in [0.0, 0.0, 0.0, 2.0, 2.0, 2.0].iter().enumerate() {
        assert!((on[i] - expect).abs() < 0.06, "onset #{i}: {} vs {expect}", on[i]);
    }
}

#[test]
fn amp_threshold_removes_octave_ghosts() {
    let params = TranscribeParams { amp_threshold: 0.0, merge_gap_ms: 0.0 };
    let raw = m0cli::transcribe::transcribe_wav(&fixture("chords.wav"), &params).unwrap();
    assert!(raw.len() > 6, "raw 应含幽灵音，实际 {}", raw.len());
    let ghosts: Vec<u8> = raw.iter().map(|n| n.midi).filter(|p| *p == 79 || *p == 84).collect();
    assert!(!ghosts.is_empty(), "合成音应触发八度幽灵");
}
```

- [ ] **Step 5: 跑测试**

```bash
cd /f/自动编码器 && cargo test -p score-transcribe -p m0cli --test transcribe_test 2>&1 | tail -6
```

Expected: m0cli 2 测试过。（`score-transcribe` 本身暂无独立测试，逻辑由 m0cli 测试覆盖；Task 5 API 测试再覆盖一遍。）

- [ ] **Step 6: 端到端 + 提交**

```bash
cargo run -p m0cli --release -- transcribe "crates/m0cli/tests/fixtures/chords.wav" 0.45 30 2>&1 | tail -1
git add crates/transcribe crates/m0cli Cargo.toml Cargo.lock
git commit -m "refactor(transcribe): extract score-transcribe lib, m0cli delegates (core types)"
```

Expected: `NOTE_COUNT 6`。

---

### Task 3: score-beat 库 + m0cli 节拍重构

**Files:**
- Create: `crates/beat/Cargo.toml`
- Create: `crates/beat/src/lib.rs`
- Modify: `Cargo.toml`（members 加 `crates/beat`）
- Modify: `crates/m0cli/Cargo.toml`（加 score-beat 依赖，移除 beat-this/hound）
- Modify: `crates/m0cli/src/beats.rs`（薄封装）
- Modify: `crates/m0cli/src/main.rs`（beats 分支）
- Modify: `crates/m0cli/tests/beats_test.rs`（用 core BeatInfo）

**Interfaces:**
- Consumes: `score_core::BeatInfo`（Task 1）
- Produces:
  - `score_beat::beats_wav(path: &str, mel_model: &str, beat_model: &str) -> Result<BeatInfo, Box<dyn Error>>`
  - `score_beat::models_present(models_dir: &str) -> bool`（检查 mel + small 模型是否齐全）

- [ ] **Step 1: 写 Cargo.toml**

`crates/beat/Cargo.toml`：

```toml
[package]
name = "score-beat"
version = "0.1.0"
edition = "2021"

[dependencies]
score-core = { path = "../core" }
beat-this = { version = "1.1.0", default-features = false, features = ["decode", "serde"] }
hound = "3.5"
```

workspace `members` 加 `"crates/beat"`。

- [ ] **Step 2: 写 lib（从 m0cli 迁移，输出 core BeatInfo）**

`crates/beat/src/lib.rs`：

```rust
use beat_this::{BeatAnalysis, BeatThis, RtenRuntime};
use score_core::BeatInfo;
use std::error::Error;

pub fn models_present(models_dir: &str) -> bool {
    let mel = std::path::Path::new(models_dir).join("mel_spectrogram.onnx");
    let beat = std::path::Path::new(models_dir).join("beat_this_small.onnx");
    mel.is_file() && beat.is_file()
}

pub fn beats_wav(path: &str, mel_model: &str, beat_model: &str) -> Result<BeatInfo, Box<dyn Error>> {
    let mut bt = BeatThis::new(&RtenRuntime, std::path::Path::new(mel_model), std::path::Path::new(beat_model))?;
    let analysis: BeatAnalysis = bt.analyze_file(std::path::Path::new(path))?;
    let dur = wav_duration_sec(path).unwrap_or(1e9);
    let mut beats: Vec<f32> = analysis.beats.into_iter().filter(|b| *b <= dur as f32 + 0.01).collect();
    let mut downbeats: Vec<f32> = analysis.downbeats.into_iter().filter(|b| *b <= dur as f32 + 0.01).collect();
    beats.sort_by(|a, b| a.total_cmp(b));
    downbeats.sort_by(|a, b| a.total_cmp(b));
    Ok(BeatInfo { bpm: estimate_bpm(&beats), beats_per_bar: estimate_meter(&beats, &downbeats), beats, downbeats })
}

fn wav_duration_sec(path: &str) -> Result<f64, Box<dyn Error>> {
    let r = hound::WavReader::open(path)?;
    let spec = r.spec();
    Ok(r.duration() as f64 / spec.sample_rate as f64)
}

fn estimate_bpm(beats: &[f32]) -> f32 {
    if beats.len() < 3 { return 0.0; }
    let mut gaps: Vec<f64> = beats.windows(2).map(|w| (w[1] - w[0]) as f64).filter(|g| *g >= 0.2 && *g <= 3.0).collect();
    if gaps.is_empty() { return 0.0; }
    gaps.sort_by(|x, y| x.total_cmp(y));
    (60.0 / gaps[gaps.len() / 2]) as f32
}

fn estimate_meter(beats: &[f32], downbeats: &[f32]) -> u32 {
    if downbeats.len() < 2 || beats.len() < 3 { return 4; }
    let beat_gap = {
        let mut g: Vec<f64> = beats.windows(2).map(|w| (w[1] - w[0]) as f64).collect();
        g.sort_by(|x, y| x.total_cmp(y));
        g[g.len() / 2]
    };
    let mut counts: Vec<u32> = downbeats.windows(2)
        .map(|w| ((w[1] - w[0]) as f64 / beat_gap).round() as u32)
        .filter(|n| (1..=12).contains(n)).collect();
    if counts.is_empty() { return 4; }
    counts.sort_unstable();
    let mut best = counts[0]; let mut best_n = 0; let mut i = 0;
    while i < counts.len() {
        let mut j = i;
        while j < counts.len() && counts[j] == counts[i] { j += 1; }
        if j - i > best_n { best_n = j - i; best = counts[i]; }
        i = j;
    }
    best
}
```

- [ ] **Step 3: 重构 m0cli 节拍**

`crates/m0cli/Cargo.toml` 加 `score-beat = { path = "../beat" }`，移除 `beat-this`、`hound`。

`crates/m0cli/src/beats.rs` 改为：

```rust
pub use score_beat::{beats_wav, models_present};
```

`crates/m0cli/src/main.rs` 的 beats 分支改为（输出 core BeatInfo 字段）：

```rust
Some("beats") => {
    let path = args.get(1).expect("usage: m0cli beats <wav> [model_dir]");
    let dir = args.get(2).map(String::as_str).unwrap_or("models");
    let mel = format!("{dir}/mel_spectrogram.onnx");
    let beat = format!("{dir}/beat_this_small.onnx");
    match m0cli::beats::beats_wav(path, &mel, &beat) {
        Ok(o) => {
            println!("{{\"beats\":[{}],\"downbeats\":[{}],\"bpm\":{:.1},\"beats_per_bar\":{}}}",
                o.beats.iter().map(|b| format!("{b:.4}")).collect::<Vec<_>>().join(","),
                o.downbeats.iter().map(|b| format!("{b:.4}")).collect::<Vec<_>>().join(","),
                o.bpm, o.beats_per_bar);
            eprintln!("BEATS {} DOWNBEATS {}", o.beats.len(), o.downbeats.len());
        }
        Err(e) => { eprintln!("ERROR {e}"); exit(1); }
    }
}
```

- [ ] **Step 4: 更新 m0cli 节拍测试**

`crates/m0cli/tests/beats_test.rs` 改为（字段名不变，BeatInfo 与旧 BeatOut 同名同字段，仅类型来源变）：

```rust
use std::path::Path;

fn fixture(name: &str) -> String {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures").join(name).to_string_lossy().into_owned()
}
fn model_dir() -> String {
    std::env::var("M0_BEAT_MODELS").unwrap_or_else(|_| "models".to_string())
}

#[test]
fn beats_detect_known_tempo_meter() {
    let dir = model_dir();
    let out = m0cli::beats::beats_wav(&fixture("beat.wav"),
        &format!("{dir}/mel_spectrogram.onnx"), &format!("{dir}/beat_this_small.onnx")).unwrap();
    assert!((16..=18).contains(&out.beats.len()), "拍数应 16–18，实际 {}", out.beats.len());
    let mut max_err = 0.0f32;
    for (i, b) in out.beats.iter().take(16).enumerate() {
        max_err = max_err.max((b - i as f32 * 0.5).abs());
    }
    assert!(max_err <= 0.07, "前 16 拍误差应 ≤70ms，实际 {max_err}");
    assert!((4..=5).contains(&out.downbeats.len()), "小节首拍 4 或 5，实际 {}", out.downbeats.len());
    assert!((out.bpm - 120.0).abs() < 2.0, "BPM≈120，实际 {}", out.bpm);
    assert_eq!(out.beats_per_bar, 4, "拍号应判 4/4");
}
```

- [ ] **Step 5: 跑测试 + 端到端 + 提交**

```bash
cd /f/自动编码器
M0_BEAT_MODELS="/f/tmp/btprobe/models" cargo test -p m0cli --test beats_test 2>&1 | tail -4
cargo run -p m0cli --release -- beats "crates/m0cli/tests/fixtures/beat.wav" "/f/tmp/btprobe/models" 2>&1 | tail -1
git add crates/beat crates/m0cli Cargo.toml Cargo.lock
git commit -m "refactor(beat): extract score-beat lib, m0cli delegates (core BeatInfo)"
```

Expected: 测试过；`BEATS 16 DOWNBEATS 4`。

---

### Task 4: score-api — axum 上传/转录服务

**Files:**
- Create: `crates/api/Cargo.toml`
- Create: `crates/api/src/lib.rs`（router + handlers + AppState + ApiError）
- Create: `crates/api/src/main.rs`（bin：启动服务器）
- Modify: `Cargo.toml`（members 加 `crates/api`）

**Interfaces:**
- Consumes: `score_transcribe::transcribe_wav`、`score_beat::{beats_wav, models_present}`、`score_core::{TranscribeParams, TranscriptionResult}`
- Produces:
  - `score_api::app(models_dir: &str) -> axum::Router`（可被测试 oneshot 调用）
  - HTTP：`GET /api/health` → `{"status":"ok"}`；`POST /api/transcribe`（multipart：`audio` 必填，`amp`/`merge_ms` 可选）→ `Json<TranscriptionResult>`
  - bin `sw-server`：读 `BEAT_MODELS_DIR`（默认 `models`）、`PORT`（默认 8080），`axum::serve`

- [ ] **Step 1: 写 Cargo.toml**

`crates/api/Cargo.toml`：

```toml
[package]
name = "score-api"
version = "0.1.0"
edition = "2021"

[dependencies]
score-core = { path = "../core" }
score-transcribe = { path = "../transcribe" }
score-beat = { path = "../beat" }
axum = { version = "0.8", features = ["multipart", "json", "tokio"] }
tokio = { version = "1", features = ["rt-multi-thread", "macros", "net", "signal"] }
serde_json = "1"

[dev-dependencies]
tower = { version = "0.5", features = ["util"] }
```

workspace `members` 加 `"crates/api"`。

- [ ] **Step 2: 写 lib（router + handlers）**

`crates/api/src/lib.rs`：

```rust
use axum::{
    extract::{DefaultBodyLimit, Multipart, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use score_core::{TranscribeParams, TranscriptionResult};
use std::error::Error;

#[derive(Clone)]
pub struct AppState {
    pub mel_model: String,
    pub beat_model: String,
    pub models_available: bool,
}

pub fn app(models_dir: &str) -> Router {
    let state = AppState {
        mel_model: format!("{models_dir}/mel_spectrogram.onnx"),
        beat_model: format!("{models_dir}/beat_this_small.onnx"),
        models_available: score_beat::models_present(models_dir),
    };
    Router::new()
        .route("/api/health", get(health))
        .route("/api/transcribe", post(transcribe_handler))
        .layer(DefaultBodyLimit::max(50 * 1024 * 1024))
        .with_state(state)
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "ok" }))
}

struct ApiError(StatusCode, String);
impl IntoResponse for ApiError {
    fn into_response(self) -> Response { (self.0, self.1).into_response() }
}
impl From<Box<dyn Error>> for ApiError {
    fn from(e: Box<dyn Error>) -> Self { ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()) }
}
impl From<std::io::Error> for ApiError {
    fn from(e: std::io::Error) -> Self { ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()) }
}
impl From<axum::extract::multipart::MultipartError> for ApiError {
    fn from(e: axum::extract::multipart::MultipartError) -> Self { ApiError(StatusCode::BAD_REQUEST, e.to_string()) }
}

async fn transcribe_handler(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Result<Json<TranscriptionResult>, ApiError> {
    let mut audio_bytes: Option<bytes::Bytes> = None;
    let mut params = TranscribeParams::default();
    while let Some(field) = multipart.next_field().await? {
        let name = field.name().unwrap_or("").to_string();
        match name.as_str() {
            "audio" => audio_bytes = Some(field.bytes().await?),
            "amp" => { if let Ok(v) = field.text().await?.parse::<f32>() { params.amp_threshold = v; } }
            "merge_ms" => { if let Ok(v) = field.text().await?.parse::<f64>() { params.merge_gap_ms = v; } }
            _ => {}
        }
    }
    let bytes = audio_bytes.ok_or(ApiError(StatusCode::BAD_REQUEST, "missing 'audio' field".into()))?;

    let tmp = std::env::temp_dir().join(format!("sw-{}-{}.wav", std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
    std::fs::write(&tmp, &bytes)?;
    let path = tmp.to_str().unwrap();

    let notes = score_transcribe::transcribe_wav(path, &params)?;
    let beat = if state.models_available {
        Some(score_beat::beats_wav(path, &state.mel_model, &state.beat_model)?)
    } else {
        None
    };
    let _ = std::fs::remove_file(&tmp);

    Ok(Json(TranscriptionResult { notes, beat, params }))
}
```

> `bytes::Bytes` 来自 axum 传递依赖；为稳妥在 `[dependencies]` 显式加 `bytes = "1"`。

- [ ] **Step 3: 写 bin**

`crates/api/src/main.rs`：

```rust
#[tokio::main]
async fn main() {
    let models_dir = std::env::var("BEAT_MODELS_DIR").unwrap_or_else(|_| "models".to_string());
    let port: u16 = std::env::var("PORT").ok().and_then(|s| s.parse().ok()).unwrap_or(8080);
    let app = score_api::app(&models_dir);
    let addr = format!("0.0.0.0:{port}");
    let listener = tokio::net::TcpListener::bind(&addr).await.expect("bind");
    println!("sw-server listening on {addr} (models: {models_dir})");
    axum::serve(listener, app).await.expect("serve");
}
```

- [ ] **Step 4: 编译**

```bash
cd /f/自动编码器 && cargo build -p score-api 2>&1 | tail -6
```

Expected: 编译通过（首次会拉 axum/tokio 依赖，耗时较长）。

- [ ] **Step 5: 提交**

```bash
git add crates/api Cargo.toml Cargo.lock
git commit -m "feat(api): axum upload/transcribe endpoint with graceful beat degradation"
```

---

### Task 5: API 集成测试 + ts-rs 绑定校验 + 服务器冒烟

**Files:**
- Create: `crates/api/tests/api_test.rs`
- Modify: `crates/api/Cargo.toml`（dev-deps 已含 tower；确认 serde_json 可用）

**Interfaces:**
- Consumes: `score_api::app`、`score_core::TranscriptionResult`、fixture WAV
- Produces: 通过的集成测试 + 生成的 TS 绑定 + 冒烟运行记录

- [ ] **Step 1: 写集成测试（oneshot，无需网络端口）**

`crates/api/tests/api_test.rs`：

```rust
use axum::{body::Body, http::Request};
use score_core::TranscriptionResult;
use tower::ServiceExt;

fn fixture(name: &str) -> String {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../m0cli/tests/fixtures").join(name).to_string_lossy().into_owned()
}
fn models_dir() -> String {
    std::env::var("M0_BEAT_MODELS").unwrap_or_else(|_| "models".to_string())
}

fn multipart_body(boundary: &str, field: &str, filename: &str, data: &[u8]) -> Vec<u8> {
    let mut b = Vec::new();
    b.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
    b.extend_from_slice(format!("Content-Disposition: form-data; name=\"{field}\"; filename=\"{filename}\"\r\n").as_bytes());
    b.extend_from_slice(b"Content-Type: audio/wav\r\n\r\n");
    b.extend_from_slice(data);
    b.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());
    b
}

#[tokio::test]
async fn health_ok() {
    let app = score_api::app(&models_dir());
    let req = Request::builder().uri("/api/health").body(Body::empty()).unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 200);
}

#[tokio::test]
async fn transcribe_returns_six_notes() {
    let app = score_api::app(&models_dir());
    let wav = std::fs::read(fixture("chords.wav")).unwrap();
    let body = multipart_body("XBOUNDARY", "audio", "chords.wav", &wav);
    let req = Request::builder().method("POST").uri("/api/transcribe")
        .header("content-type", "multipart/form-data; boundary=XBOUNDARY")
        .body(Body::from(body)).unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 200);
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap();
    let result: TranscriptionResult = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(result.notes.len(), 6, "应 6 音");
    assert_eq!(result.params.amp_threshold, 0.45);
    assert_eq!(result.params.merge_gap_ms, 30.0);
    // beat 视模型是否就位而定
    if score_beat::models_present(&models_dir()) {
        let beat = result.beat.expect("模型就位时应有 beat");
        assert!((beat.bpm - 120.0).abs() < 5.0 || beat.beats.len() >= 4);
    } else {
        assert!(result.beat.is_none(), "模型缺失时 beat 应为 None");
    }
}

#[tokio::test]
async fn missing_audio_field_is_400() {
    let app = score_api::app(&models_dir());
    let body = multipart_body("XBOUNDARY", "notaudio", "x.wav", b"xx");
    let req = Request::builder().method("POST").uri("/api/transcribe")
        .header("content-type", "multipart/form-data; boundary=XBOUNDARY")
        .body(Body::from(body)).unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 400);
}
```

> 测试引用 `score_beat::models_present`，需在 `crates/api/Cargo.toml` 的 `[dev-dependencies]` 加 `score-beat = { path = "../beat" }`（或直接复用 dependencies 里的 score-beat——集成测试可用 crate 的 dependencies，故无需额外加）。

- [ ] **Step 2: 跑集成测试**

```bash
cd /f/自动编码器
M0_BEAT_MODELS="/f/tmp/btprobe/models" cargo test -p score-api 2>&1 | tail -8
```

Expected: 3 测试过（health / transcribe 6 音 / 缺 audio 400）。

- [ ] **Step 3: 校验 ts-rs 绑定齐全**

```bash
cargo test -p score-core 2>&1 | tail -3
ls crates/core/bindings/
```

Expected: `NoteEvent.ts`、`BeatInfo.ts`、`TranscribeParams.ts`、`TranscriptionResult.ts` 四个文件。

- [ ] **Step 4: 服务器冒烟（真实起服务 + curl）**

```bash
cd /f/自动编码器
BEAT_MODELS_DIR="/f/tmp/btprobe/models" PORT=8091 cargo run -p score-api --release > /f/tmp/sw-server.log 2>&1 &
sleep 6
curl -s http://127.0.0.1:8091/api/health
echo
curl -s -F "audio=@crates/m0cli/tests/fixtures/chords.wav" http://127.0.0.1:8091/api/transcribe | head -c 300
echo
```

Expected: health 返回 `{"status":"ok"}`；transcribe 返回含 6 个 note 的 JSON。冒烟后停掉后台服务（`kill` 对应进程或关闭该 bash 后台任务）。

- [ ] **Step 5: 全套回归 + 提交**

```bash
M0_BEAT_MODELS="/f/tmp/btprobe/models" cargo test --workspace 2>&1 | grep -E "test result|FAILED|error" | head -12
git add crates/api crates/core/bindings
git commit -m "test(api): integration tests (oneshot) + ts-rs bindings + server smoke"
```

Expected: workspace 全绿（m0cli 3 + core 2 + api 3）。

---

## Self-Review（写作时自查）

- **Spec 覆盖**：设计 §3.5 的 transcribe/beat/api crate → Task 2/3/4；§3.3 三层 IR 的 NoteEvent → Task 1 core；§5.1 ts-rs 契约 → Task 1/5；M0 默认参数 amp=0.45/merge=30 → `TranscribeParams::default()`（Task 1）+ API 默认（Task 4）。**推迟项已明示**：量化/落谱（M2）、任务状态机/SSE/资产（M1b）、CORS（M3）。
- **占位扫描**：无 TBD/TODO；所有代码块为可运行内容。
- **类型一致性**：`NoteEvent{onset,offset,midi,amplitude}` 在 core（Task 1）、transcribe 映射（Task 2）、m0cli 测试（Task 2/3）、API 测试（Task 5）全程一致；`BeatInfo{beats,downbeats,bpm,beats_per_bar}` 在 core/beat/m0cli/API 一致；`transcribe_wav(path,&TranscribeParams)` 签名 Task 2 定义、Task 4 调用一致；`beats_wav(path,mel,beat)` Task 3 定义、Task 4 调用一致。
- **已知风险**：① axum/tokio 首次编译耗时长（数分钟）；② API 测试依赖 beat 模型就位（`M0_BEAT_MODELS`），缺失时走 `beat=None` 分支仍可通过；③ 临时文件用 pid+nanos 命名，并发下唯一性足够（M1 单请求场景）。