import numpy as np, wave, json

SR = 22050

def tone(midi, dur, amp=1.0, harm=(1.0, 0.55, 0.32, 0.20, 0.13, 0.08)):
    f = 440.0 * 2 ** ((midi - 69) / 12.0)
    t = np.arange(int(SR * dur)) / SR
    env = np.exp(-t * 2.2)
    atk = int(SR * 0.005)
    env[:atk] *= np.linspace(0, 1, atk)
    rel = int(SR * 0.03)
    env[-rel:] *= np.linspace(1, 0, rel)
    s = np.zeros_like(t)
    for k, a in enumerate(harm, start=1):
        s += a * np.sin(2 * np.pi * f * k * t + 0.3 * k)
    return amp * s * env

def stack(items):
    """items: list of (midi, start, dur, amp)"""
    total = max(s + d for _, s, d, _ in items)
    out = np.zeros(int(SR * total))
    for midi, s, d, a in items:
        seg = tone(midi, d, a)
        i = int(SR * s)
        out[i:i + len(seg)] += seg
    return out

# ---- Case B: melody over chord progression, 8 distinct pitches, 12 s ----
items = []
# bar1  C maj : melody 60(1.0) 64(0.5) 67(1.0)  | chord C 60,64,67
items += [(60, 0.0, 1.0, 0.5), (64, 0.5, 0.5, 0.5), (67, 1.0, 1.0, 0.5)]
items += [(60, 0.0, 2.0, 0.28), (64, 0.0, 2.0, 0.28), (67, 0.0, 2.0, 0.28)]
# bar2  F maj : melody 65(2.0) 69(2.5) 72(3.0) | chord F 65,69,72
items += [(65, 2.0, 1.0, 0.5), (69, 2.5, 0.5, 0.5), (72, 3.0, 1.0, 0.5)]
items += [(65, 2.0, 2.0, 0.28), (69, 2.0, 2.0, 0.28), (72, 2.0, 2.0, 0.28)]
# bar3  G maj : melody 67(4.0) 71(4.5) 74(5.0) | chord G 67,71,74
items += [(67, 4.0, 1.0, 0.5), (71, 4.5, 0.5, 0.5), (74, 5.0, 1.0, 0.5)]
items += [(67, 4.0, 2.0, 0.28), (71, 4.0, 2.0, 0.28), (74, 4.0, 2.0, 0.28)]
# bar4  C maj : melody 72(6.0) 76(6.5) 79(7.0) | chord C 72,76,79
items += [(72, 6.0, 1.0, 0.5), (76, 6.5, 0.5, 0.5), (79, 7.0, 1.0, 0.5)]
items += [(72, 6.0, 2.0, 0.28), (76, 6.0, 2.0, 0.28), (79, 6.0, 2.0, 0.28)]

audio = stack(items)
audio = audio / np.max(np.abs(audio)) * 0.8
pcm = (audio * 32767).astype('<i2')
with wave.open('F:/自动编码器/bprprobe-cn/melody.wav', 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(pcm.tobytes())

truth = sorted(set((m, round(s, 3), round(d, 3)) for m, s, d, _ in items if abs(d - 2.0) > 0.01))
json.dump(truth, open('F:/自动编码器/bprprobe-cn/truth_melody.json', 'w'))
print('wrote melody.wav', len(audio) / SR, 's')
print('true melody notes (midi, onset, dur):')
for t in truth: print('  ', t)
