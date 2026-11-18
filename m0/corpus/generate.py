"""生成全部 case 到 out_dir：<case>.wav + <case>.truth.json"""
from __future__ import annotations

import json
import os
import sys
import wave

import numpy as np

from specs import CASES, CORPUS_SEED, build_case
from synth import SR, normalize


def write_wav(path: str, audio: np.ndarray) -> None:
    pcm = (audio * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main(out_dir: str) -> None:
    os.makedirs(out_dir, exist_ok=True)
    for i, (name, *_rest) in enumerate(CASES):
        audio, truth = build_case(name, CORPUS_SEED + i)
        audio = normalize(audio)
        write_wav(f"{out_dir}/{name}.wav", audio)
        with open(f"{out_dir}/{name}.truth.json", "w", encoding="utf-8") as f:
            json.dump(truth, f, ensure_ascii=False)
        print(
            f"wrote {name}: {len(audio) / SR:.1f}s "
            f"notes={len(truth['notes'])} beats={len(truth['beats'])}"
        )


if __name__ == "__main__":
    main(sys.argv[1])