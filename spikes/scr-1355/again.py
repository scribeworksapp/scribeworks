"""The second decode for a phrase that came back with too little text: the `retry` setting.

`retry` is "<how>@<seconds>". A phrase is decoded again when some stretch of it with no token holds at least that many
seconds of voice, and the fuller result is kept. Voice is measured like the `floor` cutter measures it, against the room's
level over the last 10 s, so it only looks back and a quiet phrase with nothing said isn't decoded again.

  pad6     the phrase again with 6 s of silence after it
  halves   the phrase in two, cut at the quietest point of its middle third
  thirds   the phrase in three, cut at the quietest points near a third and two thirds
"""
import numpy as np

from common import RATE
from cutter import FRAME, ROLL_START, RollingFloor, frame_levels, high_pass

SHORTEST_S = 3
# Where each cut may fall, as twelfths of the phrase.
WINDOWS = {"halves": [(4, 8)], "thirds": [(3, 5), (7, 9)]}


def parse(retry: str) -> tuple[str, float, float]:
    """(how, seconds of silence or 0, voiced seconds)"""
    how, _, least = retry.partition("@")
    if how in WINDOWS:
        return how, 0.0, float(least)
    if how.startswith("pad"):
        return "pad", float(how[3:]), float(least)
    raise ValueError(f"no retry called {retry}")


class Voice:
    """Voiced seconds between any two points of a recording."""

    def __init__(self, x):
        room = RollingFloor()
        levels = frame_levels(high_pass(x))
        voiced = levels > ROLL_START * np.array([room.add(v) for v in levels.tolist()])
        self.total = np.concatenate([[0], np.cumsum(voiced)]) * FRAME / RATE

    def between(self, start_s: float, end_s: float) -> float:
        a, b = (min(len(self.total) - 1, max(0, int(s * RATE / FRAME))) for s in (start_s, end_s))
        return float(self.total[b] - self.total[a])


def silent_voice(decoded, start: int, end: int, voice: Voice) -> float:
    """The most voice in any stretch of the phrase between two tokens, or between a token and an end of the phrase."""
    a, b = start / RATE, end / RATE
    at = [a, *(a + t for t in decoded["times"]), b]
    return max(voice.between(p, q) for p, q in zip(at, at[1:]))


def quiet_cuts(x, start: int, end: int, how: str) -> list[int]:
    """The samples to cut at: the quietest smoothed frame in each window."""
    levels = np.convolve(frame_levels(x[start:end]), np.ones(5) / 5, "same")
    n = len(levels)
    return [start + (a * n // 12 + int(np.argmin(levels[a * n // 12 : b * n // 12]))) * FRAME for a, b in WINDOWS[how]]


def join(a, b, later_s: float) -> dict:
    """Two decodes in a row as one."""
    space = "" if any("฀" <= c <= "๿" for c in a["text"] + b["text"]) else " "
    return {**a, "text": space.join(t for t in (a["text"], b["text"]) if t), "tokens": a["tokens"] + b["tokens"],
            "times": a["times"] + [round(t + later_s, 4) for t in b["times"]], "durations": a["durations"] + b["durations"],
            "seconds": a["seconds"] + b["seconds"]}


def decode(once, x, start: int, end: int, retry: str, voice: Voice) -> dict:
    """`once(start, end, silence in s)` is one decode. The result carries what the second one did in `again`."""
    first = once(start, end, None)
    how, silence, least = parse(retry)
    if end - start < SHORTEST_S * RATE or silent_voice(first, start, end, voice) < least:
        return first
    if how == "pad":
        second, audio_s = once(start, end, silence), (end - start) / RATE + silence
    else:
        at = [start, *quiet_cuts(x, start, end, how), end]
        second, audio_s = once(at[0], at[1], None), (end - start) / RATE
        for p, q in zip(at[1:], at[2:]):
            second = join(second, once(p, q, None), (p - start) / RATE)
    kept = len(second["tokens"]) > len(first["tokens"])
    note = {"kept": kept, "first_tokens": len(first["tokens"]), "second_tokens": len(second["tokens"]), "audio_s": audio_s, "seconds": second["seconds"]}
    return {**(second if kept else first), "seconds": first["seconds"] + second["seconds"], "again": note}
