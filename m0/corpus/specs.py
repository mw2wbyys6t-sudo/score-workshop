"""每个 case：生成函数 + 真值期望。所有 case 固定 seed（确定性）。"""
from __future__ import annotations

import numpy as np

from synth import SR, chord, place, tone

CORPUS_SEED = 20261118

CASES = [
    # name, bpm, beats_per_bar, total_bars, notes(旋律或和弦), 描述
    ("chords_progression", 120, 4, 4, "C-F-G-C 四分和弦进行（每小节头换和弦）"),
    ("melody_chords", 90, 3, 4, "旋律+伴奏：3/4 拍感，旋律在伴奏上方"),
    ("pickup_anacrusis", 120, 4, 4, "弱起（前半拍休止，后接四分音符）"),
    ("triplets", 120, 4, 2, "三连音跑句 vs 直八，测拍点与量化"),
    ("rubato", 90, 4, 4, "ritardando：90→60 BPM 渐慢，测散板"),
    ("octave_overlap", 100, 4, 4, "左手八度 + 右手三和弦（刻意高压八度幽灵）"),
    ("low_guitar", 90, 4, 4, "低音域吉他式（E2-A2-D3 区域）和弦"),
]


def _grid(t0, bpm, beats_per_bar, bars, pickup=0.0):
    """返回 (beats 列表, downbeats 列表)。pickup 为弱起的拍数偏移（0=正拍起）。"""
    spb = 60.0 / bpm
    n = beats_per_bar * bars
    beats = [t0 + (i - pickup) * spb for i in range(n) if t0 + (i - pickup) * spb >= t0]
    downbeats = [
        t0 + (i - pickup) * spb
        for i in range(0, n, beats_per_bar)
        if t0 + (i - pickup) * spb >= t0
    ]
    return beats, downbeats


def _chords_progression(rng):
    bpm, meter, bars = 120.0, 4, 4
    spb = 60.0 / bpm
    total = bars * meter * spb + 0.5
    audio = np.zeros(int(SR * total))
    truth = {"beats": [], "downbeats": [], "bpm": bpm, "meter": [4, 4], "notes": []}
    beats, downs = _grid(0.0, bpm, meter, bars)
    truth["beats"], truth["downbeats"] = [round(x, 4) for x in beats], [round(x, 4) for x in downs]
    prog = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79]]
    for bar, midis in enumerate(prog):
        t0 = bar * meter * spb
        seg = chord(midis, meter * spb, amp=0.28)
        place(audio, seg, t0)
        for m in midis:
            truth["notes"].append([m, round(t0, 4), round(meter * spb, 4)])
    return audio, truth


def _melody_chords(rng):
    bpm, meter, bars = 90.0, 3, 4
    spb = 60.0 / bpm
    total = bars * meter * spb + 0.5
    audio = np.zeros(int(SR * total))
    truth = {"beats": [], "downbeats": [], "bpm": bpm, "meter": [3, 4], "notes": []}
    beats, downs = _grid(0.0, bpm, meter, bars)
    truth["beats"], truth["downbeats"] = [round(x, 4) for x in beats], [round(x, 4) for x in downs]
    prog = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79]]
    mel = [64, 67, 72, 65, 71, 69, 67, 74, 72, 76, 79, 74]
    for bar, midis in enumerate(prog):
        t0 = bar * meter * spb
        place(audio, chord(midis, meter * spb, amp=0.22), t0)
        for m in midis:
            truth["notes"].append([m, round(t0, 4), round(meter * spb, 4)])
    for i, m in enumerate(mel):
        t0 = i * spb * 0.5  # 八分音符旋律
        seg = tone(m, spb * 0.9, amp=0.5)
        place(audio, seg, t0)
        truth["notes"].append([m, round(t0, 4), round(spb * 0.9, 4)])
    return audio, truth


def _pickup_anacrusis(rng):
    bpm, meter, bars = 120.0, 4, 4
    spb = 60.0 / bpm
    total = bars * meter * spb + spb + 0.5
    audio = np.zeros(int(SR * total))
    truth = {"beats": [], "downbeats": [], "bpm": bpm, "meter": [4, 4], "notes": []}
    beat0 = spb  # 弱起占一个四分音符位置，正拍从 0.5s 开始
    beats = [0.0] + [beat0 + i * spb for i in range(meter * bars)]
    downs = [beat0 + i * meter * spb for i in range(bars)]
    truth["beats"], truth["downbeats"] = [round(x, 4) for x in beats], [round(x, 4) for x in downs]
    for bar, midis in enumerate([[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79]]):
        t0 = beat0 + bar * meter * spb
        place(audio, chord(midis, meter * spb, amp=0.28), t0)
        for m in midis:
            truth["notes"].append([m, round(t0, 4), round(meter * spb, 4)])
    # 弱起的两个音符落在 0.0s
    for m in (60, 67):
        seg = tone(m, spb * 0.9, amp=0.5)
        place(audio, seg, 0.0)
        truth["notes"].append([m, 0.0, round(spb * 0.9, 4)])
    return audio, truth


def _triplets(rng):
    bpm, meter, bars = 120.0, 4, 2
    spb = 60.0 / bpm
    total = bars * meter * spb + 0.5
    audio = np.zeros(int(SR * total))
    truth = {"beats": [], "downbeats": [], "bpm": bpm, "meter": [4, 4], "notes": []}
    beats, downs = _grid(0.0, bpm, meter, bars)
    truth["beats"], truth["downbeats"] = [round(x, 4) for x in beats], [round(x, 4) for x in downs]
    for bar in range(bars):
        for beat in range(meter):
            t0 = bar * meter * spb + beat * spb
            for k, m in enumerate([60, 64, 67]):
                seg = tone(m, spb / 3 * 0.9, amp=0.5)
                place(audio, seg, t0 + k * spb / 3)
                truth["notes"].append([m, round(t0 + k * spb / 3, 4), round(spb / 3 * 0.9, 4)])
    return audio, truth


def _rubato(rng):
    bpm0, bpm1, meter, bars = 90.0, 60.0, 4, 4
    truth = {"beats": [], "downbeats": [], "bpm": (bpm0 + bpm1) / 2, "meter": [4, 4], "notes": []}
    times = [0.0]
    spb = 60.0 / bpm0
    for i in range(1, meter * bars):
        progress = i / (meter * bars)
        spb = 60.0 / (bpm0 + (bpm1 - bpm0) * progress)
        times.append(times[-1] + spb)
    total = times[-1] + meter * spb + 0.5
    audio = np.zeros(int(SR * total))
    for i, t in enumerate(times):
        truth["beats"].append(round(t, 4))
        if i % meter == 0:
            truth["downbeats"].append(round(t, 4))
    prog = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79]]
    for bar, midis in enumerate(prog):
        t0 = times[bar * meter]
        t1 = times[min(bar * meter + meter, len(times) - 1)]
        seg = chord(midis, t1 - t0, amp=0.28)
        place(audio, seg, t0)
        for m in midis:
            truth["notes"].append([m, round(t0, 4), round(t1 - t0, 4)])
    return audio, truth


def _octave_overlap(rng):
    bpm, meter, bars = 100.0, 4, 4
    spb = 60.0 / bpm
    total = bars * meter * spb + 0.5
    audio = np.zeros(int(SR * total))
    truth = {"beats": [], "downbeats": [], "bpm": bpm, "meter": [4, 4], "notes": []}
    beats, downs = _grid(0.0, bpm, meter, bars)
    truth["beats"], truth["downbeats"] = [round(x, 4) for x in beats], [round(x, 4) for x in downs]
    prog = [[[36, 48], [60, 64, 67]], [[38, 50], [65, 69, 72]], [[43, 55], [67, 71, 74]], [[48, 60], [72, 76, 79]]]
    for bar, (low, high) in enumerate(prog):
        t0 = bar * meter * spb
        place(audio, chord(low, meter * spb, amp=0.30), t0)
        place(audio, chord(high, meter * spb, amp=0.24), t0)
        for m in low + high:
            truth["notes"].append([m, round(t0, 4), round(meter * spb, 4)])
    return audio, truth


def _low_guitar(rng):
    bpm, meter, bars = 90.0, 4, 4
    spb = 60.0 / bpm
    total = bars * meter * spb + 0.5
    audio = np.zeros(int(SR * total))
    truth = {"beats": [], "downbeats": [], "bpm": bpm, "meter": [4, 4], "notes": []}
    beats, downs = _grid(0.0, bpm, meter, bars)
    truth["beats"], truth["downbeats"] = [round(x, 4) for x in beats], [round(x, 4) for x in downs]
    prog = [[40, 45, 47], [43, 48, 50], [45, 50, 52], [48, 52, 55]]  # E2-A2 区域
    for bar, midis in enumerate(prog):
        t0 = bar * meter * spb
        place(audio, chord(midis, meter * spb, amp=0.30), t0)
        for m in midis:
            truth["notes"].append([m, round(t0, 4), round(meter * spb, 4)])
    return audio, truth


def build_case(name: str, seed: int):
    """返回 (audio: np.ndarray, truth: dict)。
    truth = {"beats": [...], "downbeats": [...], "bpm": float, "meter": [num, den],
             "notes": [[midi, onset, dur], ...]}"""
    rng = np.random.default_rng(seed)
    builders = {
        "chords_progression": _chords_progression,
        "melody_chords": _melody_chords,
        "pickup_anacrusis": _pickup_anacrusis,
        "triplets": _triplets,
        "rubato": _rubato,
        "octave_overlap": _octave_overlap,
        "low_guitar": _low_guitar,
    }
    return builders[name](rng)