import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from notematch import match


class NoteMatchTest(unittest.TestCase):
    def test_perfect(self):
        det = [
            {"onset": 0.01, "offset": 1.0, "midi": 60},
            {"onset": 1.01, "offset": 2.0, "midi": 64},
        ]
        tru = [[60, 0.0, 1.0], [64, 1.0, 1.0]]
        r = match(det, tru)
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (2, 0, 0))
        self.assertEqual(r["F1"], 1.0)

    def test_octave_ghost_counts_as_fp(self):
        det = [
            {"onset": 0.0, "offset": 1.0, "midi": 60},
            {"onset": 0.0, "offset": 0.3, "midi": 72},
        ]
        tru = [[60, 0.0, 1.0]]
        r = match(det, tru)
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (1, 1, 0))

    def test_onset_gt_tol_counts_as_fn_and_fp(self):
        det = [{"onset": 0.3, "offset": 1.0, "midi": 60}]
        tru = [[60, 0.0, 1.0]]
        r = match(det, tru, onset_tol=0.06)
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (0, 1, 1))

    def test_duplicated_truth_note_same_pitch_one_to_one(self):
        # 同音高 + 同 onset 的两个真值音，探测结果只有一个 → fn=1
        det = [{"onset": 0.0, "offset": 2.0, "midi": 60}]
        tru = [[60, 0.0, 1.0], [60, 0.0, 1.0]]
        r = match(det, tru)
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (1, 0, 1))


if __name__ == "__main__":
    unittest.main()