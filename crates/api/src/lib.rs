use axum::{
    extract::{DefaultBodyLimit, Multipart, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use score_core::{TranscribeParams, TranscriptionResult};
use std::error::Error;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Semaphore;

/// Phase 8 推理加固（additive：现有端点请求/响应形状不变）：
/// - 并发推理上限（CPU 密集的转录/节拍推理移入 spawn_blocking，不再阻塞 async runtime）；
/// - 单次推理超时（transcribe + beat 整体）；
/// - 音频时长上限（WAV 头声明时长 > 上限 → 413 明确错误）。
pub const MAX_INFERENCE_CONCURRENCY: usize = 2;
pub const INFERENCE_TIMEOUT_SECS: u64 = 60;
pub const MAX_AUDIO_SECONDS: f64 = 300.0;

#[derive(Clone)]
pub struct AppState {
    pub mel_model: String,
    pub beat_model: String,
    pub models_available: bool,
    pub projects_dir: String,
    /// 推理并发闸门：限制同时进行的 transcribe/beat 推理数量。
    pub inference: Arc<Semaphore>,
}

pub fn app(models_dir: &str) -> Router {
    let projects_dir = resolve_projects_dir(std::env::var("PROJECTS_DIR").ok());
    app_with_projects_dir(models_dir, &projects_dir)
}

/// 项目存储目录：env `PROJECTS_DIR` 可配，默认 `./data/projects`。
fn resolve_projects_dir(env_value: Option<String>) -> String {
    env_value
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "./data/projects".to_string())
}

/// 显式指定项目目录的构造器（集成测试用临时目录，避免 env 竞态）。
pub fn app_with_projects_dir(models_dir: &str, projects_dir: &str) -> Router {
    let state = AppState {
        mel_model: format!("{models_dir}/mel_spectrogram.onnx"),
        beat_model: format!("{models_dir}/beat_this_small.onnx"),
        models_available: score_beat::models_present(models_dir),
        projects_dir: projects_dir.to_string(),
        inference: Arc::new(Semaphore::new(MAX_INFERENCE_CONCURRENCY)),
    };
    Router::new()
        .route("/api/health", get(health))
        .route("/api/transcribe", post(transcribe_handler))
        .route("/api/score", post(score_handler))
        .route("/api/fingering", post(fingering_handler))
        .route("/api/musicxml", post(musicxml_handler))
        .route("/api/project", post(project_save_handler).get(project_get_handler))
        .layer(DefaultBodyLimit::max(50 * 1024 * 1024))
        .with_state(state)
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "ok" }))
}

#[derive(Debug)]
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

/// 纯函数：从 WAV 头（fmt 的 byte_rate + data 块声明大小）计算时长秒数。
/// 非 RIFF/WAVE、截断头、缺块或 byte_rate=0 → None（交由后续解码路径报错）。
/// 只读头不解码，长音频拒绝无需先解码全量数据。
fn wav_duration_seconds(bytes: &[u8]) -> Option<f64> {
    if bytes.len() < 44 || bytes[0..4] != b"RIFF"[..] || bytes[8..12] != b"WAVE"[..] {
        return None;
    }
    let mut pos = 12usize;
    let mut byte_rate: Option<u32> = None;
    let mut data_size: Option<u32> = None;
    while pos + 8 <= bytes.len() {
        let id = &bytes[pos..pos + 4];
        let size = u32::from_le_bytes([bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]]) as usize;
        let body = pos + 8;
        if id == b"fmt " {
            if body + 16 <= bytes.len() {
                let rate = u32::from_le_bytes([bytes[body + 8], bytes[body + 9], bytes[body + 10], bytes[body + 11]]);
                if rate > 0 {
                    byte_rate = Some(rate);
                }
            }
        } else if id == b"data" {
            data_size = Some(size as u32);
        }
        if byte_rate.is_some() && data_size.is_some() {
            break;
        }
        if size > bytes.len() {
            break; // 声明块超出实际缓冲（截断文件）：停止扫描
        }
        pos = body + size + (size & 1); // RIFF 块字对齐
    }
    let rate = byte_rate?;
    let size = data_size?;
    Some(size as f64 / rate as f64)
}

/// 纯函数：时长超限 → (413, 明确中文错误)；未超限/无法解析 → None。
fn audio_duration_error(bytes: &[u8], max_seconds: f64) -> Option<(StatusCode, String)> {
    let seconds = wav_duration_seconds(bytes)?;
    if seconds > max_seconds {
        Some((
            StatusCode::PAYLOAD_TOO_LARGE,
            format!("音频过长：约 {seconds:.0} 秒，超过 {max_seconds:.0} 秒上限，请裁剪后重试"),
        ))
    } else {
        None
    }
}

/// 推理加固包装：semaphore 限并发 + spawn_blocking 承载 CPU 推理 + timeout 限时。
/// 超时 504、任务错误 500、闸门关闭 503；成功透传值（响应形状不变）。
async fn guarded_inference<T, F>(semaphore: Arc<Semaphore>, limit: Duration, task: F) -> Result<T, ApiError>
where
    F: FnOnce() -> Result<T, String> + Send + 'static,
    T: Send + 'static,
{
    let permit = semaphore
        .acquire_owned()
        .await
        .map_err(|_| ApiError(StatusCode::SERVICE_UNAVAILABLE, "推理服务暂不可用".into()))?;
    let joined = tokio::time::timeout(
        limit,
        tokio::task::spawn_blocking(move || {
            let _permit = permit; // 推理真正结束才释放闸门（超时后仍占用，防止雪崩）
            task()
        }),
    )
    .await;
    match joined {
        Err(_elapsed) => Err(ApiError(
            StatusCode::GATEWAY_TIMEOUT,
            format!("推理超时（超过 {} 秒），请缩短音频或稍后重试", limit.as_secs()),
        )),
        Ok(Err(join_err)) => Err(ApiError(StatusCode::INTERNAL_SERVER_ERROR, format!("推理任务失败：{join_err}"))),
        Ok(Ok(Err(message))) => Err(ApiError(StatusCode::INTERNAL_SERVER_ERROR, message)),
        Ok(Ok(Ok(value))) => Ok(value),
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
    if let Some((code, message)) = audio_duration_error(&bytes, MAX_AUDIO_SECONDS) {
        return Err(ApiError(code, message));
    }

    let amp_threshold = params.amp_threshold;
    let merge_gap_ms = params.merge_gap_ms;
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
        .ok_or(ApiError(StatusCode::INTERNAL_SERVER_ERROR, "temp path not utf-8".into()))?
        .to_string();
    let mel_model = state.mel_model.clone();
    let beat_model = state.beat_model.clone();
    let models_available = state.models_available;

    let (notes, beat) = guarded_inference(
        state.inference.clone(),
        Duration::from_secs(INFERENCE_TIMEOUT_SECS),
        move || {
            let _tmp = tmp; // 临时文件随推理任务结束清理（含超时后任务自行完成的路径）
            let notes = score_transcribe::transcribe_wav(&path, &params).map_err(|e| e.to_string())?;
            let beat = if models_available {
                Some(score_beat::beats_wav(&path, &mel_model, &beat_model).map_err(|e| e.to_string())?)
            } else {
                None
            };
            Ok((notes, beat))
        },
    )
    .await?;

    Ok(Json(TranscriptionResult {
        notes,
        beat,
        params: TranscribeParams { amp_threshold, merge_gap_ms },
    }))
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
    if let Some((code, message)) = audio_duration_error(&bytes, MAX_AUDIO_SECONDS) {
        return Err(ApiError(code, message));
    }
    let tmp = TempWav(std::env::temp_dir().join(format!(
        "sw-score-{}-{}.wav",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    )));
    std::fs::write(&tmp.0, &bytes)?;
    let path = tmp
        .0
        .to_str()
        .ok_or(ApiError(StatusCode::INTERNAL_SERVER_ERROR, "temp path not utf-8".into()))?
        .to_string();
    let mel_model = state.mel_model.clone();
    let beat_model = state.beat_model.clone();
    let models_available = state.models_available;

    let (notes, beat) = guarded_inference(
        state.inference.clone(),
        Duration::from_secs(INFERENCE_TIMEOUT_SECS),
        move || {
            let _tmp = tmp; // 临时文件随推理任务结束清理（含超时后任务自行完成的路径）
            let notes = score_transcribe::transcribe_wav(&path, &params).map_err(|e| e.to_string())?;
            let beat = if models_available {
                Some(score_beat::beats_wav(&path, &mel_model, &beat_model).map_err(|e| e.to_string())?)
            } else {
                None
            };
            Ok((notes, beat))
        },
    )
    .await?;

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

#[derive(serde::Deserialize)]
struct MusicXmlReq {
    score: score_core::MusicalScore,
}
#[derive(serde::Serialize)]
struct MusicXmlResp {
    musicxml: String,
}

/// 导出当前编辑后的谱面为 MusicXML（不重转录音频）。
async fn musicxml_handler(Json(req): Json<MusicXmlReq>) -> Result<Json<MusicXmlResp>, ApiError> {
    Ok(Json(MusicXmlResp { musicxml: score_quantize::musicxml::to_musicxml(&req.score) }))
}

// ---- Music IR 项目持久化（Phase 5，additive；现有端点请求/响应不变） ----
// 存储为 JSON 文件：{projects_dir}/{id}.json；目录可配 env PROJECTS_DIR，默认 ./data/projects。
// 不依赖任何模型；校验版本/轨道引用/事件 ID/tick 范围/mixer 值后才落盘。

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectMixer {
    volume: f64,
    pan: f64,
    mute: bool,
    solo: bool,
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum ProjectEvent {
    #[serde(rename_all = "camelCase")]
    Note {
        id: String,
        track_id: String,
        tick: i64,
        duration_ticks: i64,
        midi: u8,
        velocity: u8,
        articulation: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    Drum {
        id: String,
        track_id: String,
        tick: i64,
        duration_ticks: i64,
        piece: String,
        technique: String,
        velocity: u8,
    },
    #[serde(rename_all = "camelCase")]
    Rest {
        id: String,
        track_id: String,
        tick: i64,
        duration_ticks: i64,
    },
}

impl ProjectEvent {
    fn id(&self) -> &str {
        match self {
            Self::Note { id, .. } | Self::Drum { id, .. } | Self::Rest { id, .. } => id,
        }
    }
    fn track_id(&self) -> &str {
        match self {
            Self::Note { track_id, .. } | Self::Drum { track_id, .. } | Self::Rest { track_id, .. } => track_id,
        }
    }
    fn tick(&self) -> i64 {
        match self {
            Self::Note { tick, .. } | Self::Drum { tick, .. } | Self::Rest { tick, .. } => *tick,
        }
    }
    fn duration_ticks(&self) -> i64 {
        match self {
            Self::Note { duration_ticks, .. } | Self::Drum { duration_ticks, .. } | Self::Rest { duration_ticks, .. } => *duration_ticks,
        }
    }
    fn velocity(&self) -> Option<u8> {
        match self {
            Self::Note { velocity, .. } | Self::Drum { velocity, .. } => Some(*velocity),
            Self::Rest { .. } => None,
        }
    }
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectTrack {
    id: String,
    name: String,
    kind: String,
    events: Vec<ProjectEvent>,
    mixer: ProjectMixer,
    tone_preset: String,
    source: Option<serde_json::Value>,
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectTempo {
    tick: i64,
    bpm: f64,
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectMarker {
    id: String,
    tick: i64,
    label: String,
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectEnvelope {
    schema_version: u32,
    id: String,
    title: String,
    ppq: u32,
    tracks: Vec<ProjectTrack>,
    tempo_map: Vec<ProjectTempo>,
    markers: Vec<ProjectMarker>,
    updated_at: String,
}

/// 文件名安全 id：仅字母数字/-/_，防止路径穿越。
fn safe_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 128 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn validate_project(project: &ProjectEnvelope) -> Result<(), String> {
    if project.schema_version != 1 {
        return Err("schemaVersion 必须为 1".into());
    }
    if project.ppq != 480 {
        return Err("ppq 必须为 480".into());
    }
    if !safe_id(&project.id) {
        return Err("项目 id 非法（仅允许字母数字/-/_，长度 ≤128）".into());
    }
    if project.updated_at.is_empty() {
        return Err("updatedAt 缺失".into());
    }
    let mut track_ids = std::collections::HashSet::new();
    for track in &project.tracks {
        if !safe_id(&track.id) {
            return Err(format!("轨道 id 非法：{}", track.id));
        }
        if !track_ids.insert(track.id.clone()) {
            return Err(format!("轨道 id 重复：{}", track.id));
        }
        if !matches!(track.kind.as_str(), "guitar" | "piano" | "bass" | "drums") {
            return Err(format!("未知轨道类型：{}", track.kind));
        }
        if !matches!(track.tone_preset.as_str(), "raw" | "natural" | "room") {
            return Err(format!("未知音色预设：{}", track.tone_preset));
        }
        if !(track.mixer.volume.is_finite() && (0.0..=1.0).contains(&track.mixer.volume)) {
            return Err("mixer.volume 必须在 0 到 1 之间".into());
        }
        if !(track.mixer.pan.is_finite() && (-1.0..=1.0).contains(&track.mixer.pan)) {
            return Err("mixer.pan 必须在 -1 到 1 之间".into());
        }
        let mut event_ids = std::collections::HashSet::new();
        for event in &track.events {
            let id = event.id();
            if id.is_empty() {
                return Err("事件 id 缺失".into());
            }
            if !event_ids.insert(id.to_string()) {
                return Err(format!("事件 id 重复：{id}"));
            }
            if event.track_id() != track.id {
                return Err(format!("事件 trackId 与轨道不一致：{id}"));
            }
            if event.tick() < 0 {
                return Err(format!("事件 tick 非法：{id}"));
            }
            if event.duration_ticks() <= 0 {
                return Err(format!("事件 durationTicks 非法：{id}"));
            }
            if let Some(velocity) = event.velocity() {
                if !(1..=127).contains(&velocity) {
                    return Err(format!("事件 velocity 非法：{id}"));
                }
            }
            if let ProjectEvent::Note { midi, .. } = event {
                if *midi > 127 {
                    return Err(format!("事件 midi 非法：{id}"));
                }
            }
            if let ProjectEvent::Drum { piece, technique, .. } = event {
                if piece.is_empty() || technique.is_empty() {
                    return Err(format!("鼓件/演奏法缺失：{id}"));
                }
            }
        }
    }
    if project.tempo_map.is_empty() {
        return Err("tempoMap 不能为空".into());
    }
    let mut prev = -1i64;
    for tempo in &project.tempo_map {
        if tempo.tick < 0 || !(tempo.bpm.is_finite() && tempo.bpm > 0.0) {
            return Err("tempoMap 条目非法".into());
        }
        if tempo.tick < prev {
            return Err("tempoMap 必须按 tick 升序".into());
        }
        prev = tempo.tick;
    }
    for marker in &project.markers {
        if marker.id.is_empty() || marker.tick < 0 {
            return Err("marker 条目非法".into());
        }
    }
    Ok(())
}

/// POST /api/project：校验后以 JSON 文件保存完整 MusicProject（原子写：tmp + rename）。
async fn project_save_handler(
    State(state): State<AppState>,
    Json(value): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let envelope: ProjectEnvelope = serde_json::from_value(value.clone())
        .map_err(|e| ApiError(StatusCode::BAD_REQUEST, format!("项目 JSON 无效：{e}")))?;
    validate_project(&envelope).map_err(|e| ApiError(StatusCode::BAD_REQUEST, e))?;
    let dir = std::path::Path::new(&state.projects_dir);
    std::fs::create_dir_all(dir)?;
    let bytes = serde_json::to_vec_pretty(&value)
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    let tmp = dir.join(format!(".{}.tmp", envelope.id));
    let path = dir.join(format!("{}.json", envelope.id));
    std::fs::write(&tmp, &bytes)?;
    std::fs::rename(&tmp, &path)?;
    Ok(Json(serde_json::json!({ "id": envelope.id, "updatedAt": envelope.updated_at, "saved": true })))
}

/// GET /api/project?id=…：恢复项目（404=不存在）；无 id：列出已保存项目摘要。
async fn project_get_handler(
    State(state): State<AppState>,
    axum::extract::Query(query): axum::extract::Query<std::collections::HashMap<String, String>>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let dir = std::path::Path::new(&state.projects_dir);
    match query.get("id") {
        Some(id) => {
            if !safe_id(id) {
                return Err(ApiError(StatusCode::BAD_REQUEST, "项目 id 非法".into()));
            }
            let path = dir.join(format!("{id}.json"));
            if !path.exists() {
                return Err(ApiError(StatusCode::NOT_FOUND, "项目不存在".into()));
            }
            let bytes = std::fs::read(&path)?;
            let value: serde_json::Value = serde_json::from_slice(&bytes)
                .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
            Ok(Json(value))
        }
        None => {
            let mut projects = Vec::new();
            if dir.exists() {
                for entry in std::fs::read_dir(dir)? {
                    let path = entry?.path();
                    if path.extension().and_then(|ext| ext.to_str()) != Some("json") {
                        continue;
                    }
                    if let Ok(bytes) = std::fs::read(&path) {
                        if let Ok(value) = serde_json::from_slice::<serde_json::Value>(&bytes) {
                            projects.push(serde_json::json!({
                                "id": value["id"], "title": value["title"], "updatedAt": value["updatedAt"],
                            }));
                        }
                    }
                }
            }
            Ok(Json(serde_json::json!({ "projects": projects })))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn projects_dir_defaults_when_env_missing_or_blank() {
        assert_eq!(resolve_projects_dir(None), "./data/projects");
        assert_eq!(resolve_projects_dir(Some("   ".into())), "./data/projects");
    }

    #[test]
    fn projects_dir_honors_env_override() {
        assert_eq!(resolve_projects_dir(Some("/data/custom".into())), "/data/custom");
    }

    /// 构造声明时长 seconds 的 PCM WAV 头（data 按声明大小计）。
    fn wav_bytes(seconds: u32, sample_rate: u32, channels: u16, bits: u16) -> Vec<u8> {
        let byte_rate = sample_rate * channels as u32 * (bits as u32 / 8);
        let data_size = byte_rate * seconds;
        let mut v = Vec::new();
        v.extend_from_slice(b"RIFF");
        v.extend_from_slice(&(36 + data_size).to_le_bytes());
        v.extend_from_slice(b"WAVE");
        v.extend_from_slice(b"fmt ");
        v.extend_from_slice(&16u32.to_le_bytes());
        v.extend_from_slice(&1u16.to_le_bytes());
        v.extend_from_slice(&channels.to_le_bytes());
        v.extend_from_slice(&sample_rate.to_le_bytes());
        v.extend_from_slice(&byte_rate.to_le_bytes());
        v.extend_from_slice(&(channels * bits / 8).to_le_bytes());
        v.extend_from_slice(&bits.to_le_bytes());
        v.extend_from_slice(b"data");
        v.extend_from_slice(&data_size.to_le_bytes());
        v
    }

    #[test]
    fn wav_duration_parses_fmt_and_data_chunks() {
        assert_eq!(wav_duration_seconds(&wav_bytes(2, 22050, 1, 16)), Some(2.0));
        assert_eq!(wav_duration_seconds(&wav_bytes(3, 44100, 2, 16)), Some(3.0));
        assert_eq!(wav_duration_seconds(&wav_bytes(301, 22050, 1, 16)), Some(301.0));
    }

    #[test]
    fn wav_duration_skips_unknown_chunks_and_odd_padding() {
        let mut v = Vec::new();
        v.extend_from_slice(b"RIFF");
        v.extend_from_slice(&0u32.to_le_bytes());
        v.extend_from_slice(b"WAVE");
        v.extend_from_slice(b"fmt ");
        v.extend_from_slice(&16u32.to_le_bytes());
        v.extend_from_slice(&1u16.to_le_bytes()); // PCM
        v.extend_from_slice(&1u16.to_le_bytes()); // mono
        v.extend_from_slice(&22050u32.to_le_bytes());
        v.extend_from_slice(&44100u32.to_le_bytes());
        v.extend_from_slice(&2u16.to_le_bytes());
        v.extend_from_slice(&16u16.to_le_bytes());
        v.extend_from_slice(b"LIST");
        v.extend_from_slice(&3u32.to_le_bytes());
        v.extend_from_slice(b"abc");
        v.push(0); // 奇数块补齐
        v.extend_from_slice(b"data");
        v.extend_from_slice(&(44100u32 * 2).to_le_bytes());
        let riff = (v.len() - 8) as u32;
        v[4..8].copy_from_slice(&riff.to_le_bytes());
        assert_eq!(wav_duration_seconds(&v), Some(2.0));
    }

    #[test]
    fn wav_duration_none_for_non_wav_or_truncated() {
        assert_eq!(wav_duration_seconds(b"not a wav file at all"), None);
        assert_eq!(wav_duration_seconds(&[]), None);
        assert_eq!(wav_duration_seconds(&wav_bytes(2, 22050, 1, 16)[..20]), None);
    }

    #[test]
    fn duration_guard_rejects_only_over_limit_with_413() {
        let over = audio_duration_error(&wav_bytes(301, 22050, 1, 16), 300.0).expect("超时长应拒绝");
        assert_eq!(over.0, StatusCode::PAYLOAD_TOO_LARGE);
        assert!(over.1.contains("音频过长"), "{}", over.1);
        assert!(over.1.contains("300"), "{}", over.1);
        assert!(audio_duration_error(&wav_bytes(300, 22050, 1, 16), 300.0).is_none(), "恰好上限不拒绝");
        assert!(audio_duration_error(&wav_bytes(2, 22050, 1, 16), 300.0).is_none());
        assert!(audio_duration_error(b"ID3\x04\x00mp3payload", 300.0).is_none(), "非 WAV 不在此守卫范围");
    }

    #[tokio::test]
    async fn guarded_inference_times_out_with_504() {
        let sem = Arc::new(Semaphore::new(2));
        let err = guarded_inference(sem, Duration::from_millis(30), || {
            std::thread::sleep(Duration::from_millis(150));
            Ok(42u32)
        })
        .await
        .expect_err("超时应返回错误");
        assert_eq!(err.0, StatusCode::GATEWAY_TIMEOUT);
        assert!(err.1.contains("超时"), "{}", err.1);
    }

    #[tokio::test]
    async fn guarded_inference_passes_value_and_error() {
        let sem = Arc::new(Semaphore::new(2));
        let value = guarded_inference(sem.clone(), Duration::from_secs(5), || Ok(7u32)).await.unwrap();
        assert_eq!(value, 7);
        let err = guarded_inference(sem, Duration::from_secs(5), || Err::<u32, _>("boom".to_string()))
            .await
            .expect_err("任务错误应透传");
        assert_eq!(err.0, StatusCode::INTERNAL_SERVER_ERROR);
        assert!(err.1.contains("boom"), "{}", err.1);
    }

    #[tokio::test]
    async fn semaphore_limits_inference_concurrency() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        let sem = Arc::new(Semaphore::new(1));
        let active = Arc::new(AtomicUsize::new(0));
        let max = Arc::new(AtomicUsize::new(0));
        let mut handles = Vec::new();
        for _ in 0..4 {
            let sem = sem.clone();
            let active = active.clone();
            let max = max.clone();
            handles.push(tokio::spawn(async move {
                guarded_inference(sem, Duration::from_secs(5), move || {
                    let n = active.fetch_add(1, Ordering::SeqCst) + 1;
                    max.fetch_max(n, Ordering::SeqCst);
                    std::thread::sleep(Duration::from_millis(20));
                    active.fetch_sub(1, Ordering::SeqCst);
                    Ok(())
                })
                .await
            }));
        }
        for handle in handles {
            handle.await.unwrap().unwrap();
        }
        assert_eq!(max.load(Ordering::SeqCst), 1, "并发推理应被 semaphore 限制为 1");
    }
}