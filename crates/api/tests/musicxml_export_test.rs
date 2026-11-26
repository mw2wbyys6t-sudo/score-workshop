use axum::{body::Body, http::Request};
use tower::ServiceExt;

fn models_dir() -> String {
    std::env::var("M0_BEAT_MODELS").unwrap_or_else(|_| "models".to_string())
}

fn score_json(midi: u8) -> serde_json::Value {
    serde_json::json!({
        "time_sig": {"beats":4,"beat_type":4}, "key_fifths":0, "divisions":12, "meter_source":"user",
        "parts": [{"id":"P1","name":"Guitar","measures":[{"number":1,"elements":[
            {"pitches":[midi],"duration_divisions":12,"note_type":"quarter","dots":0,"is_rest":false,"tie_start":false,"tie_stop":false,"chord":false,"tuplet":null}
        ]}]}]
    })
}

#[tokio::test]
async fn musicxml_endpoint_exports_current_score() {
    let app = score_api::app(&models_dir());
    let req = Request::builder()
        .method("POST")
        .uri("/api/musicxml")
        .header("content-type", "application/json")
        .body(Body::from(serde_json::json!({ "score": score_json(61) }).to_string()))
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 200);
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap();
    let v: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    let xml = v["musicxml"].as_str().expect("响应应含 musicxml 字符串");
    assert!(xml.contains("<score-partwise"));
    assert!(xml.contains("<step>C</step>"), "MIDI 61 应导出 C#4");
    assert!(xml.contains("<alter>1</alter>"));
    assert!(xml.contains("<octave>4</octave>"));
    musicxml::read_score_data_partwise(xml.as_bytes().to_vec()).expect("导出 XML 应可解析");
}

#[tokio::test]
async fn musicxml_endpoint_rejects_missing_score() {
    let app = score_api::app(&models_dir());
    let req = Request::builder()
        .method("POST")
        .uri("/api/musicxml")
        .header("content-type", "application/json")
        .body(Body::from("{}"))
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 422, "缺 score 应按 Axum JSON 数据拒绝返回 422");
}