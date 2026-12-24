"""Tables for SCR-1555. `python report.py baseline` prints the after baseline for both models on all five meetings.
`arm_table(results)` is shared by every arm: results = {arm name: {model: {meeting: score row}}}."""
import json, sys

import core


def pct(x):
    return f"{100 * x:.2f}%"


def row(name, model, rows, which="plaud"):
    p = core.pooled(rows, which)
    extra = ""
    if "recovered" in p:
        extra = f" | {p['recovered']} | {p['lost']} | {p['added']} | {p['invented']} ({pct(p['invented_share'])})"
    return (f"| {name} | {model} | {pct(p['agree_ref'])} | {pct(p['agree_run'])} | {p['del']} / {p['sub']} / {p['ins']} | "
            f"{p['words']}{extra} |")


HEAD = "| arm | model | agreement with the reference | agreement of the run | del / sub / ins | run words |"
HEAD_VS = HEAD[:-1] + "| recovered | lost | added | invented (share of added) |"


def baseline():
    out = {}
    for model in core.MODELS:
        out[model] = {}
        for m in (*core.TUNE, *core.HELDOUT):
            out[model][m] = core.score(m, core.baseline_lines(m, model))
    core.common.write_json(core.RUN / "baseline.json", out)
    lines = ["### Per meeting (Plaud reference)", "",
             "| model | meeting | agreement with the reference | agreement of the run | del / sub / ins | run words | window checks |",
             "|---|---|---|---|---|---|---|"]
    for model, rows in out.items():
        for m, r in rows.items():
            p = r["plaud"]
            checks = ", ".join(f"{k} {v}" for k, v in p.items() if k[0] in "BC" and "-" in k and v != "-")
            lines.append(f"| {model} | {m} | {pct(p['agree_ref'])} | {pct(p['agree_run'])} | {p['del']} / {p['sub']} / {p['ins']} | "
                         f"{r['words']} | {checks} |")
    lines += ["", "### Pooled", "", "| set | reference | model | agreement with the reference | agreement of the run | del / sub / ins | run words |",
              "|---|---|---|---|---|---|---|"]
    for set_name, ms in (("tune A/B/C", core.TUNE), ("held-out", core.HELDOUT)):
        for which in ("plaud", "whisper", "consensus"):
            for model, rows in out.items():
                rs = [rows[m] for m in ms if which in rows[m]]
                if not rs:
                    continue
                p = core.pooled(rs, which)
                lines.append(f"| {set_name} | {which} | {model} | {pct(p['agree_ref'])} | {pct(p['agree_run'])} | "
                             f"{p['del']} / {p['sub']} / {p['ins']} | {p['words']} |")
    print("\n".join(lines))


if __name__ == "__main__":
    {"baseline": baseline}[sys.argv[1]]()


def arm_table(arms, models=core.MODELS, meetings_=core.TUNE, which="plaud"):
    """Pooled over `meetings_`, one row per arm and model, with the baseline first and the change in points."""
    base = json.loads((core.RUN / "baseline.json").read_text())
    out = [HEAD_VS[:-1] + "| Δ agreement with the reference | Δ agreement of the run | markers |",
           "|" + "---|" * 13]
    for model in models:
        b = core.pooled([base[model][m] for m in meetings_], which)
        out.append(row("baseline", model, [base[model][m] for m in meetings_], which).rstrip(" |") + " | - | - | - | - | - | - | - |")
        for arm in arms:
            rs = core.load_arm(arm, model, meetings_)
            if len(rs) < len(meetings_):
                out.append(f"| {arm} | {model} | missing {sorted(set(meetings_) - set(rs))} |" + " |" * 10)
                continue
            rows = list(rs.values())
            p = core.pooled(rows, which)
            out.append(row(arm, model, rows, which) + f" {100 * (p['agree_ref'] - b['agree_ref']):+.2f} | "
                       f"{100 * (p['agree_run'] - b['agree_run']):+.2f} | {sum(r['markers'] for r in rows)} |")
    return "\n".join(out)
