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