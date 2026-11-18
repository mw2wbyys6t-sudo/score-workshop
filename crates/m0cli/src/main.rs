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
                .unwrap_or(50.0);
            match m0cli::transcribe::transcribe_wav(path, amp, merge_ms) {
                Ok(notes) => {
                    for n in &notes {
                        println!(
                            "{{\"onset\":{:.4},\"offset\":{:.4},\"midi\":{},\"amplitude\":{:.4}}}",
                            n.start_s, n.end_s, n.pitch, n.amplitude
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
        _ => {
            eprintln!("usage: m0cli <transcribe|beats> ...");
            exit(2);
        }
    }
}