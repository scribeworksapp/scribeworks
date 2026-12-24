"""K1: the recordings of SCR-1759 and where they come from.

    import sets
    sets.recordings("new-en")      # rows like common.testset(): id, set, language, audio, reference, rttm, duration_s, speakers, plus group, heard_before
    sets.recordings("tune")        # all of the tune sets; also "check", "new", "reserve"

`tune-…` and `check-…` come from spikes/scr-1355 `common.testset()` (the older set names are mapped in OLD_SETS).
`new-…` and `reserve-…` come from `<run>/data/manifest-<set>.jsonl`, written by the preparation tasks. Every row is checked on load.
A reserve set raises ReserveLocked before anything else unless SCR1759_RESERVE=1; a set that is not prepared raises NotPrepared.

`group` is the people who share recordings: the AMI series (ES2011 for ES2011a to d), the Thai speaker code (S001), or the meeting's own name.
`heard_before` is True when the group is in a recording of a set that comes earlier in SETS' order.
"""
import json
import os
import re
import sys
from pathlib import Path

import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scr-1355"))
import common  # noqa: E402  (spikes/scr-1355, imported and never edited)

RUN = Path(os.environ.get("SCR1759_RUN", Path.home() / "_REPOS/scr-1759-run"))
RATE = 16000
FIELDS = ("id", "set", "language", "audio", "reference", "rttm", "duration_s", "speakers")


def _th(*codes):
    return ["Hijack_" + c for c in codes]


# Order matters: it decides heard_before.
SETS: dict[str, list[str]] = {
    "tune-internal": ["A", "B", "C"],
    "tune-en": ["ES2004a", "IS1009a", "TS3003a"],
    "tune-th": _th("S011_T051", "S012_T073", "S013_T014", "S014_T018"),
    "check-internal": ["H1602", "H1701"],
    "check-en": ["EN2002b", "IS1009b", "IS1008a", "TS3004a"],
    "check-th": _th("S016_T008", "S019_T044"),
    "new-en": ["ES2011a", "ES2011b", "ES2011c", "ES2011d", "TS3004b", "TS3004c", "TS3004d"],
    "new-th": _th("S001_T057", "S007_T045", "S008_T016", "S009_T070", "S040_T008", "S041_T050", "S042_T075", "S043_T018", "S044_T045", "S045_T058"),
    "reserve-en": ["IB4001", "IB4002", "IB4003", "IB4004", "IB4010", "IB4011"],
    "reserve-th": _th("S004_T029", "S022_T019", "S046_T022", "S047_T061", "S048_T071", "S057_T059", "S073_T006", "S074_T044", "S075_T074", "S076_T062"),
}
# The older set each tune/check recording sits in today (common.testset), so a re-made testset can't move one silently.
OLD_SETS = {"en-tune": "tune-en", "en-check": "check-en", "en-fresh": "check-en", "th-tune": "tune-th", "th-check": "check-th"}
KINDS = ("tune", "check", "new", "reserve")
# A group the default rule gets wrong is put here by the task that knows (id -> group). Empty until one does.
GROUP_OVERRIDES: dict[str, str] = {}


class ReserveLocked(Exception):
    """A reserve set was asked for without SCR1759_RESERVE=1."""


class NotPrepared(Exception):
    """A set's manifest or recordings are not there yet."""


class BadRow(Exception):
    """A recording row failed its checks; the message starts with the recording's name."""


def group_of(rec_id: str) -> str:
    if rec_id in GROUP_OVERRIDES:
        return GROUP_OVERRIDES[rec_id]
    if m := re.fullmatch(r"Hijack_(S\d+)_T\d+", rec_id):
        return m.group(1)
    if m := re.fullmatch(r"([A-Z]{2}\d{4})[a-z]", rec_id):
        return m.group(1)
    if re.fullmatch(r"IB\d{4}", rec_id):
        return "IB4"
    return rec_id


def _heard_before() -> dict[str, bool]:
    seen: dict[str, str] = {}
    for name, ids in SETS.items():
        for i in ids:
            seen.setdefault(group_of(i), name)
    return {i: seen[group_of(i)] != name for name, ids in SETS.items() for i in ids}


def _expand(name: str) -> list[str]:
    if name in SETS:
        return [name]
    if name in KINDS:
        return [s for s in SETS if s.startswith(name + "-")]
    raise ValueError(f"unknown set {name!r}; use one of {list(SETS) + list(KINDS)}")


def locked(name: str) -> bool:
    return any(s.startswith("reserve-") for s in _expand(name)) and os.environ.get("SCR1759_RESERVE") != "1"


def manifest_path(set_name: str) -> Path:
    return RUN / "data" / f"manifest-{set_name}.jsonl"


def check_row(row: dict, set_name: str) -> dict:
    """Checks one row and returns it. Raises BadRow naming the recording."""
    name = str(row.get("id", "?"))
    missing = [f for f in FIELDS if f not in row]
    if missing:
        raise BadRow(f"{name}: missing fields {missing}")
    if row["id"] not in SETS[set_name]:
        raise BadRow(f"{name}: not in {set_name}")
    if row["set"] != set_name:
        raise BadRow(f"{name}: set is {row['set']!r}, want {set_name!r}")
    if row["language"] != set_name.rsplit("-", 1)[-1] and not set_name.endswith("internal"):
        raise BadRow(f"{name}: language {row['language']!r} does not fit {set_name}")
    for key in ("audio", "reference", "rttm"):
        if not Path(row[key]).is_file():
            raise BadRow(f"{name}: {key} file is missing")
    info = sf.info(row["audio"])
    if info.samplerate != RATE or info.channels != 1:
        raise BadRow(f"{name}: want 16 kHz mono, got {info.samplerate} Hz, {info.channels} channels")
    if abs(info.frames / info.samplerate - row["duration_s"]) > 0.5:
        raise BadRow(f"{name}: duration_s {row['duration_s']} does not match the audio")
    names = {t[2] for t in common.load_rttm(row["rttm"])}
    if row["speakers"] != len(names):
        raise BadRow(f"{name}: speakers is {row['speakers']}, the rttm has {len(names)}")
    return row


def _rows(set_name: str) -> list[dict]:
    ids = SETS[set_name]
    if set_name.startswith(("tune-", "check-")):
        old = common.testset()
        rows = []
        for i in ids:
            if i not in old:
                raise NotPrepared(f"{set_name}: {i} is not in common.testset()")
            if old[i]["set"] not in OLD_SETS and old[i]["set"] != "paired":
                raise BadRow(f"{i}: sits in the older set {old[i]['set']!r}, which has no mapping")
            if old[i]["set"] != "paired" and OLD_SETS[old[i]["set"]] != set_name:
                raise BadRow(f"{i}: the older set {old[i]['set']!r} maps to {OLD_SETS[old[i]['set']]}, not {set_name}")
            rows.append({**old[i], "set": set_name})
    else:
        path = manifest_path(set_name)
        if not path.is_file():
            raise NotPrepared(f"{set_name}: no manifest at {path}")
        rows = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
        have = {r.get("id") for r in rows}
        if absent := [i for i in ids if i not in have]:
            raise NotPrepared(f"{set_name}: manifest has no row for {absent}")
    by_id = {r["id"]: check_row(r, set_name) for r in rows if r["id"] in ids}
    return [by_id[i] for i in ids]


def recordings(name: str) -> list[dict]:
    """The rows of a set (or of all `tune`, `check`, `new` or `reserve` sets), in the order of SETS."""
    if locked(name):
        raise ReserveLocked(f"{name}: the reserve is locked; only the combined run, the preparation tasks and the warm-up set SCR1759_RESERVE=1")
    heard = _heard_before()
    out = []
    for set_name in _expand(name):
        for row in _rows(set_name):
            out.append({**row, "group": group_of(row["id"]), "heard_before": heard[row["id"]]})
    return out


def ids(name: str) -> list[str]:
    """The recording ids of a set, without touching any file (and so without unlocking anything)."""
    return [i for s in _expand(name) for i in SETS[s]]


def overlap(first: str, second: str) -> set[str]:
    """Groups that appear in both sets. Works from the lists, so it needs no data and does not open the reserve."""
    return {group_of(i) for i in ids(first)} & {group_of(i) for i in ids(second)}
