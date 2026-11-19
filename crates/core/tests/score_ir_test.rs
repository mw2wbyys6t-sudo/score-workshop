use score_core::{Measure, MusicalScore, Part, ScoreElement, TimeSig};

#[test]
fn score_serde_roundtrip() {
    let s = MusicalScore {
        time_sig: TimeSig { beats: 4, beat_type: 4 },
        key_fifths: 0,
        divisions: 12,
        meter_source: "user".into(),
        parts: vec![Part {
            id: "P1".into(), name: "Piano".into(),
            measures: vec![Measure {
                number: 1,
                elements: vec![ScoreElement {
                    pitches: vec![60, 64, 67], duration_divisions: 12,
                    note_type: "quarter".into(), dots: 0, is_rest: false,
                    tie_start: false, tie_stop: false, chord: false, tuplet: None,
                }],
            }],
        }],
    };
    let json = serde_json::to_string(&s).unwrap();
    let back: MusicalScore = serde_json::from_str(&json).unwrap();
    assert_eq!(back.parts[0].measures[0].elements[0].pitches, vec![60, 64, 67]);
    assert_eq!(back.divisions, 12);
}