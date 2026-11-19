use beat_this::{BeatAnalysis, BeatThis, RtenRuntime};
use score_core::BeatInfo;
use std::error::Error;

pub fn models_present(models_dir: &str) -> bool {
    let mel = std::path::Path::new(models_dir).join("mel_spectrogram.onnx");
    let beat = std::path::Path::new(models_dir).join("beat_this_small.onnx");
    mel.is_file() && beat.is_file()
}

pub fn beats_wav(
    path: &str,
    mel_model: &str,
    beat_model: &str,
) -> Result<BeatInfo, Box<dyn Error>> {
    let mut bt = BeatThis::new(
        &RtenRuntime,
        std::path::Path::new(mel_model),
        std::path::Path::new(beat_model),
    )?;
    let analysis: BeatAnalysis = bt.analyze_file(std::path::Path::new(path))?;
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
    Ok(BeatInfo {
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
    (60.0 / gaps[gaps.len() / 2]) as f32
}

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bpm_from_regular_grid() {
        let beats: Vec<f32> = (0..8).map(|i| i as f32 * 0.5).collect();
        assert!((estimate_bpm(&beats) - 120.0).abs() < 0.5);
    }

    #[test]
    fn bpm_insufficient_beats_is_zero() {
        assert_eq!(estimate_bpm(&[]), 0.0);
        assert_eq!(estimate_bpm(&[0.0, 0.5]), 0.0);
    }

    #[test]
    fn meter_four_four() {
        let beats: Vec<f32> = (0..16).map(|i| i as f32 * 0.5).collect();
        let downs: Vec<f32> = vec![0.0, 2.0, 4.0, 6.0];
        assert_eq!(estimate_meter(&beats, &downs), 4);
    }

    #[test]
    fn meter_three_four() {
        let beats: Vec<f32> = (0..12).map(|i| i as f32 * 0.5).collect();
        let downs: Vec<f32> = vec![0.0, 1.5, 3.0, 4.5];
        assert_eq!(estimate_meter(&beats, &downs), 3);
    }

    #[test]
    fn meter_defaults_when_insufficient() {
        assert_eq!(estimate_meter(&[0.0, 0.5, 1.0], &[0.0]), 4);
    }
}