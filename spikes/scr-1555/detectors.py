"""SCR-1555 detectors: find the places where a model may have dropped or mis-heard words. Sites go to core.sites_path.

  D-gap    voice with no word (timed words; Whisper's times are borrowed from Parakeet) and the per-piece thin rule
  D-conf   token confidence (Parakeet's log_probs; Whisper's from the onnxruntime port in whisper_conf.py)
  D-agree  the other model hears something different or something where this one has nothing
  D-label  Whisper's own [label] / (label) text
  union    best variant of each, per model

python detectors.py            builds every site file for all five meetings, scores A/B/C pooled, picks the defaults,
                               scores the held-out pair with them frozen, writes sites/detector_table.md and defaults.json
"""
import difflib, json, re, sys
from pathlib import Path

import numpy as np

import core
from core import common
import again

RUN = core.RUN
MEETS = core.TUNE + core.HELDOUT
MODELS = core.MODELS
WORDS = core.WORDS
LABEL = re.compile(r"[\[(][^\])]*[\])]?")
THRESH = (-0.1, -0.3, -0.5, -1.0, -2.0)
WCONF = RUN / "whisper-conf"


# ------------------------------------------------------------------ shared data
_cache = {}


def data(m):
    if m in _cache:
        return _cache[m]
    row = core.meetings()[m]
    x = common.load_audio(row["audio"])
    d = {"x": x, "voice": again.Voice(x), "minutes": row["duration_s"] / 60}
    d["pieces"] = {md: core.capture(m, md)["pieces"] for md in MODELS}
    d["tw"] = {md: core.timed_words(m, md) for md in MODELS}
    d["events"] = {md: core.error_events_timed(m, md) for md in MODELS}
    _cache[m] = d
    return d


def vad_voice(m):
    d = data(m)
    if "vad" not in d:
        import vad
        tot = np.zeros(len(d["x"]) + 1, np.float32)
        mark = np.zeros(len(d["x"]) + 1, np.int8)
        for a, b, _ in vad.detect(d["x"], 300):
            mark[a:b] = 1
        cum = np.concatenate([[0], np.cumsum(mark[:-1], dtype=np.int64)])

        class V:
            def between(self, s, e):
                a, b = (min(len(d["x"]), max(0, int(t * common.RATE))) for t in (s, e))
                return float(cum[b] - cum[a]) / common.RATE
        d["vad"] = V()
    return d["vad"]


def save(det, var, m, md, sites):
    p = core.sites_path(det, var, m, md)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(sites))


# ------------------------------------------------------------------ D-gap
def gaps_of(piece, words):
    """[(after, t0, t1)]: every stretch between neighbouring words and at both ends of the piece."""
    if not words:
        return [(-1, piece["start"], piece["end"])]
    out = [(-1, piece["start"], words[0][1])]
    out += [(k, words[k][2], words[k + 1][1]) for k in range(len(words) - 1)]
    out.append((len(words) - 1, words[-1][2], piece["end"]))
    return out


def gap_sites(m, md, min_gap, share, voice):
    sites = []
    for k, (p, ws) in enumerate(zip(data(m)["pieces"][md], data(m)["tw"][md])):
        for after, t0, t1 in gaps_of(p, ws):
            if t1 - t0 < min_gap:
                continue
            v = voice.between(t0, t1)
            if v >= share * (t1 - t0):
                sites.append({"piece": k, "t0": t0, "t1": t1, "kind": "gap", "after": after, "score": round(v, 3)})
    return sites


def thin_sites(m, md, ratio, least=again.MIN_VOICE_S):
    """The app's thin rule (voice seconds vs word count) per piece; the site is the piece's most voiced stretch without words."""
    d = data(m)
    sites = []
    for k, (p, ws) in enumerate(zip(d["pieces"][md], d["tw"][md])):
        v = again.voice_seconds(d["x"][p["a"]:p["b"]])
        if v < least or len(ws) >= ratio * v:
            continue
        best = max(gaps_of(p, ws), key=lambda g: d["voice"].between(g[1], g[2]))
        sites.append({"piece": k, "t0": best[1], "t1": best[2], "kind": "gap", "after": best[0],
                      "score": round(v - len(ws) / ratio, 3)})
    return sites


GAP_VARIANTS = [(g, s, vv) for vv in ("rms",) for g in (0.3, 0.5, 0.8) for s in (0.3, 0.5)]
THIN_VARIANTS = (1.0, 1.5, 2.0)


def gap_name(g, s, vv):
    return f"g{g}s{s}" + ("v" if vv == "vad" else "")


def build_gap(m):
    d = data(m)
    for md in MODELS:
        for g, s, vv in GAP_VARIANTS:
            voice = d["voice"] if vv == "rms" else vad_voice(m)
            save("D-gap", gap_name(g, s, vv), m, md, gap_sites(m, md, g, s, voice))
        for r in THIN_VARIANTS:
            save("D-gap", f"thin{r}", m, md, thin_sites(m, md, r))


# ------------------------------------------------------------------ D-conf
def parakeet_conf(p):
    """[(min lp, mean lp)] per scorer token of the piece, in core.parakeet_words order; None without log probs."""
    lp = p.get("log_probs")
    if not lp:
        return None
    words = []
    for k, t in enumerate(p["tokens"]):
        if words and not (t.startswith(" ") or t.startswith("▁")):
            words[-1][0] += t
            words[-1][1].append(lp[k])
        else:
            words.append([t, [lp[k]]])
    out = []
    for w, v in words:
        for _ in WORDS.findall(w.lower()):
            out.append((min(v), sum(v) / len(v)))
    return out


def whisper_conf_words(m, k):
    """Per word of timed_words(m, whisper)[k]: (min lp, mean lp) from the port, or None where no port word aligns.
    Returns (list or None if the piece has no port result, aligned count, word count, text equal)."""
    c = whisper_conf_cache(m)
    r = c.get(str(k))
    ws = data(m)["tw"]["whisper-small"][k]
    if r is None:
        return None, 0, len(ws), None
    words = []
    for t, v in zip(r["tokens"], r["log_probs"]):
        if words and not t.startswith(" "):
            words[-1][0] += t
            words[-1][1].append(v)
        else:
            words.append([t, [v]])
    ptoks, pconf = [], []
    for w, v in words:
        for tok in WORDS.findall(core.MARKER.sub(" ", w).lower()):
            ptoks.append(tok)
            pconf.append((min(v), sum(v) / len(v)))
    out = [None] * len(ws)
    for blk in difflib.SequenceMatcher(None, [w[0] for w in ws], ptoks, autojunk=False).get_matching_blocks():
        for i in range(blk.size):
            out[blk.a + i] = pconf[blk.b + i]
    return out, sum(o is not None for o in out), len(ws), r["same"]


_wc = {}


def whisper_conf_cache(m):
    if m not in _wc:
        p = WCONF / f"{m}.json"
        _wc[m] = json.loads(p.read_text())["pieces"] if p.exists() else {}
    return _wc[m]


def whisper_conf_ready(m):
    return len(whisper_conf_cache(m)) == len(data(m)["pieces"]["whisper-small"])


def conf_sites(m, md, thr, which):
    sites = []
    for k, ws in enumerate(data(m)["tw"][md]):
        if md == "parakeet":
            conf = parakeet_conf(data(m)["pieces"][md][k])
            if conf is not None and len(conf) != len(ws):
                conf = None
        else:
            conf = whisper_conf_words(m, k)[0]
        if conf is None:
            continue
        for i, (w, c) in enumerate(zip(ws, conf)):
            if c is None:
                continue
            v = c[which]
            if v < thr:
                sites.append({"piece": k, "t0": w[1], "t1": w[2], "kind": "word", "word": i, "score": round(-v, 3)})
    return sites


def build_conf(m):
    for md in MODELS:
        if md == "whisper-small" and not whisper_conf_ready(m):
            print("  whisper conf not ready for", m)
            continue
        for which, nm in ((0, "min"), (1, "mean")):
            for thr in THRESH:
                save("D-conf", f"{nm}{thr}", m, md, conf_sites(m, md, thr, which))


# ------------------------------------------------------------------ D-agree
def agree_sites(m, md, min_size):
    other = [x for x in MODELS if x != md][0]
    sites = []
    for k, (a, b) in enumerate(zip(data(m)["tw"][md], data(m)["tw"][other])):
        for op, a1, a2, b1, b2 in difflib.SequenceMatcher(None, [w[0] for w in a], [w[0] for w in b], autojunk=False).get_opcodes():
            if op == "equal" or max(a2 - a1, b2 - b1) < min_size:
                continue
            if op == "replace":
                for i in range(a1, a2):
                    sites.append({"piece": k, "t0": a[i][1], "t1": a[i][2], "kind": "word", "word": i, "score": b2 - b1})
            elif op == "insert":  # the other model has words, this one has none
                t0, t1 = b[b1][1], b[b2 - 1][2]
                sites.append({"piece": k, "t0": t0, "t1": t1, "kind": "gap", "after": a1 - 1, "score": b2 - b1})
    return sites


def build_agree(m):
    for md in MODELS:
        save("D-agree", "all", m, md, agree_sites(m, md, 1))
        save("D-agree", "ge2", m, md, agree_sites(m, md, 2))


# ------------------------------------------------------------------ D-label
def label_sites(m, mode):
    md = "whisper-small"
    sites = []
    for k, (p, ws) in enumerate(zip(data(m)["pieces"][md], data(m)["tw"][md])):
        text = p["text"]
        labs = list(LABEL.finditer(text))
        if not labs:
            continue
        rest = LABEL.sub(" ", text)
        only = not WORDS.findall(rest.lower())
        if (mode == "only" and not only) or (mode == "inline" and only):
            continue
        if only:
            sites.append({"piece": k, "t0": p["start"], "t1": p["end"], "kind": "word", "word": 0, "score": float(len(labs))})
            continue
        for mt in labs:
            before = len(WORDS.findall(core.MARKER.sub(" ", text[:mt.start()]).lower()))
            n = len(WORDS.findall(mt.group().lower()))
            if before >= len(ws):
                continue
            hi = min(len(ws) - 1, before + max(n, 1) - 1)
            sites.append({"piece": k, "t0": ws[before][1], "t1": ws[hi][2], "kind": "word", "word": before, "score": float(n)})
    return sites


def build_label(m):
    for mode in ("all", "inline", "only"):
        save("D-label", mode, m, "whisper-small", label_sites(m, mode))


# ------------------------------------------------------------------ scoring and tables
def load_sites(det, var, m, md):
    p = core.sites_path(det, var, m, md)
    return json.loads(p.read_text()) if p.exists() else None


def score_one(det, var, m, md):
    s = load_sites(det, var, m, md)
    if s is None:
        return None
    return core.detector_score(data(m)["events"][md], s, data(m)["minutes"])


def pool(rows):
    rows = [r for r in rows if r is not None]
    if not rows:
        return None
    n = sum(r["sites"] for r in rows)
    out = {"sites": n, "minutes": sum(r["sites"] / r["per_min"] if r["per_min"] else 0 for r in rows)}
    out["per_min"] = n / max(1e-9, sum(r["sites"] / r["per_min"] for r in rows if r["per_min"])) if n else 0.0
    out["precision"] = sum(r["precision"] * r["sites"] for r in rows) / max(1, n)
    for k in ("del", "sub", "ins"):
        w = sum(r[f"{k}_words"] for r in rows)
        out[f"recall_{k}"] = sum(r[f"recall_{k}"] * r[f"{k}_words"] for r in rows) / max(1, w)
        out[f"{k}_words"] = w
    ds = out["del_words"] + out["sub_words"]
    out["recall_ds"] = (out["recall_del"] * out["del_words"] + out["recall_sub"] * out["sub_words"]) / max(1, ds)
    p_, r_ = out["precision"], out["recall_ds"]
    out["f1"] = 2 * p_ * r_ / (p_ + r_) if p_ + r_ else 0.0
    return out


def pooled(det, var, md, meetings):
    rows = [score_one(det, var, m, md) for m in meetings]
    if any(r is None for r in rows):
        return None
    return pool(rows)


def variants(det, md):
    base = RUN / "sites" / det
    return sorted(v.name for v in base.iterdir() if any(base.glob(f"{v.name}/*__{md}.json"))) if base.exists() else []


def choose(det, md):
    cand = {v: pooled(det, v, md, core.TUNE) for v in variants(det, md)}
    cand = {v: r for v, r in cand.items() if r and r["sites"]}
    if not cand:
        return None, cand
    good = {v: r for v, r in cand.items() if r["precision"] >= 0.5}
    if good:
        return max(good, key=lambda v: good[v]["recall_ds"]), cand
    return max(cand, key=lambda v: cand[v]["f1"]), cand


def row(det, var, md, r):
    return (f"| {det} | {var} | {md} | {r['sites']} | {r['per_min']:.2f} | {r['precision']:.3f} | {r['recall_del']:.3f} | "
            f"{r['recall_sub']:.3f} | {r['recall_ins']:.3f} |")


HEAD = ("| detector | variant | model | sites | sites/min | precision | recall del | recall sub | recall ins |\n"
        "|---|---|---|---|---|---|---|---|---|")


def build_union(defaults, meetings):
    for md in MODELS:
        for m in meetings:
            sites = []
            for det in ("D-gap", "D-conf", "D-agree", "D-label"):
                v = defaults.get(det, {}).get(md)
                s = load_sites(det, v, m, md) if v else None
                for x in s or []:
                    sites.append({**x, "detector": det})
            save("union", "best", m, md, sites)


def label_real_word_rate(meetings):
    """Of label sites, how often a Plaud word sits in the site's time span (the label hid speech)."""
    out = {}
    for var in ("all", "inline", "only"):
        n = hit = 0
        for m in meetings:
            ref, rt = core.ref_tokens(core.reference(m, "plaud"))
            rt = np.array(rt)
            for s in load_sites("D-label", var, m, "whisper-small") or []:
                n += 1
                hit += bool(((rt >= s["t0"]) & (rt <= s["t1"])).any())
        out[var] = (hit, n)
    return out


def main():
    force = "--force" in sys.argv
    for m in MEETS:
        print("build", m, flush=True)
        if force or not core.sites_path("D-gap", "thin1.0", m, "parakeet").exists():
            build_gap(m)
        build_conf(m)
        build_agree(m)
        build_label(m)
    lines = ["## A/B/C pooled, every variant", "", HEAD]
    defaults = {}
    for det in ("D-gap", "D-conf", "D-agree", "D-label"):
        for md in MODELS:
            best, cand = choose(det, md)
            for v, r in cand.items():
                lines.append(row(det, v + (" *" if v == best else ""), md, r))
            if best:
                defaults.setdefault(det, {})[md] = best
    (RUN / "sites").mkdir(exist_ok=True)
    (RUN / "sites" / "defaults.json").write_text(json.dumps(defaults, indent=1))
    build_union(defaults, MEETS)
    lines += ["", "## Union of the defaults, A/B/C pooled", "", HEAD]
    for md in MODELS:
        r = pooled("union", "best", md, core.TUNE)
        if r:
            lines.append(row("union", "best", md, r))
    lines += ["", "## Held-out (H1602+H1701 pooled), defaults frozen from A/B/C", "", HEAD]
    for det in ("D-gap", "D-conf", "D-agree", "D-label"):
        for md in MODELS:
            v = defaults.get(det, {}).get(md)
            r = v and pooled(det, v, md, core.HELDOUT)
            if r:
                lines.append(row(det, v, md, r))
    for md in MODELS:
        r = pooled("union", "best", md, core.HELDOUT)
        if r:
            lines.append(row("union", "best", md, r))
    lab = label_real_word_rate(core.TUNE)
    lines += ["", "D-label: sites with a Plaud word inside the site (A/B/C): " + ", ".join(f"{k} {a}/{b}" for k, (a, b) in lab.items())]
    wc = []
    for m in MEETS:
        if whisper_conf_ready(m):
            tot = al = same = pcs = 0
            for k in range(len(data(m)["pieces"]["whisper-small"])):
                c, a, n, eq = whisper_conf_words(m, k)
                tot += n; al += a; same += bool(eq); pcs += 1
            wc.append(f"{m}: pieces text-equal {same}/{pcs}, words aligned {al}/{tot}")
    lines += ["", "Whisper port: " + "; ".join(wc)]
    (RUN / "sites" / "detector_table.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
