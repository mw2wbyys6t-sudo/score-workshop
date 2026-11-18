use std::error::Error;
use std::num::NonZeroUsize;
use std::time::Instant;

use basic_pitch::constants::AUDIO_SAMPLE_RATE;
use basic_pitch::{BasicPitch, MidiParams};

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = std::env::args().skip(1);
    let path = args.next().unwrap_or_else(|| "chords.wav".to_string());
    let threads: usize = args.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let amp_thresh: f32 = args.next().and_then(|s| s.parse().ok()).unwrap_or(0.0);

    let (audio, rate) = read_wav(&path)?;
    let dur = audio.len() as f64 / f64::from(rate);
    println!(
        "INPUT {} samples={} rate={} dur={:.3}s",
        path,
        audio.len(),
        rate,
        dur
    );

    let audio = if rate == AUDIO_SAMPLE_RATE {
        audio
    } else {
        resample(&audio, rate, AUDIO_SAMPLE_RATE)
    };

    let t0 = Instant::now();
    let mut transcriber = BasicPitch::new()?;
    if threads > 0 {
        transcriber = transcriber.with_threads(NonZeroUsize::new(threads).unwrap());
    }
    let load = t0.elapsed();
    let transcription = transcriber.transcribe(&audio)?;
    let infer = t0.elapsed() - load;

    println!(
        "TIMING threads={} model_load={:?} infer={:?} ratio={:.1}x_realtime",
        if threads > 0 { threads } else { 1 },
        load,
        infer,
        dur / infer.as_secs_f64()
    );

    let notes = transcription.sorted_notes();
    let mut kept = 0usize;
    for n in &notes {
        let pass = n.amplitude >= amp_thresh;
        if pass {
            kept += 1;
        }
        println!(
            "NOTE onset={:.4} offset={:.4} midi={} amp={:.4} vel={} dur={:.4} keep={}",
            n.start_s,
            n.end_s,
            n.pitch,
            n.amplitude,
            n.velocity(),
            n.end_s - n.start_s,
            pass
        );
    }
    println!("NOTE_COUNT raw={} kept={} thresh={}", notes.len(), kept, amp_thresh);

    let midi = transcription.to_midi(&MidiParams::default())?;
    std::fs::write("out.mid", &midi)?;
    println!("MIDI_BYTES {}", midi.len());
    Ok(())
}

fn read_wav(path: &str) -> Result<(Vec<f32>, u32), Box<dyn Error>> {
    let mut reader = hound::WavReader::open(path)?;
    let spec = reader.spec();
    let channels = usize::from(spec.channels);
    let interleaved: Vec<f32> = match spec.sample_format {
        hound::SampleFormat::Float => reader.samples::<f32>().collect::<Result<_, _>>()?,
        hound::SampleFormat::Int => {
            let scale = 1.0 / f64::from(1_u32 << (spec.bits_per_sample - 1));
            reader
                .samples::<i32>()
                .map(|s| s.map(|s| (f64::from(s) * scale) as f32))
                .collect::<Result<_, _>>()?
        }
    };
    let mono = interleaved
        .chunks_exact(channels)
        .map(|frame| frame.iter().sum::<f32>() / channels as f32)
        .collect();
    Ok((mono, spec.sample_rate))
}

fn resample(input: &[f32], from: u32, to: u32) -> Vec<f32> {
    if from == to || input.is_empty() {
        return input.to_vec();
    }
    let ratio = f64::from(to) / f64::from(from);
    let out_len = (input.len() as f64 * ratio).ceil() as usize;
    (0..out_len)
        .map(|i| {
            let center = i as f64 / ratio;
            let idx = center.floor() as usize;
            let frac = (center - idx as f64) as f32;
            let a = input[idx.min(input.len() - 1)];
            let b = input[(idx + 1).min(input.len() - 1)];
            a + (b - a) * frac
        })
        .collect()
}
