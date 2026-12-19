"""Tables over the saved runs, and a paired block bootstrap for the difference between two settings."""
import json
from collections import defaultdict

import numpy as np

from common import RUNS
from score import VERSION

DRAWS = 2000


def runs(model=None, set_name=None):
    """{(set, model, tag): {meeting: run}}"""
    out = defaultdict(dict)
    for path in sorted(RUNS.glob("*.json")):
        r = json.loads(path.read_text())
        s = r["setting"]
        if r["score"]["version"] != VERSION:
            raise SystemExit(f"{path.name} was scored by an older scorer: run `run.py rescore` first")
        if (model is None or s["model"] == model) and (set_name is None or r["set"] == set_name):
            out[(r["set"], s["model"], r["tag"])][s["meeting"]] = r
    return dict(out)


def _pooled(meetings, over, value):
    total = sum(m["score"][over] for m in meetings)
    return sum(m["score"][value] * m["score"][over] for m in meetings) / total if total else float("nan")


def _near(meetings, kind):
    parts = [m["score"]["near"][kind] for m in meetings]
    n = sum(p["n"] for p in parts)
    return (sum(p["with_added"] * p["n"] for p in parts if p["n"]) / n if n else None), n


def summary(by_meeting) -> dict:
    ms = list(by_meeting.values())
    total = lambda get: sum(get(m["counts"]) for m in ms)
    out = {k: _pooled(ms, "tokens", k) for k in ("error", "wrong", "missing", "added", "cp_error", "outside_phrases")}
    out |= {"meetings": len(ms), "tokens": sum(m["score"]["tokens"] for m in ms),
            "wrong_speaker": _pooled(ms, "aligned", "wrong_speaker"),
            "slipped": _pooled(ms, "aligned", "aligned_over_2s_apart"),
            "der": float(np.average([m["score"]["diarization"]["der"] for m in ms], weights=[m["loaded_timing"]["audio_s"] for m in ms])),
            "people": " ".join(f"{m['score']['diarization']['people_found']}/{m['score']['diarization']['people_real']}" for m in ms),
            "phrases": total(lambda c: c["phrases"]), "capped": total(lambda c: c["ended_by"].get("cap", 0)),
            "pieces": total(lambda c: c["pieces"]), "empty": total(lambda c: c["empty"]),
            "no_words": sum(m["score"]["lines_without_words"] for m in ms),
            "limit_hit": total(lambda c: c["limit"]["hit"]), "rescued": total(lambda c: c["limit"]["rescued"]),
            "still_hit": total(lambda c: c["limit"]["still_hit"] + c["limit"]["too_long_to_retry"]),
            "near": {k: _near(ms, k) for k in ("cap", "turn", "pause_end", "after_pause", "rest")}}
    return out


def bootstrap(base, other, over, errors, seed=1355):
    """other - base in points, with a 95% interval. Blocks of about 60 s of reference, drawn together for both runs."""
    common = sorted(set(base) & set(other))
    a, b = [], []
    for m in common:
        x, y = base[m]["score"]["blocks"], other[m]["score"]["blocks"]
        assert x.keys() == y.keys() and all(x[k][0] == y[k][0] for k in x), f"{m}: the references differ"
        a += [(x[k][over], x[k][errors]) for k in x]
        b += [(y[k][over], y[k][errors]) for k in x]
    a, b = np.array(a, float), np.array(b, float)
    rate = lambda v: 100 * v[..., 1].sum(-1) / np.maximum(1, v[..., 0].sum(-1))
    draw = np.random.default_rng(seed).integers(0, len(a), (DRAWS, len(a)))
    low, high = np.percentile(rate(b[draw]) - rate(a[draw]), [2.5, 97.5])
    return {"diff": float(rate(b) - rate(a)), "low": float(low), "high": float(high), "blocks": len(a), "meetings": common}


def same_words(base, other, kind):
    """Error on the words near the base run's cuts of one kind, in the base and in the other run. Speaker changes are hard
    with or without a cut, so this, and not near against elsewhere, says what the cut itself costs."""
    a = b = n = 0
    for m in set(base) & set(other):
        at = base[m]["score"]["near_at"][kind]
        n += len(at)
        a += sum(base[m]["score"]["token_errors"][i] for i in at)
        b += sum(other[m]["score"]["token_errors"][i] for i in at)
    return f"{100 * a / n:.1f} > {100 * b / n:.1f} ({n})" if n else "-"


def compare(base, other):
    return {"words": bootstrap(base, other, 0, 1), "wrong_speaker": bootstrap(base, other, 2, 3)}


def _pct(v):
    return "-" if v is None else f"{100 * v:.1f}"


def print_table(found):
    print("| set | model | setting | meetings | error % | wrong | missing | added | wrong speaker % | cp % | DER % | people | phrases | at cap | pieces | empty | no words "
          "| token limit | rescued | still cut | near cap % (n) | near turn cut | near pause end | after pause | elsewhere | outside phrases % | slipped % |")
    print("|" + "---|" * 27)
    for (set_name, model, name), by_meeting in sorted(found.items()):
        s = summary(by_meeting)
        near = " | ".join(f"{_pct(v)} ({n})" for v, n in s["near"].values())
        print(f"| {set_name} | {model} | {name} | {s['meetings']} | {_pct(s['error'])} | {_pct(s['wrong'])} | {_pct(s['missing'])} | {_pct(s['added'])} "
              f"| {_pct(s['wrong_speaker'])} | {_pct(s['cp_error'])} | {_pct(s['der'])} | {s['people']} | {s['phrases']} | {s['capped']} | {s['pieces']} | {s['empty']} | {s['no_words']} "
              f"| {s['limit_hit']} | {s['rescued']} | {s['still_hit']} | {near} | {_pct(s['outside_phrases'])} | {_pct(s['slipped'])} |")


def print_compare(found, base_tag):
    print("| set | model | setting | against | words: points (95%) | wrong speaker: points (95%) | blocks | meetings "
          "| words near the base's cap cuts, base > this (n) | near its turn cuts | near its pause ends |")
    print("|" + "---|" * 11)
    for (set_name, model, name), other in sorted(found.items()):
        base = found.get((set_name, model, base_tag))
        if name == base_tag or not base or not set(base) & set(other):
            continue
        c = compare(base, other)
        show = lambda d: f"{d['diff']:+.1f} ({d['low']:+.1f} to {d['high']:+.1f})"
        print(f"| {set_name} | {model} | {name} | {base_tag} | {show(c['words'])} | {show(c['wrong_speaker'])} "
              f"| {c['words']['blocks']} | {len(c['words']['meetings'])} "
              f"| {' | '.join(same_words(base, other, k) for k in ('cap', 'turn', 'pause_end'))} |")
