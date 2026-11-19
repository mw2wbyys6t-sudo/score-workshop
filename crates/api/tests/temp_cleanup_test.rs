//! 临时文件清理回归测试。
//! 独立集成测试文件 → 独立测试进程（独立 pid），避免与 api_test.rs 的并发转录测试
//! 共享 temp 目录计数相互干扰。本进程内只有这一个测试创建 sw-{pid} 临时文件。

use axum::{body::Body, http::Request};
use tower::ServiceExt;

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