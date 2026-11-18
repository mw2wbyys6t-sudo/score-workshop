use beat_this::{BeatAnalysis, BeatThis, RtenRuntime};
use std::error::Error;

#[derive(Debug)]
pub struct BeatOut {
    pub beats: Vec<f32>,
    pub downbeats: Vec<f32>,
    pub bpm: f32,
    pub beats_per_bar: u32,
}

pub fn beats_wav(
    path: &str,
    mel_model: &str,
    beat_model: &str,
) -> Result<BeatOut, Box<dyn Error>> {
    let mut bt = BeatThis::new(
        &RtenRuntime,
        std::path::Path::new(mel_model),
        std::path::Path::new(beat_model),
    )?;
    let analysis: BeatAnalysis = bt.analyze_file(std::path::Path::new(path))?;
    // 后处理：裁掉超过音频末尾的 EOF 伪拍（探针实测两个模型都会多吐一个末尾拍）
    let dur = wav_duration_sec(path).unwrap_or(1e9);
    let mut beats: Vec<f32> = analysis
        .beats
        .into_iter()
        .filter(|b| *b <= dur as f32 + 0.01)
        .collect();
    let mut downbeats: Vec<f32> = analysis
        .downbeats
        .into_iter()
        .filter(|b| *b <= dur as f32 + 0.01)
        .collect();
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
    let mut gaps: Vec<f64> = beats
        .windows(2)
        .map(|w| (w[1] - w[0]) as f64)
        .filter(|g| *g >= 0.2 && *g <= 3.0)
        .collect();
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