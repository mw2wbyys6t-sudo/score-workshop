use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct NoteEvent {
    pub onset: f64,
    pub offset: f64,
    pub midi: u8,
    pub amplitude: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct BeatInfo {
    pub beats: Vec<f32>,
    pub downbeats: Vec<f32>,
    pub bpm: f32,
    pub beats_per_bar: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TranscribeParams {
    pub amp_threshold: f32,
    pub merge_gap_ms: f64,
}

impl Default for TranscribeParams {
    fn default() -> Self {
        // M0 实测最优操作点（m0/reports/m0-report.md §1）
        Self { amp_threshold: 0.45, merge_gap_ms: 30.0 }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TranscriptionResult {
    pub notes: Vec<NoteEvent>,
    pub beat: Option<BeatInfo>,
    pub params: TranscribeParams,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TimeSig { pub beats: u32, pub beat_type: u32 }

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Tuplet { pub actual: u32, pub normal: u32, pub start: bool, pub stop: bool }

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ScoreElement {
    pub pitches: Vec<u8>,
    pub duration_divisions: u32,
    pub note_type: String,
    pub dots: u32,
    pub is_rest: bool,
    pub tie_start: bool,
    pub tie_stop: bool,
    pub chord: bool,
    pub tuplet: Option<Tuplet>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Measure { pub number: u32, pub elements: Vec<ScoreElement> }

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Part { pub id: String, pub name: String, pub measures: Vec<Measure> }

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct MusicalScore {
    pub time_sig: TimeSig,
    pub key_fifths: i32,
    pub divisions: u32,
    pub meter_source: String,
    pub parts: Vec<Part>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct NoteFingering {
    pub midi: u8,
    pub string: Option<u8>,
    pub fret: Option<u8>,
    pub finger: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ElementFingering {
    pub notes: Vec<NoteFingering>,
}