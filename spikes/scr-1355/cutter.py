"""Port of speech/phraseSegmenter.ts (`app`), checked against the TypeScript by `run.py check cutter`, and two
alternatives to it: `floor`, below, and `silero`, in vad.py. `phrases_for` picks one by the run's settings.

The cap and the pause are options; every other number is the app's. Sums are written as loops on purpose: JS adds left to
right, while numpy adds pairwise and Python 3.12's sum() compensates, and either can move a comparison by one bit.
"""
import bisect, math
from collections import deque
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
# The `floor` cutter. Round numbers, chosen on the tuning sets by pause counts and words covered, never by word errors.
ROLL_FRAMES, ROLL_SHARE = 500, 0.1  # the 10th percentile of the last 10 s
ROLL_START, ROLL_STOP = 2, 1.4
ROLL_MIN = 1 / 32768  # one 16-bit step, for digital silence
HIGH_PASS = 0.97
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


def phrase_gain(x: np.ndarray, level: float, limit: float | None = None) -> float:
    """The same rule on one finished phrase, for the samples a model gets. It only raises, and by `limit` times at most, so a
    phrase with next to nothing in it stays quiet."""
    loud = float(np.percentile(frame_levels(x), 95)) if len(x) >= FRAME else 0.0
    gain = level / loud if loud > 0 else 1.0
    return round(max(1.0, min(gain, limit or gain)), 4)


def apply_gain(x: np.ndarray, gain: float) -> np.ndarray:
    return x * np.float32(gain)


def _add(values) -> float:
    total = 0.0
    for v in values:
        total += v
    return total


def high_pass(x: np.ndarray) -> np.ndarray:
    """First-order pre-emphasis: takes out the rumble that hides speech from a level meter."""
    return np.append(x[:1], x[1:] - np.float32(HIGH_PASS) * x[:-1])


def quietest(levels, start: int, end: int) -> int:
    """Where a phrase at the cap is cut: the quietest frame in its last 2 s, each level smoothed over its neighbours, the
    later one on a tie."""
    n = end - start
    at, lowest = n, math.inf
    for k in range(max(1, n - SPLIT_WINDOW), n):
        around = levels[start + max(0, k - 2) : min(start + k + 3, end)]
        smoothed = _add(around) / len(around)
        if smoothed <= lowest:
            lowest, at = smoothed, k
    return start + at


class RollingFloor:
    """The room's level now: a low percentile of the last ROLL_FRAMES frame levels, speech and all. Looks back only."""

    def __init__(self):
        self.recent, self.ordered = deque(), []

    def add(self, level: float) -> float:
        self.recent.append(level)
        bisect.insort(self.ordered, level)
        if len(self.recent) > ROLL_FRAMES:
            del self.ordered[bisect.bisect_left(self.ordered, self.recent.popleft())]
        return max(self.ordered[int(len(self.ordered) * ROLL_SHARE)], ROLL_MIN)


def cut(x: np.ndarray, cap_s: float = 15, pause_ms: int = 300, gain: float = 1.0, rolling: bool = False) -> tuple[list[Phrase], float]:
    """Phrases in order, and the noise floor at the end (for the port check). `rolling` is the `floor` cutter: the level is
    measured after a high-pass, and the start and stop lines are 2 and 1.4 times the 10th percentile of the last 10 s of
    levels, in place of the fixed minimums, the floor that freezes while a phrase is open, and the steady-noise recovery."""
    cap_samples = cap_s * RATE
    trailing = pause_ms / 20
    x = apply_gain(x, gain) if gain != 1.0 else x
    levels = frame_levels(high_pass(x) if rolling else x).tolist()
    out: list[Phrase] = []
    floor = INITIAL_FLOOR
    preroll = 0  # quiet frames kept just before the current frame (and before any loud run)
    loud = 0
    inside = False
    start = silent = 0
    last: list[float] = []
    held: list[float] = []
    room = RollingFloor()

    for i, level in enumerate(levels):
        if rolling:
            floor = room.add(level)
            start_line, stop_line = floor * ROLL_START, floor * ROLL_STOP
        else:
            start_line, stop_line = max(floor * START_RATIO, MIN_START), None  # the stop line: after the recovery below
        if not inside:
            if level > start_line:
                loud += 1
                if loud >= START_FRAMES:
                    inside = True
                    start = i + 1 - loud - preroll
                    silent = preroll = loud = 0
                    last, held = [], []
                continue
            if not rolling:
                floor += (level - floor) * (FLOOR_FALL if level < floor else FLOOR_RISE)
                floor = max(floor, FLOOR_MIN)
            preroll = min(PREROLL_FRAMES, preroll + loud + 1)
            loud = 0
            continue

        last.append(level)
        if len(last) > SMOOTH_FRAMES:
            last.pop(0)
        held.append(_add(last) / len(last))
        if len(held) >= RECOVER_FRAMES and not rolling:
            held = held[-RECOVER_FRAMES:]
            if max(held) < min(held) * STEADY_RATIO:
                floor = max(_add(held) / len(held), FLOOR_MIN)
                out.append(Phrase(start, i + 1, "recovery"))
                inside = False
                continue
        silent = silent + 1 if level < (stop_line if rolling else max(floor * STOP_RATIO, MIN_STOP)) else 0
        if silent >= trailing:
            out.append(Phrase(start, i + 1, "pause"))
            inside = False
        elif (i + 1 - start) * FRAME >= cap_samples:
            at = quietest(levels, start, i + 1)
            out.append(Phrase(start, at, "cap"))
            start = at
            held = []
    if inside:
        out.append(Phrase(start, len(levels), "flush"))
    return out, floor


def merge(phrases: list[Phrase], cap_s: float, gap_ms: int) -> list[Phrase]:
    """Joins a phrase to the one before while the whole, silence included, fits the cap and the silence is short enough.
    Left to right, so it works while recording: it only has to wait for the next phrase or for the gap to run out."""
    out: list[Phrase] = []
    for p in phrases:
        if out and (p.start - out[-1].end) * 20 <= gap_ms and (p.end - out[-1].start) * FRAME <= cap_s * RATE:
            out[-1] = Phrase(out[-1].start, p.end, p.why)
        else:
            out.append(p)
    return out


def phrases_for(x: np.ndarray, s: dict) -> tuple[list[Phrase], float]:
    """The phrases for one run's settings, and the gain used. What a run leaves out is the app's way."""
    how = s.get("cutter", "app")
    gain = 1.0 if s.get("cut_gain", "level") == "none" else cutting_gain(x, s["cut_level"])
    if how == "silero":
        from vad import silero

        found = silero(x, s["cap_s"], s["pause_ms"], gain)
    elif how in ("app", "floor"):
        found = cut(x, s["cap_s"], s["pause_ms"], gain, rolling=how == "floor")[0]
    else:
        raise ValueError(f"no cutter called {how}")
    if s.get("merge_gap_ms") is not None:
        found = merge(found, s["cap_s"], s["merge_gap_ms"])
    return found, gain
