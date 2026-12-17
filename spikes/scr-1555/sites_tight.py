"""Conductor's override of the detector defaults (the agent's rule picked the loosest confidence threshold, ~1/3 of all
words), a tight union, and a random control: the same number of sites at random words, to read precision against."""
import json, random

import core

DEFAULTS = {"D-gap": {"whisper-small": "g0.5s0.5", "parakeet": "g0.5s0.5"},
            "D-conf": {"whisper-small": "min-1.0", "parakeet": "min-0.5"},
            "D-agree": {"whisper-small": "ge2", "parakeet": "all"},
            "D-label": {"whisper-small": "all"}}
UNION = ("D-gap", "D-conf", "D-agree")


def load(det, var, m, model):
    p = core.sites_path(det, var, m, model)
    return json.loads(p.read_text()) if p.exists() else []


def build():
    core.common.write_json(core.RUN / "sites" / "defaults.json", {**DEFAULTS, "union": {"whisper-small": "tight", "parakeet": "tight"}})
    for model in core.MODELS:
        for m in (*core.TUNE, *core.HELDOUT):
            seen, out = set(), []
            for det in UNION:
                for s in load(det, DEFAULTS[det][model], m, model):
                    k = (s["piece"], s["kind"], s.get("after"), s.get("word"))
                    if k not in seen:
                        seen.add(k)
                        out.append({**s, "detector": det})
            core.common.write_json(core.sites_path("union", "tight", m, model), out)


def pooled(rows):
    keys = ("sites", "del_words", "sub_words", "ins_words")
    t = {k: sum(r[k] for r in rows) for k in keys}
    right = sum(r["precision"] * r["sites"] for r in rows)
    out = {"sites": t["sites"], "precision": right / max(1, t["sites"])}
    for k in ("del", "sub", "ins"):
        out[f"recall_{k}"] = sum(r[f"recall_{k}"] * r[f"{k}_words"] for r in rows) / max(1, t[f"{k}_words"])
    out["per_min"] = t["sites"] / sum(r["sites"] / max(1e-9, r["per_min"]) for r in rows if r["per_min"])
    return out


def table(meetings_):
    rows = ["| detector | variant | model | sites/min | precision | random sites' precision | recall del | recall sub |", "|---|---|---|---|---|---|---|---|"]
    rng = random.Random(1555)
    for model in core.MODELS:
        ev = {m: core.error_events_timed(m, model) for m in meetings_}
        mins = {m: core.meetings()[m]["duration_s"] / 60 for m in meetings_}
        tw = {m: core.timed_words(m, model) for m in meetings_}
        for det, var in [*[(d, DEFAULTS[d][model]) for d in DEFAULTS if model in DEFAULTS[d]], ("union", "tight")]:
            got, rand = [], []
            for m in meetings_:
                sites = load(det, var, m, model)
                got.append(core.detector_score(ev[m], sites, mins[m]))
                words = [(k, i, w) for k, ws in enumerate(tw[m]) for i, w in enumerate(ws)]
                pick = rng.sample(words, min(len(words), len(sites)))
                rand.append(core.detector_score(ev[m], [{"t0": w[1], "t1": w[2]} for _, _, w in pick], mins[m]))
            g, r = pooled(got), pooled(rand)
            rows.append(f"| {det} | {var} | {model} | {g['per_min']:.1f} | {g['precision']:.3f} | {r['precision']:.3f} | "
                        f"{g['recall_del']:.3f} | {g['recall_sub']:.3f} |")
    return "\n".join(rows)


if __name__ == "__main__":
    build()
    print("A/B/C\n" + table(core.TUNE) + "\n\nheld-out\n" + table(core.HELDOUT))
