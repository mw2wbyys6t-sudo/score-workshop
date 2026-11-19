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