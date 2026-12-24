"""K9 for SCR-1751: a case is a recording where the app finds too few people. Fixed: the change finds the right number.
Harmed: a recording the app had right now has more people than are real. Both count people in the run's turns."""


def _people(run) -> int:
    return len({turn[2] for turn in run["turns"]})


def problem(meeting, base_run, run) -> dict:
    real, before, after = meeting["speakers"], _people(base_run), _people(run)
    case = before < real
    return {"cases": int(case), "fixed": int(case and after == real), "harmed": int(before == real and after > real)}
