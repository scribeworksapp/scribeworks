"""Port of speech/phraseSegmenter.ts. Checked against the TypeScript by `run.py check cutter`.

The cap and the pause are options; every other number is the app's. Sums are written as loops on purpose: JS adds left to
right, while numpy adds pairwise and Python 3.12's sum() compensates, and either can move a comparison by one bit.
"""
import math
from dataclasses import dataclass

import numpy as np

from common import RATE

FRAME = 320  # 20 ms
START_FRAMES = 3
PREROLL_FRAMES = 10
SPLIT_WINDOW = 100
INITIAL_FLOOR, START_RATIO, STOP_RATIO = 0.004, 3, 1.6
MIN_START, MIN_STOP = 0.012, 0.007
FLOOR_FALL, FLOOR_RISE, FLOOR_MIN = 0.2, 0.01, 0.0005
RECOVER_FRAMES, SMOOTH_FRAMES, STEADY_RATIO = 150, 5, 1.25
TARGET_LEVEL = 0.06  # SCR-867's: the 95th percentile of frame RMS after the gain


@dataclass(frozen=True)
class Phrase:
    start: int  # first frame
    end: int  # frame after the last
    why: str  # pause | cap | recovery | flush

    @property
    def start_ms(self):
        return self.start * 20

    @property
    def end_ms(self):
        return self.end * 20


def frame_levels(x: np.ndarray) -> np.ndarray:
    frames = x[: len(x) // FRAME * FRAME].reshape(-1, FRAME).astype(np.float64)
    total = np.zeros(len(frames))
    for i in range(FRAME):
        total += frames[:, i] * frames[:, i]
    return np.sqrt(total / FRAME)


def cutting_gain(x: np.ndarray, level: float = TARGET_LEVEL) -> float:
    """The one level rule, for every file: the gain that puts the 95th percentile of frame level at `level`."""
    return float(level / np.percentile(frame_levels(x), 95))


def apply_gain(x: np.ndarray, gain: float) -> np.ndarray:
    return x * np.float32(gain)


def _add(values) -> float:
    total = 0.0
    for v in values:
        total += v
    return total


def cut(x: np.ndarray, cap_s: float = 15, pause_ms: int = 300, gain: float = 1.0) -> tuple[list[Phrase], float]:
    """Phrases in order, and the noise floor at the end (for the port check)."""
    cap_samples = cap_s * RATE
    trailing = pause_ms / 20
    levels = frame_levels(apply_gain(x, gain) if gain != 1.0 else x).tolist()
    out: list[Phrase] = []
    floor = INITIAL_FLOOR
    preroll = 0  # quiet frames kept just before the current frame (and before any loud run)
    loud = 0
    inside = False
    start = silent = 0
    last: list[float] = []
    held: list[float] = []

    for i, level in enumerate(levels):
        if not inside:
            if level > max(floor * START_RATIO, MIN_START):
                loud += 1
                if loud >= START_FRAMES:
                    inside = True
                    start = i + 1 - loud - preroll
                    silent = preroll = loud = 0
                    last, held = [], []
                continue
            floor += (level - floor) * (FLOOR_FALL if level < floor else FLOOR_RISE)
            floor = max(floor, FLOOR_MIN)
            preroll = min(PREROLL_FRAMES, preroll + loud + 1)
            loud = 0
            continue

        last.append(level)
        if len(last) > SMOOTH_FRAMES:
            last.pop(0)
        held.append(_add(last) / len(last))
        if len(held) >= RECOVER_FRAMES:
            held = held[-RECOVER_FRAMES:]
            if max(held) < min(held) * STEADY_RATIO:
                floor = max(_add(held) / len(held), FLOOR_MIN)
                out.append(Phrase(start, i + 1, "recovery"))
                inside = False
                continue
        silent = silent + 1 if level < max(floor * STOP_RATIO, MIN_STOP) else 0
        if silent >= trailing:
            out.append(Phrase(start, i + 1, "pause"))
            inside = False
        elif (i + 1 - start) * FRAME >= cap_samples:
            n = i + 1 - start
            at, quietest = n, math.inf
            for k in range(max(1, n - SPLIT_WINDOW), n):
                around = levels[start + max(0, k - 2) : min(start + k + 3, i + 1)]
                smoothed = _add(around) / len(around)
                if smoothed <= quietest:
                    quietest, at = smoothed, k
            out.append(Phrase(start, start + at, "cap"))
            start += at
            held = []
    if inside:
        out.append(Phrase(start, len(levels), "flush"))
    return out, floor
