import json
import os
import subprocess
import sys
import tempfile
import unittest

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from specs import CASES, CORPUS_SEED, build_case
from synth import SR


class CorpusTest(unittest.TestCase):
    def test_deterministic(self):
        a1, t1 = build_case("chords_progression", CORPUS_SEED)
        a2, t2 = build_case("chords_progression", CORPUS_SEED)
        np.testing.assert_array_equal(a1, a2)
        self.assertEqual(t1, t2)

    def test_all_cases_generate_and_self_consistent(self):
        for i, (name, *_rest) in enumerate(CASES):
            audio, truth = build_case(name, CORPUS_SEED + i)
            self.assertGreater(len(audio) / SR, 3.0, f"{name} 时长过短")
            self.assertGreater(len(truth["notes"]), 0, f"{name} 无音符真值")
            self.assertGreater(len(truth["beats"]), 2, f"{name} 无拍点真值")
            # 音符真值时间必须在音频范围内
            dur = len(audio) / SR
            for m, on, d in truth["notes"]:
                self.assertLess(on + d, dur + 0.05, f"{name} 音符超出音频 {on}+{d} > {dur}")

    def test_generate_cli(self):
        with tempfile.TemporaryDirectory() as d:
            cp = subprocess.run(
                [sys.executable, os.path.join(HERE, "generate.py"), d],
                capture_output=True,
                text=True,
                cwd=HERE,
            )
            self.assertEqual(cp.returncode, 0, cp.stderr)
            names = {f"{n[0]}.wav" for n in CASES}
            files = set(os.listdir(d))
            self.assertTrue(names.issubset(files), f"缺失 {names - files}")
            with open(f"{d}/chords_progression.truth.json", encoding="utf-8") as f:
                t = json.load(f)
            self.assertEqual(t["meter"], [4, 4])
            self.assertEqual(t["bpm"], 120)


if __name__ == "__main__":
    unittest.main()