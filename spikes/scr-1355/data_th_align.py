"""Check LOTUSDIS annotation vs the JBL audio, and JBL vs the Con123 mic (drift between devices).
(a) per session: correlation of annotated-speech activity (from the rttm) with the JBL log-energy envelope at shifts -3..+3 s, whole file and in thirds
(b) JBL vs Con123 envelope lag in 6 windows of 60 s. Positive lag = audio later than annotation / JBL later than Con123. -> RUN/data/th-align.json"""
import json, os, numpy as np, soundfile as sf, soxr
from scipy.signal import correlate
RUN = os.path.expanduser("~/_REPOS/scr-1355-run")
def env(x):
    n = len(x) // 160
    return np.log(np.sqrt((x[: n * 160].astype(np.float64).reshape(n, 160) ** 2).mean(1)) + 1e-5)
zs = lambda a: (a - a.mean()) / (a.std() + 1e-9)
def lagcorr(a, b, maxlag):
    c = correlate(zs(b), zs(a), mode="full", method="fft") / len(a); mid = len(a) - 1
    seg = c[mid - maxlag: mid + maxlag + 1]; i = int(seg.argmax())
    return (i - maxlag) / 100, float(seg[i]), float(seg[maxlag])
res = {}
for l in map(json.loads, open(f"{RUN}/data/testset.th.jsonl")):
    sid = l["id"]
    y = sf.read(l["audio"], dtype="float32")[0]; e = env(y)
    act = np.zeros(len(e))
    for p in (q.split() for q in open(l["rttm"])): act[int(float(p[3]) * 100): int((float(p[3]) + float(p[4])) * 100)] = 1
    out = {}
    out["annotation_vs_jbl_whole"] = dict(zip(("lag_s", "corr_at_peak", "corr_at_0"), lagcorr(act, e, 300)))
    thirds = []
    for k in range(3):
        a, b = k * len(e) // 3, (k + 1) * len(e) // 3
        thirds.append(dict(zip(("lag_s", "corr_at_peak", "corr_at_0"), lagcorr(act[a:b], e[a:b], 300))))
    out["annotation_vs_jbl_thirds"] = thirds
    c = sf.read(f"{RUN}/data/lotus-wav-raw/{sid}_Con123.wav", dtype="float32")[0]
    c = soxr.resample(c, 24000, 16000).astype(np.float32); ec = env(c); w = 6000; wins = []
    for frac in (0.03, 0.2, 0.4, 0.6, 0.8, 0.95):
        a = min(int(frac * len(e)), len(e) - w)
        wins.append(dict(at_s=a / 100, **dict(zip(("lag_s", "corr_at_peak", "corr_at_0"), lagcorr(ec[a: a + w], e[a: a + w], 300)))))
    out["jbl_vs_con123"] = wins; res[sid] = out
    print(sid, json.dumps(out["annotation_vs_jbl_whole"]), [round(t["lag_s"], 2) for t in thirds], [(round(w["lag_s"], 2), round(w["corr_at_peak"], 2)) for w in wins], flush=True)
json.dump(res, open(f"{RUN}/data/th-align.json", "w"), indent=1)
