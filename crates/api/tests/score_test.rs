use axum::{body::Body, http::Request};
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

fn multipart(fields: &[(&str, &str)], file: Option<(&str, &str, &[u8])>) -> Vec<u8> {
    let b = "XBOUNDARY";
    let mut out = Vec::new();
    for (k, v) in fields {
        out.extend_from_slice(
            format!("--{b}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n").as_bytes(),
        );
    }
    if let Some((name, fname, data)) = file {
        out.extend_from_slice(
            format!("--{b}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"{fname}\"\r\nContent-Type: audio/wav\r\n\r\n").as_bytes(),
        );
        out.extend_from_slice(data);
        out.extend_from_slice(b"\r\n");
    }
    out.extend_from_slice(format!("--{b}--\r\n").as_bytes());
    out
}

#[tokio::test]
async fn score_endpoint_returns_measures_and_xml() {
    let app = score_api::app(&models_dir());
    let wav = std::fs::read(fixture("beat.wav")).unwrap();
    let body = multipart(
        &[("beats_per_bar", "4"), ("format", "musicxml")],
        Some(("audio", "beat.wav", &wav)),
    );
    let req = Request::builder()
        .method("POST")
        .uri("/api/score")
        .header("content-type", "multipart/form-data; boundary=XBOUNDARY")
        .body(Body::from(body))
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 200);
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap();
    let v: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(v["score"]["meter_source"], "user");
    assert_eq!(v["score"]["time_sig"]["beats"], 4);
    assert!(v["score"]["parts"][0]["measures"].as_array().unwrap().len() >= 1);
    let xml = v["musicxml"].as_str().unwrap();
    assert!(xml.contains("<score-partwise"));
    musicxml::read_score_data_partwise(xml.as_bytes().to_vec())
        .expect("API 输出的 MusicXML 应可解析");
    // 默认 guitar 指法：逐 Part，非空，含弦/品/指
    let fing = v["fingering"].as_array().unwrap();
    assert!(!fing.is_empty());
    let first_note = &fing[0][0]["notes"][0];
    assert!(first_note["string"].as_u64().unwrap() >= 1);
    assert!(first_note["finger"].as_u64().unwrap() >= 1);
}

#[tokio::test]
async fn score_endpoint_piano_fingering() {
    let app = score_api::app(&models_dir());
    let wav = std::fs::read(fixture("beat.wav")).unwrap();
    let body = multipart(&[("instrument", "piano")], Some(("audio", "beat.wav", &wav)));
    let req = Request::builder()
        .method("POST")
        .uri("/api/score")
        .header("content-type", "multipart/form-data; boundary=XBOUNDARY")
        .body(Body::from(body))
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 200);
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap();
    let v: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    let fing = v["fingering"].as_array().unwrap();
    assert!(!fing.is_empty());
    for part in fing {
        for el in part.as_array().unwrap() {
            for n in el["notes"].as_array().unwrap() {
                let f = n["finger"].as_u64().unwrap();
                assert!((1..=5).contains(&f), "piano finger 1-5");
                assert!(n["string"].is_null(), "piano 无弦");
            }
        }
    }
}

#[tokio::test]
async fn fingering_endpoint_recomputes_from_score() {
    let app = score_api::app(&models_dir());
    let score = serde_json::json!({
        "time_sig": {"beats":4,"beat_type":4}, "key_fifths":0, "divisions":12, "meter_source":"user",
        "parts": [{"id":"P1","name":"Guitar","measures":[{"number":1,"elements":[
            {"pitches":[60],"duration_divisions":12,"note_type":"quarter","dots":0,"is_rest":false,"tie_start":false,"tie_stop":false,"chord":false,"tuplet":null}
        ]}]}]
    });
    let req = Request::builder()
        .method("POST")
        .uri("/api/fingering")
        .header("content-type", "application/json")
        .body(Body::from(serde_json::json!({"score":score,"instrument":"guitar"}).to_string()))
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 200);
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap();
    let v: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    let n = &v["fingering"][0][0]["notes"][0];
    assert_eq!(n["midi"].as_u64().unwrap(), 60);
    assert!(n["string"].as_u64().unwrap() >= 1);
}

#[tokio::test]
async fn score_endpoint_meter_defaults_when_not_given() {
    let app = score_api::app(&models_dir());
    let wav = std::fs::read(fixture("beat.wav")).unwrap();
    let body = multipart(&[], Some(("audio", "beat.wav", &wav)));
    let req = Request::builder()
        .method("POST")
        .uri("/api/score")
        .header("content-type", "multipart/form-data; boundary=XBOUNDARY")
        .body(Body::from(body))
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status(), 200);
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap();
    let v: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    // 未传 beats_per_bar → meter_source 为 inferred 或 default（非 user）
    let src = v["score"]["meter_source"].as_str().unwrap();
    assert!(src == "inferred" || src == "default", "meter_source={src}");
    assert!(v["musicxml"].is_null(), "未请求 format=musicxml 时不应返回 XML");
}