pub mod grid;
// pub mod layout;   // Task 3
// pub mod musicxml; // Task 4

use score_core::NoteEvent;

#[derive(Debug, Clone, PartialEq)]
pub struct QuantizedNote {
    pub onset_beat: f64,
    pub duration_beats: f64,
    pub midi: u8,
}

pub fn quantize(notes: &[NoteEvent], beats: &[f32], subdivision: u32) -> Vec<QuantizedNote> {
    let mut out: Vec<QuantizedNote> = notes
        .iter()
        .map(|n| {
            let on = grid::interp_beat(n.onset, beats);
            let off = grid::interp_beat(n.offset, beats);
            let onset_beat = grid::snap_onset(on, subdivision);
            let duration_beats = grid::snap_duration((off - on).max(0.0), subdivision);
            QuantizedNote {
                onset_beat,
                duration_beats,
                midi: n.midi,
            }
        })
        .collect();
    out.sort_by(|a, b| {
        a.onset_beat
            .total_cmp(&b.onset_beat)
            .then(a.midi.cmp(&b.midi))
    });
    out
}