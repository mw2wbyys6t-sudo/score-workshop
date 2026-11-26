use score_core::{MusicalScore, Part};
use std::fmt::Write;

/// 声部谱号：高音 G/2、低音 F/4、打击乐 percussion。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Clef {
    Treble,
    Bass,
    Percussion,
}

/// 依 part name/id 关键词推断谱号（大小写不敏感）：
/// Drum/鼓 → percussion（优先，覆盖 Bass Drum）；Bass/贝斯 → F/4；其余 → G/2。
pub fn infer_clef(part: &Part) -> Clef {
    let haystack = format!("{} {}", part.id, part.name).to_lowercase();
    if haystack.contains("drum") || haystack.contains('鼓') {
        Clef::Percussion
    } else if haystack.contains("bass") || haystack.contains("贝斯") {
        Clef::Bass
    } else {
        Clef::Treble
    }
}

fn clef_xml(clef: Clef) -> &'static str {
    match clef {
        Clef::Treble => "<clef><sign>G</sign><line>2</line></clef>",
        Clef::Bass => "<clef><sign>F</sign><line>4</line></clef>",
        Clef::Percussion => "<clef><sign>percussion</sign></clef>",
    }
}

fn xml_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            _ => out.push(ch),
        }
    }
    out
}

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

/// 导出 MusicXML；谱号按声部推断（吉他/钢琴输出与旧版完全一致）。
pub fn to_musicxml(score: &MusicalScore) -> String {
    write_musicxml(score, &|part, _index| infer_clef(part))
}

/// 显式逐声部谱号重载；clefs 不足的位置回退到关键词推断。
pub fn to_musicxml_with_clefs(score: &MusicalScore, clefs: &[Clef]) -> String {
    write_musicxml(score, &|part, index| clefs.get(index).copied().unwrap_or_else(|| infer_clef(part)))
}

fn write_musicxml(score: &MusicalScore, clef_for: &dyn Fn(&Part, usize) -> Clef) -> String {
    let mut x = String::new();
    x.push_str("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
    x.push_str("<score-partwise version=\"4.0\">\n");
    x.push_str("  <part-list>\n");
    for p in &score.parts {
        let _ = write!(
            x,
            "    <score-part id=\"{}\"><part-name>{}</part-name></score-part>\n",
            xml_escape(&p.id),
            xml_escape(&p.name)
        );
    }
    x.push_str("  </part-list>\n");
    for (pi, p) in score.parts.iter().enumerate() {
        let _ = write!(x, "  <part id=\"{}\">\n", xml_escape(&p.id));
        let clef = clef_for(p, pi);
        for (mi, m) in p.measures.iter().enumerate() {
            let _ = write!(x, "    <measure number=\"{}\">\n", m.number);
            if mi == 0 {
                let _ = write!(
                    x,
                    "      <attributes><divisions>{}</divisions><key><fifths>{}</fifths></key>\
                     <time><beats>{}</beats><beat-type>{}</beat-type></time>\
                     {}</attributes>\n",
                    score.divisions, score.key_fifths, score.time_sig.beats, score.time_sig.beat_type, clef_xml(clef)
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