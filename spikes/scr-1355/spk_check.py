"""SCR-1358: the quick error rate against pyannote's, on every window set that is finished."""
from common import load_rttm
from score import diarization_error
from spk_lib import MEETINGS, error_seconds, joined, pooled

worst = 0
for m in MEETINGS.values():
    for minutes in (10, 5, 3):
        j = joined(m, minutes)
        if not j:
            continue
        a, b = diarization_error(load_rttm(m["rttm"]), j["turns"], m["duration_s"]), pooled([error_seconds(m["id"], j["turns"])])
        gap = max(abs(100 * a[k] - b[k]) for k in b)
        worst = max(worst, gap)
        print(m["id"], minutes, {k: (round(100 * a[k], 2), round(b[k], 2)) for k in b}, flush=True)
print("largest difference, points:", round(worst, 3))
