import numpy as np, wave, struct, json

SR = 22050

def tone(midi, dur, amp=1.0):
    f = 440.0 * 2 ** ((midi - 69) / 12.0)
    t = np.arange(int(SR * dur)) / SR
    env = np.exp(-t * 2.2)
    atk = int(SR * 0.005)
    env[:atk] *= np.linspace(0, 1, atk)
    rel = int(SR * 0.03)
    env[-rel:] *= np.linspace(1, 0, rel)
    s = np.zeros_like(t)
    for k, a in enumerate([1.0, 0.55, 0.32, 0.20, 0.13, 0.08], start=1):
        s += a * np.sin(2 * np.pi * f * k * t + 0.3 * k)
    return amp * s * env

def chord(midis, dur):
    return sum(tone(m, dur, amp=1.0 / len(midis)) for m in midis)

# ground truth: (onset_s, offset_s, midi)
truth = []
seg1 = chord([60, 64, 67], 2.0)   # C major: C4 E4 G4
for m in (60, 64, 67):
    truth.append((0.0, 2.0, m))
seg2 = chord([65, 69, 72], 2.0)   # F major: F4 A4 C5
for m in (65, 69, 72):
    truth.append((2.0, 4.0, m))

audio = np.concatenate([seg1, seg2]).astype(np.float64)
audio = audio / np.max(np.abs(audio)) * 0.8

pcm = (audio * 32767).astype('<i2')
with wave.open('F:/自动编码器/bprprobe-cn/chords.wav', 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(pcm.tobytes())

json.dump(truth, open('F:/自动编码器/bprprobe-cn/truth.json', 'w'))
print('wrote chords.wav', len(audio) / SR, 's; truth notes =', len(truth))
print('truth:', truth)