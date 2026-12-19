"""Ports of core/speakers/turnCut.ts, speakerJoin.ts and speakerTuning.ts. Times are ms; a turn is (start, end, speaker).

Checked against the TypeScript by `run.py check turns` and `run.py check join`.
"""
import math

import numpy as np

JOIN_THRESHOLD, FOLD_MIN_SHARE, FOLD_MIN_SECONDS, MIN_PIECE_MS = 0.5, 0.02, 10, 1000


def speaker_of(start, end, turns):
    """Most overlap in total, a tie to the speaker whose turn came first; no overlap: the nearest turn; None: no turns."""
    overlap: dict = {}
    ordered = sorted(turns, key=lambda t: (t[0], t[1]))
    for s, e, who in ordered:
        ms = min(end, e) - max(start, s)
        if ms > 0:
            overlap[who] = overlap.get(who, 0) + ms
    if overlap:
        return max(overlap, key=overlap.get)  # the first of equals
    nearest, gap = None, math.inf
    for s, e, who in ordered:
        g = s - end if s >= end else start - e
        if g < gap:
            gap, nearest = g, who
    return nearest


def cut_at_turns(start, end, turns):
    """[(start, end)] covering the phrase, cut mid-gap where the speaker changes; pieces under 1 s join a neighbour."""
    inside = sorted((t for t in turns if t[1] > start and t[0] < end), key=lambda t: (t[0], t[1]))
    pieces: list[list] = []
    run_end = 0
    for s, e, who in inside:
        if pieces and pieces[-1][2] == who:
            run_end = max(run_end, e)
            continue
        if pieces:
            at = min(end, max(start, (run_end + s) / 2))
            pieces[-1][1] = at
            pieces.append([at, end, who])
        else:
            pieces.append([start, end, who])
        run_end = e

    def length(p):
        return p[1] - p[0]

    while True:
        short = [i for i, p in enumerate(pieces) if length(p) < MIN_PIECE_MS]
        if not short or len(pieces) < 2:
            break
        i = min(short, key=lambda k: length(pieces[k]))  # the first of equals
        piece = pieces[i]
        before = pieces[i - 1] if i > 0 else None
        after = pieces[i + 1] if i + 1 < len(pieces) else None
        if before and after and before[2] == after[2]:
            before[1] = after[1]
            del pieces[i : i + 2]
        else:
            target = after if not before or (after and length(after) > length(before)) else before
            target[0], target[1] = min(target[0], piece[0]), max(target[1], piece[1])
            del pieces[i]
    if len(pieces) < 2:
        return [(start, end)]
    return [(p[0], p[1]) for p in pieces]


def _unit(v):
    n = np.linalg.norm(v)
    return v / n if n else v


def _average_linkage(vectors, threshold, count=0):
    """Average linkage on cosine, the app's merge order. Returns clusters of indices."""
    clusters = [[i] for i in range(len(vectors))]
    if not clusters:
        return []
    units = np.array([_unit(np.asarray(v, dtype=np.float64)) for v in vectors])
    sim = units @ units.T
    while len(clusters) > 1 and not (count > 0 and len(clusters) <= count):
        upper = np.where(np.triu(np.ones(sim.shape, bool), 1), sim, -np.inf)
        i, j = divmod(int(np.argmax(upper)), len(clusters))  # the first of equals, row by row
        if count == 0 and upper[i, j] < threshold:
            break
        a, b = clusters[i], clusters[j]
        row = (sim[i] * len(a) + sim[j] * len(b)) / (len(a) + len(b))
        keep = [k for k in range(len(clusters)) if k not in (i, j)]
        grown = np.ones((len(keep) + 1, len(keep) + 1))
        grown[:-1, :-1] = sim[np.ix_(keep, keep)]
        grown[-1, :-1] = grown[:-1, -1] = row[keep]
        sim = grown
        clusters = [clusters[k] for k in keep] + [a + b]
    return clusters


def _centroid(cluster, vectors):
    return _unit(np.sum([vectors[i] for i in cluster], axis=0))


def _fold(clusters, vectors, seconds, min_share, min_seconds):
    if len(clusters) <= 1:
        return clusters
    speech = [sum(seconds[i] for i in c) for c in clusters]
    total = sum(speech)
    tiny = [s < min_seconds or (total > 0 and s / total < min_share) for s in speech]
    if all(tiny):
        tiny[speech.index(max(speech))] = False
    kept_at = [k for k in range(len(clusters)) if not tiny[k]]
    kept = [list(clusters[k]) for k in kept_at]
    centroids = [_centroid(clusters[k], vectors) for k in kept_at]
    for k, cluster in enumerate(clusters):
        if tiny[k]:
            own = _centroid(cluster, vectors)
            kept[int(np.argmax([own @ c for c in centroids]))].extend(cluster)
    return kept


def join_windows(windows, threshold=JOIN_THRESHOLD, count=None, min_share=FOLD_MIN_SHARE, min_seconds=FOLD_MIN_SECONDS):
    """Window results (the app's WindowResult shape) to {turns, count, speakerOf}, speakers numbered by first turn."""
    ordered = sorted(windows, key=lambda w: w["index"])
    local = [(w["index"], s) for w in ordered for s in w["speakers"] if s["centroid"]]
    vectors = [np.asarray(s["centroid"], dtype=np.float64) for _, s in local]
    seconds = [s["speechMs"] / 1000 for _, s in local]
    clusters = _fold(_average_linkage(vectors, threshold), vectors, seconds, min_share, min_seconds)
    if count and len(clusters) > count:
        groups = _average_linkage([_centroid(c, vectors) for c in clusters], threshold, count)
        clusters = [[i for k in g for i in clusters[k]] for g in groups]
    cluster_of = {(local[i][0], local[i][1]["local"]): k for k, c in enumerate(clusters) for i in c}

    every = sorted(
        ((t["startMs"], t["endMs"], (w["index"], t["local"])) for w in ordered for t in w["turns"]),
        key=lambda t: (t[0], t[1]),
    )
    anchors = [(s, e, cluster_of[key]) for s, e, key in every if key in cluster_of]

    def nearest(s, e):
        best, gap = 0, math.inf
        for a, b, who in anchors:
            g = max(0, s - b, a - e)
            if g < gap:
                gap, best = g, who
        return best

    turns = [(s, e, cluster_of[key] if key in cluster_of else nearest(s, e)) for s, e, key in every]
    number: dict[int, int] = {}
    for _, _, who in turns:
        number.setdefault(who, len(number) + 1)
    for k in range(len(clusters)):
        number.setdefault(k, len(number) + 1)
    return {
        "turns": [(s, e, number[who]) for s, e, who in turns],
        "count": len({who for _, _, who in turns}),
        "speakerOf": {f"{w}:{s}": number[k] for (w, s), k in cluster_of.items()},
    }
