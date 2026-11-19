use basic_pitch as bpp;
use basic_pitch::constants::AUDIO_SAMPLE_RATE;
use score_core::{NoteEvent, TranscribeParams};
use std::error::Error;

pub fn transcribe_wav(
    path: &str,
    params: &TranscribeParams,
) -> Result<Vec<NoteEvent>, Box<dyn Error>> {
    let audio = read_mono_22050(path)?;
    let transcriber = bpp::BasicPitch::new()?;
    let transcription = transcriber.transcribe(&audio)?;
    Ok(filter_and_merge(transcription.notes, params))
}

/// 上游 NoteEvent → core NoteEvent，按 amp 过滤（八度幽灵），同音高相邻段合并。
pub fn filter_and_merge(
    notes: Vec<bpp::NoteEvent>,
    params: &TranscribeParams,
) -> Vec<NoteEvent> {
    let mut kept: Vec<NoteEvent> = notes
        .into_iter()
        .filter(|n| n.amplitude >= params.amp_threshold)
        .map(|n| NoteEvent {
            onset: n.start_s,
            offset: n.end_s,
            midi: n.pitch,
            amplitude: n.amplitude,
        })
        .collect();
    kept.sort_by(|a, b| a.midi.cmp(&b.midi).then(a.onset.total_cmp(&b.onset)));
    let mut out: Vec<NoteEvent> = Vec::new();
    for n in kept {
        if let Some(last) = out.last_mut() {
            if last.midi == n.midi
                && (n.onset - last.offset).abs() < params.merge_gap_ms / 1000.0
            {
                last.offset = last.offset.max(n.offset);
                last.amplitude = last.amplitude.max(n.amplitude);
                continue;
            }
        }
        out.push(n);
    }
    out.sort_by(|a, b| a.onset.total_cmp(&b.onset));
    out
}

pub fn read_mono_22050(path: &str) -> Result<Vec<f32>, Box<dyn Error>> {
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
    let mono: Vec<f32> = if channels == 1 {
        interleaved
    } else {
        interleaved
            .chunks_exact(channels)
            .map(|f| f.iter().sum::<f32>() / channels as f32)
            .collect()
    };
    if spec.sample_rate == AUDIO_SAMPLE_RATE {
        return Ok(mono);
    }
    let ratio = AUDIO_SAMPLE_RATE as f64 / spec.sample_rate as f64;
    let out_len = (mono.len() as f64 * ratio).ceil() as usize;
    Ok((0..out_len)
        .map(|i| {
            let c = i as f64 / ratio;
            let idx = c.floor() as usize;
            let frac = (c - idx as f64) as f32;
            let a = mono[idx.min(mono.len() - 1)];
            let b = mono[(idx + 1).min(mono.len() - 1)];
            a + (b - a) * frac
        })
        .collect())
}