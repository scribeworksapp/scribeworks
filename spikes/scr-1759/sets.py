"""K1: the recordings of SCR-1759 and where they come from.

    import sets
    sets.recordings("new-en")      # rows like common.testset(): id, set, language, audio, reference, rttm, duration_s, speakers, plus group, heard_before
    sets.recordings("tune")        # all of the tune sets; also "check", "new", "reserve"

`tune-…` and `check-…` come from spikes/scr-1355 `common.testset()` (the older set names are mapped in OLD_SETS).
`new-…` and `reserve-…` come from `<run>/data/manifest-<set>.jsonl`, written by the preparation tasks. Every row is checked on load.
A reserve set raises ReserveLocked before anything else unless SCR1759_RESERVE=1; a set that is not prepared raises NotPrepared.

`group` and `heard_before` come from the fixed tables PEOPLE and GROUPS below (speaker ids of the corpora, no scoring, no words). `group` is
the people who share recordings. `heard_before` is True when a person is in a recording of a set that comes earlier in SETS' order. A manifest
row for `new-…` or `reserve-…` must carry both, and BadRow is raised when it disagrees with the tables. The internal meetings share one known
person (the owner) and nothing else is known about them, so they are one group.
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
# Who is in each recording, by the speaker ids of the corpus (AMI global names, the Thai codes in the transcripts). Taken from
# who is in each session, never from scoring or from words. The internal meetings have one known person in common (the owner); the
# other speakers are not known, so the internal meetings are one group and nothing is said about the rest.
PEOPLE: dict[str, str] = {
    'A': 'owner',
    'B': 'owner',
    'C': 'owner',
    'ES2004a': 'FEE013 FEE016 MEE014 MEO015',
    'IS1009a': 'FIE088 FIO084 FIO087 FIO089',
    'TS3003a': 'MTD0010ID MTD009PM MTD011UID MTD012ME',
    'Hijack_S011_T051': 'F08 M03 M04',
    'Hijack_S012_T073': 'F08 M03 M04',
    'Hijack_S013_T014': 'F09 F10 F11',
    'Hijack_S014_T018': 'F09 F10 F11',
    'H1602': 'owner',
    'H1701': 'owner',
    'EN2002b': 'FEO070 FEO072 MEE071 MEE073',
    'IS1009b': 'FIE088 FIO084 FIO087 FIO089',
    'IS1008a': 'FIE038 FIE073 MIE085 MIO086',
    'TS3004a': 'MTD013PM MTD014ID MTD015UID MTD016ME',
    'Hijack_S016_T008': 'M05 M06 M07',
    'Hijack_S019_T044': 'F12 M08 M09',
    'ES2011a': 'FEE041 FEE042 FEE043 FEE044',
    'ES2011b': 'FEE041 FEE042 FEE043 FEE044',
    'ES2011c': 'FEE041 FEE042 FEE043 FEE044',
    'ES2011d': 'FEE041 FEE042 FEE043 FEE044',
    'TS3004b': 'MTD013PM MTD014ID MTD015UID MTD016ME',
    'TS3004c': 'MTD013PM MTD014ID MTD015UID MTD016ME',
    'TS3004d': 'MTD013PM MTD014ID MTD015UID MTD016ME',
    'Hijack_S001_T057': 'F01 F02 M01',
    'Hijack_S007_T045': 'F05 F06 F07',
    'Hijack_S008_T016': 'F05 F06 F07',
    'Hijack_S009_T070': 'F05 F06 F07',
    'Hijack_S040_T008': 'F25 F26 F27',
    'Hijack_S041_T050': 'F25 F26 F27',
    'Hijack_S042_T075': 'F25 F26 F27',
    'Hijack_S043_T018': 'M16 M17 M18',
    'Hijack_S044_T045': 'M16 M17 M18',
    'Hijack_S045_T058': 'M16 M17 M18',
    'IB4001': 'FIE038 FIO093 MIO091 MIO092',
    'IB4002': 'FIE038 FIO093 MIO091 MIO092',
    'IB4003': 'FIE037 MIO036 MIO039 MIO094',
    'IB4004': 'FIE037 MIO036 MIO039 MIO094',
    'IB4010': 'FIE038 MIO036 MIO046 MIO095',
    'IB4011': 'FIE038 MIO036 MIO046 MIO095',
    'Hijack_S004_T029': 'F03 F04 M02',
    'Hijack_S022_T019': 'F13 F14 M10',
    'Hijack_S046_T022': 'M19 M20 M21',
    'Hijack_S047_T061': 'M19 M20 M21',
    'Hijack_S048_T071': 'M19 M20 M21',
    'Hijack_S057_T059': 'F31 M25 M26',
    'Hijack_S073_T006': 'M35 M36 M37',
    'Hijack_S074_T044': 'M35 M36 M37',
    'Hijack_S075_T074': 'M35 M36 M37',
    'Hijack_S076_T062': 'F39 F40 F41',
}

# People who share recordings: the connected sets of PEOPLE. A test checks the two tables agree. `group` is the key.
GROUPS: dict[str, list[str]] = {
    'internal': ['A', 'B', 'C', 'H1602', 'H1701'],
    'ES2004': ['ES2004a'],
    'IS1009': ['IS1009a', 'IS1009b'],
    'TS3003': ['TS3003a'],
    'EN2002': ['EN2002b'],
    'IS1008-IB4': ['IS1008a', 'IB4001', 'IB4002', 'IB4003', 'IB4004', 'IB4010', 'IB4011'],
    'TS3004': ['TS3004a', 'TS3004b', 'TS3004c', 'TS3004d'],
    'ES2011': ['ES2011a', 'ES2011b', 'ES2011c', 'ES2011d'],
    'th-S011-S012': ['Hijack_S011_T051', 'Hijack_S012_T073'],
    'th-S013-S014': ['Hijack_S013_T014', 'Hijack_S014_T018'],
    'th-S016': ['Hijack_S016_T008'],
    'th-S019': ['Hijack_S019_T044'],
    'th-S001': ['Hijack_S001_T057'],
    'th-S007-S008-S009': ['Hijack_S007_T045', 'Hijack_S008_T016', 'Hijack_S009_T070'],
    'th-S040-S041-S042': ['Hijack_S040_T008', 'Hijack_S041_T050', 'Hijack_S042_T075'],
    'th-S043-S044-S045': ['Hijack_S043_T018', 'Hijack_S044_T045', 'Hijack_S045_T058'],
    'th-S004': ['Hijack_S004_T029'],
    'th-S022': ['Hijack_S022_T019'],
    'th-S046-S047-S048': ['Hijack_S046_T022', 'Hijack_S047_T061', 'Hijack_S048_T071'],
    'th-S057': ['Hijack_S057_T059'],
    'th-S073-S074-S075': ['Hijack_S073_T006', 'Hijack_S074_T044', 'Hijack_S075_T074'],
    'th-S076': ['Hijack_S076_T062'],
}


class ReserveLocked(Exception):
    """A reserve set was asked for without SCR1759_RESERVE=1."""


class NotPrepared(Exception):
    """A set's manifest or recordings are not there yet."""


class BadRow(Exception):
    """A recording row failed its checks; the message starts with the recording's name."""


def group_of(rec_id: str) -> str:
    for name, members in GROUPS.items():
        if rec_id in members:
            return name
    raise KeyError(f"{rec_id}: not in GROUPS")


def _order() -> list[str]:
    return [i for ids in SETS.values() for i in ids]


def heard_before_of(rec_id: str, sets_table: dict | None = None) -> bool:
    """True when a person of this recording is in a recording of a set that comes earlier in SETS' order."""
    sets_table = sets_table or SETS
    mine = next(n for n, ids in sets_table.items() if rec_id in ids)
    names = list(sets_table)
    earlier = {p for n in names[:names.index(mine)] for i in sets_table[n] for p in PEOPLE[i].split()}
    return bool(earlier & set(PEOPLE[rec_id].split()))


def _expand(name: str) -> list[str]:
    if name in SETS:
        return [name]
    if name in KINDS:
        return [s for s in SETS if s.startswith(name + "-")]
    raise ValueError(f"unknown set {name!r}; use one of {list(SETS) + list(KINDS)}")


def locked(name: str) -> bool:
    return any(s.startswith("reserve-") for s in _expand(name)) and os.environ.get("SCR1759_RESERVE") != "1"


def _require_unlocked(set_name: str) -> None:
    if set_name.startswith("reserve-") and os.environ.get("SCR1759_RESERVE") != "1":
        raise ReserveLocked(f"{set_name}: the reserve is locked; only the combined run, the preparation tasks and the warm-up set SCR1759_RESERVE=1")


def manifest_path(set_name: str) -> Path:
    _require_unlocked(set_name)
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
    if set_name.startswith(("new-", "reserve-")):
        for key, want in (("group", group_of(row["id"])), ("heard_before", heard_before_of(row["id"]))):
            if key not in row:
                raise BadRow(f"{name}: a manifest row needs {key}")
            if row[key] != want:
                raise BadRow(f"{name}: {key} is {row[key]!r}, the table in sets.py says {want!r}")
    return row


def _rows(set_name: str) -> list[dict]:
    _require_unlocked(set_name)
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
    return [{**row, "group": group_of(row["id"]), "heard_before": heard_before_of(row["id"])} for set_name in _expand(name) for row in _rows(set_name)]


def ids(name: str) -> list[str]:
    """The recording ids of a set, without touching any file (and so without unlocking anything)."""
    return [i for s in _expand(name) for i in SETS[s]]


def overlap(first: str, second: str) -> set[str]:
    """Groups that appear in both sets, and people (as `person:<id>`) that appear in both. Works from the tables, so it needs no data and does not open the reserve."""
    a, b = ids(first), ids(second)
    groups = {group_of(i) for i in a} & {group_of(i) for i in b}
    people = {p for i in a for p in PEOPLE[i].split()} & {p for i in b for p in PEOPLE[i].split()}
    return groups | {f"person:{p}" for p in people}


def table_problems() -> list[str]:
    """Where GROUPS and PEOPLE disagree: a group whose members share nobody, two groups that share a person, a recording in no group or two."""
    out = []
    members = [i for g in GROUPS.values() for i in g]
    out += [f"{i}: not in exactly one group" for i in _order() if members.count(i) != 1]
    out += [f"{i}: in a group but in no set" for i in members if i not in _order()]
    owner: dict[str, str] = {}
    for g, ids_ in GROUPS.items():
        for i in ids_:
            for p in PEOPLE[i].split():
                if owner.setdefault(p, g) != g:
                    out.append(f"person {p} is in groups {owner[p]} and {g}")
    for g, ids_ in GROUPS.items():  # every group must hang together through shared people
        left, seen = list(ids_[1:]), set(PEOPLE[ids_[0]].split())
        while left:
            nxt = next((i for i in left if seen & set(PEOPLE[i].split())), None)
            if nxt is None:
                out.append(f"group {g} does not hang together: {left}")
                break
            left.remove(nxt)
            seen |= set(PEOPLE[nxt].split())
    return out
