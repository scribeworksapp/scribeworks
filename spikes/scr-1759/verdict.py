"""K6: a verdict is worked out from the bars. Nobody types one.

    path = verdict.write("SCR-1752", "retry", rows_by_set, bars, not_tested=[], notes=[],
                         frozen_commit=sha, base_rows_by_set=base_rows, affects=["new-en"])   # saves <run>/verdicts/SCR-1752.json
    verdict.load(path)                                                                       # or load("SCR-1752")
    verdict.final("SCR-1752", together_bars)                                                 # adds the combined run

rows: `rows_by_set` and `base_rows_by_set` are `{key: [Row, ...]}` with the same keys. A key is a set name (`new-en`) or, to give
two models for one set, `<set>:<model>` (`new-en:parakeet` and `new-en:whisper-small`). Each key's rows must be exactly that set's
recordings, once each (sets.ids), and the base rows exactly the same; anything else is refused. Every set that a bar of the change
uses needs at least one key, and a key for a set no bar uses is refused. A Row has no model field: the key says which model it is.

bars: a list of measured bars {name, value, n, interval}. `limit`, `unit`, `min_n` and `status` come from bars.json, and the bars of
"every" are added for every SCR change. A bar the caller leaves out is `not-judged` (n 0). `min_n` comes from the caller only where bars.json has
null (together: fixes-share-of-alone), and then it must be a whole number of 1 or more. `interval` is [low, high] numbers and is required
with a value in percent, points and ratio; counts may leave it None. It holds no text. `value` None means not judged: say so
with None for a bar that depends on a person's label (real-lines-removed has min_n 0 because every removed line must be labelled, so the
caller leaves the value empty when one removed line is unclear).
status: `passed`, `failed`, or `not-judged` (n below min_n, or no value). Verdict: any failed gives `dont-build`, else any
not-judged gives `needs-more`, else `build`.

affects: the sets the change can touch. Only the bars of "every" (the ones that apply to any change) are dropped when none of their sets is
named, and they are listed in not_tested. A change's own bars always count. A set name that is not in sets.SETS, or an empty list, is refused.

`final` turns a `build` into `needs-more` unless every combined bar passed. A Row or a note that holds words from an internal reference is
refused (private_check's five-word rule), and so is a Row with any text field. A `frozen_commit` that is not an ancestor of `code_commit`
(default HEAD) is refused.
"""
import json
import math
import os
import re
import subprocess
from pathlib import Path

import private_check
import sets

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
ROW_KEYS = {"meeting", "set", "language", "group", "unit", "aligned", "ref_tokens", "found_tokens", "error", "missing", "wrong", "added", "agree_ref", "agree_run",
            "speaker", "wrong_speaker", "blocks", "vs_base", "references"}
ROW_TEXT_KEYS = {"meeting", "set", "language", "group", "unit"}
STATUS = ("passed", "failed", "not-judged")


class Refused(Exception):
    """Something that must not be saved: private words, a bad commit, an unknown bar."""


def run_dir() -> Path:
    return Path(os.environ.get("SCR1759_RUN", Path.home() / "_REPOS/scr-1759-run"))


def bars_spec() -> dict:
    return json.loads((HERE / "bars.json").read_text())


def split_spec(change: str) -> tuple[list[dict], list[dict]]:
    """(the bars every change has, the change's own bars)."""
    spec = bars_spec()
    if change not in spec or change == "every":
        raise Refused(f"no bars for {change!r}; bars.json has {[k for k in spec if k != 'every']}")
    return (spec["every"] if change.startswith("SCR-") else []), spec[change]


def spec_for(change: str) -> list[dict]:
    every, own = split_spec(change)
    return every + own


def _cdf(k: int, n: int, p: float) -> float:
    """P(X <= k) for X ~ Binomial(n, p)."""
    if k < 0:
        return 0.0
    return sum(math.exp(math.lgamma(n + 1) - math.lgamma(i + 1) - math.lgamma(n - i + 1) + i * math.log(p) + (n - i) * math.log1p(-p)) for i in range(k + 1))


def _bisect(wanted, lo: float = 1e-12, hi: float = 1 - 1e-12) -> float:
    """The p where the increasing-in-p test `wanted(p)` flips from False to True."""
    for _ in range(100):
        mid = (lo + hi) / 2
        lo, hi = (lo, mid) if wanted(mid) else (mid, hi)
    return (lo + hi) / 2


def rate_upper(k: int, n: int, confidence: float = 0.95) -> float:
    """One-sided exact upper limit, in percent, for k events in n tries. 0 of 600 gives 0.498; 0 of 597 gives 0.5005."""
    if n <= 0 or not 0 <= k <= n:
        raise ValueError(f"rate_upper needs 0 <= k <= n and n > 0, got k={k} n={n}")
    if k == n:
        return 100.0
    return 100 * _bisect(lambda p: _cdf(k, n, p) < 1 - confidence)


def rate_interval(k: int, n: int, confidence: float = 0.95) -> list[float]:
    """Two-sided exact (Clopper-Pearson) interval in percent for k events in n tries. Shown next to a share, never judged."""
    if n <= 0 or not 0 <= k <= n:
        raise ValueError(f"rate_interval needs 0 <= k <= n and n > 0, got k={k} n={n}")
    tail = (1 - confidence) / 2
    low = 0.0 if k == 0 else 100 * _bisect(lambda p: 1 - _cdf(k - 1, n, p) > tail)  # P(X >= k) rises with p
    high = 100.0 if k == n else 100 * _bisect(lambda p: _cdf(k, n, p) < tail)
    return [low, high]


def judge(spec: dict, measured: dict | None) -> dict:
    """One bar: the spec's limit and unit with the measured value, and its status."""
    m = measured or {}
    min_n = spec["min_n"]
    if min_n is None and measured is not None:
        min_n = m.get("min_n")
        if isinstance(min_n, bool) or not isinstance(min_n, int) or min_n < 1:
            raise Refused(f"{spec['name']}: bars.json has no minimum for this bar, so min_n must be a whole number of 1 or more, got {min_n!r}")
    value, n = m.get("value"), m.get("n", 0) or 0
    check_interval(spec, m)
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


def check_interval(spec: dict, m: dict) -> None:
    interval = m.get("interval")
    if interval is None:
        if spec["unit"] in ("percent", "points", "ratio") and m.get("value") is not None:
            raise Refused(f"{spec['name']}: give the 95% interval next to a value in {spec['unit']}")
        return
    ok = isinstance(interval, (list, tuple)) and len(interval) == 2 and all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in interval)
    if not ok or interval[0] > interval[1]:
        raise Refused(f"{spec['name']}: interval must be [low, high] as numbers, got {type(interval).__name__}")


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


def set_of(key: str) -> str:
    """The set a rows key stands for: `new-en` or `new-en:parakeet` gives `new-en`."""
    return key.split(":", 1)[0]


def check_rows(rows_by_set: dict, base_rows_by_set: dict, in_use: set[str]) -> None:
    """Rows and base rows must have the same keys and be exactly the recordings of each key's set, once each; every set in use needs a key."""
    if set(rows_by_set) != set(base_rows_by_set):
        raise Refused(f"rows have keys {sorted(rows_by_set)}, base rows have {sorted(base_rows_by_set)}; they must match")
    for key in rows_by_set:
        if set_of(key) not in sets.SETS:
            raise Refused(f"rows key {key!r}: {set_of(key)!r} is not a set")
        if set_of(key) not in in_use:
            raise Refused(f"rows key {key!r}: no bar of this change uses {set_of(key)}")
    if missing := sorted(in_use - {set_of(k) for k in rows_by_set}):
        raise Refused(f"no rows for {missing}, which the bars use")
    for what, table in (("rows", rows_by_set), ("base rows", base_rows_by_set)):
        for key, rows in table.items():
            got, want = [r.get("meeting") for r in rows], sets.ids(set_of(key))
            if sorted(map(str, got)) != sorted(want):
                dup = sorted({g for g in got if got.count(g) > 1})
                raise Refused(f"{what} for {key}: want exactly the {len(want)} recordings of {set_of(key)} once each, got {len(got)} rows; "
                              f"missing {sorted(set(want) - set(got))}, not in the set {sorted(set(map(str, got)) - set(want))}, twice {dup}")
            if wrong := [r["meeting"] for r in rows if r.get("set") != set_of(key)]:
                raise Refused(f"{what} for {key}: rows of {wrong} say another set")


def worse_than_base(rows_by_set: dict, base_rows_by_set: dict) -> list[dict]:
    """Recordings whose word error or speaker error went up against `app`, in points. `set` is the rows key, so a model shows."""
    out = []
    for key, rows in rows_by_set.items():
        base = {r["meeting"]: r for r in base_rows_by_set[key]}
        for row in rows:
            b = base[row["meeting"]]
            for what, mine, theirs in (("word error", row.get("error"), b.get("error")),
                                       ("speaker error", (row.get("speaker") or {}).get("error"), (b.get("speaker") or {}).get("error"))):
                if mine is not None and theirs is not None and mine > theirs:
                    out.append({"meeting": row["meeting"], "set": key, "what": what, "points": round((mine - theirs) * 100, 3)})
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
    """Saves <run>/verdicts/<change>.json and returns its path. See the top of this file for rows, bars and affects."""
    every, own = split_spec(change)
    not_tested = list(not_tested)
    if affects is not None:
        if not affects or any(a not in sets.SETS for a in affects):
            raise Refused(f"affects must be a non-empty list of set names, got {affects!r}; sets are {list(sets.SETS)}")
        kept = []
        for s in every:
            if s["sets"] and not set(s["sets"]) & set(affects):
                not_tested.append(f"{s['name']}: the change does not affect {', '.join(s['sets'])}")
            else:
                kept.append(s)
        every = kept
    specs = every + own
    in_use = {x for s in specs for x in s["sets"] if x in sets.SETS}
    check_rows(rows_by_set, base_rows_by_set, in_use)
    for key, rows in rows_by_set.items():
        for row in rows:
            check_row(row, f"{key}/{row.get('meeting', '?')}")
    check_notes(notes, "note")
    check_notes(not_tested, "not_tested")
    frozen, code = check_commits(frozen_commit, code_commit or "HEAD")
    arm_file = HERE / "arms" / f"{arm}.json"
    if not arm_file.is_file():
        raise Refused(f"no arm file {arm_file.name}")
    arm_json = json.loads(arm_file.read_text())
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
