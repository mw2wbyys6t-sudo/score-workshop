//! Phase 8 推理加固：音频时长上限（additive，响应形状不变）。
//! 长音频用 WAV 头声明时长构造（duration 检查基于 fmt/data 头，无需真实 13MB 数据）。

use axum::{body::Body, http::Request};
use tower::ServiceExt;

fn models_dir() -> String {
    std::env::var("M0_BEAT_MODELS").unwrap_or_else(|_| "models".to_string())
}

fn fixture(name: &str) -> String {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../m0cli/tests/fixtures")
        .join(name)
        .to_string_lossy()
        .into_owned()
}

/// 构造声明时长为 `seconds` 的 16-bit 单声道 WAV（data 块按声明大小计）。
fn wav_declaring_seconds(seconds: u32, sample_rate: u32) -> Vec<u8> {
    let channels: u16 = 1;
    let bits: u16 = 16;
    let byte_rate = sample_rate * channels as u32 * (bits as u32 / 8);
    let data_size = byte_rate * seconds;
    let mut v = Vec::new();
    v.extend_from_slice(b"RIFF");
    v.extend_from_slice(&(36 + data_size).to_le_bytes());
    v.extend_from_slice(b"WAVE");
    v.extend_from_slice(b"fmt ");
    v.extend_from_slice(&16u32.to_le_bytes());
    v.extend_from_slice(&1u16.to_le_bytes()); // PCM
    v.extend_from_slice(&channels.to_le_bytes());
    v.extend_from_slice(&sample_rate.to_le_bytes());
    v.extend_from_slice(&byte_rate.to_le_bytes());
    v.extend_from_slice(&(channels * bits / 8).to_le_bytes());
    v.extend_from_slice(&bits.to_le_bytes());
    v.extend_from_slice(b"data");
    v.extend_from_slice(&data_size.to_le_bytes());
    v.extend_from_slice(&[0u8; 1024]); // 实际数据截断无妨：时长检查先于解码
    v
}

fn multipart_audio(wav: &[u8]) -> Vec<u8> {
    let b = "XBOUNDARY";
    let mut out = Vec::new();
    out.extend_from_slice(
        format!("--{b}\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"long.wav\"\r\nContent-Type: audio/wav\r\n\r\n").as_bytes(),
    );
    out.extend_from_slice(wav);
    out.extend_from_slice(format!("\r\n--{b}--\r\n").as_bytes());
    out
}

async fn post_wav(uri: &str, wav: &[u8]) -> (u16, String) {
    let app = score_api::app(&models_dir());
    let req = Request::builder()
        .method("POST")
        .uri(uri)
        .header("content-type", "multipart/form-data; boundary=XBOUNDARY")
        .body(Body::from(multipart_audio(wav)))
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    let status = resp.status().as_u16();
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap();
    (status, String::from_utf8_lossy(&bytes).into_owned())
}

#[tokio::test]
async fn transcribe_rejects_audio_over_300s_with_413() {
    let (status, body) = post_wav("/api/transcribe", &wav_declaring_seconds(301, 22050)).await;
    assert_eq!(status, 413, "超时长音频应 413，实际 {status}: {body}");
    assert!(body.contains("音频过长"), "错误应明确说明音频过长: {body}");
    assert!(body.contains("300"), "错误应给出上限秒数: {body}");
}

#[tokio::test]
async fn score_rejects_audio_over_300s_with_413() {
    let (status, body) = post_wav("/api/score", &wav_declaring_seconds(600, 44100)).await;
    assert_eq!(status, 413, "超时长音频应 413，实际 {status}: {body}");
    assert!(body.contains("音频过长"), "错误应明确说明音频过长: {body}");
}

#[tokio::test]
async fn duration_exactly_300s_is_not_rejected_by_duration_guard() {
    // 边界：=300s 不触发时长拒绝（后续解码失败属另一错误路径，但不得是 413）。
    let (status, body) = post_wav("/api/transcribe", &wav_declaring_seconds(300, 22050)).await;
    assert_ne!(status, 413, "恰好 300s 不应被时长守卫拒绝: {body}");
}

#[tokio::test]
async fn short_fixture_still_returns_200_with_unchanged_shape() {
    let wav = std::fs::read(fixture("beat.wav")).unwrap();
    let (status, body) = post_wav("/api/transcribe", &wav).await;
    assert_eq!(status, 200, "短音频应照常 200: {body}");
    let v: serde_json::Value = serde_json::from_str(&body).unwrap();
    assert!(v.get("notes").is_some(), "响应形状不变：notes");
    assert!(v.get("beat").is_some(), "响应形状不变：beat");
    assert!(v.get("params").is_some(), "响应形状不变：params");
}