"""Python twin of the app's phraseLevelDb (speech/phraseLevel.ts, K4): the 95th percentile, by nearest rank, of the RMS of
20 ms frames, in dBFS, floored at -120. None under one frame. A trailing part of a frame is left out."""
import math

import numpy as np

FRAME = 320
FLOOR_DB = -120.0
PERCENTILE = 0.95


def phrase_level_db(samples) -> float | None:
    frames = len(samples) // FRAME
    if frames == 0:
        return None
    x = np.asarray(samples[: frames * FRAME], dtype=np.float32).reshape(frames, FRAME)
    rms = np.sort(np.sqrt((x.astype(np.float64) ** 2).sum(axis=1) / FRAME))
    r = float(rms[math.ceil(PERCENTILE * frames) - 1])
    return max(FLOOR_DB, 20 * math.log10(r)) if r > 0 else FLOOR_DB
