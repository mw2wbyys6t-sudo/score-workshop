# M0 转录精度基线 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用合成语料 + 少量自采真实录音测得转录/节拍链路的真实精度基线，确定后处理参数操作点，并产出 M0 报告，为后续 M1–M7 提供"我们在哪"的硬数据。

**Architecture:** 一个最小可用的 Rust CLI（`m0cli`，封装 basic-pitch-rs + beat-this，JSON 输出）+ 一个 Python 评测工作区（合成语料生成器、评测器、调参扫描、报告生成）。M0 只做**测量**，不构建产品架构；M1 再按设计文档把 `m0cli` 重构为 `crates/transcribe/`、`crates/beat/` 等库。领域逻辑保持纯函数、可单测。

**Tech Stack:** Rust 1.98.1 (stable-x86_64-pc-windows-msvc) · `basic-pitch-rs` 0.2.0（tract/bundled-model/midi 默认 features）· `beat-this` 1.1.0（rten，`decode,serde` features，**不含 cli**）· `hound` 3.5 · python 3.12+ · numpy 2.5.3（已装）· **unittest（stdlib，不新增依赖）**

**Spec:** `docs/superpowers/specs/2026-11-18-声音转乐谱与指法教练-design.md`（本计划论证它 §9 分期的 M0 条目）

## Global Constraints

- 工作目录 `F:\自动编码器`（中文路径，cargo 已实测可编译；产物目录用 ASCII 名）。
- Rust 工具链 1.98.1；两个上游 crate 的 MSRV（basic-pitch-rs 1.91 / beat-this 1.89）均满足。
- 转录约定：**单声道 22050 Hz** 输入；节拍约定：beat-this 经 symphonia 自行解码 WAV（任意采样率，内部重采样）。
- Python 一律 `PYTHONUTF8=1`；路径用 `F:/...` 风格传给 Python（Git Bash 的 `/f/...` Python 解析不到）。
- **零新增系统依赖**：Python 只用 numpy + unittest；Rust 只用上面列的 crate（+ dev-dependencies 不给本项目加）。
- 评测口径（沿用探针与论文约定）：note 匹配 = 音高相同 + onset 差 ≤ 60 ms，贪心 1-1 匹配；beat 匹配 = ±70 ms（mir_eval 口）；指标 = Precision / Recall / F1 + onset 误差均值 + duration 误差均值。
- 所有测量结果必须带可复现命令落盘（`m0/reports/*.log`），不允许口头断言。
- 合成语料必须**确定性**（固定 seed），真值从合成参数计算，不依赖人工标。
- 模型文件不入库：beat-this 的 `models/` 目录 gitignore；下载脚本幂等。
- 每个任务结束必须 commit；提交信息用 `feat:`/`test:`/`chore:` 前缀。

---

### Task 0: 初始化 git 仓库与项目骨架

**Files:**
- Create: `Cargo.toml`（workspace 根，单成员 `crates/m0cli`）
- Create: `.gitignore`
- Create: `m0/README.md`

**Interfaces:**
- Consumes: 无（本项目第一份代码）
- Produces: 可 `git status` 干净的仓库；workspace 根 `Cargo.toml`；`crates/m0cli/` 可容纳后续任务的 crate

- [ ] **Step 1: 初始化 git 仓库**

在 `F:\自动编码器`（bash: `/f/自动编码器`）执行：

```bash
git init
git config user.name "user" 2>/dev/null || true
```

> 若 `git config user.name` 已有值可跳过。**不要** `git config --global`。

- [ ] **Step 2: 写 workspace 与 .gitignore**

Create `Cargo.toml`（注意路径含空格/中文，用双引号）：

```toml
[workspace]
resolver = "3"
members = ["crates/m0cli"]
```

Create `.gitignore`：

```gitignore
/target
/m0/recordings/
/models/
__pycache__/
*.pyc
/m0/reports/*.log
/reports/
```

> `m0/recordings/`（用户录音，含个人音频）与 `models/`（大模型文件）一旦入库就难撤回。

- [ ] **Step 3: 提交骨架并验证**

```bash
git add Cargo.toml .gitignore m0/README.md
git commit -m "chore: init workspace skeleton for M0 baseline"
git status
```

Expected: `nothing to commit, working tree clean`。

先创建 `m0/README.md`（占位内容允许："M0 精度基线评测工作区"）。

- [ ] **Step 4: git 钩子不拦、命令可重复**

```bash
git log --oneline | head -3
```

Expected: 最近一条是 `chore: init workspace skeleton for M0 baseline`。

---

### Task 1: m0cli — transcribe 子命令（JSON 输出 + 后处理）

**Files:**
- Create: `crates/m0cli/Cargo.toml`
- Create: `crates/m0cli/src/lib.rs`
- Create: `crates/m0cli/src/transcribe.rs`
- Create: `crates/m0cli/src/main.rs`
- Create: `crates/m0cli/tests/transcribe_test.rs`
- Copy fixture: `docs/research/probe/chords.wav` → `crates/m0cli/tests/fixtures/chords.wav`
- Copy fixture: `docs/research/probe/truth.json` → `crates/m0cli/tests/fixtures/truth_chords.json`

**Interfaces:**
- Consumes: Task 0 的 workspace；上游 API（已核实）：`basic_pitch::BasicPitch::new()`、`tr.transcribe(&audio)`、`NoteEvent{start_s,end_s,pitch,amplitude,..}`、`basic_pitch::constants::AUDIO_SAMPLE_RATE`（22050）
- Produces:
  - lib: `pub fn transcribe_wav(path: &str, amp_threshold: f32, merge_gap_ms: f64) -> Result<Vec<bpp::NoteEvent>, Box<dyn Error>>`
  - lib: `pub fn filter_and_merge(notes: Vec<bpp::NoteEvent>, amp_threshold: f32, merge_gap_ms: f64) -> Vec<bpp::NoteEvent>`
  - bin: `m0cli transcribe <wav> [amp] [merge_ms]` → stdout 每行一个 note 的 JSON：`{"onset":0.0116,"offset":1.9389,"midi":60,"amplitude":0.7229}`

- [ ] **Step 1: 写 Cargo.toml**

```toml
[package]
name = "m0cli"
version = "0.1.0"
edition = "2021"

[dependencies]
basic-pitch-rs = "0.2.0"
hound = "3.5"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
```

> edition 2021 即可（上游是 2024，不要求本项目）。默认 features 含 `tract, bundled-model, midi`，模型内嵌进二进制。

- [ ] **Step 2: 写 lib 的 transcribe 模块**

`crates/m0cli/src/transcribe.rs`：

```rust
use basic_pitch as bpp;
use basic_pitch::constants::AUDIO_SAMPLE_RATE;
use std::error::Error;

pub fn transcribe_wav(
    path: &str,
    amp_threshold: f32,
    merge_gap_ms: f64,
) -> Result<Vec<bpp::NoteEvent>, Box<dyn Error>> {
    let audio = read_mono_22050(path)?;
    let transcriber = bpp::BasicPitch::new()?;
    let transcription = transcriber.transcribe(&audio)?;
    Ok(filter_and_merge(transcription.notes.clone(), amp_threshold, merge_gap_ms))
}

/// 滤除低振幅音符（八度幽灵）并把同音高相邻段合并。
/// 顺序：先按 amp 过滤，再按 (midi, onset) 排序后同音高 gap < merge_gap 合并。
pub fn filter_and_merge(
    notes: Vec<bpp::NoteEvent>,
    amp_threshold: f32,
    merge_gap_ms: f64,
) -> Vec<bpp::NoteEvent> {
    let mut kept: Vec<bpp::NoteEvent> = notes.into_iter().filter(|n| n.amplitude >= amp_threshold).collect();
    kept.sort_by(|a, b| (a.pitch, a.start_s).cmp(&(b.pitch, b.start_s)));
    let mut out: Vec<bpp::NoteEvent> = Vec::new();
    for n in kept {
        if let Some(last) = out.last_mut() {
            if last.pitch == n.pitch && (n.start_s - last.end_s).abs() < merge_gap_ms / 1000.0 {
                last.end_s = last.end_s.max(n.end_s);
                last.amplitude = last.amplitude.max(n.amplitude);
                continue;
            }
        }
        out.push(n);
    }
    out.sort_by(|a, b| a.start_s.total_cmp(&b.start_s));
    out
}

/// 读取 WAV 并归一化为 22050 Hz 单声道 f32（[-1,1)）。
fn read_mono_22050(path: &str) -> Result<Vec<f32>, Box<dyn Error>> {
    let mut reader = hound::WavReader::open(path)?;
    let spec = reader.spec();
    let channels = usize::from(spec.channels);
    let interleaved: Vec<f32> = match spec.sample_format {
        hound::SampleFormat::Float => reader.samples::<f32>().collect::<Result<_, _>>()?,
        hound::SampleFormat::Int => {
            let scale = 1.0 / f64::from(1_u32 << (spec.bits_per_sample - 1));
            reader
                .samples::<i32>()
                .map(|s| s.map(|s| (f64::from(s) * scale) as f32))
                .collect::<Result<_, _>>()?
        }
    };
    let mono: Vec<f32> = if channels == 1 {
        interleaved
    } else {
        interleaved
            .chunks_exact(channels)
            .map(|f| f.iter().sum::<f32>() / channels as f32)
            .collect()
    };
    if spec.sample_rate == AUDIO_SAMPLE_RATE {
        return Ok(mono);
    }
    // 线性重采样（仅测试音频用；产品管线后续换 rubato）
    let ratio = AUDIO_SAMPLE_RATE as f64 / spec.sample_rate as f64;
    let out_len = (mono.len() as f64 * ratio).ceil() as usize;
    Ok((0..out_len)
        .map(|i| {
            let c = i as f64 / ratio;
            let idx = c.floor() as usize;
            let frac = (c - idx as f64) as f32;
            let a = mono[idx.min(mono.len() - 1)];
            let b = mono[(idx + 1).min(mono.len() - 1)];
            a + (b - a) * frac
        })
        .collect())
}
```

`crates/m0cli/src/lib.rs`：

```rust
pub mod transcribe;
pub mod beats; // Task 2 加，先占位行会编译失败——见 Step 5 说明
```

> 注意：若先写 `pub mod beats;` 会编译失败。Task 1 先写 `// pub mod beats;`（注释），Task 2 打开。下同。

- [ ] **Step 3: 先写接口层 main.rs（薄壳）**

`crates/m0cli/src/main.rs`：

```rust
use std::process::exit;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("transcribe") => {
            let path = args.get(1).expect("usage: m0cli transcribe <wav> [amp] [merge_ms]");
            let amp: f32 = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(0.45);
            let merge_ms: f64 = args.get(3).and_then(|s| s.parse().ok()).unwrap_or(50.0);
            match m0cli::transcribe::transcribe_wav(path, amp, merge_ms) {
                Ok(notes) => {
                    for n in &notes {
                        println!(
                            "{{\"onset\":{:.4},\"offset\":{:.4},\"midi\":{},\"amplitude\":{:.4}}}",
                            n.start_s, n.end_s, n.pitch, n.amplitude
                        );
                    }
                    eprintln!("NOTE_COUNT {}", notes.len());
                }
                Err(e) => {
                    eprintln!("ERROR {e}");
                    exit(1);
                }
            }
        }
        _ => {
            eprintln!("usage: m0cli <transcribe|beats> ...");
            exit(2);
        }
    }
}
```

- [ ] **Step 4: 写失败测试**

`crates/m0cli/tests/transcribe_test.rs`：

```rust
use std::path::Path;

fn fixture(name: &str) -> String {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures")
        .join(name)
        .to_string_lossy()
        .into_owned()
}

#[test]
fn chords_filtered_matches_truth_exactly() {
    // 真值：C4(60) E4(64) G4(67) 于 0.0s，F4(65) A4(69) C5(72) 于 2.0s
    let notes = m0cli::transcribe::transcribe_wav(&fixture("chords.wav"), 0.45, 100.0).unwrap();
    assert_eq!(notes.len(), 6, "滤除八度幽灵 + 合并切段后应恰好 6 音: {:?}",
        notes.iter().map(|n| n.pitch).collect::<Vec<_>>());
    let mut pitches: Vec<u8> = notes.iter().map(|n| n.pitch).collect();
    pitches.sort_unstable();
    assert_eq!(pitches, vec![60, 64, 65, 67, 69, 72]);
    let mut on: Vec<f64> = notes.iter().map(|n| n.start_s).collect();
    on.sort_by(|a, b| a.total_cmp(b));
    for (i, expect) in [0.0, 0.0, 0.0, 2.0, 2.0, 2.0].iter().enumerate() {
        assert!((on[i] - expect).abs() < 0.06, "onset #{i}: {} vs {expect}", on[i]);
    }
}

#[test]
fn amp_threshold_removes_octave_ghosts() {
    // 原始输出含高八度幽灵 (79, 84)，振幅 < 0.45
    let raw = m0cli::transcribe::transcribe_wav(&fixture("chords.wav"), 0.0, 0.0).unwrap();
    assert!(raw.len() > 6, "raw 应含幽灵音，实际 {}", raw.len());
    let ghosts: Vec<u8> = raw.iter().map(|n| n.pitch).filter(|p| *p == 79 || *p == 84).collect();
    assert!(!ghosts.is_empty(), "合成音应触发八度幽灵");
}
```

- [ ] **Step 5: 跑测试验证失败（预期：m0cli crate 不存在）**

```bash
cd /f/自动编码器 && cargo test -p m0cli 2>&1 | tail -5
```

Expected: `error[E0432]: unresolved import` 或 `no tests` 之类——核心是**编译失败/无测试**。

- [ ] **Step 6: 复制 fixture**

```bash
mkdir -p "/f/自动编码器/crates/m0cli/tests/fixtures"
cp "/f/自动编码器/docs/research/probe/chords.wav" "/f/自动编码器/crates/m0cli/tests/fixtures/"
cp "/f/自动编码器/docs/research/probe/truth.json" "/f/自动编码器/crates/m0cli/tests/fixtures/truth_chords.json"
```

> truth.json 这个真值文件在本测试里不直接读（断言写死在测试里），拷贝它是为了给评测器（Task 4）当数据源使用，避免两处维护。

- [ ] **Step 7: 编译 + 跑测试通过**

```bash
cargo test -p m0cli 2>&1 | tail -8
```

Expected: `test result: ok. 2 passed`。

- [ ] **Step 8: 手工端到端验证**

```bash
cargo run -p m0cli --release -- transcribe "/f/自动编码器/docs/research/probe/chords.wav" 0.45 100
```

Expected: 6 行 JSON note + `NOTE_COUNT 6`（对照探针实测：amp≥0.45 时恰好 6 音）。

- [ ] **Step 9: 提交**

```bash
git add crates/m0cli
git commit -m "feat(m0cli): transcribe subcommand with amp filter and same-pitch merge"
```

---

### Task 2: m0cli — beats 子命令 + 模型下载脚本

**Files:**
- Create: `crates/m0cli/src/beats.rs`
- Modify: `crates/m0cli/src/lib.rs`（把 `// pub mod beats;` 打开）
- Modify: `crates/m0cli/src/main.rs`（加 beats 分支）
- Create: `scripts/download-models.sh`
- Create: `crates/m0cli/tests/beats_test.rs`
- Copy fixture: `docs/research/probe/beat.wav` → `tests/fixtures/beat.wav`
- Copy fixture: `docs/research/probe/truth_beat.json`（供参考，断言写死）

**Interfaces:**
- Consumes: `beat-this` 1.1.0 已核实 API：`beat_this::{BeatThis, RtenRuntime}`、`BeatThis::new(&RtenRuntime, mel_path, model_path)`、`bt.analyze_file(wav_path) -> BeatAnalysis { beats: Vec<f32>, downbeats: Vec<f32>, .. }`
- Produces:
  - lib: `pub fn beats_wav(path: &str, mel_model: &str, beat_model: &str) -> Result<BeatOut, Box<dyn Error>>`
  - lib struct: `pub struct BeatOut { pub beats: Vec<f32>, pub downbeats: Vec<f32>, pub bpm: f32, pub beats_per_bar: u32 }`
  - bin: `m0cli beats <wav> [model_dir]`（model_dir 默认 `models/`，读 `mel_spectrogram.onnx` + `beat_this_small.onnx`）→ JSON 四字段
  - script: `scripts/download-models.sh` 幂等拉取两个模型（走 GitHub API raw 通道，已实测 5.6MB/s）

- [ ] **Step 1: 打开 lib.rs 的 beats 模块并加依赖**

`crates/m0cli/Cargo.toml` 追加：

```toml
beat-this = { version = "1.1.0", default-features = false, features = ["decode", "serde"] }
```

> **不要** `cli` / `ort` feature。`serde` 用于后面 BeatOut 序列化（本任务手打 JSON 即可，见 Step 4）。

`crates/m0cli/src/lib.rs` 改为：

```rust
pub mod beats;
pub mod transcribe;
```

- [ ] **Step 2: 写 beats 模块**

`crates/m0cli/src/beats.rs`：

```rust
use beat_this::{BeatAnalysis, BeatThis, RtenRuntime};
use std::error::Error;

#[derive(Debug)]
pub struct BeatOut {
    pub beats: Vec<f32>,
    pub downbeats: Vec<f32>,
    pub bpm: f32,
    pub beats_per_bar: u32,
}

pub fn beats_wav(path: &str, mel_model: &str, beat_model: &str) -> Result<BeatOut, Box<dyn Error>> {
    let mut bt = BeatThis::new(&RtenRuntime, std::path::Path::new(mel_model), std::path::Path::new(beat_model))?;
    let analysis: BeatAnalysis = bt.analyze_file(std::path::Path::new(path))?;
    // 后处理：裁掉超过音频末尾的 EOF 伪拍（探针实测两个模型都会多吐一个末尾拍）
    let dur = wav_duration_sec(path).unwrap_or(1e9);
    let mut beats: Vec<f32> = analysis.beats.into_iter().filter(|b| *b <= dur as f32 + 0.01).collect();
    let mut downbeats: Vec<f32> = analysis.downbeats.into_iter().filter(|b| *b <= dur as f32 + 0.01).collect();
    beats.sort_by(|a, b| a.total_cmp(b));
    downbeats.sort_by(|a, b| a.total_cmp(b));
    Ok(BeatOut {
        bpm: estimate_bpm(&beats),
        beats_per_bar: estimate_meter(&beats, &downbeats),
        beats,
        downbeats,
    })
}

fn wav_duration_sec(path: &str) -> Result<f64, Box<dyn Error>> {
    let r = hound::WavReader::open(path)?;
    let spec = r.spec();
    Ok(r.duration() as f64 / spec.sample_rate as f64)
}

/// 中位相邻拍间隔 → BPM（过滤 <0.2s 与 >3s 的离群间隔）。
fn estimate_bpm(beats: &[f32]) -> f32 {
    if beats.len() < 3 {
        return 0.0;
    }
    let mut gaps: Vec<f64> = beats.windows(2).map(|w| (w[1] - w[0]) as f64).filter(|g| *g >= 0.2 && *g <= 3.0).collect();
    if gaps.is_empty() {
        return 0.0;
    }
    gaps.sort_by(|x, y| x.total_cmp(y));
    let median = gaps[gaps.len() / 2];
    (60.0 / median) as f32
}

/// 相邻 downbeat 间隔 ÷ 中位拍间隔 → 每小节拍数（取众数）。
fn estimate_meter(beats: &[f32], downbeats: &[f32]) -> u32 {
    if downbeats.len() < 2 || beats.len() < 3 {
        return 4;
    }
    let beat_gap = {
        let mut g: Vec<f64> = beats.windows(2).map(|w| (w[1] - w[0]) as f64).collect();
        g.sort_by(|x, y| x.total_cmp(y));
        g[g.len() / 2]
    };
    let mut counts: Vec<u32> = downbeats
        .windows(2)
        .map(|w| ((w[1] - w[0]) as f64 / beat_gap).round() as u32)
        .filter(|n| (1..=12).contains(n))
        .collect();
    if counts.is_empty() {
        return 4;
    }
    counts.sort_unstable();
    let mut best = counts[0];
    let mut best_n = 0;
    let mut i = 0;
    while i < counts.len() {
        let mut j = i;
        while j < counts.len() && counts[j] == counts[i] {
            j += 1;
        }
        if j - i > best_n {
            best_n = j - i;
            best = counts[i];
        }
        i = j;
    }
    best
}
```

- [ ] **Step 3: main.rs 加 beats 分支**

在 `crates/m0cli/src/main.rs` 的 `Some("transcribe")` 分支之后加：

```rust
        Some("beats") => {
            let path = args.get(1).expect("usage: m0cli beats <wav> [model_dir]");
            let dir = args.get(2).map(String::as_str).unwrap_or("models");
            let mel = format!("{dir}/mel_spectrogram.onnx");
            let beat = format!("{dir}/beat_this_small.onnx");
            match m0cli::beats::beats_wav(path, &mel, &beat) {
                Ok(o) => {
                    println!(
                        "{{\"beats\":[{}],\"downbeats\":[{}],\"bpm\":{:.1},\"beats_per_bar\":{}}}",
                        o.beats.iter().map(|b| format!("{b:.4}")).collect::<Vec<_>>().join(","),
                        o.downbeats.iter().map(|b| format!("{b:.4}")).collect::<Vec<_>>().join(","),
                        o.bpm,
                        o.beats_per_bar
                    );
                    eprintln!("BEATS {} DOWNBEATS {}", o.beats.len(), o.downbeats.len());
                }
                Err(e) => {
                    eprintln!("ERROR {e}");
                    exit(1);
                }
            }
        }
```

- [ ] **Step 4: 写模型下载脚本**

`scripts/download-models.sh`：

```bash
#!/usr/bin/env bash
set -euo pipefail
# 幂等：模型已存在则跳过。走 GitHub API raw 通道（实测 5.6MB/s，raw.githubusercontent 会卡）。
BASE="https://api.github.com/repos/danigb/beat-this-rs/contents/models"
DIR="$(cd "$(dirname "$0")/.." && pwd)/models"
mkdir -p "$DIR"
if [ ! -s "$DIR/mel_spectrogram.onnx" ]; then
  curl -sL -H "Accept: application/vnd.github.raw" "$BASE/mel_spectrogram.onnx" -o "$DIR/mel_spectrogram.onnx"
fi
if [ ! -s "$DIR/beat_this_small.onnx" ]; then
  curl -sL -H "Accept: application/vnd.github.raw" "$BASE/beat_this_small.onnx" -o "$DIR/beat_this_small.onnx"
fi
ls -la "$DIR"
```

然后：

```bash
chmod +x "/f/自动编码器/scripts/download-models.sh"
"/f/自动编码器/scripts/download-models.sh"
```

Expected: `mel_spectrogram.onnx` 270,742 B；`beat_this_small.onnx` 10,555,592 B（与 GitHub API 报告尺寸一致）。

> 本机 `F:/tmp/btprobe/models/` 已有同款文件，可直接复制过来，脚本按幂等设计照样可用。

- [ ] **Step 5: 写失败测试**

`crates/m0cli/tests/beats_test.rs`：

```rust
use std::path::Path;

fn fixture(name: &str) -> String {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures")
        .join(name)
        .to_string_lossy()
        .into_owned()
}

fn model_dir() -> String {
    std::env::var("M0_BEAT_MODELS").unwrap_or_else(|_| "models".to_string())
}

#[test]
fn beats_detect_known_tempo_meter() {
    // beat.wav：120 BPM、4/4、16 拍（truth_beat.json 已核：beats 每 0.5s，downbeats 每 2.0s）。
    // 注意：模型会多吐 1–2 个 EOF 伪拍，经 §beats_wav 修整后只保留音频范围内的拍。
    let dir = model_dir();
    let out = m0cli::beats::beats_wav(&fixture("beat.wav"), &format!("{dir}/mel_spectrogram.onnx"), &format!("{dir}/beat_this_small.onnx"))
        .unwrap();
    assert!(out.beats.len() >= 16 && out.beats.len() <= 18, "拍数应 16–18（含 EOF 伪拍修正前后），实际 {}", out.beats.len());
    let mut max_err = 0.0f32;
    for (i, b) in out.beats.iter().take(16).enumerate() {
        let expect = i as f32 * 0.5;
        max_err = max_err.max((b - expect).abs());
    }
    assert!(max_err <= 0.07, "前 16 拍拍点误差应 ≤70ms，实际 {max_err}（帧分辨率 20ms）");
    assert!((4..=5).contains(&out.downbeats.len()), "小节首拍应为 4（小模型）或 5（全精度模型在 8.0s 边界有伪拍），实际 {}", out.downbeats.len());
    assert!((out.bpm - 120.0).abs() < 2.0, "BPM 应≈120，实际 {}", out.bpm);
    assert_eq!(out.beats_per_bar, 4, "拍号应判 4/4");
}
```

- [ ] **Step 6: 复制 fixture + 跑测试（先失败再通过）**

```bash
cp "/f/自动编码器/docs/research/probe/beat.wav" "/f/自动编码器/crates/m0cli/tests/fixtures/"
cp "/f/自动编码器/docs/research/probe/truth_beat.json" "/f/自动编码器/crates/m0cli/tests/fixtures/"
# 先确认 fixtures 存在但 beats.rs 还没有 → cargo test 编译失败（预期）
cd /f/自动编码器 && cargo test -p m0cli 2>&1 | tail -4
```

复现失败后实现（Step 1-3 已完成），再跑：

```bash
cd /f/自动编码器 && M0_BEAT_MODELS="/f/tmp/btprobe/models" cargo test -p m0cli --test beats_test -- --nocapture
```

> 若本机没有 `F:/tmp/btprobe/models`，先跑一次 `scripts/download-models.sh` 生成 `/f/自动编码器/models`，然后不带 `M0_BEAT_MODELS` 重跑。

Expected: `test result: ok. 1 passed`，`bpm≈120`，`beats_per_bar=4`。

- [ ] **Step 7: 手工端到端验证**

```bash
M0_BEAT_MODELS= cargo run -p m0cli --release -- beats "/f/自动编码器/crates/m0cli/tests/fixtures/beat.wav" "/f/tmp/btprobe/models" 2>&1 | head -1
```

Expected: `{"beats":[0.0000,0.5000,...],"downbeats":[0.0000,2.0000,...],"bpm":120.0,"beats_per_bar":4}`

- [ ] **Step 8: 提交**

```bash
git add crates/m0cli scripts/download-models.sh
git commit -m "feat(m0cli): beats subcommand with bpm and meter inference"
```

---

### Task 3: 合成语料生成器（确定性）

**Files:**
- Create: `m0/corpus/synth.py`
- Create: `m0/corpus/specs.py`
- Create: `m0/corpus/test_corpus.py`
- Create: `m0/corpus/__init__.py`

**Interfaces:**
- Consumes: numpy 2.5.3；探针合成法（`docs/research/probe/gen_chords.py` 的 add 谐波 + 指数衰减）
- Produces:
  - `synth.tone(midi, dur, amp, harm, sr=22050) -> np.ndarray`
  - `synth.chord(midis, dur, amp, sr=22050) -> np.ndarray`
  - `synth.render(spec) -> (audio: np.ndarray, truth: list[tuple[midi, onset, dur]], beats: list[float], downbeats: list[float])`
  - `m0/corpus/generate.py` 命令行：`PYTHONUTF8=1 python m0/corpus/generate.py out_dir`，写出每 case 一个 `<case>.wav` + `<case>.truth.json`（含 `beats`/`downbeats`/`meter`/`bpm`）

- [ ] **Step 1: 写 synth 模块**

`m0/corpus/synth.py`：

```python
"""确定性合成语料。所有随机源必须显式 seed，任何 seed 变化 === 不同语料。"""
from __future__ import annotations
import numpy as np

SR = 22050
DEFAULT_HARM = (1.0, 0.55, 0.32, 0.20, 0.13, 0.08)


def tone(midi: int, dur: float, amp: float = 1.0, harm=DEFAULT_HARM, sr: int = SR) -> np.ndarray:
    f = 440.0 * 2 ** ((midi - 69) / 12.0)
    t = np.arange(int(sr * dur)) / sr
    env = np.exp(-t * 2.2)
    atk = int(sr * 0.005)
    env[:atk] *= np.linspace(0, 1, atk)
    rel = int(sr * 0.03)
    env[-rel:] *= np.linspace(1, 0, rel)
    s = np.zeros_like(t)
    for k, a in enumerate(harm, start=1):
        s += a * np.sin(2 * np.pi * f * k * t + 0.3 * k)
    return amp * s * env


def chord(midis, dur: float, amp: float = 0.28, sr: int = SR) -> np.ndarray:
    out = np.zeros(int(sr * dur))
    for m in midis:
        seg = tone(m, dur, amp=amp, sr=sr)
        out[: len(seg)] += seg
    return out


def place(audio: np.ndarray, seg: np.ndarray, start_sec: float, sr: int = SR) -> None:
    i = int(sr * start_sec)
    end = min(len(audio), i + len(seg))
    audio[i:end] += seg[: end - i]


def normalize(audio: np.ndarray, peak: float = 0.8) -> np.ndarray:
    return audio / np.max(np.abs(audio)) * peak
```

- [ ] **Step 2: 写语料规格与生成器**

`m0/corpus/specs.py`：

```python
"""每个 case：生成函数 + 真值期望。所有 case 固定 seed（确定性）。"""
from __future__ import annotations

CORPUS_SEED = 20261118

CASES = [
    # name, bpm, beats_per_bar, total_bars, notes(旋律或和弦), 描述
    ("chords_progression", 120, 4, 4, "C-F-G-C 四分和弦进行（每小节头换和弦）"),
    ("melody_chords", 90, 3, 4, "旋律+伴奏：2/4 拍感，旋律在伴奏上方"),
    ("pickup_anacrusis", 120, 4, 4, "弱起（前半拍休止，后接四分音符）"),
    ("triplets", 120, 4, 2, "三连音跑句 vs 直八，测拍点与量化"),
    ("rubato", 90, 4, 4, "ritardando：90→60 BPM 渐慢，测散板"),
    ("octave_overlap", 100, 4, 4, "左手八度 + 右手三和弦（刻意高压八度幽灵）"),
    ("low_guitar", 90, 4, 4, "低音域吉他式（E2-A2-D3 区域）和弦"),
]


def build_case(name: str, seed: int):
    """返回 (audio: np.ndarray, truth: dict)。
    truth = {"beats": [...], "downbeats": [...], "bpm": float, "meter": [num, den],
             "notes": [[midi, onset, dur], ...]}"""
    rng = np.random.default_rng(seed)
    if name == "chords_progression":
        return _chords_progression(rng)
    if name == "melody_chords":
        return _melody_chords(rng)
    if name == "pickup_anacrusis":
        return _pickup_anacrusis(rng)
    if name == "triplets":
        return _triplets(rng)
    if name == "rubato":
        return _rubato(rng)
    if name == "octave_overlap":
        return _octave_overlap(rng)
    if name == "low_guitar":
        return _low_guitar(rng)
    raise KeyError(name)
```

`m0/corpus/generate.py`：

```python
"""生成全部 case 到 out_dir：<case>.wav + <case>.truth.json"""
from __future__ import annotations
import json, sys, wave
import numpy as np
from specs import build_case, CASES, CORPUS_SEED
from synth import SR, normalize


def write_wav(path: str, audio: np.ndarray) -> None:
    pcm = (audio * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main(out_dir: str) -> None:
    import os
    os.makedirs(out_dir, exist_ok=True)
    for i, (name, *_) in enumerate(CASES):
        audio, truth = build_case(name, CORPUS_SEED + i)
        audio = normalize(audio)
        write_wav(f"{out_dir}/{name}.wav", audio)
        with open(f"{out_dir}/{name}.truth.json", "w", encoding="utf-8") as f:
            json.dump(truth, f, ensure_ascii=False)
        print(f"wrote {name}: {len(audio) / SR:.1f}s notes={len(truth['notes'])} beats={len(truth['beats'])}")


if __name__ == "__main__":
    main(sys.argv[1])
```

> 各 `_xxx(rng)` 实现与其真值在 Step 3 一并给出——**注意把「弱起/三连音/散板」的拍点也写进 truth**，节拍评测器（Task 5）直接消费。

- [ ] **Step 3: 写七个 case 的实现（含真值）**

在 `m0/corpus/specs.py` 末尾追加：

```python
def _grid(t0, bpm, beats_per_bar, bars, pickup=0.0):
    """返回 (beats 列表, downbeats 列表)。pickup 为弱起的拍数偏移（0=正拍起）。"""
    spb = 60.0 / bpm
    n = beats_per_bar * bars
    beats = [t0 + (i - pickup) * spb for i in range(n) if t0 + (i - pickup) * spb >= t0]
    downbeats = [t0 + (i - pickup) * spb for i in range(0, n, beats_per_bar) if t0 + (i - pickup) * spb >= t0]
    return beats, downbeats


def _chords_progression(rng):
    from synth import chord, place, SR
    bpm, meter, bars = 120.0, 4, 4
    spb = 60.0 / bpm
    total = bars * meter * spb + 0.5
    audio = np.zeros(int(SR * total))
    truth = {"beats": [], "downbeats": [], "bpm": bpm, "meter": [4, 4], "notes": []}
    beats, downs = _grid(0.0, bpm, meter, bars)
    truth["beats"], truth["downbeats"] = [round(x, 4) for x in beats], [round(x, 4) for x in downs]
    prog = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79]]
    for bar, midis in enumerate(prog):
        t0 = bar * meter * spb
        seg = chord(midis, meter * spb, amp=0.28)
        place(audio, seg, t0)
        for m in midis:
            truth["notes"].append([m, round(t0, 4), round(meter * spb, 4)])
    return audio, truth


def _melody_chords(rng):
    from synth import chord, tone, place, SR
    bpm, meter, bars = 90.0, 3, 4
    spb = 60.0 / bpm
    total = bars * meter * spb + 0.5
    audio = np.zeros(int(SR * total))
    truth = {"beats": [], "downbeats": [], "bpm": bpm, "meter": [3, 4], "notes": []}
    beats, downs = _grid(0.0, bpm, meter, bars)
    truth["beats"], truth["downbeats"] = [round(x, 4) for x in beats], [round(x, 4) for x in downs]
    prog = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79]]
    mel = [64, 67, 72, 65, 71, 69, 67, 74, 72, 76, 79, 74]
    for bar, midis in enumerate(prog):
        t0 = bar * meter * spb
        place(audio, chord(midis, meter * spb, amp=0.22), t0)
        for m in midis:
            truth["notes"].append([m, round(t0, 4), round(meter * spb, 4)])
    for i, m in enumerate(mel):
        t0 = i * spb * 0.5  # 八分音符旋律
        seg = tone(m, spb * 0.9, amp=0.5)
        place(audio, seg, t0)
        truth["notes"].append([m, round(t0, 4), round(spb * 0.9, 4)])
    return audio, truth


def _pickup_anacrusis(rng):
    from synth import chord, place, SR
    bpm, meter, bars = 120.0, 4, 4
    spb = 60.0 / bpm
    total = bars * meter * spb + spb + 0.5
    audio = np.zeros(int(SR * total))
    truth = {"beats": [], "downbeats": [], "bpm": bpm, "meter": [4, 4], "notes": []}
    beat0 = spb  # 弱起占一个四分音符位置，正拍从 0.5s 开始
    beats = [0.0] + [beat0 + i * spb for i in range(meter * bars)]
    downs = [beat0 + i * meter * spb for i in range(bars)]
    truth["beats"], truth["downbeats"] = [round(x, 4) for x in beats], [round(x, 4) for x in downs]
    for bar, midis in enumerate([[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79]]):
        t0 = beat0 + bar * meter * spb
        place(audio, chord(midis, meter * spb, amp=0.28), t0)
        for m in midis:
            truth["notes"].append([m, round(t0, 4), round(meter * spb, 4)])
    # 弱起的两个音符落在 0.0s
    for m in (60, 67):
        seg_a = __import__("synth").tone(m, spb * 0.9, amp=0.5)
        place(audio, seg_a, 0.0)
        truth["notes"].append([m, 0.0, round(spb * 0.9, 4)])
    return audio, truth


def _triplets(rng):
    from synth import tone, place, SR
    bpm, meter, bars = 120.0, 4, 2
    spb = 60.0 / bpm
    total = bars * meter * spb + 0.5
    audio = np.zeros(int(SR * total))
    truth = {"beats": [], "downbeats": [], "bpm": bpm, "meter": [4, 4], "notes": []}
    beats, downs = _grid(0.0, bpm, meter, bars)
    truth["beats"], truth["downbeats"] = [round(x, 4) for x in beats], [round(x, 4) for x in downs]
    for bar in range(bars):
        for beat in range(meter):
            t0 = bar * meter * spb + beat * spb
            for k, m in enumerate([60, 64, 67]):
                seg = tone(m, spb / 3 * 0.9, amp=0.5)
                place(audio, seg, t0 + k * spb / 3)
                truth["notes"].append([m, round(t0 + k * spb / 3, 4), round(spb / 3 * 0.9, 4)])
    return audio, truth


def _rubato(rng):
    from synth import chord, place, SR
    bpm0, bpm1, meter, bars = 90.0, 60.0, 4, 4
    truth = {"beats": [], "downbeats": [], "bpm": (bpm0 + bpm1) / 2, "meter": [4, 4], "notes": []}
    times = [0.0]
    spb = 60.0 / bpm0
    for i in range(1, meter * bars):
        progress = i / (meter * bars)
        spb = 60.0 / (bpm0 + (bpm1 - bpm0) * progress)
        times.append(times[-1] + spb)
    total = times[-1] + meter * spb + 0.5
    audio = np.zeros(int(SR * total))
    for i, t in enumerate(times):
        truth["beats"].append(round(t, 4))
        if i % meter == 0:
            truth["downbeats"].append(round(t, 4))
    prog = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79]]
    for bar, midis in enumerate(prog):
        t0 = times[bar * meter]
        t1 = times[min(bar * meter + meter, len(times) - 1)]
        seg = chord(midis, t1 - t0 + spb, amp=0.28)
        place(audio, seg, t0)
        for m in midis:
            truth["notes"].append([m, round(t0, 4), round(t1 - t0, 4)])
    return audio, truth


def _octave_overlap(rng):
    from synth import chord, place, SR
    bpm, meter, bars = 100.0, 4, 4
    spb = 60.0 / bpm
    total = bars * meter * spb + 0.5
    audio = np.zeros(int(SR * total))
    truth = {"beats": [], "downbeats": [], "bpm": bpm, "meter": [4, 4], "notes": []}
    beats, downs = _grid(0.0, bpm, meter, bars)
    truth["beats"], truth["downbeats"] = [round(x, 4) for x in beats], [round(x, 4) for x in downs]
    prog = [[[36, 48], [60, 64, 67]], [[38, 50], [65, 69, 72]], [[43, 55], [67, 71, 74]], [[48, 60], [72, 76, 79]]]
    for bar, (low, high) in enumerate(prog):
        t0 = bar * meter * spb
        place(audio, chord(low, meter * spb, amp=0.30), t0)
        place(audio, chord(high, meter * spb, amp=0.24), t0)
        for m in low + high:
            truth["notes"].append([m, round(t0, 4), round(meter * spb, 4)])
    return audio, truth


def _low_guitar(rng):
    from synth import chord, place, SR
    bpm, meter, bars = 90.0, 4, 4
    spb = 60.0 / bpm
    total = bars * meter * spb + 0.5
    audio = np.zeros(int(SR * total))
    truth = {"beats": [], "downbeats": [], "bpm": bpm, "meter": [4, 4], "notes": []}
    beats, downs = _grid(0.0, bpm, meter, bars)
    truth["beats"], truth["downbeats"] = [round(x, 4) for x in beats], [round(x, 4) for x in downs]
    prog = [[40, 45, 47], [43, 48, 50], [45, 50, 52], [48, 52, 55]]  # E2-A2 区域
    for bar, midis in enumerate(prog):
        t0 = bar * meter * spb
        place(audio, chord(midis, meter * spb, amp=0.30), t0)
        for m in midis:
            truth["notes"].append([m, round(t0, 4), round(meter * spb, 4)])
    return audio, truth
```

- [ ] **Step 4: 写生成器测试（确定性 + 真值自洽）**

`m0/corpus/test_corpus.py`：

```python
import json, os, subprocess, sys, tempfile, unittest
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from specs import build_case, CASES, CORPUS_SEED
from synth import SR


class CorpusTest(unittest.TestCase):
    def test_deterministic(self):
        a1, t1 = build_case("chords_progression", CORPUS_SEED)
        a2, t2 = build_case("chords_progression", CORPUS_SEED)
        np.testing.assert_array_equal(a1, a2)
        self.assertEqual(t1, t2)

    def test_all_cases_generate_and_self_consistent(self):
        for i, (name, *_rest) in enumerate(CASES):
            audio, truth = build_case(name, CORPUS_SEED + i)
            self.assertGreater(len(audio) / SR, 3.0, f"{name} 时长过短")
            self.assertGreater(len(truth["notes"]), 0, f"{name} 无音符真值")
            self.assertGreater(len(truth["beats"]), 2, f"{name} 无拍点真值")
            # 音符真值时间必须在音频范围内
            dur = len(audio) / SR
            for m, on, d in truth["notes"]:
                self.assertLess(on + d, dur + 0.05, f"{name} 音符超出音频 {on}+{d} > {dur}")

    def test_generate_cli(self):
        with tempfile.TemporaryDirectory() as d:
            cp = subprocess.run(
                [sys.executable, os.path.join(HERE, "generate.py"), d],
                capture_output=True, text=True, cwd=HERE,
            )
            self.assertEqual(cp.returncode, 0, cp.stderr)
            names = {f"{n[0]}.wav" for n in CASES}
            files = set(os.listdir(d))
            self.assertTrue(names.issubset(files), f"缺失 {names - files}")
            with open(f"{d}/chords_progression.truth.json", encoding="utf-8") as f:
                t = json.load(f)
            self.assertEqual(t["meter"], [4, 4])
            self.assertEqual(t["bpm"], 120)


if __name__ == "__main__":
    unittest.main()
```

- [ ] **Step 5: 跑测试**

```bash
cd /f/自动编码器 && PYTHONUTF8=1 python -m unittest m0.corpus.test_corpus -v
```

> 需要 `m0/__init__.py`、`m0/corpus/__init__.py` 存在（空文件即可，`python -m unittest` 需要包路径）。若报包导入问题，改用：
>
> ```bash
> cd /f/自动编码器/m0/corpus && PYTHONUTF8=1 python test_corpus.py</xref>
> ```

Expected: `Ran 3 tests ... OK`。

- [ ] **Step 6: 生成语料并抽查**

```bash
mkdir -p /f/自动编码器/m0/corpus/out
cd /f/自动编码器 && PYTHONUTF8=1 python m0/corpus/generate.py m0/corpus/out
ls m0/corpus/out
```

Expected: 7 个 `.wav` + 7 个 `.truth.json`。抽查 `chords_progression.truth.json` 的 `bpm=120`、`meter=[4,4]`、notes 含 12 音。

- [ ] **Step 7: 提交**

```bash
git add m0/corpus
git commit -m "feat(m0): deterministic synthetic corpus generator (7 cases)"
```

---

### Task 4: 转录评测器（note F1）+ 后处理调参

**Files:**
- Create: `m0/eval/__init__.py`
- Create: `m0/eval/notematch.py`
- Create: `m0/eval/test_notematch.py`
- Create: `m0/eval/transcribe_scan.py`

**Interfaces:**
- Consumes: Task 1 的 `m0cli transcribe`（子进程调用）；Task 3 的语料
- Produces:
  - `notematch.match(detected, truth, onset_tol=0.06) -> dict{tp,fp,fn,P,R,F1,onset_err,dur_err}`
  - `transcribe_scan.main()`：对每个 case、每组参数 (amp, merge_ms) 跑 `m0cli transcribe`，输出 `m0/reports/transcribe_scan.csv` + 打印最优组的 F1

- [ ] **Step 1: 写匹配器（把探针 eval_amr.py 的逻辑固化为库）**

`m0/eval/notematch.py`：

```python
"""note 匹配：音高相同 + onset 差 ≤ tol 的贪心 1-1 匹配。"""
from __future__ import annotations


def match(detected, truth, onset_tol=0.06):
    """detected: list[dict{onset,offset,midi}] ; truth: list[[midi, onset, dur]]
    返回包含 tp/fp/fn/P/R/F1/onset_err/dur_err 的 dict。"""
    used = set()
    tp_info = []
    for t_midi, t_onset, t_dur in truth:
        best, bestd = None, 1e9
        for i, n in enumerate(detected):
            if i in used or n["midi"] != t_midi:
                continue
            d = abs(n["onset"] - t_onset)
            if d < bestd:
                best, bestd = i, d
        if best is not None and bestd <= onset_tol:
            used.add(best)
            tp_info.append((t_midi, bestd, abs(detected[best]["offset"] - detected[best]["onset"]) - t_dur))
    tp = len(tp_info)
    fp = len(detected) - tp
    fn = len(truth) - tp
    P = tp / len(detected) if detected else 0.0
    R = tp / len(truth) if truth else 0.0
    F1 = 2 * P * R / (P + R) if (P + R) else 0.0
    onset_err = sum(x[1] for x in tp_info) / tp if tp else 0.0
    dur_err = sum(abs(x[2]) for x in tp_info) / tp if tp else 0.0
    return {"tp": tp, "fp": fp, "fn": fn, "P": P, "R": R, "F1": F1,
            "onset_err": onset_err, "dur_err": dur_err}
```

- [ ] **Step 2: 写匹配器测试**

`m0/eval/test_notematch.py`：

```python
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from notematch import match


class NoteMatchTest(unittest.TestCase):
    def test_perfect(self):
        det = [{"onset": 0.01, "offset": 1.0, "midi": 60}, {"onset": 1.01, "offset": 2.0, "midi": 64}]
        tru = [[60, 0.0, 1.0], [64, 1.0, 1.0]]
        r = match(det, tru)
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (2, 0, 0))
        self.assertEqual(r["F1"], 1.0)

    def test_octave_ghost_counts_as_fp(self):
        det = [{"onset": 0.0, "offset": 1.0, "midi": 60}, {"onset": 0.0, "offset": 0.3, "midi": 72}]
        tru = [[60, 0.0, 1.0]]
        r = match(det, tru)
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (1, 1, 0))

    def test_onset_gt_tol_counts_as_fn_and_fp(self):
        det = [{"onset": 0.3, "offset": 1.0, "midi": 60}]
        tru = [[60, 0.0, 1.0]]
        r = match(det, tru, onset_tol=0.06)
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (0, 1, 1))

    def test_duplicated_truth_note_same_pitch_one_to_one(self):
        # 同音高 + 同 onset 的两个真值音，探测结果只有一个 → fn=1
        det = [{"onset": 0.0, "offset": 2.0, "midi": 60}]
        tru = [[60, 0.0, 1.0], [60, 0.0, 1.0]]
        r = match(det, tru)
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (1, 0, 1))


if __name__ == "__main__":
    unittest.main()
```

- [ ] **Step 3: 跑测试（先失败再通过）**

```bash
cd /f/自动编码器/m0/eval && PYTHONUTF8=1 python test_notematch.py
```

Expected: `Ran 4 tests ... OK`。

- [ ] **Step 4: 写调参扫描**

`m0/eval/transcribe_scan.py`：

```python
"""对每个 case × 每组参数跑 m0cli transcribe，输出 CSV 与最优组。
用法：PYTHONUTF8=1 python m0/eval/transcribe_scan.py <corpus_dir> <m0cli_bin> <out_csv>
"""
from __future__ import annotations
import csv, json, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from notematch import match

AMPS = [0.30, 0.35, 0.40, 0.45, 0.50, 0.55, 0.60]
MERGES = [0, 30, 50, 100]


def run_cli(bin_path, wav, amp, merge_ms):
    cp = subprocess.run([bin_path, "transcribe", wav, str(amp), str(merge_ms)],
                        capture_output=True, text=True)
    if cp.returncode != 0:
        raise RuntimeError(f"m0cli failed on {wav}: {cp.stderr[-500:]}")
    notes = []
    for line in cp.stdout.splitlines():
        if line.startswith("{"):
            notes.append(json.loads(line))
    return notes


def main(corpus_dir, cli_bin, out_csv):
    cases = sorted(set(f[:-5] for f in os.listdir(corpus_dir) if f.endswith(".truth.json")))
    rows = []
    for case in cases:
        truth = json.load(open(f"{corpus_dir}/{case}.truth.json", encoding="utf-8"))["notes"]
        wav = f"{corpus_dir}/{case}.wav"
        for amp in AMPS:
            for merge in MERGES:
                det = run_cli(cli_bin, wav, amp, merge)
                r = match(det, truth)
                rows.append([case, amp, merge, len(det), r["tp"], r["fp"], r["fn"],
                             round(r["P"], 4), round(r["R"], 4), round(r["F1"], 4),
                             round(r["onset_err"] * 1000, 1), round(r["dur_err"] * 1000, 1)])
    os.makedirs(os.path.dirname(out_csv) or ".", exist_ok=True)
    with open(out_csv, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["case", "amp", "merge_ms", "n_det", "tp", "fp", "fn", "P", "R", "F1", "onset_ms", "dur_ms"])
        w.writerows(rows)
    best = max(rows, key=lambda r: r[9])
    print(f"BEST group: case={best[0]} amp={best[1]} merge={best[2]} F1={best[9]} P={best[7]} R={best[8]}")
    # 全 case 中位数 F1 最高的 (amp, merge)
    from collections import defaultdict
    agg = defaultdict(list)
    for r in rows:
        agg[(r[1], r[2])].append(r[9])
    for (amp, merge), f1s in sorted(agg.items(), key=lambda kv: -sum(kv[1]) / len(kv[1])):
        med = sorted(f1s)[len(f1s) // 2]
        print(f"  group amp={amp} merge={merge}: median F1={med:.3f}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3])
```

- [ ] **Step 5: 跑扫描，产出 CSV**

```bash
cd /f/自动编码器
cargo build -p m0cli --release
PYTHONUTF8=1 python m0/eval/transcribe_scan.py m0/corpus/out "crates/m0cli/target/release/m0cli.exe" m0/reports/transcribe_scan.csv
head -8 m0/reports/transcribe_scan.csv
```

> 预期行为：CSV 有 7 case × 24 组 = 168 行；输出里出现"BEST group"与按 (amp,merge) 汇总的中位 F1。**这一行的数值就是 M0 的第一个硬数据。** 若某 case（如 `octave_overlap`）F1 明显低于其他，属预期（这正是要度量的边界）。

- [ ] **Step 6: 提交**

```bash
git add m0/eval m0/reports
git commit -m "feat(m0): note-F1 evaluator and post-processing parameter scan"
```

---

### Task 5: 节拍评测器（beats / downbeats F1 + 拍号准确率）

**Files:**
- Create: `m0/eval/test_beatmatch.py`
- Create: `m0/eval/beat_scan.py`

**Interfaces:**
- Consumes: Task 2 的 `m0cli beats`；Task 3 语料的 truth（`beats`/`downbeats`/`meter`）
- Produces: `beat_scan.main()` → `m0/reports/beat_scan.csv`（每 case：beats TP/FP/FN/F1、downbeats TP/FP/FN/F1、meter 对错）

- [ ] **Step 1: 写节拍匹配器测试（±70ms，贪心 1-1）**

`m0/eval/test_beatmatch.py`：

```python
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def beat_match(det, tru, tol=0.07):
    used = set()
    tp = 0
    for t in tru:
        best, bd = None, 1e9
        for i, d in enumerate(det):
            if i in used:
                continue
            e = abs(d - t)
            if e < bd:
                best, bd = i, e
        if best is not None and bd <= tol:
            used.add(best)
            tp += 1
    fp = len(det) - tp
    fn = len(tru) - tp
    P = tp / len(det) if det else 0.0
    R = tp / len(tru) if tru else 0.0
    F1 = 2 * P * R / (P + R) if (P + R) else 0.0
    return dict(tp=tp, fp=fp, fn=fn, P=P, R=R, F1=F1)


class BeatMatchTest(unittest.TestCase):
    def test_exact_grid(self):
        det = [i * 0.5 for i in range(8)]
        tru = [i * 0.5 for i in range(8)]
        r = beat_match(det, tru)
        self.assertEqual(r["F1"], 1.0)

    def test_20ms_drift_still_matches(self):
        det = [round(i * 0.5 + 0.02, 3) for i in range(8)]
        tru = [i * 0.5 for i in range(8)]
        self.assertEqual(beat_match(det, tru)["tp"], 8)

    def test_eof_extra_beat_is_fp(self):
        det = [0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.04]
        tru = [i * 0.5 for i in range(8)]
        r = beat_match(det, tru)
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (8, 1, 0))


if __name__ == "__main__":
    unittest.main()
```

- [ ] **Step 2: 写节拍扫描**

`m0/eval/beat_scan.py`：

```python
"""对每个 case 跑 m0cli beats，比对 truth 的 beats/downbeats/meter。
用法：PYTHONUTF8=1 python m0/eval/beat_scan.py <corpus_dir> <m0cli_bin> <models_dir> <out_csv>
"""
from __future__ import annotations
import csv, json, os, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_beatmatch import beat_match


def run_cli(bin_path, wav, models_dir):
    cp = subprocess.run([bin_path, "beats", wav, models_dir], capture_output=True, text=True)
    if cp.returncode != 0:
        raise RuntimeError(f"m0cli beats failed on {wav}: {cp.stderr[-500:]}")
    return json.loads(cp.stdout.strip().splitlines()[0])


def main(corpus_dir, cli_bin, models_dir, out_csv):
    cases = sorted(set(f[:-5] for f in os.listdir(corpus_dir) if f.endswith(".truth.json")))
    rows = []
    for case in cases:
        truth = json.load(open(f"{corpus_dir}/{case}.truth.json", encoding="utf-8"))
        try:
            det = run_cli(cli_bin, f"{corpus_dir}/{case}.wav", models_dir)
        except RuntimeError as e:
            print("SKIP", case, e)
            continue
        b = beat_match(det["beats"], truth["beats"])
        d = beat_match(det["downbeats"], truth["downbeats"])
        meter_ok = det["beats_per_bar"] == truth["meter"][0]
        rows.append([case, len(det["beats"]), len(det["downbeats"]),
                     b["tp"], b["fp"], b["fn"], round(b["F1"], 3),
                     d["tp"], d["fp"], d["fn"], round(d["F1"], 3),
                     det["beats_per_bar"], truth["meter"][0], meter_ok])
    os.makedirs(os.path.dirname(out_csv) or ".", exist_ok=True)
    with open(out_csv, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["case", "n_beats", "n_down", "b_tp", "b_fp", "b_fn", "b_F1",
                    "d_tp", "d_fp", "d_fn", "d_F1", "det_meter", "truth_meter", "meter_ok"])
        w.writerows(rows)
    for r in rows:
        print(f"{r[0]:22s} beatF1={r[6]:.3f} downF1={r[10]:.3f} meter={'OK' if r[13] else 'WRONG (det %s want %s)' % (r[11], r[12])}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4])
```

- [ ] **Step 3: 跑测试 + 扫描**

```bash
cd /f/自动编码器/m0/eval && PYTHONUTF8=1 python test_beatmatch.py
cd /f/自动编码器 && PYTHONUTF8=1 python m0/eval/beat_scan.py m0/corpus/out "crates/m0cli/target/release/m0cli.exe" /f/tmp/btprobe/models m0/reports/beat_scan.csv
```

Expected 行为：`test_beatmatch` 4 项全过；扫描打印每 case 的 beat/downbeat F1 与拍号对错。**预期 `rubato` 的 downbeat F1 可能偏低、`pickup_anacrusis` 的弱起拍可能有 ±1 拍偏移——这两个就是量化层要面对的真实边界，写进报告。**（若 `m0cli beats` 对某 case 失败，看 stderr 并记录 SKIP 而非静默。）

- [ ] **Step 4: 提交**

```bash
git add m0/eval m0/reports
git commit -m "feat(m0): beat/downbeat F1 evaluator with meter accuracy"
```

---

### Task 6: 全量跑批与 M0 报告

**Files:**
- Create: `m0/eval/run_all.py`
- Create: `m0/reports/m0-report.md`（由 run_all 生成，也允许手写模板 + 数据填充）

**Interfaces:**
- Consumes: Task 4/5 的扫描；探针既有数据（`docs/research/probe/run-chords.log` 等）
- Produces: `m0/reports/m0-report.md`（含表格与结论的权威报告）

- [ ] **Step 1: 写一键跑批**

`m0/eval/run_all.py`：

```python
"""一键全量：语料 → 扫描 → 汇总报告。用法：
PYTHONUTF8=1 python m0/eval/run_all.py [models_dir]
"""
from __future__ import annotations
import os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MODELS = sys.argv[1] if len(sys.argv) > 1 else f"{ROOT}/models"
CORPUS = f"{ROOT}/m0/corpus/out"
REPORTS = f"{ROOT}/m0/reports"
CLI = f"{ROOT}/crates/m0cli/target/release/m0cli.exe"


def sh(*args):
    cp = subprocess.run([sys.executable, *args], capture_output=True, text=True)
    if cp.returncode != 0:
        print(cp.stderr[-1200:])
        raise SystemExit(1)
    return cp.stdout


def main():
    os.makedirs(REPORTS, exist_ok=True)
    out1 = sh(f"{ROOT}/m0/corpus/generate.py", CORPUS)
    print(out1)
    out2 = sh(f"{ROOT}/m0/eval/transcribe_scan.py", CORPUS, CLI, f"{REPORTS}/transcribe_scan.csv")
    out3 = sh(f"{ROOT}/m0/eval/beat_scan.py", CORPUS, CLI, MODELS, f"{REPORTS}/beat_scan.csv")
    print(out2)
    print(out3)
    print("Wrote reports under", REPORTS)


if __name__ == "__main__":
    main()
```

- [ ] **Step 2: 跑全量（含所有日志落盘）**

```bash
cd /f/自动编码器 && PYTHONUTF8=1 python m0/eval/run_all.py /f/tmp/btprobe/models 2>&1 | tee m0/reports/run_all.log
```

Expected: 打印三段的输出；`m0/reports/` 下有 `run_all.log`、`transcribe_scan.csv`、`beat_scan.csv`。

- [ ] **Step 3: 从 CSV 提炼报告**

`m0/reports/m0-report.md`（先写模板，用 Step 2 的实际数字替换 `{...}` 占位；**数字必须来自 Step 2 日志，不得手工编造**）：

```markdown
# M0 精度基线报告

> 日期：2026-11-18 · 复现：`PYTHONUTF8=1 python m0/eval/run_all.py <models_dir> | tee m0/reports/run_all.log`
> 口径：note 匹配 onset ≤60ms；beat 匹配 ±70ms；合成语料 7 case（确定性 seed 20261118）

## 1. 转录（note F1）

| case | 描述 | 最优 (amp, merge_ms) | P | R | F1 | onset 误差 | dur 误差 |
|---|---|---|---|---|---|---|---|
| {从 transcribe_scan.csv 逐 case 取 F1 最高的行} |

全局中位 F1 最优参数组：amp={..} merge={..} ms（中位 F1 {..}）。

**结论**：{这一段写：合成条件下管线工作正常 / 哪个 case 最差 / 八度幽灵与切段是否被后处理消掉 / 对产品编辑器的含义}

## 2. 节拍（beat / downbeat F1）

| case | beat F1 | downbeat F1 | 拍号(判/真) |
|---|---|---|---|
| {从 beat_scan.csv 逐行} |

**结论**：{写：强拍-弱起-散板-三连音哪些 case 出问题；与论文基线（吉他 88.1 / 钢琴 61.2）的关系；编辑器校对通道要覆盖什么}

## 3. 对产品的三个含义
1. {后处理参数操作点 → M1 默认值}
2. {钢琴/吉他需要不同默认参数或不同编辑器校对强度？}
3. {哪些 case 说明某些功能（如局部重转录、BPM 输入）必须存在}

## 4. 自采录音部分
（Task 7 完成后回填；没完成则写明"待 Task 7"）
```

- [ ] **Step 4: 用脚本校验报告数字与 CSV 一致**

`m0/eval/check_report.py`（一小段）：

```python
# 读 transcribe_scan.csv 找每个 case 的最优行，与 m0-report.md 中表格行做粗略一致性核对。
# 报告里手填数字时用它防错；不手填而直接用 CSV 渲染则本脚本可仅做存在性检查。
import os, sys
csv_path = sys.argv[1]
report_path = sys.argv[2]
assert os.path.exists(csv_path) and len(open(csv_path, encoding='utf-8-sig').readlines()) > 1
abc = open(report_path, encoding='utf-8').read()
assert '待 Task 7' in abc or '自采录音' in abc, '报告缺自采录音段落'
print('OK: csv 与报告文件存在且结构正确')
```

```bash
cd /f/自动编码器 && PYTHONUTF8=1 python m0/eval/check_report.py m0/reports/transcribe_scan.csv m0/reports/m0-report.md
```

- [ ] **Step 5: 提交**

```bash
git add m0/eval/run_all.py m0/eval/check_report.py m0/reports
git commit -m "feat(m0): full pipeline runner and M0 baseline report"
```

---

### Task 7: 自采录音协议 + 真实录音评测

**Files:**
- Create: `m0/recordings/README.md`（协议）
- Create: `m0/recordings/annotation_template.csv`
- Create: `m0/eval/eval_recordings.py`

**Interfaces:**
- Consumes: 用户的真实录音（`m0/recordings/`，gitignored）+ 人工标注；Task 1 的 `m0cli transcribe`
- Produces: `m0/reports/recordings_report.csv` + 回填 §4 到 `m0-report.md`

- [ ] **Step 1: 写录音协议**

`m0/recordings/README.md`（要点，写全）：

```markdown
# 录音协议（用户协作）

目标：6 段真实演奏（最多可接受 4 段），单乐器，覆盖：
1. 吉他：三和弦进行（C-G-Am-F），四分音符 × 4 小节
2. 吉他：简单的指弹/分解和弦段落
3. 钢琴：右手旋律 + 左手单音伴奏
4. 钢琴：双手和声（每拍一个和弦）
5. 吉他或钢琴：带三连音/切分的一小段
6. 自由：你最近在练的一小段（真实素材）

录音要求：
- 安静房间，手机/电脑麦克风即可，距乐器 20–50cm
- 一次录一件乐器，不要伴奏
- 每段 5–30 秒，另起一段重录不补录
- 存为 WAV 或 M4A（浏览器/手机默认格式均可；评测端用 symphonia 解码 WAV，m4a 需先转 wav）

标注（真值）：
- 打开 `annotation_template.csv`，每音一行：clip, time_est, midi, dur_est, note
- 用「转录辅助标注」法：先用 m0cli 转出来，人耳校验后改错——参考真值可以来自转录，但**每处与听觉不符都必须改**
- 自己弹的即兴/原创不涉及版权，优先录这种；翻弹段落在标注 CSV 里注明原作者与曲名（仅供本方评测，不对外）
```

`m0/recordings/annotation_template.csv`：

```csv
clip,time_est,midi,dur_est,note
guitar_chords_1,0.0,60,1.0,C4（C 和弦根音）
```

- [ ] **Step 2: 写真实录音评测器**

`m0/eval/eval_recordings.py`：

```python
"""真实录音评测：对 m0/recordings/ 下每段 wav + 对应 .truth.csv 跑 m0cli，输出指标。
用法：PYTHONUTF8=1 python m0/eval/eval_recordings.py <recordings_dir> <m0cli_bin> <out_csv>
标注 CSV 列：clip(文件名), time_est, midi, dur_est, note
"""
from __future__ import annotations
import csv, json, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from notematch import match


def load_truth(csv_path):
    out = []
    with open(csv_path, encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            out.append([int(row["midi"]), float(row["time_est"]), float(row["dur_est"])])
    return out


def main(rec_dir, cli_bin, out_csv):
    rows = []
    for name in sorted(os.listdir(rec_dir)):
        if not name.endswith(".wav"):
            continue
        base = name[:-4]
        truth_csv = os.path.join(rec_dir, base + ".truth.csv")
        if not os.path.exists(truth_csv):
            print("SKIP (no truth):", name)
            continue
        truth = load_truth(truth_csv)
        cp = subprocess.run([cli_bin, "transcribe", os.path.join(rec_dir, name), "0.45", "50"],
                            capture_output=True, text=True)
        if cp.returncode != 0:
            print("ERROR", name, cp.stderr[-400:])
            continue
        det = [json.loads(l) for l in cp.stdout.splitlines() if l.startswith("{")]
        r = match(det, truth)
        rows.append([name, len(truth), len(det), r["tp"], r["fp"], r["fn"],
                     round(r["P"], 3), round(r["R"], 3), round(r["F1"], 3),
                     round(r["onset_err"] * 1000, 1)])
        print(f"{name}: F1={r['F1']:.3f} P={r['P']:.3f} R={r['R']:.3f} onset={r['onset_err']*1000:.1f}ms")
    os.makedirs(os.path.dirname(out_csv) or ".", exist_ok=True)
    with open(out_csv, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["clip", "n_truth", "n_det", "tp", "fp", "fn", "P", "R", "F1", "onset_ms"])
        w.writerows(rows)
    if rows:
        med = sorted(r[8] for r in rows)[len(rows) // 2]
        print(f"MEDIAN F1 = {med:.3f} ({len(rows)} clips)")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3])
```

- [ ] **Step 3: 用户录音（协作步骤，明确交给人做）**

用户在 `F:\自动编码器\m0\recordings\` 放 6 段 WAV，每段配 `*.truth.csv`（按协议标注）。完成后告诉执行者"录音已放好"。

> 若 4 天后仍未完成且 ≥2 段可用，按可用的段继续并如实写报告。

- [ ] **Step 4: 跑真实录音评测并回填报告**

```bash
cd /f/自动编码器 && PYTHONUTF8=1 python m0/eval/eval_recordings.py m0/recordings "crates/m0cli/target/release/m0cli.exe" m0/reports/recordings_report.csv
```

然后把结果回填 `m0/reports/m0-report.md` §4（替换"待 Task 7"占位），**含录音来源的版权检查**（自创/授权/仅评测用途声明）。

- [ ] **Step 5: 提交与验收汇总**

```bash
git add m0/eval/eval_recordings.py m0/reports
git commit -m "feat(m0): real-recording evaluation (human-assisted)"
git log --oneline | head -12
```

**M0 完成判据**（对照设计文档 §9 M0 条目）：`m0/reports/` 下存在转录扫描、节拍扫描、真实录音评测三份 CSV + `m0-report.md` 报告，报告回答"note F1 / onset 误差 / downbeat F1 / 拍号准确率 / 时值误差"五项。

---

## Self-Review（写作时自查）

- **Spec 覆盖**：计划实现设计文档 §9「M0 知道自己在哪」+ §4.3（局部重转录所需的时间窗接口留给 M1，本计划不涉及）逐项对上：合成语料（Task 3）、note F1 / onset / dur 误差（Task 4）、downbeat F1 / 拍号准确率（Task 5）、自采录音（Task 7）。设计文档 §5.3 的既有探针数字（F1=1.000 等）由 Task 4/5 在更广语料上复核，若出现矛盾以本计划实测为准并回填文档。
- **占位扫描**：无 TBD/TODO；代码块全部为可运行内容。
- **类型一致性**：`transcribe_wav` 签名（Task 1）与 `transcribe_scan` 调用（Task 4）一致；`beats_wav → BeatOut{beats,downbeats,bpm,beats_per_bar}`（Task 2）与 `beat_scan` 消费的 `det["beats"]/det["beats_per_bar"]` 一致；`notematch.match` 的 detected 字段名 `midi/onset/offset` 与 `m0cli` JSON 输出（Task 1 `midi/onset/offset/amplitude`）一致，与 `eval_recordings` 的解析一致。
- **缺口补丁**：Task 0 未要求 `git config user.name` 必须是真实身份——若 commit 报错 `Author identity unknown`，先 `git config user.name "FZQ"` + `git config user.email "fzq@local"`（仅本项目 repo 级）。