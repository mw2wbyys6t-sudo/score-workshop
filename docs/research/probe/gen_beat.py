import numpy as np, wave, json

SR = 22050
BPM = 120.0
SPB = 60.0 / BPM          # 0.5 s per beat
BEATS = 16               # 4 bars of 4/4
METER = 4                # beats per bar


def click(t0, dur=0.06, freq=110.0):
    """Percussive attack: fast pitch drop + noise transient (kick-ish)."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    f = freq * np.exp(-t * 30) + 45
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 25)
    noise = np.random.default_rng(0).standard_normal(n) * np.exp(-t * 120) * 0.35
    env = np.zeros(n)
    atk = int(SR * 0.002)
    env[:atk] = np.linspace(0, 1, atk)
    return (body + noise) * env


def chord_tone(midi, dur, amp=0.18):
    f = 440.0 * 2 ** ((midi - 69) / 12.0)
    t = np.arange(int(SR * dur)) / SR
    env = np.exp(-t * 1.2)
    s = np.zeros_like(t)
    for k, a in enumerate([1.0, 0.5, 0.28, 0.15], start=1):
        s += a * np.sin(2 * np.pi * f * k * t)
    return amp * s * env


# 4 bars: C  |  F  |  G  |  C(high)
bars = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79]]

total = BEATS * SPB
audio = np.zeros(int(SR * total) + SR // 2)

truth_beats = []
truth_downbeats = []
for b in range(BEATS):
    t0 = b * SPB
    i = int(SR * t0)
    seg = click(t0)
    audio[i:i + len(seg)] += seg * 0.9
    truth_beats.append(round(t0, 4))
    if b % METER == 0:
        truth_downbeats.append(round(t0, 4))
    bar = b // METER
    if b % METER == 0:
        # chord changes on the downbeat, sustained for a full bar
        c = bars[bar]
        dur = SPB * METER
        for m in c:
            s = chord_tone(m, dur)
            audio[i:i + len(s)] += s

audio = audio / np.max(np.abs(audio)) * 0.85
pcm = (audio * 32767).astype('<i2')
with wave.open('F:/tmp/btprobe/beat.wav', 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(pcm.tobytes())

json.dump({'beats': truth_beats, 'downbeats': truth_downbeats, 'bpm': BPM, 'meter': METER},
          open('F:/tmp/btprobe/truth_beat.json', 'w'))
print(f'wrote beat.wav {total:.1f}s, {BPM} BPM, {METER}/4, {BEATS} beats, {len(truth_downbeats)} downbeats')
print('truth beats   :', truth_beats)
print('truth downbeat:', truth_downbeats)
