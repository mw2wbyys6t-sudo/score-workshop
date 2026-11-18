"""一键全量：语料 → 扫描 → 汇总报告。用法：
PYTHONUTF8=1 python m0/eval/run_all.py [models_dir]
"""
from __future__ import annotations

import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MODELS = sys.argv[1] if len(sys.argv) > 1 else f"{ROOT}/models"
CORPUS = f"{ROOT}/m0/corpus/out"
REPORTS = f"{ROOT}/m0/reports"
CLI = f"{ROOT}/target/release/m0cli.exe"


def sh(*args):
    cp = subprocess.run([sys.executable, *args], capture_output=True, text=True)
    if cp.returncode != 0:
        print(cp.stderr[-1200:])
        raise SystemExit(1)
    return cp.stdout


def main():
    os.makedirs(REPORTS, exist_ok=True)
    out1 = sh(f"{ROOT}/m0/corpus/generate.py", CORPUS)
    print(out1)
    out2 = sh(f"{ROOT}/m0/eval/transcribe_scan.py", CORPUS, CLI, f"{REPORTS}/transcribe_scan.csv")
    out3 = sh(f"{ROOT}/m0/eval/beat_scan.py", CORPUS, CLI, MODELS, f"{REPORTS}/beat_scan.csv")
    print(out2)
    print(out3)
    print("Wrote reports under", REPORTS)


if __name__ == "__main__":
    main()