"""SCR-1358: what each window found before the join, and how alike the voices are. `spk_why.py [minutes] [ids...]`"""
import sys

import numpy as np

import speakers
from spk_lib import MEETINGS, NO_FOLD, real_share, windows

minutes = float(sys.argv[1]) if len(sys.argv) > 1 else 10
for m in MEETINGS.values():
    if len(sys.argv) > 2 and m["id"] not in sys.argv[2:]:
        continue
    found = windows(m, minutes)
    if not found:
        continue
    print(f"\n== {m['id']} ({m['set']}, {m['speakers']} people), {len(found)} windows of {minutes:g} min")
    people, vectors = [], []
    for w in found:
        print(f" window {w['index']}: {len(w['speakers'])} found, {sum(s['speechMs'] >= 10_000 for s in w['speakers'])} of 10 s or more, {sum(not s['centroid'] for s in w['speakers'])} without a centroid")
        for s in sorted(w["speakers"], key=lambda s: -s["speechMs"])[:7]:
            share = real_share(m["id"], [(t["startMs"], t["endMs"]) for t in w["turns"] if t["local"] == s["local"]])
            total = sum(share.values()) or 1
            print(f"   #{s['local']}: {s['speechMs'] / 1000:.0f} s, " + ", ".join(f"{k} {100 * v / total:.0f}%" for k, v in sorted(share.items(), key=lambda kv: -kv[1]) if v / total > 0.03))
        for s in w["speakers"]:
            if s["centroid"] and s["speechMs"] >= 10_000:
                share = real_share(m["id"], [(t["startMs"], t["endMs"]) for t in w["turns"] if t["local"] == s["local"]])
                total = sum(share.values())
                if total and max(share.values()) / total >= 0.8:
                    people.append(max(share, key=share.get))
                    vectors.append(s["centroid"])
    if len(vectors) > 1:
        v = np.array(vectors)
        sim = v @ v.T
        i, j = np.triu_indices(len(v), 1)
        same = np.array([people[a] == people[b] for a, b in zip(i, j)])
        show = lambda x: f"{np.min(x):.2f} to {np.max(x):.2f}, middle {np.median(x):.2f} ({len(x)})" if len(x) else "none"
        print(f" cosine between voices that are 80% one person and 10 s or more: same person {show(sim[i, j][same])}; different people {show(sim[i, j][~same])}")
    for t in (0.5,):
        a = speakers.join_windows(found, t, **NO_FOLD)["count"]
        print(f" after the join at {t}: {a} people; after the fold: {speakers.join_windows(found, t)['count']}")
