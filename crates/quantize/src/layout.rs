use crate::QuantizedNote;
use score_core::{Measure, MusicalScore, Part, ScoreElement, TimeSig, Tuplet};

const DIVISIONS: u32 = 12;

/// 时值（拍）→ (note_type, dots, tuplet)。1/3 网格判为三连音（time-modification 3:2）。
pub(crate) fn duration_to_type(dur_beats: f64) -> (String, u32, Option<Tuplet>) {
    let is_triplet = ((dur_beats * 3.0).round() - dur_beats * 3.0).abs() < 1e-6
        && ((dur_beats * 4.0).round() - dur_beats * 4.0).abs() > 1e-6;
    let normal = if is_triplet { dur_beats * 1.5 } else { dur_beats };
    let (ty, dots) = if (normal - 4.0).abs() < 1e-6 {
        ("whole", 0)
    } else if (normal - 3.0).abs() < 1e-6 {
        ("half", 1)
    } else if (normal - 2.0).abs() < 1e-6 {
        ("half", 0)
    } else if (normal - 1.5).abs() < 1e-6 {
        ("quarter", 1)
    } else if (normal - 1.0).abs() < 1e-6 {
        ("quarter", 0)
    } else if (normal - 0.75).abs() < 1e-6 {
        ("eighth", 1)
    } else if (normal - 0.5).abs() < 1e-6 {
        ("eighth", 0)
    } else if (normal - 0.25).abs() < 1e-6 {
        ("16th", 0)
    } else {
        ("quarter", 0) // 兜底：吸附后理论上不触发；<duration> 仍精确
    };
    let tuplet = if is_triplet {
        Some(Tuplet { actual: 3, normal: 2, start: true, stop: true })
    } else {
        None
    };
    (ty.to_string(), dots, tuplet)
}

struct Seg {
    start: f64,
    end: f64,
    pitches: Vec<u8>,
}

pub fn layout(notes: &[QuantizedNote], beats_per_bar: u32, meter_source: &str) -> MusicalScore {
    let bpb = beats_per_bar.max(1) as f64;
    let mut bounds: Vec<f64> = Vec::new();
    for n in notes {
        bounds.push(n.onset_beat);
        bounds.push(n.onset_beat + n.duration_beats);
    }
    bounds.sort_by(|a, b| a.total_cmp(b));
    bounds.dedup_by(|a, b| (*a - *b).abs() < 1e-9);
    if bounds.len() < 2 {
        return empty_score(beats_per_bar, meter_source);
    }
    // 事件分段：每段确定发声音高集合（空=休止）
    let mut segs: Vec<Seg> = Vec::new();
    for w in bounds.windows(2) {
        let (s, e) = (w[0], w[1]);
        let mid = (s + e) / 2.0;
        let mut pitches: Vec<u8> = notes
            .iter()
            .filter(|n| n.onset_beat <= mid + 1e-9 && n.onset_beat + n.duration_beats >= mid - 1e-9)
            .map(|n| n.midi)
            .collect();
        pitches.sort_unstable();
        pitches.dedup();
        segs.push(Seg { start: s, end: e, pitches });
    }
    // 合并相邻同音高集合段，但**不跨过 note onset 边界**——
    // onset 处是新触键（如重复音），合并会丢失重新发音（审查发现的阻断级 bug）。
    let onsets: Vec<f64> = notes.iter().map(|n| n.onset_beat).collect();
    let is_onset = |t: f64| onsets.iter().any(|o| (o - t).abs() < 1e-9);
    let mut merged: Vec<Seg> = Vec::new();
    for seg in segs {
        if let Some(last) = merged.last_mut() {
            if last.pitches == seg.pitches
                && (seg.start - last.end).abs() < 1e-9
                && !is_onset(seg.start)
            {
                last.end = seg.end;
                continue;
            }
        }
        merged.push(seg);
    }
    let total_beats = merged.last().map(|s| s.end).unwrap_or(0.0);
    let num_measures = (total_beats / bpb).ceil().max(1.0) as u32;
    let mut measures: Vec<Measure> = Vec::new();
    for mi in 0..num_measures {
        let m_start = mi as f64 * bpb;
        let m_end = m_start + bpb;
        let mut elements: Vec<ScoreElement> = Vec::new();
        let mut cursor = m_start;
        // 逐小节填满时间轴：头部休止 + 音符/和弦（跨小节 tie）+ 尾部休止
        while cursor < m_end - 1e-9 {
            let seg = merged
                .iter()
                .find(|s| s.start <= cursor + 1e-9 && s.end > cursor + 1e-9);
            match seg {
                Some(s) => {
                    let piece_end = s.end.min(m_end);
                    let dur = piece_end - cursor;
                    let divisions = (dur * DIVISIONS as f64).round() as u32;
                    if divisions > 0 {
                        let (note_type, dots, tuplet) = duration_to_type(dur);
                        elements.push(ScoreElement {
                            pitches: s.pitches.clone(),
                            duration_divisions: divisions,
                            note_type,
                            dots,
                            is_rest: s.pitches.is_empty(),
                            tie_start: piece_end < s.end - 1e-9,
                            tie_stop: cursor > s.start + 1e-9,
                            chord: false,
                            tuplet,
                        });
                    }
                    cursor = piece_end;
                }
                None => {
                    let next = merged
                        .iter()
                        .map(|s| s.start)
                        .filter(|s| *s > cursor + 1e-9)
                        .fold(m_end, f64::min);
                    let rest_end = next.min(m_end);
                    let dur = rest_end - cursor;
                    let divisions = (dur * DIVISIONS as f64).round() as u32;
                    if divisions > 0 {
                        let (note_type, dots, _) = duration_to_type(dur);
                        elements.push(ScoreElement {
                            pitches: vec![],
                            duration_divisions: divisions,
                            note_type,
                            dots,
                            is_rest: true,
                            tie_start: false,
                            tie_stop: false,
                            chord: false,
                            tuplet: None,
                        });
                    }
                    cursor = rest_end;
                }
            }
        }
        measures.push(Measure { number: (mi + 1) as u32, elements });
    }
    MusicalScore {
        time_sig: TimeSig { beats: beats_per_bar, beat_type: 4 },
        key_fifths: 0,
        divisions: DIVISIONS,
        meter_source: meter_source.to_string(),
        parts: vec![Part { id: "P1".into(), name: "Piano".into(), measures }],
    }
}

/// 双手/声部归属：>=split 归高声部（右手），其余低声部（左手）。纯函数。
pub fn split_hands(notes: &[QuantizedNote], split: u8) -> (Vec<QuantizedNote>, Vec<QuantizedNote>) {
    let mut hi = Vec::new();
    let mut lo = Vec::new();
    for n in notes {
        if n.midi >= split {
            hi.push(n.clone());
        } else {
            lo.push(n.clone());
        }
    }
    (hi, lo)
}

/// 钢琴落谱：双手都有音时拆成两个 Part（右手/左手），否则回退单 Part。
pub fn layout_piano(notes: &[QuantizedNote], beats_per_bar: u32, meter_source: &str) -> MusicalScore {
    let (hi, lo) = split_hands(notes, 60);
    if hi.is_empty() || lo.is_empty() {
        return layout(notes, beats_per_bar, meter_source);
    }
    let right = layout(&hi, beats_per_bar, meter_source);
    let left = layout(&lo, beats_per_bar, meter_source);
    MusicalScore {
        time_sig: right.time_sig.clone(),
        key_fifths: right.key_fifths,
        divisions: right.divisions,
        meter_source: meter_source.to_string(),
        parts: vec![
            Part { id: "P1".into(), name: "右手".into(), measures: right.parts[0].measures.clone() },
            Part { id: "P2".into(), name: "左手".into(), measures: left.parts[0].measures.clone() },
        ],
    }
}

fn empty_score(beats_per_bar: u32, meter_source: &str) -> MusicalScore {
    MusicalScore {
        time_sig: TimeSig { beats: beats_per_bar, beat_type: 4 },
        key_fifths: 0,
        divisions: DIVISIONS,
        meter_source: meter_source.to_string(),
        parts: vec![Part { id: "P1".into(), name: "Piano".into(), measures: vec![] }],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::QuantizedNote;

    fn q(onset: f64, dur: f64, midi: u8) -> QuantizedNote {
        QuantizedNote { onset_beat: onset, duration_beats: dur, midi }
    }

    #[test]
    fn full_measure_chord() {
        let notes = vec![q(0.0, 4.0, 60), q(0.0, 4.0, 64), q(0.0, 4.0, 67)];
        let score = layout(&notes, 4, "user");
        assert_eq!(score.parts[0].measures.len(), 1);
        let m = &score.parts[0].measures[0];
        assert_eq!(m.elements.len(), 1);
        assert_eq!(m.elements[0].pitches, vec![60, 64, 67]);
        assert_eq!(m.elements[0].duration_divisions, 48);
        assert_eq!(m.elements[0].note_type, "whole");
    }

    #[test]
    fn note_crossing_barline_gets_tied() {
        // onset=2 dur=3 → 跨拍 4 的小节线（第1小节 2-4 + 第2小节 4-5）
        let notes = vec![q(2.0, 3.0, 60)];
        let score = layout(&notes, 4, "user");
        assert_eq!(score.parts[0].measures.len(), 2);
        let m1 = &score.parts[0].measures[0];
        let m2 = &score.parts[0].measures[1];
        // m1: 头部休止(2拍) + 音(2拍, tie_start)
        assert!(m1.elements[0].is_rest);
        let n1 = m1.elements.last().unwrap();
        assert!(n1.tie_start);
        assert_eq!(n1.pitches, vec![60]);
        // m2: 音(1拍, tie_stop) + 尾部休止(3拍)
        let n2 = &m2.elements[0];
        assert!(n2.tie_stop);
        assert_eq!(n2.pitches, vec![60]);
        assert!(m2.elements.last().unwrap().is_rest);
        // 每小节总时值 = 48
        for m in [&score.parts[0].measures[0], &score.parts[0].measures[1]] {
            assert_eq!(m.elements.iter().map(|e| e.duration_divisions).sum::<u32>(), 48);
        }
    }

    #[test]
    fn rest_fills_gap() {
        let notes = vec![q(0.0, 1.0, 60)];
        let score = layout(&notes, 4, "user");
        let m = &score.parts[0].measures[0];
        assert_eq!(m.elements.iter().map(|e| e.duration_divisions).sum::<u32>(), 48);
        assert!(m.elements.iter().any(|e| e.is_rest));
        assert_eq!(m.elements[0].pitches, vec![60]);
    }

    #[test]
    fn leading_rest_before_first_note() {
        let notes = vec![q(2.0, 1.0, 60)];
        let score = layout(&notes, 4, "user");
        let m = &score.parts[0].measures[0];
        assert!(m.elements[0].is_rest, "首音前的空隙应补头部休止");
        assert_eq!(m.elements[0].duration_divisions, 24);
    }

    #[test]
    fn triplet_duration_type() {
        let (ty, dots, tup) = duration_to_type(1.0 / 3.0);
        assert_eq!(ty, "eighth");
        assert_eq!(dots, 0);
        assert_eq!(tup.unwrap().actual, 3);
    }

    #[test]
    fn straight_duration_type() {
        let (ty, dots, tup) = duration_to_type(1.0);
        assert_eq!(ty, "quarter");
        assert_eq!(dots, 0);
        assert!(tup.is_none(), "dur=1.0 不应误判为三连音");
        assert_eq!(duration_to_type(1.5).0, "quarter");
        assert_eq!(duration_to_type(1.5).1, 1);
        assert_eq!(duration_to_type(0.75).0, "eighth");
        assert_eq!(duration_to_type(2.0).0, "half");
        assert_eq!(duration_to_type(4.0).0, "whole");
    }

    #[test]
    fn split_hands_by_pitch() {
        let notes = vec![q(0.0, 1.0, 48), q(0.0, 1.0, 60), q(0.0, 1.0, 72)];
        let (hi, lo) = split_hands(&notes, 60);
        assert_eq!(hi.iter().map(|n| n.midi).collect::<Vec<_>>(), vec![60, 72]);
        assert_eq!(lo.iter().map(|n| n.midi).collect::<Vec<_>>(), vec![48]);
    }

    #[test]
    fn piano_two_hands_two_parts() {
        // 左手 C3 + 右手 C4/E4 同时 → 两 Part
        let notes = vec![q(0.0, 4.0, 48), q(0.0, 4.0, 60), q(0.0, 4.0, 64)];
        let score = layout_piano(&notes, 4, "user");
        assert_eq!(score.parts.len(), 2);
        assert_eq!(score.parts[0].name, "右手");
        assert_eq!(score.parts[1].name, "左手");
        assert_eq!(score.parts[0].measures[0].elements[0].pitches, vec![60, 64]);
        assert_eq!(score.parts[1].measures[0].elements[0].pitches, vec![48]);
    }

    #[test]
    fn piano_single_range_falls_back_one_part() {
        let notes = vec![q(0.0, 1.0, 60), q(1.0, 1.0, 64)];
        let score = layout_piano(&notes, 4, "user");
        assert_eq!(score.parts.len(), 1);
    }

    #[test]
    fn repeated_notes_not_merged() {
        // 两个重复四分 C4：必须保留为两个独立音（重新触键），不能并成一个二分音
        let notes = vec![q(0.0, 1.0, 60), q(1.0, 1.0, 60)];
        let score = layout(&notes, 4, "user");
        let m = &score.parts[0].measures[0];
        let pitched: Vec<&ScoreElement> = m.elements.iter().filter(|e| !e.is_rest).collect();
        assert_eq!(pitched.len(), 2, "重复音应保留两个，实际 {}", pitched.len());
        assert_eq!(pitched[0].duration_divisions, 12);
        assert_eq!(pitched[1].duration_divisions, 12);
        assert_eq!(pitched[0].note_type, "quarter");
        assert!(!pitched[0].tie_start, "重复音之间不应有延音线");
    }
}