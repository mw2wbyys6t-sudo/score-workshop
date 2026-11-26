use axum::{body::Body, http::Request};
use tower::ServiceExt;

/// 独立临时项目目录守卫：测试结束（含 panic）必清理，不污染 ./data/projects。
struct TempProjects(std::path::PathBuf);
impl Drop for TempProjects {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn temp_projects() -> TempProjects {
    let dir = std::env::temp_dir().join(format!(
        "sw-projects-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    TempProjects(dir)
}

fn valid_project(id: &str) -> serde_json::Value {
    serde_json::json!({
        "schemaVersion": 1,
        "id": id,
        "title": "测试项目",
        "ppq": 480,
        "tracks": [{
            "id": "T1",
            "name": "吉他",
            "kind": "guitar",
            "events": [
                {"id": "E1", "type": "note", "trackId": "T1", "tick": 0, "durationTicks": 480, "midi": 60, "velocity": 100},
                {"id": "E2", "type": "rest", "trackId": "T1", "tick": 480, "durationTicks": 480}
            ],
            "mixer": {"volume": 0.9, "pan": 0.0, "mute": false, "solo": false},
            "tonePreset": "natural"
        }],
        "tempoMap": [{"tick": 0, "bpm": 120.0}],
        "markers": [],
        "updatedAt": "2026-11-27T00:00:00.000Z"
    })
}

async fn post_json(app: axum::Router, uri: &str, body: serde_json::Value) -> axum::response::Response {
    let req = Request::builder()
        .method("POST")
        .uri(uri)
        .header("content-type", "application/json")
        .body(Body::from(body.to_string()))
        .unwrap();
    app.oneshot(req).await.unwrap()
}

async fn get(app: axum::Router, uri: &str) -> axum::response::Response {
    let req = Request::builder().method("GET").uri(uri).body(Body::empty()).unwrap();
    app.oneshot(req).await.unwrap()
}

async fn json_body(resp: axum::response::Response) -> serde_json::Value {
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

#[tokio::test]
async fn project_post_then_get_roundtrips_ir() {
    let tmp = temp_projects();
    let app = score_api::app_with_projects_dir("models", &tmp.0.to_string_lossy());
    let project = valid_project("proj-1");
    let resp = post_json(app.clone(), "/api/project", project.clone()).await;
    assert_eq!(resp.status(), 200);
    let saved = json_body(resp).await;
    assert_eq!(saved["id"], "proj-1");
    assert!(tmp.0.join("proj-1.json").exists());

    let resp = get(app, "/api/project?id=proj-1").await;
    assert_eq!(resp.status(), 200);
    let restored = json_body(resp).await;
    assert_eq!(restored, project);
}

#[tokio::test]
async fn project_get_missing_returns_404() {
    let tmp = temp_projects();
    let app = score_api::app_with_projects_dir("models", &tmp.0.to_string_lossy());
    let resp = get(app, "/api/project?id=ghost").await;
    assert_eq!(resp.status(), 404);
}

#[tokio::test]
async fn project_post_rejects_unsupported_schema_version() {
    let tmp = temp_projects();
    let app = score_api::app_with_projects_dir("models", &tmp.0.to_string_lossy());
    let mut project = valid_project("proj-2");
    project["schemaVersion"] = serde_json::json!(2);
    let resp = post_json(app, "/api/project", project).await;
    assert_eq!(resp.status(), 400);
}

#[tokio::test]
async fn project_post_rejects_invalid_ppq() {
    let tmp = temp_projects();
    let app = score_api::app_with_projects_dir("models", &tmp.0.to_string_lossy());
    let mut project = valid_project("proj-3");
    project["ppq"] = serde_json::json!(96);
    let resp = post_json(app, "/api/project", project).await;
    assert_eq!(resp.status(), 400);
}

#[tokio::test]
async fn project_post_rejects_path_traversal_id() {
    let tmp = temp_projects();
    let app = score_api::app_with_projects_dir("models", &tmp.0.to_string_lossy());
    let project = valid_project("../evil");
    let resp = post_json(app, "/api/project", project).await;
    assert_eq!(resp.status(), 400);
    assert!(!tmp.0.parent().unwrap().join("evil.json").exists());
}

#[tokio::test]
async fn project_post_rejects_dangling_event_track_reference() {
    let tmp = temp_projects();
    let app = score_api::app_with_projects_dir("models", &tmp.0.to_string_lossy());
    let mut project = valid_project("proj-4");
    project["tracks"][0]["events"][0]["trackId"] = serde_json::json!("T9");
    let resp = post_json(app, "/api/project", project).await;
    assert_eq!(resp.status(), 400);
}

#[tokio::test]
async fn project_post_rejects_out_of_range_mixer() {
    let tmp = temp_projects();
    let app = score_api::app_with_projects_dir("models", &tmp.0.to_string_lossy());
    let mut project = valid_project("proj-5");
    project["tracks"][0]["mixer"]["volume"] = serde_json::json!(1.5);
    let resp = post_json(app, "/api/project", project).await;
    assert_eq!(resp.status(), 400);
}

#[tokio::test]
async fn project_post_rejects_negative_tick_and_zero_duration() {
    let tmp = temp_projects();
    let app = score_api::app_with_projects_dir("models", &tmp.0.to_string_lossy());
    let mut project = valid_project("proj-6");
    project["tracks"][0]["events"][0]["tick"] = serde_json::json!(-1);
    assert_eq!(post_json(app.clone(), "/api/project", project).await.status(), 400);
    let mut project = valid_project("proj-7");
    project["tracks"][0]["events"][0]["durationTicks"] = serde_json::json!(0);
    assert_eq!(post_json(app, "/api/project", project).await.status(), 400);
}

#[tokio::test]
async fn project_post_overwrites_existing_project() {
    let tmp = temp_projects();
    let app = score_api::app_with_projects_dir("models", &tmp.0.to_string_lossy());
    post_json(app.clone(), "/api/project", valid_project("proj-8")).await;
    let mut updated = valid_project("proj-8");
    updated["title"] = serde_json::json!("新标题");
    let resp = post_json(app.clone(), "/api/project", updated).await;
    assert_eq!(resp.status(), 200);
    let restored = json_body(get(app, "/api/project?id=proj-8").await).await;
    assert_eq!(restored["title"], "新标题");
}

#[tokio::test]
async fn project_list_returns_saved_summaries() {
    let tmp = temp_projects();
    let app = score_api::app_with_projects_dir("models", &tmp.0.to_string_lossy());
    post_json(app.clone(), "/api/project", valid_project("alpha")).await;
    post_json(app.clone(), "/api/project", valid_project("beta")).await;
    let resp = get(app, "/api/project").await;
    assert_eq!(resp.status(), 200);
    let v = json_body(resp).await;
    let ids: Vec<&str> = v["projects"].as_array().unwrap().iter().map(|p| p["id"].as_str().unwrap()).collect();
    assert!(ids.contains(&"alpha"));
    assert!(ids.contains(&"beta"));
    assert_eq!(ids.len(), 2);
}

#[tokio::test]
async fn project_list_empty_when_dir_missing() {
    let tmp = temp_projects();
    let app = score_api::app_with_projects_dir("models", &tmp.0.to_string_lossy());
    let resp = get(app, "/api/project").await;
    assert_eq!(resp.status(), 200);
    let v = json_body(resp).await;
    assert_eq!(v["projects"].as_array().unwrap().len(), 0);
}

#[tokio::test]
async fn existing_health_endpoint_unchanged() {
    let tmp = temp_projects();
    let app = score_api::app_with_projects_dir("models", &tmp.0.to_string_lossy());
    let resp = get(app, "/api/health").await;
    assert_eq!(resp.status(), 200);
    assert_eq!(json_body(resp).await, serde_json::json!({"status": "ok"}));
}