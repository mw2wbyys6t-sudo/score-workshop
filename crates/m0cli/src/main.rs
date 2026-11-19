use std::process::exit;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("transcribe") => {
            let path = args
                .get(1)
                .expect("usage: m0cli transcribe <wav> [amp] [merge_ms]");
            let amp: f32 = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(0.45);
            let merge_ms: f64 = args
                .get(3)
                .and_then(|s| s.parse().ok())
                .unwrap_or(30.0);
            let params = score_core::TranscribeParams {
                amp_threshold: amp,
                merge_gap_ms: merge_ms,
            };
            match m0cli::transcribe::transcribe_wav(path, &params) {
                Ok(notes) => {
                    for n in &notes {
                        println!(
                            "{{\"onset\":{:.4},\"offset\":{:.4},\"midi\":{},\"amplitude\":{:.4}}}",
                            n.onset, n.offset, n.midi, n.amplitude
                        );
                    }
                    eprintln!("NOTE_COUNT {}", notes.len());
                }
                Err(e) => {
                    eprintln!("ERROR {e}");
                    exit(1);
                }
            }
        }
        Some("beats") => {
            let path = args.get(1).expect("usage: m0cli beats <wav> [model_dir]");
            let dir = args.get(2).map(String::as_str).unwrap_or("models");
            let mel = format!("{dir}/mel_spectrogram.onnx");
            let beat = format!("{dir}/beat_this_small.onnx");
            match m0cli::beats::beats_wav(path, &mel, &beat) {
                Ok(o) => {
                    println!(
                        "{{\"beats\":[{}],\"downbeats\":[{}],\"bpm\":{:.1},\"beats_per_bar\":{}}}",
                        o.beats
                            .iter()
                            .map(|b| format!("{b:.4}"))
                            .collect::<Vec<_>>()
                            .join(","),
                        o.downbeats
                            .iter()
                            .map(|b| format!("{b:.4}"))
                            .collect::<Vec<_>>()
                            .join(","),
                        o.bpm,
                        o.beats_per_bar
                    );
                    eprintln!("BEATS {} DOWNBEATS {}", o.beats.len(), o.downbeats.len());
                }
                Err(e) => {
                    eprintln!("ERROR {e}");
                    exit(1);
                }
            }
        }
        _ => {
            eprintln!("usage: m0cli <transcribe|beats> ...");
            exit(2);
        }
    }
}