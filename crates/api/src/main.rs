#[tokio::main]
async fn main() {
    let models_dir = std::env::var("BEAT_MODELS_DIR").unwrap_or_else(|_| "models".to_string());
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(8080);
    let app = score_api::app(&models_dir);
    let addr = format!("0.0.0.0:{port}");
    let listener = tokio::net::TcpListener::bind(&addr).await.expect("bind");
    println!("sw-server listening on {addr} (models: {models_dir})");
    axum::serve(listener, app).await.expect("serve");
}