"""SCR-1555 combinations: merge the edits of several arms on the same base text, then greedy forward selection.

Every non-LLM filler edits the base model's piece text by token position (fillers.apply_edits). Here the edits are
captured instead of applied, merged in priority order (an insert at a place an earlier arm already filled is skipped,
a replace overlapping an earlier replace or insert place is skipped), then applied once.

  $PY combos.py greedy whisper-small        # greedy on A/B/C, plain and with agreement of the run held at the baseline
  $PY combos.py confirm whisper-small NAME  # a frozen combination on the held-out pair (+ A/B/C), saved as an arm
"""
import json, sys

import core, fillers, report

# The candidate arms: (name, filler, sites spec, params). Settings frozen by the fillers package on A/B/C.
CANDIDATES = [
    ("rover-a", "rover", None, {"variant": "a"}),
    ("rover-b", "rover", None, {"variant": "b", "min_run": 2}),
    ("rover-c-1.0", "rover", None, {"variant": "c", "thr": -1.0}),
    ("cross@D-gap", "cross", "D-gap", {"pad": 0.5}),
    ("same@D-gap", "same", "D-gap", {"pad": 1.5}),
    ("cross@D-gap0.3", "cross", "D-gap/g0.3s0.3", {"pad": 0.5}),
    ("same@D-gap0.3", "same", "D-gap/g0.3s0.3", {"pad": 1.5}),
    ("cross@D-agree", "cross", "D-agree", {"pad": 0.5}),
    ("same@D-agree", "same", "D-agree", {"pad": 1.5}),
]
BY_NAME = {c[0]: c for c in CANDIDATES}
_EDITS = {}


def edits_of(name, meeting, model):
    """{piece: [edit, ...]} for one arm, captured from the filler by recording what it hands to apply_edits."""
    key = (name, meeting, model)
    if key in _EDITS:
        return _EDITS[key]
    _, filler, spec, params = BY_NAME[name]
    calls = []
    real = fillers.apply_edits

    def record(text, edits):
        calls.append(list(edits))
        return real(text, edits)

    fillers.apply_edits = record
    try:
        sites = fillers.load_sites(spec, meeting, model) if spec else None
        texts, _ = fillers.FILLERS[filler](meeting, model, sites, **params)
    finally:
        fillers.apply_edits = real
    out = {k: e for k, e in zip(texts.keys(), calls)}
    _EDITS[key] = out
    return out


def merged_texts(names, meeting, model):
    pieces = core.capture(meeting, model)["pieces"]
    per = {}
    for name in names:
        for k, es in edits_of(name, meeting, model).items():
            have = per.setdefault(k, [])
            ins_at = {e[1] for e in have if e[0] == "ins"}
            rep = [(e[1], e[2]) for e in have if e[0] == "rep"]
            for e in es:
                if e[0] == "ins":
                    if e[1] in ins_at or any(a < e[1] < b for a, b in rep):
                        continue
                    have.append(e)
                    ins_at.add(e[1])
                else:
                    if any(not (e[2] <= a or e[1] >= b) for a, b in rep) or any(e[1] < i < e[2] for i in ins_at):
                        continue
                    have.append(e)
                    rep.append((e[1], e[2]))
    return {k: fillers.apply_edits(pieces[k]["text"], fillers._no_overlap(es)) for k, es in per.items() if es}


_BASE = {}


def scored(names, model, meetings_):
    rows = []
    for m in meetings_:
        if (m, model) not in _BASE:
            _BASE[(m, model)] = core.baseline_lines(m, model)
        lines = core.after(core.lines_of(core.capture(m, model)["pieces"], merged_texts(names, m, model)))
        rows.append(core.score(m, lines, base=_BASE[(m, model)]))
    return core.pooled(rows), rows


def greedy(model, meetings_=core.TUNE, keep_run=False, step=0.001):
    """Add the candidate that raises pooled agreement with Plaud most; stop when the best adds < 0.1 points.
    keep_run: only candidates that keep agreement of the run at or above the baseline's."""
    base, _ = scored([], model, meetings_)
    chosen, cur, log = [], base, []
    while True:
        best = None
        for name, *_ in CANDIDATES:
            if name in chosen:
                continue
            p, _ = scored(chosen + [name], model, meetings_)
            if keep_run and p["agree_run"] < base["agree_run"]:
                continue
            if best is None or p["agree_ref"] > best[1]["agree_ref"]:
                best = (name, p)
        if best is None or best[1]["agree_ref"] - cur["agree_ref"] < step:
            break
        chosen.append(best[0])
        cur = best[1]
        log.append((list(chosen), cur))
        print(f"  + {best[0]}: {100 * cur['agree_ref']:.2f}% ref, {100 * cur['agree_run']:.2f}% run, "
              f"rec {cur['recovered']} lost {cur['lost']} added {cur['added']} invented {cur['invented']}", flush=True)
    return base, chosen, log


def confirm(model, names, arm):
    for m in (*core.TUNE, *core.HELDOUT):
        core.save_arm(arm, model, m, merged_texts(names, m, model), extra={"combination": names})


if __name__ == "__main__":
    cmd, model = sys.argv[1], sys.argv[2]
    if cmd == "greedy":
        out = {}
        for keep in (False, True):
            print(f"{model} greedy, keep_run={keep}", flush=True)
            base, chosen, log = greedy(model, keep_run=keep)
            out["keep_run" if keep else "plain"] = {"chosen": chosen, "steps": [[c, p] for c, p in log],
                                                     "base": base}
        core.common.write_json(core.RUN / f"greedy-{model}.json", out)
    elif cmd == "confirm":
        names = sys.argv[4].split(",")
        confirm(model, names, sys.argv[3])
        print(report.arm_table([sys.argv[3]], models=[model], meetings_=core.TUNE))
        print(report.arm_table([sys.argv[3]], models=[model], meetings_=core.HELDOUT))
