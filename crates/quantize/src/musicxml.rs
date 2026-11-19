use score_core::MusicalScore;
use std::fmt::Write;

fn pitch_xml(midi: u8) -> String {
    let names = ["C", "C", "D", "D", "E", "F", "F", "G", "G", "A", "A", "B"];
    let alters = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
    let pc = (midi % 12) as usize;
    let octave = (midi / 12) as i32 - 1;
    let mut s = String::from("<pitch>");
    let _ = write!(s, "<step>{}</step>", names[pc]);
    if alters[pc] != 0 {
        let _ = write!(s, "<alter>{}</alter>", alters[pc]);
    }
    let _ = write!(s, "<octave>{}</octave></pitch>", octave);
    s
}

pub fn to_musicxml(score: &MusicalScore) -> String {
    let mut x = String::new();
    x.push_str("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
    x.push_str("<score-partwise version=\"4.0\">\n");
    x.push_str("  <part-list>\n");
    for p in &score.parts {
        let _ = write!(
            x,
            "    <score-part id=\"{}\"><part-name>{}</part-name></score-part>\n",
            p.id, p.name
        );
    }
    x.push_str("  </part-list>\n");
    for p in &score.parts {
        let _ = write!(x, "  <part id=\"{}\">\n", p.id);
        for (mi, m) in p.measures.iter().enumerate() {
            let _ = write!(x, "    <measure number=\"{}\">\n", m.number);
            if mi == 0 {
                let _ = write!(
                    x,
                    "      <attributes><divisions>{}</divisions><key><fifths>{}</fifths></key>\
                     <time><beats>{}</beats><beat-type>{}</beat-type></time>\
                     <clef><sign>G</sign><line>2</line></clef></attributes>\n",
                    score.divisions, score.key_fifths, score.time_sig.beats, score.time_sig.beat_type
                );
            }
            for e in &m.elements {
                if e.is_rest {
                    let _ = write!(x, "      <note><rest/><duration>{}</duration>", e.duration_divisions);
                    if !e.note_type.is_empty() {
                        let _ = write!(x, "<type>{}</type>", e.note_type);
                    }
                    for _ in 0..e.dots {
                        x.push_str("<dot/>");
                    }
                    x.push_str("</note>\n");
                    continue;
                }
                for (pi, midi) in e.pitches.iter().enumerate() {
                    x.push_str("      <note>");
                    if pi > 0 {
                        x.push_str("<chord/>");
                    }
                    x.push_str(&pitch_xml(*midi));
                    let _ = write!(x, "<duration>{}</duration>", e.duration_divisions);
                    if e.tie_start {
                        x.push_str("<tie type=\"start\"/>");
                    }
                    if e.tie_stop {
                        x.push_str("<tie type=\"stop\"/>");
                    }
                    if !e.note_type.is_empty() {
                        let _ = write!(x, "<type>{}</type>", e.note_type);
                    }
                    for _ in 0..e.dots {
                        x.push_str("<dot/>");
                    }
                    if let Some(t) = &e.tuplet {
                        let _ = write!(
                            x,
                            "<time-modification><actual-notes>{}</actual-notes><normal-notes>{}</normal-notes></time-modification>",
                            t.actual, t.normal
                        );
                    }
                    if e.tie_start || e.tie_stop {
                        x.push_str("<notations>");
                        if e.tie_stop {
                            x.push_str("<tied type=\"stop\"/>");
                        }
                        if e.tie_start {
                            x.push_str("<tied type=\"start\"/>");
                        }
                        x.push_str("</notations>");
                    }
                    x.push_str("</note>\n");
                }
            }
            x.push_str("    </measure>\n");
        }
        x.push_str("  </part>\n");
    }
    x.push_str("</score-partwise>\n");
    x
}