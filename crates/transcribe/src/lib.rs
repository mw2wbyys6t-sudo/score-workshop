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

/// 解码任意 symphonia 支持格式（wav/mp3/flac/m4a/aac/ogg）→ 单声道 22050 Hz f32。
/// 修复：原 hound 只读 WAV，QQ 音乐等 MP3/M4A 上传 500（no RIFF tag）。
/// API 模式参照 beat-this（symphonia 0.6）。
pub fn read_mono_22050(path: &str) -> Result<Vec<f32>, Box<dyn Error>> {
    use symphonia::core::codecs::audio::AudioDecoderOptions;
    use symphonia::core::formats::probe::Hint;
    use symphonia::core::formats::{FormatOptions, TrackType};
    use symphonia::core::io::MediaSourceStream;
    use symphonia::core::meta::MetadataOptions;

    let p = std::path::Path::new(path);
    let src = std::fs::File::open(p)?;
    let mss = MediaSourceStream::new(Box::new(src), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = p.extension().and_then(|e| e.to_str()) {
        hint.with_extension(ext);
    }
    let mut format = symphonia::default::get_probe().probe(
        &hint,
        mss,
        FormatOptions::default(),
        MetadataOptions::default(),
    )?;
    let track = format
        .first_track_known_codec(TrackType::Audio)
        .ok_or("no supported audio track")?;
    let track_id = track.id;
    let codec_params = track
        .codec_params
        .as_ref()
        .and_then(|cp| cp.audio())
        .ok_or("audio track missing codec params")?;
    let mut decoder = symphonia::default::get_codecs()
        .make_audio_decoder(codec_params, &AudioDecoderOptions::default())?;

    let mut interleaved: Vec<f32> = Vec::new();
    let mut scratch: Vec<f32> = Vec::new();
    let mut source_sr = 0u32;
    let mut channels = 0usize;
    while let Some(packet) = format.next_packet()? {
        if packet.track_id != track_id {
            continue;
        }
        if let Ok(decoded) = decoder.decode(&packet) {
            let spec = decoded.spec();
            source_sr = spec.rate();
            channels = spec.channels().count();
            decoded.copy_to_vec_interleaved(&mut scratch);
            interleaved.extend_from_slice(&scratch);
        }
    }
    if source_sr == 0 || interleaved.is_empty() {
        return Err("decoded 0 samples".into());
    }
    let mono: Vec<f32> = if channels <= 1 {
        interleaved
    } else {
        interleaved
            .chunks(channels)
            .map(|f| f.iter().sum::<f32>() / channels as f32)
            .collect()
    };
    if source_sr == AUDIO_SAMPLE_RATE {
        return Ok(mono);
    }
    let ratio = AUDIO_SAMPLE_RATE as f64 / source_sr as f64;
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

#[cfg(test)]
mod tests {
    use super::*;

    fn n(midi: u8, onset: f64, offset: f64, amp: f32) -> bpp::NoteEvent {
        bpp::NoteEvent {
            start_frame: 0,
            end_frame: 0,
            start_s: onset,
            end_s: offset,
            pitch: midi,
            amplitude: amp,
            pitch_bends: None,
        }
    }

    #[test]
    fn amp_filter_drops_low_amplitude() {
        let params = TranscribeParams { amp_threshold: 0.45, merge_gap_ms: 0.0 };
        let out = filter_and_merge(vec![n(60, 0.0, 1.0, 0.7), n(72, 0.0, 0.3, 0.3)], &params);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].midi, 60);
    }

    #[test]
    fn merge_same_pitch_within_gap() {
        let params = TranscribeParams { amp_threshold: 0.0, merge_gap_ms: 50.0 };
        // gap = 10ms < 50ms → 合并
        let out = filter_and_merge(vec![n(60, 0.0, 1.0, 0.7), n(60, 1.01, 2.0, 0.6)], &params);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].offset, 2.0);
        assert_eq!(out[0].amplitude, 0.7);
    }

    #[test]
    fn no_merge_across_gap() {
        let params = TranscribeParams { amp_threshold: 0.0, merge_gap_ms: 50.0 };
        // gap = 100ms > 50ms → 不合并
        let out = filter_and_merge(vec![n(60, 0.0, 1.0, 0.7), n(60, 1.1, 2.0, 0.6)], &params);
        assert_eq!(out.len(), 2);
    }

    #[test]
    fn different_pitch_not_merged() {
        let params = TranscribeParams { amp_threshold: 0.0, merge_gap_ms: 1000.0 };
        let out = filter_and_merge(vec![n(60, 0.0, 1.0, 0.7), n(64, 0.0, 1.0, 0.7)], &params);
        assert_eq!(out.len(), 2);
    }
}