import json, re, sys

truth = json.load(open('F:/tmp/btprobe/truth_beat.json', encoding='utf-8'))
tb_truth = truth['beats']
td_truth = truth['downbeats']


def match(det, tru, tol=0.07):
    used = set()
    tp = []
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
            tp.append(bd)
    P = len(tp) / len(det) if det else 0.0
    R = len(tp) / len(tru) if tru else 0.0
    F1 = 2 * P * R / (P + R) if (P + R) else 0.0
    return dict(tp=len(tp), fp=len(det) - len(tp), fn=len(tru) - len(tp),
                P=P, R=R, F1=F1, max_err=max(tp) if tp else 0.0,
                fp_times=[round(d, 3) for i, d in enumerate(det) if i not in used])


def report(label, path):
    log = open(path, encoding='utf-8').read()
    beats = [float(m) for m in re.findall(r'(?m)^BEAT idx=\d+ time=([\d.]+)', log)]
    downs = [float(m) for m in re.findall(r'(?m)^DOWNBEAT idx=\d+ time=([\d.]+)', log)]
    tim = re.search(r'TIMING model=(\S+) model_load=(\S+) analyze=(\S+)', log)
    print(f'=== {label} ===')
    print(f'  model={tim.group(1)}  load={tim.group(2)}  analyze={tim.group(3)}')
    for name, det, tru in [('beats', beats, tb_truth), ('downbeats', downs, td_truth)]:
        r = match(det, tru)
        print(f'  {name:10s} detected={len(det):3d}  TP={r["tp"]:3d} FP={r["fp"]:2d} FN={r["fn"]:2d}  '
              f'P={r["P"]:.3f} R={r["R"]:.3f} F1={r["F1"]:.3f}  max_err={r["max_err"]*1000:.0f}ms')
        if r['fp_times']:
            print(f'             FP times: {r["fp_times"]}')
    # errors for the first differing beats
    errs = [(i, tb_truth[i], beats[i]) for i in range(min(len(tb_truth), len(beats)))
            if abs(tb_truth[i] - beats[i]) > 0.001]
    if errs:
        print('  beat drifts: ' + ', '.join(f'#{i}:{a:.2f}->{b:.2f}' for i, a, b in errs))
    print()


report('小模型 10MB (beat_this_small.onnx)', 'F:/tmp/bt-run.log')
report('全精度 83MB (beat_this.onnx)', 'F:/tmp/bt-run-large.log')
