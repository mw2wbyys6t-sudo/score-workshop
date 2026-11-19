use score_core::TranscribeParams;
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
    let params = TranscribeParams {
        amp_threshold: 0.45,
        merge_gap_ms: 100.0,
    };
    let notes = m0cli::transcribe::transcribe_wav(&fixture("chords.wav"), &params).unwrap();
    assert_eq!(
        notes.len(),
        6,
        "应恰好 6 音: {:?}",
        notes.iter().map(|n| n.midi).collect::<Vec<_>>()
    );
    let mut pitches: Vec<u8> = notes.iter().map(|n| n.midi).collect();
    pitches.sort_unstable();
    assert_eq!(pitches, vec![60, 64, 65, 67, 69, 72]);
    let mut on: Vec<f64> = notes.iter().map(|n| n.onset).collect();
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
    let params = TranscribeParams {
        amp_threshold: 0.0,
        merge_gap_ms: 0.0,
    };
    let raw = m0cli::transcribe::transcribe_wav(&fixture("chords.wav"), &params).unwrap();
    assert!(raw.len() > 6, "raw 应含幽灵音，实际 {}", raw.len());
    let ghosts: Vec<u8> = raw
        .iter()
        .map(|n| n.midi)
        .filter(|p| *p == 79 || *p == 84)
        .collect();
    assert!(!ghosts.is_empty(), "合成音应触发八度幽灵");
}