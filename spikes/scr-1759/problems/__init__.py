"""K9: where each change counts its own problem.

A file `problems/<name>.py` holds one function, `problem(meeting, base_run, run) -> {"cases", "fixed", "harmed"}`:
how many cases of the problem today's app has on the recording, how many the change fixed, how many good things it broke.
The combined run asks every change's file the same way and needs no other lane's code.

    import problems
    problems.names()                          # the files that exist: ['empty_phrases', ...]
    problems.problem("empty_phrases", meeting, base_run, run)

The names are in the Contracts (K9): similar_voices, empty_phrases, gaps, made_up_lines. A missing file is an error, never a zero.
"""
import importlib.util
from pathlib import Path

DIR = Path(__file__).resolve().parent
KEYS = ("cases", "fixed", "harmed")


def names(directory: Path = DIR) -> list[str]:
    return sorted(p.stem for p in Path(directory).glob("*.py") if not p.name.startswith("_"))


def load(name: str, directory: Path = DIR):
    if name not in names(directory):
        raise LookupError(f"no problem file {name}.py in {directory}; there are {names(directory)}")
    spec = importlib.util.spec_from_file_location(f"scr1759_problems_{name}", Path(directory) / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    if not callable(getattr(module, "problem", None)):
        raise LookupError(f"{name}.py has no problem() function")
    return module.problem


def problem(name: str, meeting, base_run, run, directory: Path = DIR) -> dict:
    result = load(name, directory)(meeting, base_run, run)
    if set(result) != set(KEYS) or any(not isinstance(result[k], int) or isinstance(result[k], bool) or result[k] < 0 for k in KEYS):
        raise ValueError(f"{name}: problem() must give exactly {KEYS} as whole numbers of 0 or more, got {result!r}")
    if result["fixed"] > result["cases"]:
        raise ValueError(f"{name}: fixed ({result['fixed']}) is more than cases ({result['cases']})")
    return result
