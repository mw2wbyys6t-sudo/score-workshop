"""对每个 case × 每组参数跑 m0cli transcribe，输出 CSV 与最优组。
用法：PYTHONUTF8=1 python m0/eval/transcribe_scan.py <corpus_dir> <m0cli_bin> <out_csv>
"""
from __future__ import annotations

import csv
import json
import os
import subprocess
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from notematch import match

AMPS = [0.30, 0.35, 0.40, 0.45, 0.50, 0.55, 0.60]
MERGES = [0, 30, 50, 100]


def run_cli(bin_path, wav, amp, merge_ms):
    cp = subprocess.run(
        [bin_path, "transcribe", wav, str(amp), str(merge_ms)],
        capture_output=True,
        text=True,
    )
    if cp.returncode != 0:
        raise RuntimeError(f"m0cli failed on {wav}: {cp.stderr[-500:]}")
    notes = []
    for line in cp.stdout.splitlines():
        if line.startswith("{"):
            notes.append(json.loads(line))
    return notes


def main(corpus_dir, cli_bin, out_csv):
    cases = sorted(set(f[: -len(".truth.json")] for f in os.listdir(corpus_dir) if f.endswith(".truth.json")))
    rows = []
    for case in cases:
        truth = json.load(open(f"{corpus_dir}/{case}.truth.json", encoding="utf-8"))["notes"]
        wav = f"{corpus_dir}/{case}.wav"
        for amp in AMPS:
            for merge in MERGES:
                det = run_cli(cli_bin, wav, amp, merge)
                r = match(det, truth)
                rows.append(
                    [
                        case,
                        amp,
                        merge,
                        len(det),
                        r["tp"],
                        r["fp"],
                        r["fn"],
                        round(r["P"], 4),
                        round(r["R"], 4),
                        round(r["F1"], 4),
                        round(r["onset_err"] * 1000, 1),
                        round(r["dur_err"] * 1000, 1),
                    ]
                )
    os.makedirs(os.path.dirname(out_csv) or ".", exist_ok=True)
    with open(out_csv, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(
            ["case", "amp", "merge_ms", "n_det", "tp", "fp", "fn", "P", "R", "F1", "onset_ms", "dur_ms"]
        )
        w.writerows(rows)
    best = max(rows, key=lambda r: r[9])
    print(
        f"BEST group: case={best[0]} amp={best[1]} merge={best[2]} "
        f"F1={best[9]} P={best[7]} R={best[8]}"
    )
    agg = defaultdict(list)
    for r in rows:
        agg[(r[1], r[2])].append(r[9])
    for (amp, merge), f1s in sorted(agg.items(), key=lambda kv: -sum(kv[1]) / len(kv[1])):
        med = sorted(f1s)[len(f1s) // 2]
        print(f"  group amp={amp} merge={merge}: median F1={med:.3f}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3])