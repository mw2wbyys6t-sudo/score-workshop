"""对每个 case 跑 m0cli beats，比对 truth 的 beats/downbeats/meter。
用法：PYTHONUTF8=1 python m0/eval/beat_scan.py <corpus_dir> <m0cli_bin> <models_dir> <out_csv>
"""
from __future__ import annotations

import csv
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_beatmatch import beat_match


def run_cli(bin_path, wav, models_dir):
    cp = subprocess.run([bin_path, "beats", wav, models_dir], capture_output=True, text=True)
    if cp.returncode != 0:
        raise RuntimeError(f"m0cli beats failed on {wav}: {cp.stderr[-500:]}")
    return json.loads(cp.stdout.strip().splitlines()[0])


def main(corpus_dir, cli_bin, models_dir, out_csv):
    cases = sorted(
        set(f[: -len(".truth.json")] for f in os.listdir(corpus_dir) if f.endswith(".truth.json"))
    )
    rows = []
    for case in cases:
        truth = json.load(open(f"{corpus_dir}/{case}.truth.json", encoding="utf-8"))
        try:
            det = run_cli(cli_bin, f"{corpus_dir}/{case}.wav", models_dir)
        except RuntimeError as e:
            print("SKIP", case, e)
            continue
        b = beat_match(det["beats"], truth["beats"])
        d = beat_match(det["downbeats"], truth["downbeats"])
        meter_ok = det["beats_per_bar"] == truth["meter"][0]
        rows.append(
            [
                case,
                len(det["beats"]),
                len(det["downbeats"]),
                b["tp"],
                b["fp"],
                b["fn"],
                round(b["F1"], 3),
                d["tp"],
                d["fp"],
                d["fn"],
                round(d["F1"], 3),
                det["beats_per_bar"],
                truth["meter"][0],
                meter_ok,
            ]
        )
    os.makedirs(os.path.dirname(out_csv) or ".", exist_ok=True)
    with open(out_csv, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(
            [
                "case",
                "n_beats",
                "n_down",
                "b_tp",
                "b_fp",
                "b_fn",
                "b_F1",
                "d_tp",
                "d_fp",
                "d_fn",
                "d_F1",
                "det_meter",
                "truth_meter",
                "meter_ok",
            ]
        )
        w.writerows(rows)
    for r in rows:
        print(
            f"{r[0]:22s} beatF1={r[6]:.3f} downF1={r[10]:.3f} "
            f"meter={'OK' if r[13] else 'WRONG (det %s want %s)' % (r[11], r[12])}"
        )


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4])