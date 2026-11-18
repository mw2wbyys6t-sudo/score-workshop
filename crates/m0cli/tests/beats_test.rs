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
    // 注意：模型会多吐 1–2 个 EOF 伪拍，经 beats_wav 修整后只保留音频范围内的拍。
    let dir = model_dir();
    let out = m0cli::beats::beats_wav(
        &fixture("beat.wav"),
        &format!("{dir}/mel_spectrogram.onnx"),
        &format!("{dir}/beat_this_small.onnx"),
    )
    .unwrap();
    assert!(
        (16..=18).contains(&out.beats.len()),
        "拍数应 16–18（含 EOF 伪拍修正前后），实际 {}",
        out.beats.len()
    );
    let mut max_err = 0.0f32;
    for (i, b) in out.beats.iter().take(16).enumerate() {
        let expect = i as f32 * 0.5;
        max_err = max_err.max((b - expect).abs());
    }
    assert!(
        max_err <= 0.07,
        "前 16 拍拍点误差应 ≤70ms，实际 {max_err}（帧分辨率 20ms）"
    );
    assert!(
        (4..=5).contains(&out.downbeats.len()),
        "小节首拍应为 4（小模型）或 5（全精度模型在 8.0s 边界有伪拍），实际 {}",
        out.downbeats.len()
    );
    assert!(
        (out.bpm - 120.0).abs() < 2.0,
        "BPM 应≈120，实际 {}",
        out.bpm
    );
    assert_eq!(out.beats_per_bar, 4, "拍号应判 4/4");
}