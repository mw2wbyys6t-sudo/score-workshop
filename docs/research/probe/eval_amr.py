import re, sys, json

def parse(path):
    notes = []
    for line in open(path, encoding='utf-8'):
        m = re.match(r'NOTE onset=([\d.]+) offset=([\d.]+) midi=(\d+) amp=([\d.]+)', line)
        if m:
            notes.append(dict(onset=float(m.group(1)), offset=float(m.group(2)),
                              midi=int(m.group(3)), amp=float(m.group(4))))
    return notes

def merge_same_pitch(notes, gap):
    """Merge consecutive segments of the same pitch separated by < gap seconds."""
    by = {}
    for n in notes:
        by.setdefault(n['midi'], []).append(n)
    out = []
    for midi, group in by.items():
        group.sort(key=lambda n: n['onset'])
        cur = None
        for n in group:
            if cur is not None and n['onset'] - cur['offset'] < gap:
                cur['offset'] = max(cur['offset'], n['offset'])
                cur['amp'] = max(cur['amp'], n['amp'])
            else:
                cur = dict(n)
                out.append(cur)
    out.sort(key=lambda n: (n['onset'], n['midi']))
    return out

def evaluate(detected, truth, thr, onset_tol=0.06):
    det = [n for n in detected if n['amp'] >= thr]
    used = set(); tp = []
    for t_midi, t_onset, t_dur in truth:
        best, bestd = None, 1e9
        for i, n in enumerate(det):
            if i in used or n['midi'] != t_midi:
                continue
            d = abs(n['onset'] - t_onset)
            if d < bestd:
                best, bestd = i, d
        if best is not None and bestd <= onset_tol:
            used.add(best)
            tp.append((t_midi, t_onset, det[best]['onset'], bestd, det[best]['offset']))
    fp = [n for i, n in enumerate(det) if i not in used]
    fn = [t for t in truth if not any(x[0] == t[0] and abs(x[1] - t[1]) < 1e-9 for x in tp)]
    p = len(tp) / len(det) if det else 0.0
    r = len(tp) / len(truth) if truth else 0.0
    f1 = 2 * p * r / (p + r) if (p + r) else 0.0
    oe = sum(x[3] for x in tp) / len(tp) if tp else 0.0
    dur_err = sum(abs((x[4] - x[2]) - dict((t[0], t[2]) for t in truth)[x[0]]) for x in tp) / len(tp) if tp else 0.0
    return dict(thr=thr, det=len(det), tp=len(tp), fp=len(fp), fn=len(fn),
                prec=p, rec=r, f1=f1, onset_err=oe, dur_err=dur_err,
                fp_pitches=sorted({n['midi'] for n in fp}),
                tp_detail=tp)

def sweep(detected, truth, label, merge_gap=0.05):
    print(f'=== {label} ===')
    print(f'truth={len(truth)}  raw={len(detected)}')
    for gap in [0.0, 0.05]:
        merged = merge_same_pitch(detected, gap) if gap > 0 else detected
        tag = 'raw' if gap == 0 else f'merge{gap}'
        print(f'-- {tag} --')
        print(f'{"thr":>6} {"det":>4} {"TP":>3} {"FP":>3} {"FN":>3} {"prec":>6} {"rec":>6} {"F1":>6} {"onset":>8} {"dur":>8}')
        for thr in [0.0, 0.35, 0.40, 0.42, 0.44, 0.46, 0.48, 0.50, 0.55, 0.60]:
            r = evaluate(merged, truth, thr)
            print(f'{r["thr"]:>6.2f} {r["det"]:>4} {r["tp"]:>3} {r["fp"]:>3} {r["fn"]:>3} '
                  f'{r["prec"]:>6.3f} {r["rec"]:>6.3f} {r["f1"]:>6.3f} '
                  f'{r["onset_err"]*1000:>6.1f}ms {r["dur_err"]*1000:>6.0f}ms')

if __name__ == '__main__':
    log, truthfile, label = sys.argv[1], sys.argv[2], sys.argv[3]
    detected = parse(log)
    truth = [tuple(x) for x in json.load(open(truthfile, encoding='utf-8'))]
    sweep(detected, truth, label)
