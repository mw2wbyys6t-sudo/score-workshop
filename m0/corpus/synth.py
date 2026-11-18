"""确定性合成语料。所有随机源必须显式 seed，任何 seed 变化 === 不同语料。"""
from __future__ import annotations

import numpy as np

SR = 22050
DEFAULT_HARM = (1.0, 0.55, 0.32, 0.20, 0.13, 0.08)


def tone(midi: int, dur: float, amp: float = 1.0, harm=DEFAULT_HARM, sr: int = SR) -> np.ndarray:
    f = 440.0 * 2 ** ((midi - 69) / 12.0)
    t = np.arange(int(sr * dur)) / sr
    env = np.exp(-t * 2.2)
    atk = int(sr * 0.005)
    env[:atk] *= np.linspace(0, 1, atk)
    rel = int(sr * 0.03)
    env[-rel:] *= np.linspace(1, 0, rel)
    s = np.zeros_like(t)
    for k, a in enumerate(harm, start=1):
        s += a * np.sin(2 * np.pi * f * k * t + 0.3 * k)
    return amp * s * env


def chord(midis, dur: float, amp: float = 0.28, sr: int = SR) -> np.ndarray:
    out = np.zeros(int(sr * dur))
    for m in midis:
        seg = tone(m, dur, amp=amp, sr=sr)
        out[: len(seg)] += seg
    return out


def place(audio: np.ndarray, seg: np.ndarray, start_sec: float, sr: int = SR) -> None:
    i = int(sr * start_sec)
    end = min(len(audio), i + len(seg))
    audio[i:end] += seg[: end - i]


def normalize(audio: np.ndarray, peak: float = 0.8) -> np.ndarray:
    return audio / np.max(np.abs(audio)) * peak