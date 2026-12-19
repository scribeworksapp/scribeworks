"""SCR-1358: other ways to join the windows' speakers, on the saved centroids. Each returns turns like the app's join.

app     average linkage on every centroid to a threshold, then the fold (speakers.join_windows)
big     the same linkage on the speakers with BIG_S seconds or more only; the rest go to the nearest group
gap     `big`, with the threshold picked per meeting: the middle of the widest gap between merge levels in a range
        `most`: the number of people is known and groups above it are joined; fewer stay fewer
told    the number of people is known: `big` to exactly that many groups, no threshold
"""
import math

import numpy as np

import speakers

BIG_S = 10


def _label(windows, cluster_of):
    """Turns with their group's number; a speaker without a centroid takes the nearest turn's, as the app does."""
    every = sorted((t["startMs"], t["endMs"], (w["index"], t["local"])) for w in windows for t in w["turns"])
    anchors = [(s, e, cluster_of[k]) for s, e, k in every if k in cluster_of]
    def nearest(s, e):
        best, gap = 0, math.inf
        for a, b, who in anchors:
            g = max(0, s - b, a - e)
            if g < gap:
                gap, best = g, who
        return best
    turns = [(s, e, cluster_of[k] + 1 if k in cluster_of else nearest(s, e) + 1) for s, e, k in every]
    return {"turns": turns, "count": len({t[2] for t in turns})}


def big(windows, threshold, count=0, big_s=BIG_S, min_share=speakers.FOLD_MIN_SHARE, most=0):
    items = [((w["index"], s["local"]), np.asarray(s["centroid"]), s["speechMs"] / 1000)
             for w in windows for s in w["speakers"] if s["centroid"]]
    total = sum(i[2] for i in items)
    floor = min(big_s, sorted((i[2] for i in items), reverse=True)[max(count, 1) - 1]) if len(items) >= max(count, 1) else 0
    large = [i for i in items if i[2] >= floor]
    groups = speakers._average_linkage([i[1] for i in large], threshold, count)
    if not count and len(groups) > 1:  # the app's 2% rule, on the groups
        keep = [g for g in groups if sum(large[i][2] for i in g) >= min_share * total]
        groups = keep or groups
    if most and len(groups) > most:  # the number of people is known, and taken as a maximum
        rough = [speakers._unit(sum(large[i][1] for i in g)) for g in groups]
        groups = [[i for k in g for i in groups[k]] for g in speakers._average_linkage(rough, threshold, most)]
    centre = [speakers._unit(sum(large[i][1] * large[i][2] for i in g)) for g in groups]
    member = {large[i][0]: k for k, g in enumerate(groups) for i in g}
    for key, v, _ in items:
        if key not in member:
            member[key] = int(np.argmax([speakers._unit(v) @ c for c in centre]))
    return _label(windows, member)


def told(windows, count, big_s=BIG_S):
    return big(windows, 2, count, big_s)  # cosine never reaches 2: only the count stops the linkage


def merge_levels(vectors):
    """The likeness at each merge when the linkage runs to one group, in merge order."""
    out, k = [], len(vectors)
    groups = [[i] for i in range(k)]
    units = np.array([speakers._unit(np.asarray(v)) for v in vectors])
    sim = units @ units.T
    while len(groups) > 1:
        upper = np.where(np.triu(np.ones(sim.shape, bool), 1), sim, -np.inf)
        i, j = divmod(int(np.argmax(upper)), len(groups))
        out.append(float(upper[i, j]))
        row = (sim[i] * len(groups[i]) + sim[j] * len(groups[j])) / (len(groups[i]) + len(groups[j]))
        keep = [x for x in range(len(groups)) if x not in (i, j)]
        grown = np.ones((len(keep) + 1, len(keep) + 1))
        grown[:-1, :-1] = sim[np.ix_(keep, keep)]
        grown[-1, :-1] = grown[:-1, -1] = row[keep]
        sim, groups = grown, [groups[x] for x in keep] + [groups[i] + groups[j]]
    return out


def gap_threshold(windows, low, high, big_s=BIG_S):
    vectors = [s["centroid"] for w in windows for s in w["speakers"] if s["centroid"] and s["speechMs"] >= big_s * 1000]
    if len(vectors) < 2:
        return (low + high) / 2
    levels = sorted({low, high, *(v for v in merge_levels(vectors) if low < v < high)})
    width, at = max((b - a, (a + b) / 2) for a, b in zip(levels, levels[1:]))
    return at


def gap(windows, low=0.45, high=0.8):
    return big(windows, gap_threshold(windows, low, high))
