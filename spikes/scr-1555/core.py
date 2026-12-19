"""SCR-1555 core: capture each piece's decode under the `after` settings, turn pieces back into lines, score them.

Everything an arm needs goes through here, so every arm is scored the same way as SCR-1513's paired report:
lines -> the app's afterDecode (ts_driver.mjs after) -> paired.measure against the reference.

Run folder: ~/_REPOS/scr-1555-run (SCR1555_RUN). Pieces: pieces/<meeting>__<model>.json.
"""
import difflib, json, os, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "scr-1355"))

import numpy as np  # noqa: E402

import common, cutter, paired, pipeline, speakers  # noqa: E402
from phraselevel import phrase_level_db  # noqa: E402

RUN = Path(os.environ.get("SCR1555_RUN", Path.home() / "_REPOS/scr-1555-run"))
PIECES = RUN / "pieces"
# The app worktree whose afterDecode.ts scores every arm: the SCR-1513 PR (dd267fe4), as K6 shipped it.
APP_ROOT = Path(os.environ.get("SCR1555_APP", Path.home() / "_REPOS/scribeworks.1513-conductor"))
MODELS = ("whisper-small", "parakeet")
TUNE, HELDOUT = ("A", "B", "C"), ("H1602", "H1701")
CUT = {"cap_s": 15, "pause_ms": 300, "order": "turns", "window_min": 10, "cut_gain": "none", "cutter": "floor",
       "merge_gap_ms": 1000, "phrase_level": 0.06}
# SCR-1539's `after`. The app's thin retry (speech/thinRetry.ts) is Whisper only, so Parakeet's `after` has none.
AFTER = {"whisper-small": {**CUT, "retry": "whisper-thirds@2"}, "parakeet": dict(CUT)}
WORDS = paired.WORDS
# What a filler may leave in the text; removed before scoring, counted as markers.
MARKER = re.compile(r"\[(?:unclear|gap)[^\]]*\]", re.I)


def meetings():
    return {k: v for k, v in common.paired_set().items()}


def setting(model, meeting_id):
    return pipeline.expand([{"model": model, "meeting": meeting_id, **AFTER[model]}], meetings())[0]


# ---------------------------------------------------------------- capture

def capture(meeting_id, model, force=False):
    """Runs the `after` setting through the harness (decodes come from the cache when there) and keeps every piece with
    its full decode: samples, tokens, token times, the gain the model got, the line's speaker and level."""
    path = PIECES / f"{meeting_id}__{model}.json"
    if path.exists() and not force:
        return json.loads(path.read_text())
    ms = meetings()
    m, s = ms[meeting_id], setting(model, meeting_id)
    got = []
    real = pipeline.transcribe

    def spy(s_, meeting, phrases, turns, decode, level=None):
        def d(a, b):
            r = decode(a, b)
            got.append((a, b, r))
            return r
        out = real(s_, meeting, phrases, turns, d, level)
        got.append(("turns", turns))
        return out

    pipeline.transcribe = spy
    try:
        runner = pipeline.Runner(log=lambda *_: None)
        done = runner.run(s, m)
    finally:
        pipeline.transcribe = real
    turns = got.pop()[1]
    x = runner.audio.of(m)()
    pieces = []
    for a, b, r in got:
        gain = cutter.phrase_gain(x[a:b], s["phrase_level"], s.get("gain_limit"))
        pieces.append({
            "a": a, "b": b, "start": a / common.RATE, "end": b / common.RATE, "text": r["text"],
            "tokens": r["tokens"], "times": r["times"], "durations": r["durations"],
            "gain": None if gain == 1 else gain, "levelDb": phrase_level_db(x[a:b]),
            "speaker": speakers.speaker_of(a / 16, b / 16, turns),
            **({"again": r["again"]} if "again" in r else {}),
        })
    out = {"meeting": meeting_id, "model": model, "setting": s, "tag": pipeline.tag(s), "pieces": pieces,
           "duration_s": m["duration_s"], "new_decodes": done["new_decodes"],
           "decode_s_loaded": sum(p["seconds"] for p in [r for _, _, r in got])}
    common.write_json(path, out)
    return out


# ---------------------------------------------------------------- pieces <-> words

def piece_words(p, text=None):
    """[(token, t0, t1)] in absolute seconds for the scorer's tokens of one piece. Token times where the model gave them
    (Parakeet, and Whisper when `times` is filled and the text is the decoded one); otherwise spread evenly over the piece."""
    text = p["text"] if text is None else text
    toks = WORDS.findall(MARKER.sub(" ", text).lower())
    if not toks:
        return []
    if text == p["text"] and p.get("times") and len(p["times"]) == len(p["tokens"]):
        words = []  # model words: a token that starts with a space or ▁ starts a word
        for k, t in enumerate(p["tokens"]):
            t0 = p["times"][k]
            t1 = t0 + p["durations"][k] if p.get("durations") else (p["times"][k + 1] if k + 1 < len(p["tokens"]) else t0 + 0.2)
            if words and not (t.startswith(" ") or t.startswith("▁")):
                words[-1][0] += t
                words[-1][2] = max(words[-1][2], t1)
            else:
                words.append([t, t0, t1])
        out = []
        for w, t0, t1 in words:
            for tok in WORDS.findall(w.lower()):
                out.append((tok, p["start"] + t0, p["start"] + t1))
        if [o[0] for o in out] == toks:
            return out
    span = (p["end"] - p["start"]) / len(toks)
    return [(t, p["start"] + k * span, p["start"] + (k + 1) * span) for k, t in enumerate(toks)]


def lines_of(pieces, texts=None):
    """Pieces to the harness's lines (order=turns: one line per piece with text). `texts` maps piece index -> new text."""
    out = []
    for k, p in enumerate(pieces):
        text = p["text"] if texts is None or k not in texts else texts[k]
        if not text.strip():
            continue
        out.append({"start": common.js_round(p["a"] / 16) / 1000, "end": common.js_round(p["b"] / 16) / 1000,
                    "text": text, "speaker": p["speaker"], "levelDb": p["levelDb"]})
    return out


def after(lines, language="en"):
    """Lines through the app's afterDecode, then markers removed (a marker is never a word)."""
    done = paired.after(lines, language, APP_ROOT / paired.APP_AFTER)
    for l in done:
        l["markers"] = len(MARKER.findall(l["text"]))
        l["text"] = re.sub(r"\s+", " ", MARKER.sub(" ", l["text"])).strip()
    return [l for l in done if l["text"] or l["markers"]]


# ---------------------------------------------------------------- references

def reference(meeting_id, which="plaud"):
    """plaud: reference/<id>.json; whisper: reference-whisper/<id>.json; consensus: reference-consensus/<id>.json."""
    folder = {"plaud": "reference", "whisper": "reference-whisper", "consensus": "reference-consensus"}[which]
    path = common.PAIRED / folder / f"{meeting_id}.json"
    return json.loads(path.read_text()) if path.exists() else None


def ref_tokens(ref):
    toks, times = [], []
    for r in ref:
        ws = paired.tokens(r["text"])
        span = (r["end"] - r["start"]) / max(1, len(ws))
        for k, t in enumerate(ws):
            toks.append(t)
            times.append(r["start"] + (k + 0.5) * span)
    return toks, times


def split(ref, hyp):
    """Deletions, substitutions, insertions from difflib's opcodes (the same aligner as paired.measure)."""
    d = s = i = 0
    for op, a1, a2, b1, b2 in difflib.SequenceMatcher(None, ref, hyp, autojunk=False).get_opcodes():
        if op == "delete":
            d += a2 - a1
        elif op == "insert":
            i += b2 - b1
        elif op == "replace":
            n, k = a2 - a1, b2 - b1
            s += min(n, k)
            d += max(0, n - k)
            i += max(0, k - n)
    return {"del": d, "sub": s, "ins": i}


def score(meeting_id, lines, base=None):
    """One meeting. `lines` are after afterDecode. `base` (the baseline's after-lines) adds recovered, lost, added and
    invented words. Scores against plaud, and on the held-out meetings also against the Whisper reference and consensus."""
    checks = json.loads((common.PAIRED / "checks.json").read_text())
    hyp = [t for l in lines for t in paired.tokens(l["text"])]
    out = {"meeting": meeting_id, "words": len(hyp), "markers": sum(l.get("markers", 0) for l in lines)}
    for which in ("plaud", "whisper", "consensus"):
        ref = reference(meeting_id, which)
        if ref is None:
            continue
        v = paired.measure(ref, lines, checks if which == "plaud" else [], meeting_id)
        rt, _ = ref_tokens(ref)
        out[which] = {"agree_ref": v["agree_ref"], "agree_run": v["agree_run"], "ref_words": len(rt),
                      "matched_ref": round(v["agree_ref"] * len(rt)), "matched_run": round(v["agree_run"] * len(hyp)),
                      **split(rt, hyp), **({c["name"]: v[c["name"]] for c in checks} if which == "plaud" else {})}
    if base is not None:
        out["vs_base"] = changes(meeting_id, base, lines)
    return out


def changes(meeting_id, base_lines, lines):
    """Recovered: reference words matched now and not in the base. Lost: the other way. Added: run words not aligned to the
    base. Invented: added words that match neither Plaud nor (where there is one) the Whisper reference, with examples."""
    b = [t for l in base_lines for t in paired.tokens(l["text"])]
    h = [t for l in lines for t in paired.tokens(l["text"])]
    out = {}
    plaud_ref, _ = ref_tokens(reference(meeting_id, "plaud"))
    in_ref_b, _ = paired.matched(plaud_ref, b)
    in_ref_h, in_hyp_h = paired.matched(plaud_ref, h)
    out["recovered"] = sum(1 for x, y in zip(in_ref_b, in_ref_h) if y and not x)
    out["lost"] = sum(1 for x, y in zip(in_ref_b, in_ref_h) if x and not y)
    _, in_h_vs_b = paired.matched(b, h)
    added = [k for k, ok in enumerate(in_h_vs_b) if not ok]
    ok_any = list(in_hyp_h)
    w = reference(meeting_id, "whisper")
    if w is not None:
        _, in_hyp_w = paired.matched(ref_tokens(w)[0], h)
        ok_any = [x or y for x, y in zip(ok_any, in_hyp_w)]
    invented = [k for k in added if not ok_any[k]]
    out["added"], out["invented"] = len(added), len(invented)
    # A few words of context per example, never more.
    runs, prev = [], None
    for k in invented:
        if prev is not None and k == prev + 1:
            runs[-1].append(k)
        else:
            runs.append([k])
        prev = k
    out["invented_examples"] = [" ".join(h[r[0]:r[-1] + 1][:4]) for r in runs[:8]]
    return out


def pooled(rows, which="plaud"):
    """Word-weighted over meetings, like SCR-1539's pooled agreement."""
    rows = [r for r in rows if which in r]
    rw = sum(r[which]["ref_words"] for r in rows)
    hw = sum(r["words"] for r in rows)
    out = {"agree_ref": sum(r[which]["matched_ref"] for r in rows) / max(1, rw),
           "agree_run": sum(r[which]["matched_run"] for r in rows) / max(1, hw),
           **{k: sum(r[which][k] for r in rows) for k in ("del", "sub", "ins")}, "words": hw, "ref_words": rw}
    if all("vs_base" in r for r in rows):
        for k in ("recovered", "lost", "added", "invented"):
            out[k] = sum(r["vs_base"][k] for r in rows)
        out["invented_share"] = out["invented"] / max(1, out["added"])
    return out


# ---------------------------------------------------------------- error places, for detector precision and recall

def error_events(meeting_id, pieces):
    """Where the decode differs from Plaud, in time. Aligns the pieces' raw text (before afterDecode) with Plaud.
    del: Plaud words with no run word; located between the run words either side. sub: replaced run words, at their times.
    ins: run words Plaud doesn't have. Each event: {kind, t0, t1, ref_words, hyp_words}."""
    ref, _ = ref_tokens(reference(meeting_id, "plaud"))
    hw = [w for p in pieces for w in piece_words(p)]
    hyp = [w[0] for w in hw]
    ev = []
    for op, a1, a2, b1, b2 in difflib.SequenceMatcher(None, ref, hyp, autojunk=False).get_opcodes():
        if op == "equal":
            continue
        if op == "delete":
            t0 = hw[b1 - 1][2] if b1 > 0 else 0.0
            t1 = hw[b1][1] if b1 < len(hw) else t0 + 1.0
            ev.append({"kind": "del", "t0": min(t0, t1), "t1": max(t0, t1), "ref_words": a2 - a1, "hyp_words": 0})
        else:
            ev.append({"kind": "sub" if op == "replace" else "ins", "t0": hw[b1][1], "t1": hw[b2 - 1][2],
                       "ref_words": a2 - a1, "hyp_words": b2 - b1})
    return ev


def detector_score(events, sites, minutes, tol=0.3):
    """sites: [{t0, t1, ...}] in absolute seconds. A site is right when it overlaps an event (either padded by `tol`).
    Recall is over Plaud words: of the deleted words, of the substituted words."""
    ev = sorted(events, key=lambda e: e["t0"])
    starts = np.array([e["t0"] for e in ev]) if ev else np.zeros(0)

    def hits(s):
        k = int(np.searchsorted(starts, s["t1"] + 2 * tol + 30, "right"))
        return [i for i in range(max(0, k - 400), k) if ev[i]["t0"] - tol <= s["t1"] + tol and ev[i]["t1"] + tol >= s["t0"] - tol]

    covered, right = set(), 0
    for s in sites:
        h = hits(s)
        right += bool(h)
        covered.update(h)
    out = {"sites": len(sites), "per_min": len(sites) / max(1e-9, minutes), "precision": right / max(1, len(sites))}
    for kind in ("del", "sub", "ins"):
        tot = sum(e["ref_words"] if kind != "ins" else e["hyp_words"] for e in ev if e["kind"] == kind)
        got = sum(ev[i]["ref_words"] if kind != "ins" else ev[i]["hyp_words"] for i in covered if ev[i]["kind"] == kind)
        out[f"recall_{kind}"] = got / max(1, tot)
        out[f"{kind}_words"] = tot
    return out


def baseline_lines(meeting_id, model):
    return after(lines_of(capture(meeting_id, model)["pieces"]))


# ---------------------------------------------------------------- confidence and word times

def add_parakeet_logprobs(meeting_id):
    """Decodes every Parakeet piece again with sherpa 1.12.35 (same samples, same gain) and keeps ys_log_probs when the
    text is the cached decode's. Parakeet is about 0.05 s per audio second here."""
    import models
    c = capture(meeting_id, "parakeet")
    if all("log_probs" in p for p in c["pieces"]):
        return c
    rec = models.load_speech("parakeet", "en")
    x = common.load_audio(meetings()[meeting_id]["audio"])
    same = 0
    for p in c["pieces"]:
        y = x[p["a"]:p["b"]] if p["gain"] is None else x[p["a"]:p["b"]] * np.float32(p["gain"])
        st = rec.create_stream()
        st.accept_waveform(common.RATE, np.ascontiguousarray(y))
        rec.decode_stream(st)
        r = st.result
        ok = r.text.strip() == p["text"] and len(r.ys_log_probs) == len(p["tokens"])
        same += ok
        p["log_probs"] = [round(float(v), 4) for v in r.ys_log_probs] if ok else None
    c["log_probs_same_text"] = f"{same}/{len(c['pieces'])}"
    common.write_json(PIECES / f"{meeting_id}__parakeet.json", c)
    return c


def parakeet_words(p):
    """[(token, t0, t1, min log prob of its model tokens or None)] for a Parakeet piece, absolute seconds."""
    words = []
    lp = p.get("log_probs")
    for k, t in enumerate(p["tokens"]):
        t0 = p["times"][k]
        t1 = t0 + (p["durations"][k] if p["durations"] else 0.08)
        v = lp[k] if lp else None
        if words and not (t.startswith(" ") or t.startswith("▁")):
            w = words[-1]
            w[0] += t
            w[2] = max(w[2], t1)
            w[3] = None if v is None or w[3] is None else min(w[3], v)
        else:
            words.append([t, t0, t1, v])
    out = []
    for w, t0, t1, v in words:
        for tok in WORDS.findall(w.lower()):
            out.append((tok, p["start"] + t0, p["start"] + max(t1, t0 + 0.08), v))
    return out


def whisper_words(pw, pp):
    """Whisper gives no times (int8 files lack cross-attention). Each Whisper word gets the time of the Parakeet word it
    aligns with in the same piece; the rest are spread evenly between the aligned words either side."""
    toks = WORDS.findall(MARKER.sub(" ", pw["text"]).lower())
    if not toks:
        return []
    par = parakeet_words(pp)
    t = [None] * len(toks)
    for m in difflib.SequenceMatcher(None, toks, [w[0] for w in par], autojunk=False).get_matching_blocks():
        for k in range(m.size):
            t[m.a + k] = (par[m.b + k][1], par[m.b + k][2])
    out, k = [], 0
    while k < len(toks):
        if t[k] is not None:
            out.append((toks[k], *t[k], None))
            k += 1
            continue
        j = k
        while j < len(toks) and t[j] is None:
            j += 1
        lo = t[k - 1][1] if k > 0 else pw["start"]
        hi = t[j][0] if j < len(toks) else pw["end"]
        hi = max(hi, lo)
        span = (hi - lo) / (j - k)
        for i in range(k, j):
            out.append((toks[i], lo + (i - k) * span, lo + (i - k + 1) * span, None))
        k = j
    return out


def timed_words(meeting_id, model):
    """Per piece, the scorer's tokens with times (and Parakeet's confidence). Whisper's times are borrowed from Parakeet."""
    pp = capture(meeting_id, "parakeet")["pieces"]
    if model == "parakeet":
        return [parakeet_words(p) for p in pp]
    pw = capture(meeting_id, "whisper-small")["pieces"]
    return [whisper_words(a, b) for a, b in zip(pw, pp)]


def error_events_timed(meeting_id, model):
    """error_events with the timed words above (Whisper's borrowed from Parakeet)."""
    ref, _ = ref_tokens(reference(meeting_id, "plaud"))
    hw = [w for ws in timed_words(meeting_id, model) for w in ws]
    hyp = [w[0] for w in hw]
    ev = []
    for op, a1, a2, b1, b2 in difflib.SequenceMatcher(None, ref, hyp, autojunk=False).get_opcodes():
        if op == "equal":
            continue
        if op == "delete":
            t0 = hw[b1 - 1][2] if b1 > 0 else 0.0
            t1 = hw[b1][1] if b1 < len(hw) else t0 + 1.0
            ev.append({"kind": "del", "t0": min(t0, t1), "t1": max(t0, t1), "ref_words": a2 - a1, "hyp_words": 0})
        else:
            ev.append({"kind": "sub" if op == "replace" else "ins", "t0": hw[b1][1], "t1": hw[b2 - 1][2],
                       "ref_words": a2 - a1, "hyp_words": b2 - b1})
    return ev


# ---------------------------------------------------------------- arms: one place to save and read results

RESULTS = RUN / "results"


def sites_path(detector, variant, meeting_id, model):
    """Detector output: a JSON list of sites, each {piece, t0, t1, kind, after, word, score}. kind "gap": a place where
    words may be missing, between word `after` and after+1 of timed_words()[piece] (after = -1: before the first word).
    kind "word": word index `word` of that piece is suspect. t0/t1 are absolute seconds. score: higher = more suspect."""
    return RUN / "sites" / detector / variant / f"{meeting_id}__{model}.json"


def save_arm(arm, model, meeting_id, texts, extra=None):
    """texts: {piece index: new raw text} (markers such as [unclear] allowed). Scores it through afterDecode against
    the baseline and saves results/<arm>/<model>/<meeting>.json with the texts, so tables can be rebuilt."""
    pieces = capture(meeting_id, model)["pieces"]
    lines = after(lines_of(pieces, {int(k): v for k, v in texts.items()}))
    row = score(meeting_id, lines, base=baseline_lines(meeting_id, model))
    out = {"arm": arm, "model": model, "meeting": meeting_id, "score": row, "texts": {str(k): v for k, v in texts.items()},
           **(extra or {})}
    common.write_json(RESULTS / arm / model / f"{meeting_id}.json", out)
    return row


def load_arm(arm, model, meetings_=None):
    folder = RESULTS / arm / model
    return {p.stem: json.loads(p.read_text())["score"] for p in sorted(folder.glob("*.json"))
            if meetings_ is None or p.stem in meetings_}
