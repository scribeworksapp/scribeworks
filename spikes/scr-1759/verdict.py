"""K6: a verdict is worked out from the bars. Nobody types one.

    path = verdict.write("SCR-1752", "retry", rows_by_set, bars, not_tested=[], notes=[],
                         frozen_commit=sha, base_rows_by_set=base_rows)     # saves <run>/verdicts/SCR-1752.json
    verdict.load(path)                                                       # or load("SCR-1752")
    verdict.final("SCR-1752", together_bars)                                 # adds the combined run

`bars` is a list of measured bars: {name, value, n, interval}. `limit`, `unit`, `min_n` and `status` come from bars.json, and
the bars of "every" are added for every SCR change. A bar the caller leaves out is `not-judged` (n 0). `min_n` is only taken from
the caller when bars.json has null (together: fixes-share-of-alone).
status: `passed`, `failed`, or `not-judged` (n below min_n, or no value). Verdict: any failed gives `dont-build`, else any
not-judged gives `needs-more`, else `build`. `final` turns a `build` into `needs-more` unless every combined bar passed.

A Row or a note that holds words from an internal reference is refused (private_check's five-word rule), and so is a Row with
any text field. A `frozen_commit` that is not an ancestor of `code_commit` (default HEAD) is refused.
"""
import json
import math
import os
import re
import subprocess
from pathlib import Path

import private_check

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
ROW_KEYS = {"meeting", "set", "language", "unit", "ref_tokens", "found_tokens", "error", "missing", "wrong", "added", "agree_ref", "agree_run",
            "speaker", "wrong_speaker", "blocks", "vs_base", "references"}
ROW_TEXT_KEYS = {"meeting", "set", "language", "unit"}
STATUS = ("passed", "failed", "not-judged")


class Refused(Exception):
    """Something that must not be saved: private words, a bad commit, an unknown bar."""


def run_dir() -> Path:
    return Path(os.environ.get("SCR1759_RUN", Path.home() / "_REPOS/scr-1759-run"))


def bars_spec() -> dict:
    return json.loads((HERE / "bars.json").read_text())


def spec_for(change: str) -> list[dict]:
    spec = bars_spec()
    if change not in spec:
        raise Refused(f"no bars for {change!r}; bars.json has {[k for k in spec if k != 'every']}")
    return (spec["every"] if change.startswith("SCR-") else []) + spec[change]


def rate_upper(k: int, n: int, confidence: float = 0.95) -> float:
    """One-sided exact upper limit, in percent, for k events in n tries. 0 of 600 gives 0.498; 0 of 597 gives 0.5005."""
    if n <= 0 or not 0 <= k <= n:
        raise ValueError(f"rate_upper needs 0 <= k <= n and n > 0, got k={k} n={n}")
    if k == n:
        return 100.0

    def cdf(p):  # P(X <= k)
        return sum(math.exp(math.lgamma(n + 1) - math.lgamma(i + 1) - math.lgamma(n - i + 1) + i * math.log(p) + (n - i) * math.log1p(-p)) for i in range(k + 1))

    lo, hi = k / n, 1.0 - 1e-12
    for _ in range(100):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if cdf(mid) > 1 - confidence else (lo, mid)
    return 100 * (lo + hi) / 2


def judge(spec: dict, measured: dict | None) -> dict:
    """One bar: the spec's limit and unit with the measured value, and its status."""
    m = measured or {}
    min_n = spec["min_n"] if spec["min_n"] is not None else m.get("min_n")
    value, n = m.get("value"), m.get("n", 0) or 0
    if min_n is None or value is None or n < min_n:
        status = "not-judged"
    elif spec["direction"] == "at-most":
        status = "passed" if value <= spec["limit"] else "failed"
    elif spec["direction"] == "at-least":
        status = "passed" if value >= spec["limit"] else "failed"
    elif spec["direction"] == "above":
        status = "passed" if value > spec["limit"] else "failed"
    else:
        raise Refused(f"{spec['name']}: unknown direction {spec['direction']!r}")
    return {"name": spec["name"], "limit": spec["limit"], "value": value, "unit": spec["unit"], "n": n, "min_n": min_n,
            "interval": m.get("interval"), "status": status}


def judge_all(specs: list[dict], measured: list[dict]) -> list[dict]:
    names = [m.get("name") for m in measured]
    known = {s["name"] for s in specs}
    if unknown := [x for x in names if x not in known]:
        raise Refused(f"bars not in bars.json for this change: {unknown}")
    if dup := {x for x in names if names.count(x) > 1}:
        raise Refused(f"bars given twice: {sorted(dup)}")
    by_name = {m["name"]: m for m in measured}
    return [judge(s, by_name.get(s["name"])) for s in specs]


def worked_out(bars: list[dict]) -> str:
    if any(b["status"] == "failed" for b in bars):
        return "dont-build"
    if not bars or any(b["status"] == "not-judged" for b in bars):
        return "needs-more"
    return "build"


def _strings(node, path=""):
    if isinstance(node, str):
        yield path, node
    elif isinstance(node, dict):
        for k, v in node.items():
            yield from _strings(v, f"{path}.{k}")
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from _strings(v, f"{path}[{i}]")


def check_row(row: dict, where: str) -> None:
    """A Row holds no words. Names the place, never the words."""
    if extra := set(row) - ROW_KEYS:
        raise Refused(f"{where}: a Row has no field {sorted(extra)}")
    for path, text in _strings({k: v for k, v in row.items() if k not in ROW_TEXT_KEYS}):
        raise Refused(f"{where}: a Row holds text at {path} ({len(text)} characters)")
    for key in ROW_TEXT_KEYS & set(row):
        if private_check.contains_private(str(row[key])):
            raise Refused(f"{where}: {key} holds words from an internal reference")


def check_notes(notes: list[str], what: str) -> None:
    for i, note in enumerate(notes):
        if private_check.contains_private(note):
            raise Refused(f"{what} {i}: holds words from an internal reference ({len(note)} characters)")


def _git(*args: str) -> str:
    return subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, text=True, check=True).stdout.strip()


def check_commits(frozen: str, code: str) -> tuple[str, str]:
    try:
        f, c = _git("rev-parse", "--verify", frozen + "^{commit}"), _git("rev-parse", "--verify", code + "^{commit}")
    except subprocess.CalledProcessError:
        raise Refused(f"a commit is unknown: frozen {frozen!r}, code {code!r}") from None
    if subprocess.run(["git", "-C", str(REPO), "merge-base", "--is-ancestor", f, c]).returncode != 0:
        raise Refused(f"frozen_commit {f[:10]} is not an ancestor of code_commit {c[:10]}")
    return f, c


def worse_than_base(rows_by_set: dict, base_rows_by_set: dict) -> list[dict]:
    """Recordings whose word error or speaker error went up against `app`, in points."""
    out = []
    for set_name, rows in rows_by_set.items():
        base = {r["meeting"]: r for r in base_rows_by_set.get(set_name, [])}
        for row in rows:
            b = base.get(row["meeting"])
            if b is None:
                raise Refused(f"{row['meeting']}: no base row in {set_name}")
            for what, mine, theirs in (("word error", row.get("error"), b.get("error")),
                                       ("speaker error", (row.get("speaker") or {}).get("error"), (b.get("speaker") or {}).get("error"))):
                if mine is not None and theirs is not None and mine > theirs:
                    out.append({"meeting": row["meeting"], "what": what, "points": round((mine - theirs) * 100, 3)})
    return out


def _file(change: str) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9._-]+", change):
        raise Refused(f"bad change name {change!r}")
    return run_dir() / "verdicts" / f"{change}.json"


def _save(path: Path, value: dict) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(value, indent=1, ensure_ascii=False) + "\n")
    os.replace(tmp, path)
    return path


def write(change: str, arm: str, rows_by_set: dict, bars: list[dict], not_tested: list[str], notes: list[str], *,
          frozen_commit: str, base_rows_by_set: dict, code_commit: str | None = None, affects: list[str] | None = None) -> Path:
    """Saves <run>/verdicts/<change>.json and returns its path. `affects` lists the sets the change can touch; bars on other sets are dropped and listed in not_tested."""
    for set_name, rows in rows_by_set.items():
        for row in rows:
            check_row(row, f"{set_name}/{row.get('meeting', '?')}")
    check_notes(notes, "note")
    check_notes(not_tested, "not_tested")
    frozen, code = check_commits(frozen_commit, code_commit or "HEAD")
    arm_file = HERE / "arms" / f"{arm}.json"
    if not arm_file.is_file():
        raise Refused(f"no arm file {arm_file.name}")
    arm_json = json.loads(arm_file.read_text())
    specs, not_tested = spec_for(change), list(not_tested)
    if affects is not None:
        kept = []
        for s in specs:
            if s["sets"] and not set(s["sets"]) & set(affects):
                not_tested.append(f"{s['name']}: the change does not affect {', '.join(s['sets'])}")
            else:
                kept.append(s)
        specs = kept
    judged = judge_all(specs, bars)
    value = {"change": change, "arm": arm, "options": {k: arm_json.get(k) for k in ("join", "piece", "lines")}, "code_commit": code,
             "frozen_commit": frozen, "sets": rows_by_set, "bars": judged, "worse": worse_than_base(rows_by_set, base_rows_by_set),
             "verdict": worked_out(judged), "not_tested": not_tested, "notes": list(notes)}
    return _save(_file(change), value)


def load(path_or_change) -> dict:
    p = Path(path_or_change)
    return json.loads((p if p.suffix == ".json" else _file(str(path_or_change))).read_text())


def final(change: str, together: list[dict]) -> dict:
    """Adds the combined run. A build stays a build only if every combined bar passed; the verdict before is kept as `alone`."""
    path = _file(change)
    v = json.loads(path.read_text())
    alone = v.get("alone", v["verdict"])
    bars = judge_all(bars_spec()["together"], together)
    v["alone"], v["together"] = alone, bars
    v["verdict"] = "needs-more" if alone == "build" and any(b["status"] != "passed" for b in bars) else alone
    _save(path, v)
    return v
