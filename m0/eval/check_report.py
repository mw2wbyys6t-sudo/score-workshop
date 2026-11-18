# 校验报告与 CSV 的存在性与结构一致性。
# 用法：PYTHONUTF8=1 python m0/eval/check_report.py <transcribe_csv> <report_md>
import os
import sys

csv_path = sys.argv[1]
report_path = sys.argv[2]
assert os.path.exists(csv_path), f"missing {csv_path}"
lines = open(csv_path, encoding="utf-8-sig").readlines()
assert len(lines) > 1, "CSV 只有表头，无数据"
abc = open(report_path, encoding="utf-8").read()
assert ("待 Task 7" in abc) or ("自采录音" in abc), "报告缺自采录音段落"
# 报告必须引用真实指标关键词
for kw in ["F1", "onset", "拍号"]:
    assert kw in abc, f"报告缺关键指标 {kw}"
print(f"OK: csv {len(lines)-1} 数据行；报告结构正确")