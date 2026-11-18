"""note 匹配：音高相同 + onset 差 ≤ tol 的贪心 1-1 匹配。"""
from __future__ import annotations


def match(detected, truth, onset_tol=0.06):
    """detected: list[dict{onset,offset,midi}] ; truth: list[[midi, onset, dur]]
    返回包含 tp/fp/fn/P/R/F1/onset_err/dur_err 的 dict。"""
    used = set()
    tp_info = []
    for t_midi, t_onset, t_dur in truth:
        best, bestd = None, 1e9
        for i, n in enumerate(detected):
            if i in used or n["midi"] != t_midi:
                continue
            d = abs(n["onset"] - t_onset)
            if d < bestd:
                best, bestd = i, d
        if best is not None and bestd <= onset_tol:
            used.add(best)
            tp_info.append(
                (
                    t_midi,
                    bestd,
                    abs(detected[best]["offset"] - detected[best]["onset"]) - t_dur,
                )
            )
    tp = len(tp_info)
    fp = len(detected) - tp
    fn = len(truth) - tp
    P = tp / len(detected) if detected else 0.0
    R = tp / len(truth) if truth else 0.0
    F1 = 2 * P * R / (P + R) if (P + R) else 0.0
    onset_err = sum(x[1] for x in tp_info) / tp if tp else 0.0
    dur_err = sum(abs(x[2]) for x in tp_info) / tp if tp else 0.0
    return {
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "P": P,
        "R": R,
        "F1": F1,
        "onset_err": onset_err,
        "dur_err": dur_err,
    }