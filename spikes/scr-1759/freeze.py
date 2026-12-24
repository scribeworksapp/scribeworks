"""The freeze: no change meets the `new` or `reserve` recordings before its
values are committed, and none gets a second try with other values unseen.

An arm is `arms/<name>.json` (see the contract K3). `arm_hash` covers the arm
file, every module it names and the files those modules import from `rules/`.
The app's own files are not hashed; the commit of `src/` goes in the log as
its own field.

`new` and `reserve` are judged apart: other values on `reserve` after a run on
`new` are allowed. The combined run uses its own `together-...` change names.
"""
import fcntl
import hashlib
import json
import os
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
FROZEN_FAMILIES = ("new", "reserve")
FREE_FAMILIES = ("tune", "check")
APP_ARM = "app"
_EXTS = (".ts", ".mts", ".js", ".mjs", ".json")
# Every quoted relative path (single, double or backtick quotes), whatever is
# around it: static, side-effect, re-export, dynamic and new URL() forms, over
# several lines, with comments inside. Paths that land under rules/ count.
_QUOTED_REL = re.compile(r"""(['"`])(\.{1,2}/[^'"`\n]*)\1""")


class NotCommitted(Exception):
    pass


class AlreadyProven(Exception):
    pass


def run_dir() -> Path:
    return Path(os.environ.get("SCR1759_RUN") or Path.home() / "_REPOS" / "scr-1759-run")


def log_path() -> Path:
    return run_dir() / "proof-log.jsonl"


def _arm_path(arm, base: Path) -> Path:
    if isinstance(arm, Path):
        return arm
    return base / "arms" / f"{arm}.json"


def _load_arm(arm, base: Path):
    path = _arm_path(arm, base)
    if not path.is_file():
        raise FileNotFoundError(f"arm file missing: {path}")
    try:
        data = json.loads(path.read_text())
    except json.JSONDecodeError as e:
        raise ValueError(f"{path}: not valid JSON ({e.msg} at line {e.lineno})") from None
    if data.get("name") != path.stem:
        raise ValueError(f"{path}: name {data.get('name')!r} differs from the file name {path.stem!r}")
    return path, data


def _module_names(data: dict) -> list[str]:
    names = []
    if data.get("join"):
        names.append(data["join"]["module"])
    for p in data.get("piece") or []:
        names.append(p["module"])
    if data.get("lines"):
        names.append(data["lines"]["module"])
    return names


def _resolve(target: Path) -> Path | None:
    candidates = [target]
    candidates += [target.with_name(target.name + e) for e in _EXTS]
    if target.suffix in (".js", ".mjs"):
        candidates.append(target.with_suffix(".ts"))
    candidates += [target / ("index" + e) for e in _EXTS]
    for c in candidates:
        if c.is_file():
            return c
    return None


def _files_of(arm, base: Path) -> list[Path]:
    """The arm file, its modules and what they import from rules/, sorted."""
    base = Path(base).resolve()
    rules = base / "rules"
    arm_file, data = _load_arm(arm, base)
    found = {arm_file.resolve()}
    todo = []
    for name in _module_names(data):
        mod = base / name
        if not mod.is_file():
            raise FileNotFoundError(f"{arm_file} names a module that is missing: {mod}")
        todo.append(mod.resolve())
    while todo:
        f = todo.pop()
        if f in found:
            continue
        found.add(f)
        text = f.read_text()
        for _, spec in _QUOTED_REL.findall(text):
            target = Path(os.path.normpath(f.parent / spec))
            if rules not in (target, *target.parents):
                continue
            hit = _resolve(target)
            if hit is None:
                raise FileNotFoundError(f"{f} refers to {spec}, which is missing under rules/")
            todo.append(hit.resolve())
    return sorted(found)


def arm_hash(arm, base: Path = HERE) -> str:
    base = Path(base).resolve()
    h = hashlib.sha256()
    for f in _files_of(arm, base):
        rel = f.relative_to(base) if base in f.parents else f
        h.update(str(rel).encode() + b"\0" + f.read_bytes() + b"\0")
    return h.hexdigest()


def _git(base: Path, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["git", "-C", str(base), *args], capture_output=True, text=True)


def _is_committed(f: Path, base: Path) -> bool:
    """True when the file is tracked and equals the one in HEAD."""
    if _git(base, "ls-files", "--error-unmatch", "--", str(f)).returncode != 0:
        return False
    return _git(base, "diff", "--quiet", "HEAD", "--", str(f)).returncode == 0


def src_commit(base: Path = HERE) -> str:
    top = _git(base, "rev-parse", "--show-toplevel").stdout.strip()
    out = _git(Path(top), "log", "-1", "--format=%H", "--", "src")
    if out.returncode != 0:
        raise RuntimeError(f"git log failed in {top}")
    return out.stdout.strip()


def _family(set_name: str) -> str:
    fam = set_name.split("-")[0]
    if fam not in FROZEN_FAMILIES + FREE_FAMILIES:
        raise ValueError(f"unknown set {set_name!r}")
    return fam


def history(change: str) -> list[dict]:
    path = log_path()
    if not path.exists():
        return []
    rows = []
    with open(path) as fh:
        for n, line in enumerate(fh, 1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                raise ValueError(f"{path}: line {n} is not valid JSON") from None
            if row.get("change") == change:
                rows.append(row)
    return rows


def _check(arm, set_name: str, base: Path, hash_: str, change: str, name: str) -> None:
    fam = _family(set_name)
    if fam in FREE_FAMILIES or name == APP_ARM:
        return
    for f in _files_of(arm, base):
        if not _is_committed(f, base):
            raise NotCommitted(f"{f.name} is not committed (arm {name}, set {set_name})")
    for row in history(change):
        if _family(row["set"]) == fam and row["arm_hash"] != hash_:
            raise AlreadyProven(
                f"change {change} already ran on {fam} sets with arm hash "
                f"{row['arm_hash'][:12]}; this arm is {hash_[:12]}"
            )


def _ident(arm, base: Path):
    _, data = _load_arm(arm, base)
    return data["name"], data["change"]


def check(arm, set_name: str, base: Path = HERE) -> None:
    name, change = _ident(arm, base)
    _check(arm, set_name, Path(base), arm_hash(arm, base), change, name)


def record(arm, set_name: str, meeting: str, model: str, base: Path = HERE, inputs_hash: str | None = None) -> dict:
    """Log a run before its first decode. Re-checks under the lock, so two
    processes cannot both log different values for one change. `inputs_hash`
    (the runner's hash of everything but the arm) is logged when given; a rerun
    with the same arm hash is never a second try, whatever it says."""
    base = Path(base)
    name, change = _ident(arm, base)
    h = arm_hash(arm, base)
    _family(set_name)
    row = {"change": change, "arm": name, "arm_hash": h, "commit": src_commit(base),
           "set": set_name, "meeting": meeting, "model": model,
           "at": datetime.now(timezone.utc).isoformat()}
    if inputs_hash is not None:
        row["inputs_hash"] = inputs_hash
    path = log_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(str(path) + ".lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        history(change)  # a broken log stops the run, even on tune and check
        _check(arm, set_name, base, h, change, name)
        fd = os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o644)
        try:
            os.write(fd, (json.dumps(row) + "\n").encode())
            os.fsync(fd)
        finally:
            os.close(fd)
    return row
