"""SCR-1358: what the speaker window and the join do to the transcript's wrong-speaker share. Only speakers move: the words
are the same in every row of a model. Intervals are stats.py's, against the 10 minute window at 0.5 and, for 5 and 3
minutes, against 10 minutes at the same join."""
import sys

import stats
from spk_lib import in_set

CHOICES = [("parakeet", 15, "-d0.06"), ("parakeet", 15, ""), ("sensevoice", 15, ""), ("thai", 15, ""), ("thai", 28, "")]
show = lambda d: f"{d['diff']:+.1f} ({d['low']:+.1f} to {d['high']:+.1f})"
print("| set | model | cap | window | join | wrong speaker % | cp % | people | against 10 min at 0.5 | against 10 min, same join |\n" + "|---" * 10 + "|")
for s in sys.argv[1:] or ("en-tune", "th-tune", "en-check", "en-fresh", "th-check"):
    ids = {m["id"] for m in in_set(s)}
    for model, cap, extra in CHOICES:
        found = stats.runs(model, s)
        run = lambda w, j: found.get((s, model, f"cap{cap}-p300-token-w{w}{'' if j == 0.5 else f'-j{j}'}{extra}"), {})
        base = run(10, 0.5)
        for join in (0.5, 0.6):
            for w in (10, 5, 3):
                r = run(w, join)
                if set(r) != ids or set(base) != ids:
                    continue
                x, at = stats.summary(r), run(10, join)
                print(f"| {s} | {model}{', samples raised' if extra else ''} | {cap} | {w} | {join} | {100 * x['wrong_speaker']:.1f} | {100 * x['cp_error']:.1f} | {x['people']} "
                      f"| {'-' if r is base else show(stats.compare(base, r)['wrong_speaker'])} | {'-' if w == 10 or set(at) != ids else show(stats.compare(at, r)['wrong_speaker'])} |")
