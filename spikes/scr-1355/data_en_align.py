"""Check sdm audio against (a) the headset wav of the same meeting from SCR-867 and (b) a binary word-activity signal from the reference.
Cross-correlates 10 ms energy envelopes in 60 s windows at 6 points; prints lag (s, positive = sdm lags) and peak correlation.
Usage: data_en_align.py -> RUN/data/en-align.json"""
import json, os, numpy as np, soundfile as sf
from scipy.signal import correlate
RUN = os.path.expanduser("~/_REPOS/scr-1355-run"); OLD = os.path.expanduser("~/_REPOS/scr-861-spike-b")
def env(x):
    n = len(x) // 160
    e = np.sqrt((x[: n * 160].astype(np.float64).reshape(n, 160) ** 2).mean(1))
    e = np.log(e + 1e-5)
    return e
def zs(a): a = a - a.mean(); return a / (a.std() + 1e-9)
def lag(a, b, maxlag=300):  # b relative to a; returns lag frames (b later than a positive)
    c = correlate(zs(b), zs(a), mode="full", method="fft") / len(a)
    mid = len(a) - 1
    seg = c[mid - maxlag: mid + maxlag + 1]; i = int(seg.argmax())
    return (i - maxlag) / 100, float(seg[i])
res = {}
import sys
for m in (sys.argv[1:] or ["ES2004a", "IS1009a", "TS3003a", "EN2002b", "IS1009b"]):
    s = sf.read(f"{RUN}/data/en/audio/{m}.wav", dtype="float32")[0]
    hp = f"{OLD}/data/wav/{m}.wav"; h = sf.read(hp, dtype="float32")[0] if os.path.exists(hp) else None  # no headset wav for validation meetings
    es = env(s); eh = env(h) if h is not None else None
    ref = json.load(open(f"{RUN}/data/en/ref/{m}.json"))
    act = np.zeros(len(es))
    for r in ref: act[int(r["start"] * 100): int(r["end"] * 100) + 1] = 1
    out = []
    for frac in (0.05, 0.2, 0.4, 0.6, 0.8, 0.93):
        a = int(frac * len(es)); w = 6000
        if a + w > len(es): a = len(es) - w
        l1, c1 = lag(eh[a: a + w], es[a: a + w]) if h is not None else (float("nan"), float("nan"))
        # lag against words: smooth envelope of the sdm, correlate with word activity
        l2, c2 = lag(act[a: a + w], es[a: a + w])
        out.append(dict(at_s=a / 100, lag_vs_headset_s=l1, corr_headset=round(c1, 3), lag_vs_words_s=l2, corr_words=round(c2, 3)))
    corr_len = (len(s) == len(h)) if h is not None else None
    res[m] = dict(samples_equal_len=corr_len, windows=out)
    print(m, "same length as headset wav:", corr_len, len(s) / 16000, (len(h) / 16000 if h is not None else None))
    for o in out: print("  ", o)
json.dump(res, open(f"{RUN}/data/en-align" + ("-" + "-".join(sys.argv[1:]) if sys.argv[1:] else "") + ".json", "w"), indent=1)
