"""SCR-1358: every join over every finished window set, saved to results/speakers/sweep.json, then tables.
Seconds are pooled over a set, so a long meeting counts for more."""
import sys

import speakers
import spk_joins
from spk_lib import MEETINGS, NO_FOLD, SETS, error_seconds, in_set, pooled, windows, write

GRID = [round(0.3 + 0.05 * k, 2) for k in range(11)]
MINUTES = (10, 5, 3)
GAPS = [(low, high) for low in (0.4, 0.45, 0.5) for high in (0.7, 0.75, 0.8)]


def variants(found, people):
    for t in GRID:
        yield f"app {t}", speakers.join_windows(found, t)
        yield f"nofold {t}", speakers.join_windows(found, t, **NO_FOLD)
        yield f"big {t}", spk_joins.big(found, t)
        yield f"app+count {t}", speakers.join_windows(found, t, count=people)
    for low, high in GAPS:
        yield f"gap {low}-{high}", spk_joins.gap(found, low, high)
    yield "told", spk_joins.told(found, people)


def all_results():
    out = {}
    for m in MEETINGS.values():
        for minutes in MINUTES:
            found = windows(m, minutes)
            if not found:
                continue
            for name, j in variants(found, m["speakers"]):
                out[f"{m['id']}|{minutes}|{name}"] = {**{k: float(v) for k, v in error_seconds(m["id"], j["turns"]).items()}, "found": j["count"], "real": m["speakers"]}
    return out


def cell(out, meetings, minutes, name):
    parts = [out.get(f"{m['id']}|{minutes}|{name}") for m in meetings]
    if None in parts:
        return None
    return {**pooled(parts), "people": " ".join(f"{p['found']}/{p['real']}" for p in parts)}


if __name__ == "__main__":
    out = all_results()
    write("sweep.json", out)
    print("## Window table, the app's join\n| set | meeting | window | windows | error % | missed | false alarm | wrong person | found/real |\n" + "|---" * 9 + "|")
    for s in SETS:
        for group in [[m] for m in in_set(s)] + [in_set(s)]:
            for minutes in MINUTES:
                c = cell(out, group, minutes, "app 0.5")
                if c and (len(group) == 1 or len(in_set(s)) > 1):
                    n = " ".join(str(len(windows(m, minutes))) for m in group)
                    print(f"| {s} | {group[0]['id'] if len(group) == 1 else '**all**'} | {minutes} | {n} | {c['der']:.1f} | {c['missed']:.1f} | {c['false_alarm']:.1f} | {c['confusion']:.1f} | {c['people']} |")
    for kind in ("app", "nofold", "big", "app+count"):
        print(f"\n## {kind}: error % (found/real) by threshold\n| set | window | " + " | ".join(map(str, GRID)) + " |\n" + "|---" * (2 + len(GRID)) + "|")
        for s in SETS:
            for minutes in MINUTES:
                cells = [cell(out, in_set(s), minutes, f"{kind} {t}") for t in GRID]
                if cells[0]:
                    print(f"| {s} | {minutes} | " + " | ".join(f"{c['der']:.1f} ({c['people']})" for c in cells) + " |")
    print("\n## gap: error % (found/real) by range\n| set | window | " + " | ".join(f"{a}-{b}" for a, b in GAPS) + " |\n" + "|---" * (2 + len(GAPS)) + "|")
    for s in SETS:
        for minutes in MINUTES:
            cells = [cell(out, in_set(s), minutes, f"gap {a}-{b}") for a, b in GAPS]
            if cells[0]:
                print(f"| {s} | {minutes} | " + " | ".join(f"{c['der']:.1f} ({c['people']})" for c in cells) + " |")
    print("\n## told the number of people\n| set | window | error % | wrong person | found/real |\n" + "|---" * 5 + "|")
    for s in SETS:
        for minutes in MINUTES:
            c = cell(out, in_set(s), minutes, "told")
            if c:
                print(f"| {s} | {minutes} | {c['der']:.1f} | {c['confusion']:.1f} | {c['people']} |")
