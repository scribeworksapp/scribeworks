"""K9 for SCR-1756. A case is a made-up line of a kind the rule aims at in today's app's run: a short phrase 6 times or more in a row,
or a video ending. It is fixed when no line of the other run at that time still holds it. Harmed: a line of one of those kinds, or a
polite line, that the evidence calls real and whose copies the other run has fewer of,
or a loop cut below what the references hold. Matching is by time, so it also works when other changes moved the cuts. The labels are madeup_test.py's (from the references and the other model, never from the rule)."""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))

import madeup_test  # noqa: E402


def copies(meeting, c, lines) -> int:
    there = " ".join(line["text"] for line in lines if line["start"] < c["end"] and line["end"] > c["start"])
    return madeup_test.copies_in(madeup_test.tokens_of(meeting["language"], there),
                                 madeup_test.unit_of(c, meeting["language"])[0])


def harms(meeting, c, base_lines, lines) -> bool:
    """Something said at this candidate is in the first lines and not in the second: a real line with fewer copies, or a loop cut
    below the copies the references hold."""
    had, has = copies(meeting, c, base_lines), copies(meeting, c, lines)
    if c["label"] == "real":
        return has < had
    said = 0 if c["evidence"]["sound_label"] or c["label"] == "unclear" else max(c["evidence"]["reference_copies"].values(), default=0)
    return c["kind"] == "repeat" and has < min(said, had)


def problem(meeting, base_run, run) -> dict:
    found = madeup_test.candidates(base_run, base_run["model"], meeting["id"])
    refs = madeup_test.references(meeting)
    others = {m: r["raw_lines"] for m in madeup_test.MODELS[meeting["language"]] if m != base_run["model"]
              and (r := madeup_test.load_run("app", m, meeting["id"])) is not None}
    labelled = [{**c, **madeup_test.label(c, meeting["language"], refs, others, voice)}
                for c, voice in zip(found, madeup_test.voice_of(meeting, found))]
    labelled = madeup_test.with_answers(labelled)
    cases = [c for c in labelled if madeup_test.aimed(c) and c["label"] == "made-up"]
    fixed = sum(copies(meeting, c, run["lines"]) < (madeup_test.AIMED if c["kind"] == "repeat" else 1) for c in cases)
    harmed = sum(harms(meeting, c, base_run["lines"], run["lines"]) for c in labelled)
    return {"cases": len(cases), "fixed": fixed, "harmed": harmed}
