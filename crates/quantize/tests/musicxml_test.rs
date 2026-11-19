use score_core::{Measure, MusicalScore, NoteEvent, Part, ScoreElement, TimeSig};
use score_quantize::musicxml::to_musicxml;

fn sample_score() -> MusicalScore {
    MusicalScore {
        time_sig: TimeSig { beats: 4, beat_type: 4 },
        key_fifths: 0,
        divisions: 12,
        meter_source: "user".into(),
        parts: vec![Part {
            id: "P1".into(),
            name: "Piano".into(),
            measures: vec![Measure {
                number: 1,
                elements: vec![
                    ScoreElement {
                        pitches: vec![60, 64, 67],
                        duration_divisions: 12,
                        note_type: "quarter".into(),
                        dots: 0,
                        is_rest: false,
                        tie_start: false,
                        tie_stop: false,
                        chord: false,
                        tuplet: None,
                    },
                    ScoreElement {
                        pitches: vec![],
                        duration_divisions: 36,
                        note_type: "half".into(),
                        dots: 1,
                        is_rest: true,
                        tie_start: false,
                        tie_stop: false,
                        chord: false,
                        tuplet: None,
                    },
                ],
            }],
        }],
    }
}

#[test]
fn musicxml_roundtrip_parses() {
    let xml = to_musicxml(&sample_score());
    let parsed = musicxml::read_score_data_partwise(xml.as_bytes().to_vec())
        .expect("生成的 MusicXML 应能被标准解析器读取");
    assert_eq!(parsed.content.part.len(), 1);
    assert!(!parsed.content.part[0].content.is_empty(), "part 应含小节元素");
}

#[test]
fn musicxml_has_chord_and_rest() {
    let xml = to_musicxml(&sample_score());
    assert!(xml.contains("<chord/>"), "三和弦应含 chord 标志");
    assert!(xml.contains("<rest/>"), "应含休止");
    assert!(xml.contains("<divisions>12</divisions>"));
}

#[test]
fn quantize_then_layout_then_export_roundtrip() {
    let notes = vec![
        NoteEvent { onset: 0.0, offset: 2.0, midi: 60, amplitude: 0.8 },
        NoteEvent { onset: 0.0, offset: 2.0, midi: 64, amplitude: 0.8 },
        NoteEvent { onset: 0.0, offset: 2.0, midi: 67, amplitude: 0.8 },
    ];
    let beats = [0.0f32, 0.5, 1.0, 1.5, 2.0];
    let q = score_quantize::quantize(&notes, &beats, 4);
    let score = score_quantize::layout::layout(&q, 4, "user");
    let xml = to_musicxml(&score);
    let parsed = musicxml::read_score_data_partwise(xml.as_bytes().to_vec())
        .expect("端到端 MusicXML 应可解析");
    assert!(!parsed.content.part[0].content.is_empty(), "part 应含小节元素");
}