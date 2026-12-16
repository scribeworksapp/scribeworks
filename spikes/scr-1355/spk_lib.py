"""SCR-1358: shared by the spk_* scripts. Reads the saved speaker windows; changes nothing that exists."""
import json, math, os
from functools import lru_cache

import numpy as np
from scipy.optimize import linear_sum_assignment

import speakers
from common import RATE, RUN, load_rttm, testset
from finder import window_spans, windows_path

OUT = RUN / "results/speakers"
SETS = ("paired", "en-tune", "en-check", "en-fresh", "long", "th-tune", "th-check")
MEETINGS = testset()
HOP = 100  # frames a second for the error rate
COLLAR_S = 0.25  # each side of a reference boundary: score.py's collar of 0.5 is the whole width


def in_set(name):
    return [m for m in MEETINGS.values() if m["set"] == name]


def windows(meeting, minutes):
    """The saved windows, or None while they are still being made. Never makes them."""
    path = windows_path(meeting, minutes)
    if not path.exists():
        return None
    saved = json.loads(path.read_text())
    return saved["windows"] if saved["complete"] else None


def counts_matrix(items, names, frames):
    out = np.zeros((len(names), frames), np.int16)
    for start, end, who in items:
        out[names.index(who), round(start * HOP): round(end * HOP)] += 1
    return out


@lru_cache(maxsize=None)
def reference(meeting_id):
    m = MEETINGS[meeting_id]
    rttm = load_rttm(m["rttm"])
    frames = math.ceil(m["duration_s"] * HOP)
    names = sorted({w for _, _, w in rttm})
    use = np.ones(frames, bool)
    for s, e, _ in rttm:
        for at in (s, e):
            use[max(0, round((at - COLLAR_S) * HOP)): round((at + COLLAR_S) * HOP)] = False
    return names, counts_matrix(rttm, names, frames), use


def error_seconds(meeting_id, turns):
    """Seconds of {total, missed, false_alarm, confusion}, on 10 ms frames. `turns`: (start ms, end ms, speaker).
    The same rule as score.diarization_error (pyannote); spk_check.py compares the two."""
    names, ref, use = reference(meeting_id)
    found = sorted({w for _, _, w in turns})
    hyp = counts_matrix([(s / 1000, e / 1000, w) for s, e, w in turns], found, ref.shape[1])[:, use]
    ref = ref[:, use]
    both = ref.astype(np.int32) @ (hyp > 0).astype(np.int32).T if found else np.zeros((len(names), 0))
    right = np.zeros(ref.shape[1], int)
    for r, h in zip(*linear_sum_assignment(-both)) if found else ():
        right += np.minimum(ref[r], hyp[h])
    nr, nh = ref.sum(0), hyp.sum(0)
    return {"total": nr.sum() / HOP, "missed": np.maximum(0, nr - nh).sum() / HOP, "false_alarm": np.maximum(0, nh - nr).sum() / HOP,
            "confusion": (np.minimum(nr, nh) - right).sum() / HOP}


def pooled(parts):
    """Error rates over several meetings' seconds, in %."""
    total = sum(p["total"] for p in parts) or 1
    out = {k: 100 * sum(p[k] for p in parts) / total for k in ("missed", "false_alarm", "confusion")}
    return {"der": sum(out.values()), **out}


def joined(meeting, minutes, **options):
    found = windows(meeting, minutes)
    return None if found is None else speakers.join_windows(found, **options)


NO_FOLD = {"min_share": 0, "min_seconds": 0}


def real_share(meeting_id, spans, lone=True):
    """Seconds of each real person's speech inside `spans` (ms): who a found speaker really is. `lone`: only where nobody
    else talks; otherwise all of it outside the error rate's collar, so the largest is the choice with the least error."""
    names, ref, use = reference(meeting_id)
    alone = (ref > 0).sum(0) == 1 if lone else use
    out = np.zeros(len(names))
    for s, e in spans:
        a, b = round(s / 1000 * HOP), round(e / 1000 * HOP)
        out += ((ref[:, a:b] > 0) & alone[a:b]).sum(1) / HOP
    return dict(zip(names, out.tolist()))


def write(name, value):
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(json.dumps(value, ensure_ascii=False, indent=1))
