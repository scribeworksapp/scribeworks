"""SCR-1358: adding speakers after transcription against today's order, at one cap, with stats.py's 95% intervals.
`spk_order.py [set ...]`; a row appears when every meeting of the set has both runs."""
import sys

import stats
from spk_lib import in_set

VARIANTS = {"whisper-small": [""], "parakeet": ["", "-d0.06", "-e1.13.5"], "sensevoice": ["", "-floor-raw-m1000"], "thai": ["", "-rthirds@2"]}
NAMES = {"": "", "-d0.06": ", samples raised", "-e1.13.5": ", engine 1.13.5", "-floor-raw-m1000": ", floor cutter", "-rthirds@2": ", retry"}

print("| set | model | cap | order | words wrong % | wrong speaker % | cp % | words, points against turns (95%) | speakers, points against turns (95%) | within 1 point on both |\n" + "|---" * 10 + "|")
for s in sys.argv[1:] or ("en-tune", "th-tune", "en-check", "en-fresh", "th-check"):
    ids = {m["id"] for m in in_set(s)}
    for model, extras in VARIANTS.items():
        found = stats.runs(model, s)
        for extra in extras:
            for cap in (15, 28):
                run = lambda order: found.get((s, model, f"cap{cap}-p300-{order}-w10{extra}"), {})
                base = run("turns")
                for order in ("turns", "overlap", "token"):
                    r = run(order)
                    if set(r) != ids:
                        continue
                    x = stats.summary(r)
                    row = f"| {s} | {model}{NAMES[extra]} | {cap} | {order} | {100 * x['error']:.1f} | {100 * x['wrong_speaker']:.1f} | {100 * x['cp_error']:.1f} "
                    if order == "turns" or set(base) != ids:
                        print(row + "| - | - | - |")
                        continue
                    c = stats.compare(base, r)
                    show = lambda d: f"{d['diff']:+.1f} ({d['low']:+.1f} to {d['high']:+.1f})"
                    ok = all(c[k]["diff"] <= 1 for k in ("words", "wrong_speaker"))
                    sure = all(c[k]["high"] <= 1 for k in ("words", "wrong_speaker"))
                    print(row + f"| {show(c['words'])} | {show(c['wrong_speaker'])} | {'yes, the whole interval' if sure else 'yes' if ok else 'no'} |")
