"""SCR-1531: speaker-join trial on the paired set. Cached 10-minute windows only; no speech decoding.
join_threshold 0.5 / 0.6 / 0.65, each with fold (today), no-fold and big (spk_joins.big, BIG_S 10).
Run from this folder: python spk_paired.py [out.json]   (reads the saved windows, never makes them)"""
import json, sys

import numpy as np

import spk_joins
from spk_lib import HOP, NO_FOLD, joined, reference, windows, write

from spk_lib import MEETINGS as MEET
MEETINGS = {"A": 3, "B": 7, "C": 9}
THRESHOLDS = (0.5, 0.6, 0.65)
RULES = ("fold", "no-fold", "big")
SPLIT_C = (1764.0, 1793.0)  # C 29:46, one person's sentences
FIRST_A = (0.0, 60.0)


def run(meeting, rule, threshold):
    meeting = MEET[meeting]
    if rule == "big":
        found = windows(meeting, 10)
        return None if found is None else spk_joins.big(found, threshold, big_s=spk_joins.BIG_S)
    return joined(meeting, 10, threshold=threshold, **(NO_FOLD if rule == "no-fold" else {}))


def overlap(meeting, turns, lo=None, hi=None):
    """Seconds of each found speaker against each reference speaker, on frames with exactly one reference speaker."""
    names, ref, _ = reference(meeting)
    found = sorted({w for _, _, w in turns})
    hyp = np.zeros((len(found), ref.shape[1]), bool)
    for s, e, w in turns:
        hyp[found.index(w), round(s / 1000 * HOP): round(e / 1000 * HOP)] = True
    alone = (ref > 0).sum(0) == 1
    if lo is not None:
        gate = np.zeros(ref.shape[1], bool)
        gate[round(lo * HOP): round(hi * HOP)] = True
        alone = alone & gate
    m = (ref > 0)[:, alone].astype(float) @ hyp[:, alone].T.astype(float) / HOP
    return names, found, m  # names x found, seconds


def score(meeting, turns):
    names, found, m = overlap(meeting, turns)
    per_found = []  # purity of each found speaker: share of its time that is its best reference speaker
    for j, f in enumerate(found):
        t = m[:, j].sum()
        per_found.append({"found": f, "s": round(t), "best_ref": names[int(m[:, j].argmax())], "purity": round(m[:, j].max() / t, 3) if t else 0})
    per_ref = []  # spread of each reference speaker over found speakers
    for i, n in enumerate(names):
        t = m[i].sum()
        top = np.argsort(-m[i])[:3]
        per_ref.append({"ref": n, "s": round(t), "top_found": [(found[k], round(m[i, k] / t, 3)) for k in top if t], "in_best": round(m[i].max() / t, 3) if t else 0})
    w = sum(p["s"] * p["purity"] for p in per_found) / (sum(p["s"] for p in per_found) or 1)
    r = sum(p["s"] * p["in_best"] for p in per_ref) / (sum(p["s"] for p in per_ref) or 1)
    return {"found_purity": round(w, 3), "ref_in_best": round(r, 3), "per_found": per_found, "per_ref": per_ref}


def window_split(meeting, turns, lo, hi):
    names, found, m = overlap(meeting, turns, lo, hi)
    out = {}
    for i, n in enumerate(names):
        t = m[i].sum()
        if t > 0.5:
            out[n] = {found[k]: round(m[i, k], 1) for k in range(len(found)) if m[i, k] > 0.05}
    return out


def main(path):
    results = {}
    for meeting in MEETINGS:
        for threshold in THRESHOLDS:
            for rule in RULES:
                r = run(meeting, rule, threshold)
                if r is None:
                    results[f"{meeting}|{rule}|{threshold}"] = None
                    continue
                s = score(meeting, r["turns"])
                s["count"], s["want"] = r["count"], MEETINGS[meeting]
                if meeting == "C":
                    s["c_2946"] = window_split("C", r["turns"], *SPLIT_C)
                if meeting == "A":
                    s["a_first_min"] = window_split("A", r["turns"], *FIRST_A)
                results[f"{meeting}|{rule}|{threshold}"] = s
    write(path, results)
    for k, v in results.items():
        print(k, "-" if v is None else (v["count"], v["want"], v["found_purity"], v["ref_in_best"]))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "paired-1531.json")
