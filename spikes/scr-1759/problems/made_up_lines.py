"""K9 for SCR-1756. A case is a made-up line of a kind the rule aims at in today's app's run: a short phrase 6 times or more in a row,
or a video ending. It is fixed when no line of the other run at that time still holds it. Harmed: a line of one of those kinds, or a
polite line, that the evidence calls real and whose copies the other run has fewer of. Matching is by time, so it also works when
other changes moved the cuts. The labels are madeup_test.py's (from the references and the other model, never from the rule)."""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))

import madeup_test  # noqa: E402


def copies(meeting, c, lines) -> int:
    there = " ".join(line["text"] for line in lines if line["start"] < c["end"] and line["end"] > c["start"])
    return madeup_test.most_in_a_row(madeup_test.tokens_of(meeting["language"], there),
                                     madeup_test.tokens_of(meeting["language"], c["phrase"]))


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
    harmed = sum(c["label"] == "real" and copies(meeting, c, run["lines"]) < copies(meeting, c, base_run["lines"]) for c in labelled)
    return {"cases": len(cases), "fixed": fixed, "harmed": harmed}
