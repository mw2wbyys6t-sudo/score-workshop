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
    assert_eq!(
        notes.len(),
        6,
        "滤除八度幽灵 + 合并切段后应恰好 6 音: {:?}",
        notes.iter().map(|n| n.pitch).collect::<Vec<_>>()
    );
    let mut pitches: Vec<u8> = notes.iter().map(|n| n.pitch).collect();
    pitches.sort_unstable();
    assert_eq!(pitches, vec![60, 64, 65, 67, 69, 72]);
    let mut on: Vec<f64> = notes.iter().map(|n| n.start_s).collect();
    on.sort_by(|a, b| a.total_cmp(b));
    for (i, expect) in [0.0, 0.0, 0.0, 2.0, 2.0, 2.0].iter().enumerate() {
        assert!(
            (on[i] - expect).abs() < 0.06,
            "onset #{i}: {} vs {expect}",
            on[i]
        );
    }
}

#[test]
fn amp_threshold_removes_octave_ghosts() {
    // 原始输出含高八度幽灵 (79, 84)，振幅 < 0.45
    let raw = m0cli::transcribe::transcribe_wav(&fixture("chords.wav"), 0.0, 0.0).unwrap();
    assert!(raw.len() > 6, "raw 应含幽灵音，实际 {}", raw.len());
    let ghosts: Vec<u8> = raw
        .iter()
        .map(|n| n.pitch)
        .filter(|p| *p == 79 || *p == 84)
        .collect();
    assert!(!ghosts.is_empty(), "合成音应触发八度幽灵");
}