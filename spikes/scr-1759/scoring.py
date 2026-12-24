"""The one scorer every test of SCR-1759 uses (K5).

It works from a recording's row alone (id, set, language, rttm, reference, duration_s, speakers, group), so a recording the
older tables have never heard of scores like any other. A Row holds counts, shares and ids, never a word.

    score(row, run, base=None) -> Row     one recording; `base` is the app's Run of the same recording
    pooled(rows) -> Row                   rows summed, weighted by their own sizes
    compare(base_rows, rows, metric) -> {"diff", "low", "high", "groups", ...}   in points, with a 95% interval

A Row (K5, as amended: `group`, `aligned` and the counts stay):
    meeting, set, language, group, unit ("word" | "character"), ref_tokens, found_tokens, aligned,
    error, missing, wrong, added (shares of ref_tokens), agree_ref, agree_run, wrong_speaker (share of aligned),
    speaker {total, missed, false_alarm, confusion (seconds), error (share), people_found, people_real},
    blocks {"<minute>": {tokens, errors, aligned, wrong_speaker, ref_agree_tokens, ref_matched, run_tokens, run_matched,
                         spk_total, spk_error}},
    vs_base {recovered, lost, added, unmatched} | None,
    references {"benchmark" | "second" | "agreed": {agree_ref, agree_run, error, ref_tokens, ref_agree_tokens, ref_matched,
                                                    run_tokens, run_matched}}   ({} for public recordings)

Words: `score.py`'s error (Thai in characters), and agreement both ways with the aligner SCR-1555's core.py used (difflib on
`paired.tokens`; characters for Thai). Speakers: the error of spk_lib.error_seconds, copied here so it needs no table.
"""
import bisect
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "scr-1355"))

import numpy as np  # noqa: E402
from scipy.optimize import linear_sum_assignment  # noqa: E402

import normalise  # noqa: E402
import paired  # noqa: E402
import score as words_score  # noqa: E402

HOP = 100  # frames a second for the speaker error
COLLAR_S = 0.25  # each side of a reference boundary, the same as spk_lib
BLOCK_S = words_score.BLOCK_S
DRAWS = 2000
SEED = 1759
# Where the other references of a held-out internal meeting sit, next to the one in the row.
OTHER_REFERENCES = {"second": "reference-whisper", "agreed": "reference-consensus"}
# metric -> (what the bar is over, what counts), per block
METRICS = {"words": ("tokens", "errors"), "wrong_speaker": ("aligned", "wrong_speaker"), "agree_ref": ("ref_agree_tokens", "ref_matched"),
           "agree_run": ("run_tokens", "run_matched"), "speaker": ("spk_total", "spk_error")}
# The metrics whose denominator is the reference or the recording, the same in two runs of one recording.
SAME_DENOMINATOR = {"words", "agree_ref", "speaker"}
BLOCK_FIELDS = ("tokens", "errors", "aligned", "wrong_speaker", "ref_agree_tokens", "ref_matched", "run_tokens", "run_matched", "spk_total", "spk_error")


# ---------------------------------------------------------------- references and tokens

def _reference(path) -> list[dict]:
    return json.loads(Path(path).read_text())


def references_of(row) -> dict[str, list[dict]]:
    """{"benchmark" | "second" | "agreed": reference} for each that exists. The row's own reference is `benchmark` only for
    an internal meeting (its file sits in a folder named `reference`); the other two sit in folders next to that one."""
    own = Path(row["reference"])
    if own.parent.name != "reference":
        return {}
    out = {"benchmark": _reference(own)}
    for name, folder in OTHER_REFERENCES.items():
        path = own.parent.parent / folder / own.name
        if path.exists():
            out[name] = _reference(path)
    return out


def _tokens(language, texts) -> list[tuple[str, int]]:
    """Agreement's tokens with the index of the text each came from: words for English, characters for Thai."""
    if language == "th":
        return normalise.TOKENS["th"](texts)
    return [(t, k) for k, text in enumerate(texts) for t in paired.tokens(text)]


def _block(t, blocks) -> int:
    return min(max(int(t // BLOCK_S), 0), blocks - 1)


def _block_count(row, reference) -> int:
    end = max([row["duration_s"]] + [r["end"] for r in reference])
    return max(1, math.ceil(end / BLOCK_S))


# ---------------------------------------------------------------- words

def _agreement(language, reference, lines, blocks):
    """Agreement with one reference, both ways, and the per-block counts that go with it."""
    ref = _tokens(language, [r["text"] for r in reference])
    hyp = _tokens(language, [l["text"] for l in lines])
    in_ref, in_hyp = paired.matched([t for t, _ in ref], [t for t, _ in hyp])
    ref_at = [_block((reference[k]["start"] + reference[k]["end"]) / 2, blocks) for _, k in ref]
    hyp_at = [_block((lines[k]["start"] + lines[k]["end"]) / 2, blocks) for _, k in hyp]
    return {"agree_ref": sum(in_ref) / max(1, len(in_ref)), "agree_run": sum(in_hyp) / max(1, len(in_hyp)),
            "ref_agree_tokens": len(ref), "run_tokens": len(hyp), "ref_matched": sum(in_ref), "run_matched": sum(in_hyp),
            "in_ref": in_ref, "in_hyp": in_hyp, "ref_at": ref_at, "hyp_at": hyp_at,
            "ref": [t for t, _ in ref], "hyp": [t for t, _ in hyp]}


def score_words(row, lines, base_lines=None) -> dict:
    """The word half of a Row from lines alone: the row's reference, and the others where they exist."""
    language = row["language"]
    own = _reference(row["reference"])
    named = references_of(row)
    blocks = _block_count(row, own)
    word = words_score.score(own, language, lines, [], {})
    mine = _agreement(language, own, lines, blocks)
    out_blocks = {str(k): {f: 0 for f in BLOCK_FIELDS} for k in range(blocks)}
    for k, (tokens, errors, aligned, wrong) in word["blocks"].items():
        b = out_blocks[str(_block(int(k) * BLOCK_S, blocks))]
        b["tokens"] += tokens
        b["errors"] += errors
        b["aligned"] += aligned
        b["wrong_speaker"] += wrong
    for ok, at in zip(mine["in_ref"], mine["ref_at"]):
        out_blocks[str(at)]["ref_agree_tokens"] += 1
        out_blocks[str(at)]["ref_matched"] += ok
    for ok, at in zip(mine["in_hyp"], mine["hyp_at"]):
        out_blocks[str(at)]["run_tokens"] += 1
        out_blocks[str(at)]["run_matched"] += ok
    references = {}
    for name, other in named.items():
        part = word if name == "benchmark" else words_score.score(other, language, lines, [], {})
        a = mine if name == "benchmark" else _agreement(language, other, lines, blocks)
        references[name] = {"agree_ref": a["agree_ref"], "agree_run": a["agree_run"], "error": part["error"], "ref_tokens": part["tokens"],
                            **{k: a[k] for k in ("ref_agree_tokens", "ref_matched", "run_tokens", "run_matched")}}
    out = {
        "unit": word["unit"], "ref_tokens": word["tokens"], "found_tokens": word["found_tokens"],
        "error": word["error"], "missing": word["missing"], "wrong": word["wrong"], "added": word["added"],
        "agree_ref": mine["agree_ref"], "agree_run": mine["agree_run"],
        "aligned": word["aligned"], "wrong_speaker": word["wrong_speaker"], "blocks": out_blocks,
        "vs_base": None, "references": references,
    }
    if base_lines is not None:
        others = [r for name, r in named.items() if name != "benchmark"]
        out["vs_base"] = _changes(language, [own, *others], base_lines, lines)
    return out


def _changes(language, refs, base_lines, lines) -> dict:
    """recovered: reference words matched now and not in the base. lost: the other way round. added: words of the run that the
    base's words don't hold. unmatched: added words that no reference has. The first reference in `refs` is the row's own."""
    base = [t for t, _ in _tokens(language, [l["text"] for l in base_lines])]
    texts = [[t for t, _ in _tokens(language, [r["text"] for r in ref])] for ref in refs]
    own = texts[0]
    hyp = [t for t, _ in _tokens(language, [l["text"] for l in lines])]
    in_ref_base, _ = paired.matched(own, base)
    in_ref_run, _ = paired.matched(own, hyp)
    _, in_base = paired.matched(base, hyp)
    added = [k for k, ok in enumerate(in_base) if not ok]
    known = [False] * len(hyp)
    for toks in texts:
        _, found = paired.matched(toks, hyp)
        known = [a or b for a, b in zip(known, found)]
    return {"recovered": sum(1 for a, b in zip(in_ref_base, in_ref_run) if b and not a),
            "lost": sum(1 for a, b in zip(in_ref_base, in_ref_run) if a and not b),
            "added": len(added), "unmatched": sum(1 for k in added if not known[k])}


# ---------------------------------------------------------------- speakers

_REFERENCE_CACHE: dict = {}


def _load_rttm(path):
    turns = []
    for line in Path(path).read_text().splitlines():
        p = line.split()
        if p and p[0] == "SPEAKER":
            turns.append((float(p[3]), float(p[3]) + float(p[4]), p[7]))
    return sorted(turns)


def _counts(items, names, frames):
    out = np.zeros((len(names), frames), np.int16)
    for start, end, who in items:
        out[names.index(who), round(start * HOP): round(end * HOP)] += 1
    return out


def _speaker_reference(row):
    """Names, per-frame counts and the frames used (those outside the collar), from the row's rttm and duration."""
    key = (row["rttm"], row["duration_s"])
    if key not in _REFERENCE_CACHE:
        rttm = _load_rttm(row["rttm"])
        frames = math.ceil(row["duration_s"] * HOP)
        names = sorted({w for _, _, w in rttm})
        use = np.ones(frames, bool)
        for s, e, _ in rttm:
            for at in (s, e):
                use[max(0, round((at - COLLAR_S) * HOP)): round((at + COLLAR_S) * HOP)] = False
        _REFERENCE_CACHE[key] = (names, _counts(rttm, names, frames), use)
    return _REFERENCE_CACHE[key]


def speaker_figures(row, turns) -> tuple[dict, dict]:
    """Seconds of {total, missed, false_alarm, confusion} like spk_lib.error_seconds, and the same per 60 s block.
    `turns`: (start ms, end ms, speaker)."""
    names, ref, use = _speaker_reference(row)
    found = sorted({w for _, _, w in turns})
    hyp = _counts([(s / 1000, e / 1000, w) for s, e, w in turns], found, ref.shape[1])[:, use]
    ref = ref[:, use]
    both = ref.astype(np.int32) @ (hyp > 0).astype(np.int32).T if found else np.zeros((len(names), 0))
    right = np.zeros(ref.shape[1], int)
    for r, h in zip(*linear_sum_assignment(-both)) if found else ():
        right += np.minimum(ref[r], hyp[h])
    nr, nh = ref.sum(0), hyp.sum(0)
    missed, false_alarm, confusion = np.maximum(0, nr - nh), np.maximum(0, nh - nr), np.minimum(nr, nh) - right
    seconds = {"total": nr.sum() / HOP, "missed": missed.sum() / HOP, "false_alarm": false_alarm.sum() / HOP,
               "confusion": confusion.sum() / HOP}
    at = np.flatnonzero(use) // (BLOCK_S * HOP)
    n = int(at.max()) + 1 if len(at) else 0
    per = lambda v: np.bincount(at, weights=v, minlength=n) / HOP
    total, wrong = per(nr), per(missed + false_alarm + confusion)
    return ({k: float(v) for k, v in seconds.items()},
            {str(k): {"spk_total": float(total[k]), "spk_error": float(wrong[k])} for k in range(n)})


# ---------------------------------------------------------------- Row

def score(meeting, run, base=None) -> dict:
    """One recording. `meeting` is its K1 row, `run` the Run, `base` the app's Run of the same recording (or None)."""
    if run["meeting"] != meeting["id"]:
        raise ValueError(f"the run is of {run['meeting']}, the row is {meeting['id']}")
    if base is not None and base["meeting"] != meeting["id"]:
        raise ValueError(f"the base is of {base['meeting']}, the row is {meeting['id']}")
    out = score_words(meeting, run["lines"], None if base is None else base["lines"])
    seconds, per_block = speaker_figures(meeting, run["turns"])
    for k, v in per_block.items():
        if k in out["blocks"]:
            out["blocks"][k].update(v)
        else:
            raise ValueError(f"{meeting['id']}: speaker time past the end of the reference blocks (block {k})")
    error = (seconds["missed"] + seconds["false_alarm"] + seconds["confusion"]) / seconds["total"] if seconds["total"] else 0.0
    return {"meeting": meeting["id"], "set": meeting["set"], "language": meeting["language"], "group": meeting.get("group"),
            **out, "speaker": {**seconds, "error": error, "people_found": len({w for _, _, w in run["turns"]}),
                               "people_real": meeting["speakers"]}}


def pooled(rows) -> dict:
    """Rows summed. Shares are weighted by what they are shares of, so a long meeting counts for more."""
    rows = list(rows)
    if not rows:
        raise ValueError("nothing to pool")
    for key in ("language", "unit"):
        if len({r[key] for r in rows}) > 1:
            raise ValueError(f"cannot pool rows with different {key}")
    share = lambda value, over: (sum(r[value] * r[over] for r in rows) / total) if (total := sum(r[over] for r in rows)) else 0.0
    sets = {r["set"] for r in rows}
    spk = {k: sum(r["speaker"][k] for r in rows) for k in ("total", "missed", "false_alarm", "confusion", "people_found", "people_real")}
    spk["error"] = (spk["missed"] + spk["false_alarm"] + spk["confusion"]) / spk["total"] if spk["total"] else 0.0
    names = set.intersection(*(set(r["references"]) for r in rows))
    base = None
    if all(r["vs_base"] is not None for r in rows):
        base = {k: sum(r["vs_base"][k] for r in rows) for k in ("recovered", "lost", "added", "unmatched")}
    return {
        "meeting": "pooled", "set": sets.pop() if len(sets) == 1 else "pooled", "language": rows[0]["language"], "group": None,
        "unit": rows[0]["unit"], "ref_tokens": sum(r["ref_tokens"] for r in rows), "found_tokens": sum(r["found_tokens"] for r in rows),
        "aligned": sum(r["aligned"] for r in rows),
        **{k: share(k, "ref_tokens") for k in ("error", "missing", "wrong", "added")},
        "agree_ref": _ratio(rows, "ref_matched", "ref_agree_tokens"), "agree_run": _ratio(rows, "run_matched", "run_tokens"),
        "wrong_speaker": share("wrong_speaker", "aligned"),
        "speaker": spk,
        "blocks": {f"{r['meeting']}:{k}": v for r in rows for k, v in r["blocks"].items()},
        "vs_base": base,
        "references": {n: _pooled_reference([r["references"][n] for r in rows]) for n in sorted(names)},
    }


def _ratio(rows, count, over):
    """Sum of a block field over the sum of another, for rows or for reference entries."""
    top = sum(b[count] for r in rows for b in r["blocks"].values())
    bottom = sum(b[over] for r in rows for b in r["blocks"].values())
    return top / bottom if bottom else 0.0


def _pooled_reference(parts):
    n = sum(p["ref_tokens"] for p in parts)
    return {"ref_tokens": n, "error": sum(p["error"] * p["ref_tokens"] for p in parts) / max(1, n),
            **{k: sum(p[k] for p in parts) for k in ("ref_agree_tokens", "ref_matched", "run_tokens", "run_matched")},
            "agree_ref": sum(p["ref_matched"] for p in parts) / max(1, sum(p["ref_agree_tokens"] for p in parts)),
            "agree_run": sum(p["run_matched"] for p in parts) / max(1, sum(p["run_tokens"] for p in parts))}


# ---------------------------------------------------------------- compare

def _pairs(base_rows, rows, metric):
    over, count = METRICS[metric]
    a_rows, b_rows = {r["meeting"]: r for r in base_rows}, {r["meeting"]: r for r in rows}
    if len(a_rows) != len(base_rows) or len(b_rows) != len(rows):
        raise ValueError("a recording is twice in the rows")
    if a_rows.keys() != b_rows.keys():
        raise ValueError(f"the two row lists are not the same recordings: {sorted(a_rows.keys() ^ b_rows.keys())}")
    a, b, group = [], [], []
    for m in sorted(a_rows):
        x, y = a_rows[m]["blocks"], b_rows[m]["blocks"]
        if x.keys() != y.keys():
            raise ValueError(f"{m}: the blocks differ, so the references do")
        if metric in SAME_DENOMINATOR and any(x[k][over] != y[k][over] for k in x):
            raise ValueError(f"{m}: the references differ")
        for k in x:
            a.append((x[k][over], x[k][count]))
            b.append((y[k][over], y[k][count]))
            group.append(str(b_rows[m].get("group")))
    return np.array(a, float), np.array(b, float), np.array(group), sorted(a_rows)


def _interval(a, b, seed):
    rate = lambda v: 100 * v[..., 1].sum(-1) / np.maximum(1, v[..., 0].sum(-1))
    draw = np.random.default_rng(seed).integers(0, len(a), (DRAWS, len(a)))
    low, high = np.percentile(rate(b[draw]) - rate(a[draw]), [2.5, 97.5])
    diff = float(rate(b) - rate(a))
    return {"diff": diff, "low": min(float(low), diff), "high": max(float(high), diff), "blocks": len(a)}


def compare(base_rows, rows, metric="words", seed=SEED) -> dict:
    """rows minus base_rows in points, with a 95% interval, from a paired bootstrap over blocks of 60 s drawn together for
    both. `metric` is words, wrong_speaker, agree_ref, agree_run or speaker (speaker seconds). A fall is good for the
    error metrics and a rise is good for the agreements. `groups`: the same for each group of recordings that share people."""
    if metric not in METRICS:
        raise ValueError(f"metric is one of {sorted(METRICS)}")
    a, b, group, meetings = _pairs(list(base_rows), list(rows), metric)
    out = _interval(a, b, seed)
    out["groups"] = {g: _interval(a[group == g], b[group == g], seed) for g in sorted(set(group))}
    out.update(metric=metric, meetings=meetings)
    return out
