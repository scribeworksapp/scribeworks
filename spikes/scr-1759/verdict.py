"""K6: a verdict is worked out from the bars. Nobody types one.

    path = verdict.write("SCR-1752", "retry", rows_by_set, bars, not_tested=[], notes=[],
                         frozen_commit=sha, base_rows_by_set=base_rows, affects=["new-en"])   # saves <run>/verdicts/SCR-1752.json
    verdict.load(path)                                                                       # or load("SCR-1752")
    verdict.final("SCR-1752", together_bars)                                                 # adds the combined run

rows: `rows_by_set` and `base_rows_by_set` are `{key: [Row, ...]}` with the same keys. A key is `<set>:<model>`, a model on the change's own list in bars.json
(models_by_change: SCR-1751 parakeet on new-en and thai on new-th, SCR-1752 and SCR-1753 parakeet, SCR-1756 every model), or the plain set where the list has none.
The caller cannot change the list. A model off it is refused as a key and named in not_tested; a listed model with no rows is named in not_tested and its general bars
are not judged. A set the change lists no model on has no general bars. Each key's rows must be exactly that set's recordings, once each (sets.ids), and the base rows
exactly the same. Every set that a bar of the change uses needs at least one key, and a key for a set no bar uses is refused. A Row has no model field: the key says which model.
A change in bars.json no_arm (SCR-1754, SCR-1755, SCR-1757) has no app arm and no general bars: arm is None, there are no rows, affects is None; any of them given is refused.

bars: a list of measured bars {name, value, n, interval}. `limit`, `unit`, `min_n` and `status` come from bars.json. The bars of "every" (word and
speaker error at most 1.0 point worse than the app) are worked out here from the rows and base rows with scoring.compare, worst model counting, with its
interval; the caller must not pass them. A bar the caller leaves out is `not-judged` (n 0). n is a whole number; value and interval ends are finite numbers
(negative only for points); the value lies inside its interval. `interval` is [low, high] and is required with a value in percent, points and ratio; counts
may leave it None. It holds no text. The bars in bars.json from_rows (SCR-1753: word-error-not-up, agreement-gain, agreement-gain-interval-low from new-en:parakeet; SCR-1751:
th-speaker-error-down-10min from new-th:thai) are worked out here with scoring.compare; the caller gives only {name, n} for SCR-1753's and only {name} for SCR-1751's, whose n is counted from the base rows; a value or interval is refused. `value` None means not judged: real-lines-removed has min_n 0 because every removed line must be labelled, so the caller leaves the value
empty when one removed line is unclear.
status: `passed`, `failed`, or `not-judged` (n below min_n, or no value). Verdict: any failed gives `dont-build`, else any
not-judged gives `needs-more`, else `build`.

affects: the sets the change can touch. Only the bars of "every" (the ones that apply to any change) are dropped, and only when none of their sets is
named in affects and none is used by the change's own bars; they are listed in not_tested. A change's own bars always count. The arm must be the change's own (its `change` field), never `app`. A set name that is not in sets.SETS, or an empty list, is refused.

`final` turns a `build` into `needs-more` unless every combined bar passed. A Row or a note that holds words from an internal reference is
refused (private_check's five-word rule), and so is a Row with any text field. A `frozen_commit` that is not an ancestor of `code_commit`
(default HEAD) is refused. final() looks the minimum of fixes-share-of-alone up by change in bars.json (the caller cannot set it) and trusts the bars it is given.
"""
import json
import math
import os
import re
import subprocess
from pathlib import Path

import private_check
import scoring
import sets

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
ARMS = HERE / "arms"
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
    if change not in spec or not isinstance(spec[change], list) or change in ("every", "together"):
        raise Refused(f"no bars for {change!r}; bars.json has {[k for k in spec if k.startswith('SCR-')]}")
    return ([] if change in spec["no_arm"] else spec["every"]), spec[change]


def models_of(change: str) -> dict[str, list[str]]:
    """The models a change is judged on, per set (bars.json models_by_change): the ones it can affect. The caller cannot change the list."""
    return bars_spec()["models_by_change"].get(change, {})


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


def judge(spec: dict, measured: dict | None, change: str | None = None) -> dict:
    """One bar: the spec's limit and unit with the measured value, and its status."""
    m = measured or {}
    min_n = spec["min_n"]
    if min_n is None:  # the minimum is per change, in bars.json; the caller cannot set it
        if "min_n" in m:
            raise Refused(f"{spec['name']}: min_n is set in bars.json, not by the caller")
        table = spec.get("min_n_by_change") or {}
        if change not in table:
            raise Refused(f"{spec['name']}: bars.json has no minimum for {change!r}; it has {sorted(table)}")
        min_n = table[change]
    value, n = m.get("value"), m.get("n", 0)
    check_numbers(spec, m)
    if value is None or n < min_n:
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


def _number(x) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def check_numbers(spec: dict, m: dict) -> None:
    """n is a whole number of 0 or more; value and the interval ends are finite numbers (not negative unless the unit is points); the value lies inside its interval."""
    name, unit = spec["name"], spec["unit"]
    n = m.get("n", 0)
    if isinstance(n, bool) or not isinstance(n, int) or n < 0:
        raise Refused(f"{name}: n must be a whole number of 0 or more, got {n!r}")
    value, interval = m.get("value"), m.get("interval")
    if value is not None and not _number(value):
        raise Refused(f"{name}: value must be a finite number, got {value!r}")
    if value is not None and value < 0 and unit != "points":
        raise Refused(f"{name}: value cannot be negative in {unit}, got {value!r}")
    if interval is None:
        if unit in ("percent", "points", "ratio") and value is not None:
            raise Refused(f"{name}: give the 95% interval next to a value in {unit}")
        return
    if not (isinstance(interval, (list, tuple)) and len(interval) == 2 and all(_number(x) for x in interval)):
        raise Refused(f"{name}: interval must be [low, high] as finite numbers, got {interval!r}")
    if interval[0] > interval[1]:
        raise Refused(f"{name}: interval is backwards")
    if unit != "points" and interval[0] < 0:
        raise Refused(f"{name}: interval cannot be negative in {unit}")
    if value is not None and not interval[0] - 1e-9 <= value <= interval[1] + 1e-9:
        raise Refused(f"{name}: the value {value} is outside its interval {list(interval)}")


# A bar that is a second reading of another bar's interval: name -> (the bar it reads, which end of that bar's interval).
INTERVAL_OF = {"agreement-gain-interval-low": ("agreement-gain", 0)}


def check_pairs(measured: list[dict]) -> None:
    by = {m["name"]: m for m in measured}
    for name, (source, end) in INTERVAL_OF.items():
        if name in by and source in by and by[name].get("value") is not None and by[source].get("interval") is not None:
            if not math.isclose(by[name]["value"], by[source]["interval"][end], abs_tol=1e-9):
                raise Refused(f"{name} is {by[name]['value']} but the interval of {source} says {by[source]['interval'][end]}; they must come from the same figures")


def judge_all(specs: list[dict], measured: list[dict], change: str | None = None) -> list[dict]:
    names = [m.get("name") for m in measured]
    known = {s["name"] for s in specs}
    if unknown := [x for x in names if x not in known]:
        raise Refused(f"bars not in bars.json for this change: {unknown}")
    if dup := {x for x in names if names.count(x) > 1}:
        raise Refused(f"bars given twice: {sorted(dup)}")
    by_name = {m["name"]: m for m in measured}
    for s in specs:
        if s["name"] in by_name:
            check_numbers(s, by_name[s["name"]])
    check_pairs(measured)
    return [judge(s, by_name.get(s["name"]), change) for s in specs]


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


def model_of(key: str) -> str | None:
    return key.split(":", 1)[1] if ":" in key else None


def check_rows(rows_by_set: dict, base_rows_by_set: dict, in_use: set[str], models: dict[str, set[str]]) -> None:
    """Rows and base rows must have the same keys and be exactly the recordings of each key's set, once each; every set in use needs a key.
    `models` is, for each set, the models bars.json lists for the bars on it. If there are some, a key must name one of them; if none, a key is the plain set."""
    if set(rows_by_set) != set(base_rows_by_set):
        raise Refused(f"rows have keys {sorted(rows_by_set)}, base rows have {sorted(base_rows_by_set)}; they must match")
    for key in rows_by_set:
        if set_of(key) not in sets.SETS:
            raise Refused(f"rows key {key!r}: {set_of(key)!r} is not a set")
        if set_of(key) not in in_use:
            raise Refused(f"rows key {key!r}: no bar of this change uses {set_of(key)}")
        listed, model = models.get(set_of(key), set()), model_of(key)
        if listed and model not in listed:
            raise Refused(f"rows key {key!r}: the bars on {set_of(key)} list the models {sorted(listed)}; name one as <set>:<model>")
        if not listed and model is not None:
            raise Refused(f"rows key {key!r}: the bars on {set_of(key)} list no model, so the key is just the set")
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


GENERAL_METRIC = {"word-error": "words", "speaker-error": "speaker"}


def general_bars(every: list[dict], rows_by_set: dict, base_rows_by_set: dict, not_tested: list[str], listed: dict[str, list[str]]) -> list[dict]:
    """The bars every change has, worked out here from the rows and base rows with scoring.compare, in points.
    `listed` is the change's own model list per set. Each bar takes the worst listed model: the one with the biggest rise, with its interval.
    A listed model with no rows is not judged, and named in not_tested. A model of the set that is not listed is named in not_tested too."""
    out = []
    for spec in every:
        metric = next(m for p, m in GENERAL_METRIC.items() if spec["name"].startswith(p))
        set_name = spec["sets"][0]
        wanted = listed.get(set_name, [])
        keys = [k for k in rows_by_set if set_of(k) == set_name and model_of(k) in wanted]
        missing = [f"{set_name}:{m}" for m in wanted if f"{set_name}:{m}" not in rows_by_set]
        if missing:
            not_tested.append(f"{spec['name']}: no rows for {', '.join(missing)}")
        if left_off := [f"{set_name}:{m}" for m in bars_spec()["models_all"].get(set_name, []) if m not in wanted]:
            not_tested.append(f"{spec['name']}: not judged on {', '.join(left_off)} (not on this change's model list)")
        if missing or not keys:
            out.append({"name": spec["name"], "value": None, "n": 0, "interval": None})
            continue
        worst = max(((scoring.compare(base_rows_by_set[k], rows_by_set[k], metric), k) for k in keys), key=lambda c: c[0]["diff"])[0]
        out.append({"name": spec["name"], "value": worst["diff"], "n": len(rows_by_set[keys[0]]), "interval": [worst["low"], worst["high"]]})
    return out


def rows_bars(change: str, given: list[dict], rows_by_set: dict, base_rows_by_set: dict, not_tested: list[str]) -> list[dict]:
    """The own bars that bars.json lists under from_rows, worked out here from the rows with scoring.compare. The caller gives only {name, n},
    or {name} where n is counted from the base rows: a value or an interval is refused. `down` is the base minus the change (a fall in points is good), `diff` and `low` read the comparison as it is."""
    out = []
    table = bars_spec()["from_rows"].get(change, {})
    shared = {b["n"] for b in given if b.get("name") in table and "n" in b and table[b["name"]].get("n") is None}
    if len(shared) > 1:
        raise Refused(f"the bars worked out from the rows of {change} count the same cases; n differs: {sorted(map(str, shared))}")
    for name, how in table.items():
        mines = [b for b in given if b.get("name") == name]
        if len(mines) > 1:
            raise Refused(f"bars given twice: {[name]}")
        mine = mines[0] if mines else {}
        if how.get("n") == "too-few-people":  # n is the recordings where the app finds fewer people than there are
            if extra := sorted(set(mine) - {"name"}):
                raise Refused(f"{name}: value, interval and n are worked out from the {how['key']} rows; give only the name, not {extra}")
            n = sum(1 for r in base_rows_by_set.get(how["key"], []) if r["speaker"]["people_found"] < r["speaker"]["people_real"])
        else:
            if extra := sorted(set(mine) - {"name", "n"}):
                raise Refused(f"{name}: it is worked out from the {how['key']} rows; give only n, not {extra}")
            n = mine.get("n", 0)
        if how["key"] not in rows_by_set:
            not_tested.append(f"{name}: no rows for {how['key']}")
            out.append({"name": name, "value": None, "n": n, "interval": None})
            continue
        c = scoring.compare(base_rows_by_set[how["key"]], rows_by_set[how["key"]], how["metric"])
        if how["part"] == "down":
            value, interval = -c["diff"], [-c["high"], -c["low"]]
        else:
            value = c["low"] if how["part"] == "low" else c["diff"]
            interval = [c["low"], c["high"]]
        out.append({"name": name, "value": value, "n": n, "interval": interval})
    return out


def write(change: str, arm: str | None, rows_by_set: dict, bars: list[dict], not_tested: list[str], notes: list[str], *,
          frozen_commit: str, base_rows_by_set: dict, code_commit: str | None = None, affects: list[str] | None = None) -> Path:
    """Saves <run>/verdicts/<change>.json and returns its path. See the top of this file for rows, bars and affects.
    A change in bars.json no_arm (SCR-1754, SCR-1755, SCR-1757) has no app arm and no general bars: arm is None, rows and base rows are empty, and a given arm, rows or affects is refused."""
    every, own = split_spec(change)
    no_arm = change in bars_spec()["no_arm"]
    if no_arm and (arm is not None or rows_by_set or base_rows_by_set or affects is not None):
        raise Refused(f"{change} has no app arm and no general bars: give arm=None, no rows and no affects")
    if not no_arm and not isinstance(arm, str):
        raise Refused(f"{change} needs an arm (a name in the arms folder), got {arm!r}")
    own_sets = {x for s in own for x in s["sets"] if x in sets.SETS}
    not_tested = list(not_tested)
    general_names = {s["name"] for s in every}
    if given := sorted(general_names & {b.get("name") for b in bars}):
        raise Refused(f"{given}: the bars every change has are worked out from the rows, do not pass them")
    listed = models_of(change)
    kept = []
    for spec in every:  # a set the change lists no model on is one it cannot affect
        if spec["sets"] and not listed.get(spec["sets"][0]):
            not_tested.append(f"{spec['name']}: the change lists no model on {spec['sets'][0]}")
        else:
            kept.append(spec)
    every = kept
    if affects is not None:
        if not affects or any(a not in sets.SETS for a in affects):
            raise Refused(f"affects must be a non-empty list of set names, got {affects!r}; sets are {list(sets.SETS)}")
        kept = []
        for s in every:
            if s["sets"] and not set(s["sets"]) & (set(affects) | own_sets):
                not_tested.append(f"{s['name']}: the change does not affect {', '.join(s['sets'])}")
            else:
                kept.append(s)
        every = kept
    specs = every + own
    in_use = {x for s in specs for x in s["sets"] if x in sets.SETS}
    models = {x: set(listed.get(x, [])) | {m for s in own if x in s["sets"] for m in s["models"]} for x in in_use}
    for key, rows in rows_by_set.items():
        for row in rows:
            check_row(row, f"{key}/{row.get('meeting', '?')}")
    check_notes(notes, "note")
    check_notes(not_tested, "not_tested")
    check_rows(rows_by_set, base_rows_by_set, in_use, models)
    arm_json = {}
    if no_arm:
        not_tested.append("app arm and the bars every change has: this change runs no app arm")
    else:
        arm_file = ARMS / f"{arm}.json"
        if arm == "app" or not arm_file.is_file():
            raise Refused(f"arm {arm!r}: a change is compared with the app, never run as it; no arm file {arm_file.name} that is not the app's")
        arm_json = json.loads(arm_file.read_text())
        if arm_json.get("change") != change:
            raise Refused(f"arm {arm!r} belongs to the change {arm_json.get('change')!r}, not {change!r}")
    frozen, code = check_commits(frozen_commit, code_commit or "HEAD")
    computed = general_bars(every, rows_by_set, base_rows_by_set, not_tested, listed)
    from_rows = rows_bars(change, bars, rows_by_set, base_rows_by_set, not_tested)
    check_notes(not_tested, "not_tested")
    judged = judge_all(specs, [b for b in bars if b.get("name") not in {r["name"] for r in from_rows}] + computed + from_rows, change)
    value = {"change": change, "arm": arm, "options": {k: arm_json.get(k) for k in ("join", "piece", "lines")}, "code_commit": code,
             "frozen_commit": frozen, "sets": rows_by_set, "bars": judged, "worse": worse_than_base(rows_by_set, base_rows_by_set),
             "verdict": worked_out(judged), "not_tested": not_tested, "notes": list(notes)}
    return _save(_file(change), value)


def load(path_or_change) -> dict:
    p = Path(path_or_change)
    return json.loads((p if p.suffix == ".json" else _file(str(path_or_change))).read_text())


def final(change: str, together: list[dict]) -> dict:
    """Adds the combined run. A build stays a build only if every combined bar passed; the verdict before is kept as `alone`.
    The minimum of fixes-share-of-alone is looked up here, by change, in bars.json; the caller cannot give one.
    This function trusts the bars it is given; the combined-run task fills them from saved rows.
    TODO: work the figures out from saved rows (scoring.compare and problems/), so each is backed by recordings."""
    path = _file(change)
    v = json.loads(path.read_text())
    alone = v.get("alone", v["verdict"])
    bars = judge_all(bars_spec()["together"], together, change)
    v["alone"], v["together"] = alone, bars
    v["verdict"] = "needs-more" if alone == "build" and any(b["status"] != "passed" for b in bars) else alone
    _save(path, v)
    return v
