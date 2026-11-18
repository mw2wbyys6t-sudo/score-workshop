use std::path::Path;
use std::time::Instant;

use beat_this::{BeatThis, RtenRuntime};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "beat.wav".to_string());
    let model = std::env::args()
        .nth(2)
        .unwrap_or_else(|| "models/beat_this_small.onnx".to_string());

    let t0 = Instant::now();
    let mut bt = BeatThis::new(
        &RtenRuntime,
        Path::new("models/mel_spectrogram.onnx"),
        Path::new(&model),
    )?;
    let load = t0.elapsed();

    let t1 = Instant::now();
    let analysis = bt.analyze_file(Path::new(&path))?;
    let infer = t1.elapsed();

    println!(
        "TIMING model={} model_load={:?} analyze={:?}",
        model, load, infer
    );
    println!("BEATS {}", analysis.beats.len());
    for (i, b) in analysis.beats.iter().enumerate() {
        println!("BEAT idx={} time={:.4}", i, b);
    }
    println!("DOWNBEATS {}", analysis.downbeats.len());
    for (i, d) in analysis.downbeats.iter().enumerate() {
        println!("DOWNBEAT idx={} time={:.4}", i, d);
    }
    Ok(())
}
