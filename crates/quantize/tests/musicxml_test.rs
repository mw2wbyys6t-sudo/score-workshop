use score_core::{Measure, MusicalScore, NoteEvent, Part, ScoreElement, TimeSig};
use score_quantize::musicxml::{infer_clef, to_musicxml, to_musicxml_with_clefs, Clef};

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
fn musicxml_escapes_part_id_and_name() {
    let mut score = sample_score();
    score.parts[0].id = "P&1".into();
    score.parts[0].name = "A&B<C>\"D\"".into();
    let xml = to_musicxml(&score);
    assert!(xml.contains("A&amp;B&lt;C&gt;&quot;D&quot;"), "part-name 特殊字符应被转义");
    assert!(xml.contains("id=\"P&amp;1\""), "part id 特殊字符应被转义");
    let parsed = musicxml::read_score_data_partwise(xml.as_bytes().to_vec())
        .expect("转义后的 MusicXML 应能被标准解析器读取");
    assert_eq!(parsed.content.part.len(), 1);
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

// ---- Phase 6：按声部 clef 推断 + key_fifths 保留（additive，吉他/钢琴输出不变） ----

fn part_with(id: &str, name: &str, pitches: Vec<u8>) -> Part {
    Part {
        id: id.into(),
        name: name.into(),
        measures: vec![Measure {
            number: 1,
            elements: vec![ScoreElement {
                pitches,
                duration_divisions: 12,
                note_type: "quarter".into(),
                dots: 0,
                is_rest: false,
                tie_start: false,
                tie_stop: false,
                chord: false,
                tuplet: None,
            }],
        }],
    }
}

fn score_with_parts(parts: Vec<Part>, key_fifths: i32) -> MusicalScore {
    MusicalScore {
        time_sig: TimeSig { beats: 4, beat_type: 4 },
        key_fifths,
        divisions: 12,
        meter_source: "user".into(),
        parts,
    }
}

#[test]
fn guitar_piano_clef_output_unchanged() {
    let xml = to_musicxml(&sample_score());
    assert!(xml.contains("<clef><sign>G</sign><line>2</line></clef>"), "钢琴仍为 G/2 谱号");
    assert!(!xml.contains("<sign>F</sign>"), "钢琴输出不应出现 F 谱号");
    assert!(!xml.contains("percussion"), "钢琴输出不应出现打击乐谱号");
    let guitar = score_with_parts(vec![part_with("P1", "Guitar", vec![60])], 0);
    assert!(to_musicxml(&guitar).contains("<clef><sign>G</sign><line>2</line></clef>"));
}

#[test]
fn bass_part_gets_f_clef_and_keeps_key() {
    let score = score_with_parts(vec![part_with("P2", "Bass", vec![28, 33])], 2);
    let xml = to_musicxml(&score);
    assert!(xml.contains("<clef><sign>F</sign><line>4</line></clef>"), "贝斯应为 F/4 谱号");
    assert!(xml.contains("<fifths>2</fifths>"), "key_fifths 应保留");
    let parsed = musicxml::read_score_data_partwise(xml.as_bytes().to_vec())
        .expect("贝斯 MusicXML 应可解析");
    assert_eq!(parsed.content.part.len(), 1);
}

#[test]
fn drum_part_gets_percussion_clef() {
    let score = score_with_parts(vec![part_with("D1", "Drums", vec![36, 42])], 0);
    let xml = to_musicxml(&score);
    assert!(xml.contains("<clef><sign>percussion</sign></clef>"), "鼓应为 percussion 谱号");
    let parsed = musicxml::read_score_data_partwise(xml.as_bytes().to_vec())
        .expect("鼓 MusicXML 应可解析");
    assert_eq!(parsed.content.part.len(), 1);
}

#[test]
fn clef_inference_matches_id_or_name_case_insensitive() {
    assert_eq!(infer_clef(&part_with("bass-1", "Low", vec![28])), Clef::Bass);
    assert_eq!(infer_clef(&part_with("P1", "BASS Guitar", vec![28])), Clef::Bass);
    assert_eq!(infer_clef(&part_with("P1", "贝斯", vec![28])), Clef::Bass);
    assert_eq!(infer_clef(&part_with("d1", "DRUM KIT", vec![36])), Clef::Percussion);
    assert_eq!(infer_clef(&part_with("P1", "架子鼓", vec![36])), Clef::Percussion);
    assert_eq!(infer_clef(&part_with("P1", "Piano", vec![60])), Clef::Treble);
    assert_eq!(infer_clef(&part_with("P1", "Guitar", vec![60])), Clef::Treble);
    // Bass Drum 属鼓：drum 关键词优先
    assert_eq!(infer_clef(&part_with("P1", "Bass Drum", vec![36])), Clef::Percussion);
}

#[test]
fn explicit_clef_override_and_fallback() {
    let score = score_with_parts(
        vec![part_with("P1", "Piano", vec![60]), part_with("P2", "Bass", vec![28])],
        -3,
    );
    let xml = to_musicxml_with_clefs(&score, &[Clef::Bass]);
    assert_eq!(xml.matches("<clef><sign>F</sign><line>4</line></clef>").count(), 2, "显式覆盖首部，其余回退推断");
    assert!(xml.contains("<fifths>-3</fifths>"), "负调号保留");
    let parsed = musicxml::read_score_data_partwise(xml.as_bytes().to_vec())
        .expect("显式谱号 MusicXML 应可解析");
    assert_eq!(parsed.content.part.len(), 2);
}

#[test]
fn mixed_parts_get_per_part_clefs() {
    let score = score_with_parts(
        vec![
            part_with("P1", "Piano", vec![60]),
            part_with("P2", "Bass", vec![28]),
            part_with("D1", "Drums", vec![36]),
        ],
        0,
    );
    let xml = to_musicxml(&score);
    assert_eq!(xml.matches("<clef><sign>G</sign><line>2</line></clef>").count(), 1);
    assert_eq!(xml.matches("<clef><sign>F</sign><line>4</line></clef>").count(), 1);
    assert_eq!(xml.matches("<clef><sign>percussion</sign></clef>").count(), 1);
    let parsed = musicxml::read_score_data_partwise(xml.as_bytes().to_vec())
        .expect("混合声部 MusicXML 应可解析");
    assert_eq!(parsed.content.part.len(), 3);
}

#[test]
fn bass_drum_part_names_still_escaped() {
    let score = score_with_parts(vec![part_with("B&1", "Bass <A>", vec![28])], 0);
    let xml = to_musicxml(&score);
    assert!(xml.contains("Bass &lt;A&gt;"), "贝斯部名称仍应转义");
    assert!(xml.contains("id=\"B&amp;1\""));
    let parsed = musicxml::read_score_data_partwise(xml.as_bytes().to_vec())
        .expect("转义后的贝斯 MusicXML 应可解析");
    assert_eq!(parsed.content.part.len(), 1);
}