use std::path::Path;

fn fixture(name: &str) -> String {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures")
        .join(name)
        .to_string_lossy()
        .into_owned()
}

#[test]
fn decodes_wav() {
    let s = score_transcribe::read_mono_22050(&fixture("chords.wav")).unwrap();
    assert!(s.len() > 1000, "wav 应解出采样");
}

#[test]
fn decodes_mp3() {
    // QQ 音乐等下载常为 MP3；hound 只读 WAV 会 500，symphonia 应支持
    let s = score_transcribe::read_mono_22050(&fixture("test.mp3")).unwrap();
    assert!(s.len() > 1000, "mp3 应解出采样，实际 {}", s.len());
}