"""Per-speaker check: each close mic (Con1..3) vs the annotated activity of its speaker. Mic -> speaker is the best-correlating pair.
Prints lag at peak (s) for the whole file and in thirds, and corr at 0 vs the corr at +-1 s shifted. Positive lag = audio later than annotation."""
import json, os, numpy as np, soundfile as sf, soxr
from scipy.signal import correlate
RUN = os.path.expanduser("~/_REPOS/scr-1355-run")
def env(x):
    n = len(x) // 160
    return np.log(np.sqrt((x[: n * 160].astype(np.float64).reshape(n, 160) ** 2).mean(1)) + 1e-5)
zs = lambda a: (a - a.mean()) / (a.std() + 1e-9)
def lagcorr(a, b, maxlag=300):
    c = correlate(zs(b), zs(a), mode="full", method="fft") / len(a); mid = len(a) - 1
    seg = c[mid - maxlag: mid + maxlag + 1]; i = int(seg.argmax())
    return (i - maxlag) / 100, float(seg[i]), float(seg[maxlag]), float(seg[maxlag - 100]), float(seg[maxlag + 100])
res = {}
for l in map(json.loads, open(f"{RUN}/data/testset.th.jsonl")):
    sid = l["id"]; segs = {}
    for p in (q.split() for q in open(l["rttm"])): segs.setdefault(p[7], []).append((float(p[3]), float(p[3]) + float(p[4])))
    envs = {}
    for m in ("Con1", "Con2", "Con3"):
        x = sf.read(f"{RUN}/data/lotus-wav-raw/{sid}_{m}.wav", dtype="float32", always_2d=True)[0].mean(1)
        envs[m] = env(soxr.resample(x, 24000, 16000).astype(np.float32))
    acts = {}
    for s, sg in segs.items():
        a = np.zeros(len(envs["Con1"]))
        for b0, b1 in sg:
            if b1 - b0 > 0: a[int(b0 * 100): int(b1 * 100)] = 1
        acts[s] = a
    # only utterances with a single speaker count as that speaker's activity: rebuild from rttm segments that are not shared
    out = {}
    for m, e in envs.items():
        best = max(acts, key=lambda s: lagcorr(acts[s], e)[2])
        w = lagcorr(acts[best], e); th = [lagcorr(acts[best][k * len(e) // 3:(k + 1) * len(e) // 3], e[k * len(e) // 3:(k + 1) * len(e) // 3])[0] for k in range(3)]
        out[m] = dict(speaker=best, lag_s=w[0], corr_peak=round(w[1], 3), corr_0=round(w[2], 3), corr_minus1s=round(w[3], 3), corr_plus1s=round(w[4], 3), lag_thirds=th)
    res[sid] = out; print(sid, json.dumps(out), flush=True)
json.dump(res, open(f"{RUN}/data/th-align2.json", "w"), indent=1)
