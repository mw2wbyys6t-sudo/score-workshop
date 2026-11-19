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