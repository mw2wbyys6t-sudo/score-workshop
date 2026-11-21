use score_core::{ElementFingering, NoteFingering};

pub const STRING_MIDI: [u8; 6] = [40, 45, 50, 55, 59, 64];
const MAX_FRET: u8 = 22;

#[derive(Clone, Copy, Debug)]
struct Cand {
    s: usize,
    fret: u8,
}

fn candidates(midi: u8) -> Vec<Cand> {
    (0..6)
        .filter_map(|s| {
            let f = midi as i16 - STRING_MIDI[s] as i16;
            if f >= 0 && f <= MAX_FRET as i16 {
                Some(Cand { s, fret: f as u8 })
            } else {
                None
            }
        })
        .collect()
}

fn emission(c: Cand) -> f64 {
    c.fret as f64
}
fn transition(a: Cand, b: Cand) -> f64 {
    let df = (a.fret as i16 - b.fret as i16).abs() as f64;
    let ds = (a.s as i16 - b.s as i16).abs() as f64;
    df + ds * 0.5 + if df > 5.0 { 4.0 } else { 0.0 }
}

fn fallback(midi: u8) -> Cand {
    candidates(midi).into_iter().next().unwrap_or(Cand { s: 0, fret: 0 })
}

fn viterbi_melody(notes: &[u8]) -> Vec<Cand> {
    let cols: Vec<Vec<Cand>> = notes.iter().map(|m| candidates(*m)).collect();
    if cols.is_empty() {
        return Vec::new();
    }
    if cols.iter().any(|c| c.is_empty()) {
        return notes.iter().map(|m| fallback(*m)).collect();
    }
    let n = cols.len();
    let mut dp = vec![vec![0.0f64; cols[0].len()]];
    let mut bp = vec![vec![0usize; cols[0].len()]];
    for j in 0..cols[0].len() {
        dp[0][j] = emission(cols[0][j]);
    }
    for i in 1..n {
        let mut row = vec![0.0; cols[i].len()];
        let mut back = vec![0usize; cols[i].len()];
        for j in 0..cols[i].len() {
            let mut best = f64::INFINITY;
            let mut bi = 0;
            for k in 0..cols[i - 1].len() {
                let c = dp[i - 1][k] + transition(cols[i - 1][k], cols[i][j]);
                if c < best {
                    best = c;
                    bi = k;
                }
            }
            row[j] = best + emission(cols[i][j]);
            back[j] = bi;
        }
        dp.push(row);
        bp.push(back);
    }
    let mut last = 0;
    let mut bv = f64::INFINITY;
    for j in 0..cols[n - 1].len() {
        if dp[n - 1][j] < bv {
            bv = dp[n - 1][j];
            last = j;
        }
    }
    let mut path = vec![Cand { s: 0, fret: 0 }; n];
    let mut j = last;
    for i in (0..n).rev() {
        path[i] = cols[i][j];
        j = bp[i][j];
    }
    path
}

fn finger_for(fret: u8, position: u8) -> u8 {
    (1 + fret.saturating_sub(position)).min(4).max(1)
}

fn shape_cost(assign: &[Cand]) -> f64 {
    let fretted: Vec<u8> = assign.iter().map(|c| c.fret).filter(|f| *f > 0).collect();
    let (span, sum) = if fretted.is_empty() {
        (0, 0)
    } else {
        let lo = *fretted.iter().min().unwrap();
        let hi = *fretted.iter().max().unwrap();
        (hi - lo, fretted.iter().map(|f| *f as u32).sum::<u32>())
    };
    // 跨度超过 4 品（一个把位）重罚；其次偏好低把位与开放弦
    let span_pen = if span > 4 { (span - 4) as f64 * 100.0 } else { 0.0 };
    span_pen + sum as f64 + assign.iter().filter(|c| c.fret > 0).count() as f64 * 0.5
}

/// 和弦指型：组合搜索（不同弦），最小化把位跨度+品数和，避免贪心产生的大跨度不可弹指型。
fn chord(pitches: &[u8]) -> Vec<NoteFingering> {
    let mut sorted: Vec<u8> = pitches.to_vec();
    sorted.sort_unstable();
    sorted.dedup();
    let cols: Vec<Vec<Cand>> = sorted.iter().map(|m| candidates(*m)).collect();
    let mut best: Option<Vec<Cand>> = None;
    let mut best_cost = f64::INFINITY;
    let mut used = [false; 6];
    let mut cur: Vec<Cand> = Vec::new();

    fn rec(
        i: usize,
        cols: &[Vec<Cand>],
        used: &mut [bool; 6],
        cur: &mut Vec<Cand>,
        best: &mut Option<Vec<Cand>>,
        best_cost: &mut f64,
    ) {
        if i == cols.len() {
            let cost = shape_cost(cur);
            if cost < *best_cost {
                *best_cost = cost;
                *best = Some(cur.clone());
            }
            return;
        }
        for c in &cols[i] {
            if used[c.s] {
                continue;
            }
            used[c.s] = true;
            cur.push(*c);
            rec(i + 1, cols, used, cur, best, best_cost);
            cur.pop();
            used[c.s] = false;
        }
    }
    rec(0, &cols, &mut used, &mut cur, &mut best, &mut best_cost);

    let assign = best.unwrap_or_else(|| {
        // 无不同弦解（音数>6 等）→ 贪心兜底
        let mut used = [false; 6];
        sorted
            .iter()
            .map(|m| {
                let c = candidates(*m)
                    .into_iter()
                    .filter(|c| !used[c.s])
                    .min_by_key(|c| c.fret)
                    .unwrap_or_else(|| fallback(*m));
                used[c.s] = true;
                c
            })
            .collect()
    });
    let pos = assign
        .iter()
        .map(|c| c.fret)
        .filter(|f| *f > 0)
        .min()
        .unwrap_or(0);
    sorted
        .iter()
        .zip(assign.iter())
        .map(|(m, c)| NoteFingering {
            midi: *m,
            string: Some(6 - c.s as u8),
            fret: Some(c.fret),
            finger: finger_for(c.fret, pos),
        })
        .collect()
}

pub fn guitar_score(elements: &[Vec<u8>]) -> Vec<ElementFingering> {
    let mut out: Vec<ElementFingering> = Vec::with_capacity(elements.len());
    let melody_idx: Vec<usize> = elements
        .iter()
        .enumerate()
        .filter(|(_, e)| e.len() == 1)
        .map(|(i, _)| i)
        .collect();
    let melody_notes: Vec<u8> = melody_idx.iter().map(|i| elements[*i][0]).collect();
    let path = viterbi_melody(&melody_notes);
    let mut pos_window: Vec<u8> = Vec::new();
    let mut mi = 0;
    for e in elements {
        if e.len() == 1 {
            let c = path[mi];
            pos_window.push(c.fret);
            if pos_window.len() > 4 {
                pos_window.remove(0);
            }
            let pos = *pos_window.iter().min().unwrap();
            out.push(ElementFingering {
                notes: vec![NoteFingering {
                    midi: e[0],
                    string: Some(6 - c.s as u8),
                    fret: Some(c.fret),
                    finger: finger_for(c.fret, pos),
                }],
            });
            mi += 1;
        } else if e.is_empty() {
            out.push(ElementFingering { notes: Vec::new() });
        } else {
            out.push(ElementFingering { notes: chord(e) });
        }
    }
    out
}

pub fn piano_score(elements: &[Vec<u8>]) -> Vec<ElementFingering> {
    let mut anchor: Option<u8> = None;
    elements
        .iter()
        .map(|e| {
            let notes = e
                .iter()
                .map(|m| {
                    let a = *anchor.get_or_insert(*m);
                    let d = (*m as i16 - a as i16).clamp(0, 7);
                    let finger = [1, 1, 2, 2, 3, 4, 4, 5][d as usize];
                    NoteFingering { midi: *m, string: None, fret: None, finger }
                })
                .collect();
            ElementFingering { notes }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_string_candidates() {
        let c = candidates(40);
        assert!(c.iter().any(|c| c.s == 0 && c.fret == 0));
    }

    #[test]
    fn melody_viterbi_low_position() {
        let f = guitar_score(&[vec![60], vec![62], vec![64]]);
        for el in &f {
            let n = &el.notes[0];
            assert!(n.fret.unwrap() <= 5, "低把位");
            assert!((1..=4).contains(&n.finger));
            assert!((1..=6).contains(&n.string.unwrap()));
        }
    }

    #[test]
    fn chord_distinct_strings() {
        let f = guitar_score(&[vec![60, 64, 67]]);
        let strings: Vec<u8> = f[0].notes.iter().map(|n| n.string.unwrap()).collect();
        let mut s = strings.clone();
        s.sort();
        s.dedup();
        assert_eq!(s.len(), strings.len(), "和弦各音不同弦");
    }

    #[test]
    fn chord_playable_span() {
        // C 大三和弦：指型跨度应 <=4 品（一个把位），贪心旧版会跨 12 品
        let f = guitar_score(&[vec![60, 64, 67]]);
        let frets: Vec<u8> = f[0].notes.iter().map(|n| n.fret.unwrap()).filter(|f| *f > 0).collect();
        let span = frets.iter().max().unwrap() - frets.iter().min().unwrap();
        assert!(span <= 4, "和弦跨度 {span} 应 <=4");
    }

    #[test]
    fn chord_open_string_preferred_when_compact() {
        // Em 开放把位 022000：[40,47,52,55,59,64] → 品 [0,2,2,0,0,0]
        let f = guitar_score(&[vec![40, 47, 52, 55, 59, 64]]);
        let mut frets: Vec<u8> = f[0].notes.iter().map(|n| n.fret.unwrap()).collect();
        frets.sort_unstable();
        assert_eq!(frets, vec![0, 0, 0, 0, 2, 2], "Em 应为开放把位 022000");
    }

    #[test]
    fn piano_fingers_in_range() {
        let f = piano_score(&[vec![60], vec![62], vec![64], vec![65], vec![67]]);
        for el in &f {
            for n in &el.notes {
                assert!((1..=5).contains(&n.finger));
            }
        }
        assert_eq!(f[0].notes[0].finger, 1, "拇指起");
    }

    #[test]
    fn rest_element_empty() {
        let f = guitar_score(&[vec![]]);
        assert!(f[0].notes.is_empty());
    }
}