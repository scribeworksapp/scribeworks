"""Reference and found text side by side, to look at results by eye."""
import json

from common import RUNS


def show(run, meetings, start, lines):
    path = RUNS / (run if run.endswith(".json") else f"{run}.json")
    r = json.loads(path.read_text())
    m = meetings[r["setting"]["meeting"]]
    reference = json.loads(open(m["reference"]).read())
    back = r["score"]["mapping"]
    for a, b, why in [p for p in r["phrases"] if p[1] > start][:lines]:
        said = [w for w in reference if a <= (w["start"] + w["end"]) / 2 < b]
        found = [l for l in r["lines"] if a <= (l["start"] + l["end"]) / 2 < b + 0.001]
        who = []
        for w in said:
            if not who or who[-1][0] != w["speaker"]:
                who.append((w["speaker"], []))
            who[-1][1].append(w["text"])
        print(f"--- {a:.1f} to {b:.1f} s, ended by {why}")
        print("  ref  " + " / ".join(f"{s}: {' '.join(t)}" for s, t in who))
        print("  got  " + " / ".join(f"{back.get(str(l['speaker']), '?')}: {l['text']}" for l in found))
