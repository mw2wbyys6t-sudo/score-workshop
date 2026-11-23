use axum::{
    extract::{DefaultBodyLimit, Multipart, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use score_core::{TranscribeParams, TranscriptionResult};
use std::error::Error;

#[derive(Clone)]
pub struct AppState {
    pub mel_model: String,
    pub beat_model: String,
    pub models_available: bool,
}

pub fn app(models_dir: &str) -> Router {
    let state = AppState {
        mel_model: format!("{models_dir}/mel_spectrogram.onnx"),
        beat_model: format!("{models_dir}/beat_this_small.onnx"),
        models_available: score_beat::models_present(models_dir),
    };
    Router::new()
        .route("/api/health", get(health))
        .route("/api/transcribe", post(transcribe_handler))
        .route("/api/score", post(score_handler))
        .route("/api/fingering", post(fingering_handler))
        .layer(DefaultBodyLimit::max(50 * 1024 * 1024))
        .with_state(state)
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "ok" }))
}

struct ApiError(StatusCode, String);
impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, self.1).into_response()
    }
}
impl From<Box<dyn Error>> for ApiError {
    fn from(e: Box<dyn Error>) -> Self {
        ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string())
    }
}
impl From<std::io::Error> for ApiError {
    fn from(e: std::io::Error) -> Self {
        ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string())
    }
}
impl From<axum::extract::multipart::MultipartError> for ApiError {
    fn from(e: axum::extract::multipart::MultipartError) -> Self {
        ApiError(StatusCode::BAD_REQUEST, e.to_string())
    }
}

async fn transcribe_handler(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Result<Json<TranscriptionResult>, ApiError> {
    let mut audio_bytes: Option<bytes::Bytes> = None;
    let mut params = TranscribeParams::default();
    while let Some(field) = multipart.next_field().await? {
        let name = field.name().unwrap_or("").to_string();
        match name.as_str() {
            "audio" => audio_bytes = Some(field.bytes().await?),
            "amp" => {
                if let Ok(v) = field.text().await?.parse::<f32>() {
                    params.amp_threshold = v;
                }
            }
            "merge_ms" => {
                if let Ok(v) = field.text().await?.parse::<f64>() {
                    params.merge_gap_ms = v;
                }
            }
            _ => {}
        }
    }
    let bytes = audio_bytes.ok_or(ApiError(
        StatusCode::BAD_REQUEST,
        "missing 'audio' field".into(),
    ))?;

    let tmp = TempWav(std::env::temp_dir().join(format!(
        "sw-{}-{}.wav",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    )));
    std::fs::write(&tmp.0, &bytes)?;
    let path = tmp
        .0
        .to_str()
        .ok_or(ApiError(StatusCode::INTERNAL_SERVER_ERROR, "temp path not utf-8".into()))?;

    let notes = score_transcribe::transcribe_wav(path, &params)?;
    let beat = if state.models_available {
        Some(score_beat::beats_wav(path, &state.mel_model, &state.beat_model)?)
    } else {
        None
    };
    // tmp 在此 Drop（含上方任意 ? 提前返回路径）→ 临时文件必被清理

    Ok(Json(TranscriptionResult { notes, beat, params }))
}

/// 临时 WAV 守卫：无论 handler 成功还是经 `?` 提前返回，Drop 都删除文件，
/// 避免坏音频请求在 temp 目录堆积（审查发现的错误路径泄漏）。
struct TempWav(std::path::PathBuf);
impl Drop for TempWav {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

#[derive(serde::Serialize)]
struct ScoreResponse {
    score: score_core::MusicalScore,
    musicxml: Option<String>,
    beat: Option<score_core::BeatInfo>,
    /// 逐 Part 的指法（外层=声部/手，内层=该 Part 的元素序列）。
    fingering: Vec<Vec<score_core::ElementFingering>>,
}

async fn score_handler(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Result<Json<ScoreResponse>, ApiError> {
    let mut audio_bytes: Option<bytes::Bytes> = None;
    let mut params = TranscribeParams::default();
    let mut beats_per_bar: Option<u32> = None;
    let mut subdivision: u32 = 4;
    let mut want_xml = false;
    let mut instrument = String::from("guitar");
    while let Some(field) = multipart.next_field().await? {
        let name = field.name().unwrap_or("").to_string();
        match name.as_str() {
            "audio" => audio_bytes = Some(field.bytes().await?),
            "amp" => {
                if let Ok(v) = field.text().await?.parse::<f32>() {
                    params.amp_threshold = v;
                }
            }
            "merge_ms" => {
                if let Ok(v) = field.text().await?.parse::<f64>() {
                    params.merge_gap_ms = v;
                }
            }
            "beats_per_bar" => {
                if let Ok(v) = field.text().await?.parse::<u32>() {
                    beats_per_bar = Some(v);
                }
            }
            "subdivision" => {
                if let Ok(v) = field.text().await?.parse::<u32>() {
                    if [3, 4, 6, 12].contains(&v) {
                        subdivision = v;
                    }
                }
            }
            "format" => {
                if field.text().await? == "musicxml" {
                    want_xml = true;
                }
            }
            "instrument" => {
                let v = field.text().await?;
                if v == "piano" || v == "guitar" {
                    instrument = v;
                }
            }
            _ => {}
        }
    }
    let bytes = audio_bytes.ok_or(ApiError(StatusCode::BAD_REQUEST, "missing 'audio' field".into()))?;
    let tmp = TempWav(std::env::temp_dir().join(format!(
        "sw-score-{}-{}.wav",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    )));
    std::fs::write(&tmp.0, &bytes)?;
    let path = tmp
        .0
        .to_str()
        .ok_or(ApiError(StatusCode::INTERNAL_SERVER_ERROR, "temp path not utf-8".into()))?;

    let notes = score_transcribe::transcribe_wav(path, &params)?;
    let beat = if state.models_available {
        Some(score_beat::beats_wav(path, &state.mel_model, &state.beat_model)?)
    } else {
        None
    };

    // meter：用户传入优先（M0 揭示自动推断弱）；否则推断值；再否则默认 4
    let (bpb, meter_source) = match beats_per_bar {
        Some(v) => (v.max(1), "user"),
        None => match &beat {
            Some(b) if b.beats_per_bar >= 1 => (b.beats_per_bar, "inferred"),
            _ => (4, "default"),
        },
    };
    let beats_vec: Vec<f32> = beat.as_ref().map(|b| b.beats.clone()).unwrap_or_default();
    let grid: Vec<f32> = if beats_vec.len() >= 2 {
        beats_vec
    } else {
        // 无拍点：用 BPM 估计构造均匀网格（fallback）
        let bpm = beat.as_ref().map(|b| b.bpm).filter(|x| *x > 0.0).unwrap_or(120.0);
        let spb = 60.0 / bpm as f64;
        let max_t = notes.iter().map(|n| n.offset).fold(0.0f64, f64::max);
        let n_beats = (max_t / spb).ceil() as usize + 2;
        (0..n_beats).map(|i| (i as f64 * spb) as f32).collect()
    };
    let q = score_quantize::quantize(&notes, &grid, subdivision);
    let score = if instrument == "piano" {
        score_quantize::layout::layout_piano(&q, bpb, meter_source)
    } else {
        score_quantize::layout::layout(&q, bpb, meter_source)
    };
    let musicxml = if want_xml {
        Some(score_quantize::musicxml::to_musicxml(&score))
    } else {
        None
    };
    let fingering = fingering_for(&score, &instrument);
    Ok(Json(ScoreResponse { score, musicxml, beat, fingering }))
}

/// 逐 Part 指法（Rust 单一算法来源），供 /api/score 与 /api/fingering 共用。
fn fingering_for(score: &score_core::MusicalScore, instrument: &str) -> Vec<Vec<score_core::ElementFingering>> {
    score
        .parts
        .iter()
        .map(|p| {
            let elems: Vec<Vec<u8>> = p
                .measures
                .iter()
                .flat_map(|m| m.elements.iter().map(|e| if e.is_rest { Vec::new() } else { e.pitches.clone() }))
                .collect();
            if instrument == "piano" {
                score_fingering::piano_score(&elems)
            } else {
                score_fingering::guitar_score(&elems)
            }
        })
        .collect()
}

#[derive(serde::Deserialize)]
struct FingeringReq {
    score: score_core::MusicalScore,
    #[serde(default = "default_guitar")]
    instrument: String,
}
fn default_guitar() -> String {
    "guitar".into()
}
#[derive(serde::Serialize)]
struct FingeringResp {
    fingering: Vec<Vec<score_core::ElementFingering>>,
}

/// 编辑后重算指法（不重转录音频），保证 TAB/3D/指法面板与谱面同步。
async fn fingering_handler(Json(req): Json<FingeringReq>) -> Result<Json<FingeringResp>, ApiError> {
    Ok(Json(FingeringResp { fingering: fingering_for(&req.score, &req.instrument) }))
}