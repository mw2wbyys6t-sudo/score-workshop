import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def beat_match(det, tru, tol=0.07):
    used = set()
    tp = 0
    for t in tru:
        best, bd = None, 1e9
        for i, d in enumerate(det):
            if i in used:
                continue
            e = abs(d - t)
            if e < bd:
                best, bd = i, e
        if best is not None and bd <= tol:
            used.add(best)
            tp += 1
    fp = len(det) - tp
    fn = len(tru) - tp
    P = tp / len(det) if det else 0.0
    R = tp / len(tru) if tru else 0.0
    F1 = 2 * P * R / (P + R) if (P + R) else 0.0
    return dict(tp=tp, fp=fp, fn=fn, P=P, R=R, F1=F1)


class BeatMatchTest(unittest.TestCase):
    def test_exact_grid(self):
        det = [i * 0.5 for i in range(8)]
        tru = [i * 0.5 for i in range(8)]
        r = beat_match(det, tru)
        self.assertEqual(r["F1"], 1.0)

    def test_20ms_drift_still_matches(self):
        det = [round(i * 0.5 + 0.02, 3) for i in range(8)]
        tru = [i * 0.5 for i in range(8)]
        self.assertEqual(beat_match(det, tru)["tp"], 8)

    def test_eof_extra_beat_is_fp(self):
        det = [0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.04]
        tru = [i * 0.5 for i in range(8)]
        r = beat_match(det, tru)
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (8, 1, 0))


if __name__ == "__main__":
    unittest.main()