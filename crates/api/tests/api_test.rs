use axum::{body::Body, http::Request};
use score_core::TranscriptionResult;
use tower::ServiceExt;

fn fixture(name: &str) -> String {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../m0cli/tests/fixtures")
        .join(name)
        .to_string_lossy()
        .into_owned()
}

fn models_dir() -> String {
    std::env::var("M0_BEAT_MODELS").unwrap_or_else(|_| "models".to_string())
}

fn multipart_body(boundary: &str, field: &str, filename: &str, data: &[u8]) -> Vec<u8> {
    let mut b = Vec::new();
    b.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
    b.extend_from_slice(
        format!("Content-Disposition: form-data; name=\"{field}\"; filename=\"{filename}\"\r\n")
            .as_bytes(),
    );
    b.extend_from_slice(b"Content-Type: audio/wav\r\n\r\n");
    b.extend_from_slice(data);
    b.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());
    b
}

#[tokio::test]
async fn health_ok() {
    let app = score_api::app(&models_dir());
    let req = Request::builder()
        .uri("/api/health")
        .body(Body::empty())
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 200);
}

#[tokio::test]
async fn transcribe_returns_six_notes() {
    let app = score_api::app(&models_dir());
    let wav = std::fs::read(fixture("chords.wav")).unwrap();
    let body = multipart_body("XBOUNDARY", "audio", "chords.wav", &wav);
    let req = Request::builder()
        .method("POST")
        .uri("/api/transcribe")
        .header("content-type", "multipart/form-data; boundary=XBOUNDARY")
        .body(Body::from(body))
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 200);
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap();
    let result: TranscriptionResult = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(result.notes.len(), 6, "应 6 音");
    assert_eq!(result.params.amp_threshold, 0.45);
    assert_eq!(result.params.merge_gap_ms, 30.0);
    if score_beat::models_present(&models_dir()) {
        // chords.wav 是持续和弦（无每拍起音），拍点稀少（M0 已揭示）；这里只验 beat 存在
        assert!(result.beat.is_some(), "模型就位时应有 beat 字段");
    } else {
        assert!(result.beat.is_none(), "模型缺失时 beat 应为 None");
    }
}

#[tokio::test]
async fn transcribe_beat_fixture_detects_beats() {
    if !score_beat::models_present(&models_dir()) {
        return; // 无模型时跳过（beat 降级分支已由上一测试覆盖）
    }
    let app = score_api::app(&models_dir());
    let wav = std::fs::read(fixture("beat.wav")).unwrap();
    let body = multipart_body("XBOUNDARY", "audio", "beat.wav", &wav);
    let req = Request::builder()
        .method("POST")
        .uri("/api/transcribe")
        .header("content-type", "multipart/form-data; boundary=XBOUNDARY")
        .body(Body::from(body))
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 200);
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap();
    let result: TranscriptionResult = serde_json::from_slice(&bytes).unwrap();
    let beat = result.beat.expect("beat.wav 应有 beat");
    assert!(beat.beats.len() >= 12, "beat.wav 应检出 ≥12 拍，实际 {}", beat.beats.len());
    assert!((beat.bpm - 120.0).abs() < 5.0, "BPM≈120，实际 {}", beat.bpm);
}

#[tokio::test]
async fn missing_audio_field_is_400() {
    let app = score_api::app(&models_dir());
    let body = multipart_body("XBOUNDARY", "notaudio", "x.wav", b"xx");
    let req = Request::builder()
        .method("POST")
        .uri("/api/transcribe")
        .header("content-type", "multipart/form-data; boundary=XBOUNDARY")
        .body(Body::from(body))
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 400);
}

fn count_sw_temp_files() -> usize {
    let prefix = format!("sw-{}-", std::process::id());
    std::fs::read_dir(std::env::temp_dir())
        .map(|rd| {
            rd.filter_map(|e| e.ok())
                .filter(|e| e.file_name().to_string_lossy().starts_with(&prefix))
                .count()
        })
        .unwrap_or(0)
}

#[tokio::test]
async fn bad_audio_does_not_leak_temp_file() {
    let before = count_sw_temp_files();
    let app = score_api::app(&models_dir());
    let body = multipart_body("XBOUNDARY", "audio", "bad.wav", b"this is not a wav file");
    let req = Request::builder()
        .method("POST")
        .uri("/api/transcribe")
        .header("content-type", "multipart/form-data; boundary=XBOUNDARY")
        .body(Body::from(body))
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    // 坏音频 → 转录失败 → 500（错误路径）
    assert_eq!(resp.status(), 500);
    // 关键：错误路径也必须清理临时文件（Drop guard 回归测试）
    assert_eq!(count_sw_temp_files(), before, "错误路径泄漏了临时文件");
}