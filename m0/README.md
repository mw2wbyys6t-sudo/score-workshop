# M0 精度基线评测工作区

本目录承载 M0 阶段的评测工具链与产出，不包含产品代码。

| 子目录 | 内容 |
|---|---|
| `corpus/` | 合成语料生成器（7 个确定性 case，`synth.py` + `specs.py`） |
| `eval/` | 评测器：note F1 / beat F1 / 后处理调参 / 真实录音评测 |
| `reports/` | 结果产出：CSV 与 `m0-report.md`（*.log 不入库） |
| `recordings/` | 自采真实录音与标注（gitignored，含个人音频） |

执行入口：`PYTHONUTF8=1 python m0/eval/run_all.py <models_dir>`（见 `docs/superpowers/plans/2026-11-18-m0-transcription-baseline.md`）。