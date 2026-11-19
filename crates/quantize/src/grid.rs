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

/// 时值吸附到标准时值（拍）。subdivision=3 用三连音网格；否则直分网格。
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
        let beats = [0.0f32, 1.0, 1.5];
        assert!((interp_beat(0.5, &beats) - 0.5).abs() < 1e-9);
        assert!((interp_beat(1.25, &beats) - 1.5).abs() < 1e-9);
    }

    #[test]
    fn snap_onset_sixteenth() {
        assert!((snap_onset(0.13, 4) - 0.25).abs() < 1e-9);
        assert!((snap_onset(0.4, 4) - 0.5).abs() < 1e-9);
        // 边界：0.375 恰在半格，round(1.5)=2 → 0.5；0.37 仍吸附到 0.25
        assert!((snap_onset(0.37, 4) - 0.25).abs() < 1e-9);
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
        assert!((snap_duration(0.01, 4) - 0.25).abs() < 1e-9);
    }

    #[test]
    fn snap_duration_triplet() {
        assert!((snap_duration(0.33, 3) - 1.0 / 3.0).abs() < 1e-9);
        assert!((snap_duration(0.67, 3) - 2.0 / 3.0).abs() < 1e-9);
    }
}