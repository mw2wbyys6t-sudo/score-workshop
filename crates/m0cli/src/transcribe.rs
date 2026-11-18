use basic_pitch as bpp;
use basic_pitch::constants::AUDIO_SAMPLE_RATE;
use std::error::Error;

pub fn transcribe_wav(
    path: &str,
    amp_threshold: f32,
    merge_gap_ms: f64,
) -> Result<Vec<bpp::NoteEvent>, Box<dyn Error>> {
    let audio = read_mono_22050(path)?;
    let transcriber = bpp::BasicPitch::new()?;
    let transcription = transcriber.transcribe(&audio)?;
    Ok(filter_and_merge(
        transcription.notes.clone(),
        amp_threshold,
        merge_gap_ms,
    ))
}

/// 滤除低振幅音符（八度幽灵）并把同音高相邻段合并。
/// 顺序：先按 amp 过滤，再按 (midi, onset) 排序后同音高 gap < merge_gap 合并。
pub fn filter_and_merge(
    notes: Vec<bpp::NoteEvent>,
    amp_threshold: f32,
    merge_gap_ms: f64,
) -> Vec<bpp::NoteEvent> {
    let mut kept: Vec<bpp::NoteEvent> = notes
        .into_iter()
        .filter(|n| n.amplitude >= amp_threshold)
        .collect();
    kept.sort_by(|a, b| a.pitch.cmp(&b.pitch).then(a.start_s.total_cmp(&b.start_s)));
    let mut out: Vec<bpp::NoteEvent> = Vec::new();
    for n in kept {
        if let Some(last) = out.last_mut() {
            if last.pitch == n.pitch && (n.start_s - last.end_s).abs() < merge_gap_ms / 1000.0 {
                last.end_s = last.end_s.max(n.end_s);
                last.amplitude = last.amplitude.max(n.amplitude);
                continue;
            }
        }
        out.push(n);
    }
    out.sort_by(|a, b| a.start_s.total_cmp(&b.start_s));
    out
}

/// 读取 WAV 并归一化为 22050 Hz 单声道 f32（[-1,1)）。
fn read_mono_22050(path: &str) -> Result<Vec<f32>, Box<dyn Error>> {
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
    // 线性重采样（仅测试音频用；产品管线后续换 rubato）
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