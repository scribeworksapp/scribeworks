"""The tables for results-<date>.md, from the saved arms. `$PY results.py > tables.md`.

Per arm and model, pooled: agreement with the reference (recall), agreement of the run (precision), word-error style
error rate (del + sub + ins over reference words, from the same difflib alignment), recovered / lost / added /
invented words vs the baseline. On the held-out pair also against the Whisper reference and the consensus."""
import json, sys

import core

ARMS = [
    # (arm, short name) in table order
    ("F-mark@D-gap", "F-mark @ D-gap"),
    ("F-mark@union_tight", "F-mark @ union"),
    ("F-same-p1.5@D-gap", "F-same @ D-gap"),
    ("F-same-p1.5@D-gap_g0.3s0.3", "F-same @ D-gap 0.3 s"),
    ("F-same-p1.5@D-conf", "F-same @ D-conf"),
    ("F-same-p1.5@D-agree", "F-same @ D-agree"),
    ("F-same-p1.5@D-label", "F-same @ D-label"),
    ("F-same-p1.5@union_tight", "F-same @ union"),
    ("F-cross-p0.5@D-gap", "F-cross @ D-gap"),
    ("F-cross-p0.5@D-gap_g0.3s0.3", "F-cross @ D-gap 0.3 s"),
    ("F-cross-p0.5@D-conf", "F-cross @ D-conf"),
    ("F-cross-p0.5@D-agree", "F-cross @ D-agree"),
    ("F-cross-p0.5@D-label", "F-cross @ D-label"),
    ("F-cross-p0.5@union_tight", "F-cross @ union"),
    ("F-rover-a@none", "F-rover a (union of gaps)"),
    ("F-rover-b-n2@none", "F-rover b (gaps of 2+ words)"),
    ("F-rover-c-1.0@none", "F-rover c (confidence −1.0)"),
]


def err(p):
    return (p["del"] + p["sub"] + p["ins"]) / max(1, p["ref_words"])


def table(arms, meetings_, which="plaud", models=core.MODELS):
    base = json.loads((core.RUN / "baseline.json").read_text())
    out = ["| arm | model | agreement with the reference (Δ) | agreement of the run (Δ) | error rate (Δ) | recovered | lost | added | invented (share) |",
           "|---|---|---|---|---|---|---|---|---|"]
    for model in models:
        brows = [base[model][m] for m in meetings_ if which in base[model][m]]
        if not brows:
            continue
        b = core.pooled(brows, which)
        out.append(f"| baseline | {model} | {100 * b['agree_ref']:.2f}% | {100 * b['agree_run']:.2f}% | {100 * err(b):.2f}% | | | | |")
        for arm, short in arms:
            rs = core.load_arm(arm, model, meetings_)
            if len(rs) < len(meetings_):
                continue
            p = core.pooled(list(rs.values()), which)
            out.append(f"| {short} | {model} | {100 * p['agree_ref']:.2f}% ({100 * (p['agree_ref'] - b['agree_ref']):+.2f}) | "
                       f"{100 * p['agree_run']:.2f}% ({100 * (p['agree_run'] - b['agree_run']):+.2f}) | "
                       f"{100 * err(p):.2f}% ({100 * (err(p) - err(b)):+.2f}) | {p['recovered']} | {p['lost']} | {p['added']} | "
                       f"{p['invented']} ({100 * p['invented_share']:.0f}%) |")
    return "\n".join(out)


def examples(arm, model, meetings_, n=6):
    ex = []
    for m in meetings_:
        f = core.RESULTS / arm / model / f"{m}.json"
        if f.exists():
            ex += [f"{m}: “{e}”" for e in json.loads(f.read_text())["score"]["vs_base"]["invented_examples"][:2]]
    return ex[:n]


if __name__ == "__main__":
    extra = [(a, a) for a in sys.argv[1:]]
    arms = ARMS + extra
    print("## A/B/C pooled, Plaud reference\n\n" + table(arms, core.TUNE))
    for which in ("plaud", "whisper", "consensus"):
        print(f"\n## Held-out pooled, {which} reference\n\n" + table(arms, core.HELDOUT, which))
