"""K9 for SCR-1752: phrases Parakeet leaves empty.

A case is a piece of today's app with fewer than 2 letters where the reference has speech. It is fixed when the change's run has
text there. A word harmed is a word that came back at an empty piece and that the reference doesn't have around that time.

"Has speech": a reference entry (a word for AMI, a line for the internal meetings) lies at least half inside the piece, or
overlaps it by 1 s. "Has the word": the recovered words are lined up, in order, with the reference words of the entries that
reach within 0.5 s of the piece.
"""
import json
import sys
from functools import lru_cache
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scr-1355"))
import paired  # noqa: E402  (spikes/scr-1355, imported and never edited: its tokens and aligner)

SLACK_S = 0.5


@lru_cache(maxsize=None)
def _reference(path: str) -> tuple:
    return tuple(json.loads(Path(path).read_text()))


def is_empty(text: str) -> bool:
    """Fewer than 2 letters, as in rules/empty-retry.ts."""
    return sum(c.isalpha() for c in text) < 2


def has_speech(reference, start: float, end: float) -> bool:
    for r in reference:
        inside = min(r["end"], end) - max(r["start"], start)
        if inside > 0 and inside >= min(1.0, (r["end"] - r["start"]) / 2):
            return True
    return False


def empty_pieces(meeting: dict, base_run: dict, run: dict) -> list[dict]:
    """One row per empty piece of the base: {start, end, speech, back, words, matched, retry}. Counts only, never text."""
    reference = _reference(str(meeting["reference"]))
    out = []
    for piece in base_run["pieces"]:
        if not is_empty(piece["text"]):
            continue
        start, end = piece["start"], piece["end"]
        # By middle, so it also holds when another change cuts the pieces differently.
        there = [p for p in run["pieces"] if start <= (p["start"] + p["end"]) / 2 < end]
        words = [w for p in there if not is_empty(p["text"]) for w in paired.tokens(p["text"])]
        near = [r["text"] for r in reference if r["end"] > start - SLACK_S and r["start"] < end + SLACK_S]
        heard = [w for text in near for w in paired.tokens(text)]
        found, _ = paired.matched(words, heard)
        retry = next((p["notes"]["emptyRetry"] for p in there if "emptyRetry" in p.get("notes", {})), None)
        out.append({"start": start, "end": end, "speech": has_speech(reference, start, end), "back": any(not is_empty(p["text"]) for p in there),
                    "words": len(words), "matched": sum(found), "retry": retry})
    return out


def problem(meeting: dict, base_run: dict, run: dict) -> dict:
    rows = empty_pieces(meeting, base_run, run)
    speech = [r for r in rows if r["speech"]]
    return {"cases": len(speech), "fixed": sum(r["back"] for r in speech), "harmed": sum(r["words"] - r["matched"] for r in rows)}
