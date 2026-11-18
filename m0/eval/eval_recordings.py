"""真实录音评测：对 m0/recordings/ 下每段 wav + 对应 .truth.csv 跑 m0cli，输出指标。
用法：PYTHONUTF8=1 python m0/eval/eval_recordings.py <recordings_dir> <m0cli_bin> <out_csv>
标注 CSV 列：clip,time_est,midi,dur_est,note
"""
from __future__ import annotations

import csv
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from notematch import match


def load_truth(csv_path):
    out = []
    with open(csv_path, encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            out.append([int(row["midi"]), float(row["time_est"]), float(row["dur_est"])])
    return out


def main(rec_dir, cli_bin, out_csv):
    rows = []
    for name in sorted(os.listdir(rec_dir)):
        if not name.endswith(".wav"):
            continue
        base = name[:-4]
        truth_csv = os.path.join(rec_dir, base + ".truth.csv")
        if not os.path.exists(truth_csv):
            print("SKIP (no truth):", name)
            continue
        truth = load_truth(truth_csv)
        cp = subprocess.run(
            [cli_bin, "transcribe", os.path.join(rec_dir, name), "0.45", "30"],
            capture_output=True,
            text=True,
        )
        if cp.returncode != 0:
            print("ERROR", name, cp.stderr[-400:])
            continue
        det = [json.loads(l) for l in cp.stdout.splitlines() if l.startswith("{")]
        r = match(det, truth)
        rows.append(
            [
                name,
                len(truth),
                len(det),
                r["tp"],
                r["fp"],
                r["fn"],
                round(r["P"], 3),
                round(r["R"], 3),
                round(r["F1"], 3),
                round(r["onset_err"] * 1000, 1),
            ]
        )
        print(
            f"{name}: F1={r['F1']:.3f} P={r['P']:.3f} R={r['R']:.3f} "
            f"onset={r['onset_err']*1000:.1f}ms"
        )
    os.makedirs(os.path.dirname(out_csv) or ".", exist_ok=True)
    with open(out_csv, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["clip", "n_truth", "n_det", "tp", "fp", "fn", "P", "R", "F1", "onset_ms"])
        w.writerows(rows)
    if rows:
        med = sorted(r[8] for r in rows)[len(rows) // 2]
        print(f"MEDIAN F1 = {med:.3f} ({len(rows)} clips)")
    else:
        print("没有可评测的录音（需 .wav + 同名 .truth.csv）。见 m0/recordings/README.md")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3])