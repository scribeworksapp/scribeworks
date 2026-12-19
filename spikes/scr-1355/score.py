"""Scores one run: words (or Thai characters) wrong, where, and given to whom."""
import bisect
from collections import defaultdict

import jiwer
import numpy as np
from pyannote.core import Annotation, Segment, Timeline
from pyannote.metrics.diarization import DiarizationErrorRate
from rapidfuzz.distance import Levenshtein
from scipy.optimize import linear_sum_assignment

from normalise import TOKENS

VERSION = 3
BLOCK_S = 60
NEAR_S = 1.0


def reference_tokens(reference, language):
    """[(token, start, end, speakers)]. Thai has utterance times only: its characters are spread evenly over them. Some
    Thai utterances hold two people talking over each other with no word of who said what: either one counts as right."""
    tokens = TOKENS[language]([r["text"] for r in reference])
    of = defaultdict(list)
    for i, (_, k) in enumerate(tokens):
        of[k].append(i)
    out = [None] * len(tokens)
    for k, mine in of.items():
        r = reference[k]
        step = (r["end"] - r["start"]) / len(mine)
        for j, i in enumerate(mine):
            # A word that became two tokens ("we're") keeps the whole word's time on both.
            span = (r["start"] + j * step, r["start"] + (j + 1) * step) if language == "th" else (r["start"], r["end"])
            out[i] = (tokens[i][0], *span, tuple(r.get("speakers") or [r["speaker"]]))
    return out


def align(ref: list[str], hyp: list[str]):
    """jiwer's alignment. [(kind, ref index or None, hyp index or None)] in order."""
    if not ref or not hyp:
        return [("delete", i, None) for i in range(len(ref))] + [("insert", None, j) for j in range(len(hyp))]
    out = []
    for c in jiwer.process_words(" ".join(ref), " ".join(hyp)).alignments[0]:
        n = max(c.ref_end_idx - c.ref_start_idx, c.hyp_end_idx - c.hyp_start_idx)
        for k in range(n):
            out.append((c.type, None if c.type == "insert" else c.ref_start_idx + k,
                        None if c.type == "delete" else c.hyp_start_idx + k))
    return out


def added_to(pairs, refs):
    """For each reference token, the added tokens put on it: each goes to the nearest aligned token in hypothesis order."""
    anchors = [(j, i) for _, i, j in pairs if i is not None and j is not None]
    at = [j for j, _ in anchors]
    extra = np.zeros(refs, int)
    for _, i, j in pairs:
        if i is None and anchors:
            k = bisect.bisect_left(at, j)
            near = [anchors[m] for m in (k - 1, k) if 0 <= m < len(anchors)]
            extra[min(near, key=lambda a: abs(a[0] - j))[1]] += 1
        elif i is None and refs:
            extra[0] += 1
    return extra


def best_mapping(pairs):
    """One-to-one found -> real speakers, most tokens right. `pairs`: [(found, real speakers of the token)]."""
    found = sorted({f for f, _ in pairs if f is not None})
    real = sorted({r for _, rs in pairs for r in rs})
    if not found or not real:
        return {}
    m = np.zeros((len(found), len(real)))
    for f, rs in pairs:
        if f is not None:
            for r in rs:
                m[found.index(f), real.index(r)] += 1 / len(rs)
    return {found[a]: real[b] for a, b in zip(*linear_sum_assignment(-m))}


def cp_error(ref_by, hyp_by):
    """Concatenated minimum-permutation error rate: each person's words against one found speaker's, best pairing."""
    r, h = list(ref_by.values()), list(hyp_by.values())
    n = max(len(r), len(h))
    r, h = r + [[]] * (n - len(r)), h + [[]] * (n - len(h))
    cost = np.array([[Levenshtein.distance(a, b) for b in h] for a in r], dtype=float).reshape(n, n)
    total = sum(map(len, r))
    return float(cost[linear_sum_assignment(cost)].sum() / total) if total else None


def diarization_error(rttm, turns, duration_s):
    def annotation(items):
        a = Annotation()
        for k, (s, e, who) in enumerate(items):
            if e > s:
                a[Segment(s, e), k] = str(who)
        return a
    metric = DiarizationErrorRate(collar=0.5, skip_overlap=False)
    d = metric(annotation(rttm), annotation([(s / 1000, e / 1000, w) for s, e, w in turns]),
               uem=Timeline([Segment(0, duration_s)]), detailed=True)
    total = d["total"] or 1
    return {"der": d["diarization error rate"], "missed": d["missed detection"] / total,
            "false_alarm": d["false alarm"] / total, "confusion": d["confusion"] / total}


def score(reference, language, lines, phrases, cuts):
    """`lines`: [{start, end, text, speaker}] s. `phrases`: [(start, end)] s. `cuts`: {kind: [times]} s."""
    refs = reference_tokens(reference, language)
    hyps = TOKENS[language]([line["text"] for line in lines])
    pairs = align([r[0] for r in refs], [h[0] for h in hyps])
    n = len(refs)
    kind = ["delete"] * n
    partner = [None] * n
    for what, i, j in pairs:
        if i is not None:
            kind[i], partner[i] = what, j
    own = np.array([k != "equal" for k in kind], int)
    extra = added_to(pairs, n)
    tally = {w: sum(p[0] == w for p in pairs) for w in ("equal", "substitute", "delete", "insert")}

    # Where the errors are.
    near_any = np.zeros(n, bool)
    near, near_at = {}, {}
    middle = np.array([(r[1] + r[2]) / 2 for r in refs])
    def rate(mask):
        c = int(mask.sum())
        return {"n": c, "own": float(own[mask].mean()) if c else None, "with_added": float((own + extra)[mask].mean()) if c else None}
    for what, times in cuts.items():
        times = sorted(times)
        mask = np.zeros(n, bool)
        for i, r in enumerate(refs):
            k = bisect.bisect_left(times, r[1])  # the first cut at or after the word's start
            mask[i] = any(max(r[1] - times[m], times[m] - r[2], 0) <= NEAR_S for m in (k - 1, k) if 0 <= m < len(times))
        near[what] = {"cuts": len(times), **rate(mask)}
        near_at[what] = np.flatnonzero(mask).tolist()
        near_any |= mask
    near["rest"] = rate(~near_any)

    # Who said it.
    given = [(None if partner[i] is None else lines[hyps[partner[i]][1]]["speaker"]) for i in range(n)]
    aligned = [i for i in range(n) if partner[i] is not None]
    mapping = best_mapping([(given[i], refs[i][3]) for i in aligned])
    wrong_who = np.zeros(n, int)
    for i in aligned:
        wrong_who[i] = mapping.get(given[i]) not in refs[i][3]

    # A pair far apart in time says the alignment slipped, and its speaker says nothing.
    far = 0
    for i in aligned:
        line = lines[hyps[partner[i]][1]]
        far += max(line["start"] - middle[i], middle[i] - line["end"], 0) > 2

    starts = [p[0] for p in phrases]
    outside = sum(not ((k := bisect.bisect_right(starts, t)) and t < phrases[k - 1][1]) for t in middle)

    ref_by, hyp_by = defaultdict(list), defaultdict(list)
    for r in refs:
        ref_by[r[3][0]].append(r[0])
    for token, k in hyps:
        hyp_by[str(lines[k]["speaker"])].append(token)

    blocks = defaultdict(lambda: [0, 0, 0, 0])  # tokens, errors, aligned, wrong speaker
    for i in range(n):
        b = blocks[int(middle[i] // BLOCK_S)]
        b[0] += 1
        b[1] += int(own[i] + extra[i])
        b[2] += partner[i] is not None
        b[3] += int(wrong_who[i])
    total = max(n, 1)
    return {
        "version": VERSION, "unit": "word" if language == "en" else "character", "tokens": n, "found_tokens": len(hyps),
        "error": (tally["substitute"] + tally["delete"] + tally["insert"]) / total,
        "wrong": tally["substitute"] / total, "missing": tally["delete"] / total, "added": tally["insert"] / total,
        "near": near, "near_is_approximate": language == "th",
        # Whisper writes "(static)" where another model returns nothing; neither holds a word.
        "lines_without_words": len(lines) - len({k for _, k in hyps}),
        "aligned": len(aligned), "wrong_speaker": float(wrong_who.sum() / max(1, len(aligned))),
        "cp_error": cp_error(ref_by, hyp_by), "mapping": {str(k): v for k, v in mapping.items()},
        "aligned_over_2s_apart": far / max(1, len(aligned)), "outside_phrases": outside / total,
        # Errors of each reference token, and which are near a cut: lets another run be scored on the same words.
        "token_errors": (own + extra).tolist(), "near_at": near_at,
        "blocks": {str(k): v for k, v in sorted(blocks.items())},
    }
