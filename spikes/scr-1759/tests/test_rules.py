"""Tests of the rules: recordings, verdicts, the privacy check and the problem loader.
Run: cd spikes/scr-1759 && timeout 120 <python> -m unittest tests.test_rules
Tests that need an internal recording or reference are in classes whose name ends in OnHost. They print counts, never words."""
import atexit
import contextlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
import private_check  # noqa: E402
import problems  # noqa: E402
import scoring  # noqa: E402
import sets  # noqa: E402
import verdict  # noqa: E402
from tests import made_up  # noqa: E402

FIXTURE = HERE / "fixtures" / "meeting"
PY = sys.executable


def git(*args):
    return subprocess.run(["git", "-C", str(HERE)] + list(args), capture_output=True, text=True, check=True).stdout.strip()


class Temp(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="scr1759-test-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        patch = mock.patch.dict(os.environ, {"SCR1759_RUN": str(self.tmp / "run")})
        patch.start()
        self.addCleanup(patch.stop)
        os.environ.pop("SCR1759_RESERVE", None)
        run = mock.patch.object(sets, "RUN", self.tmp / "run")
        run.start()
        self.addCleanup(run.stop)

    def write_private_sources(self):
        """Made-up internal and public sources shaped like the real ones (entries with start, speaker and text), so tests that are not OnHost need nothing from the host."""
        refs, decodes, public = (self.tmp / n for n in ("refs", "decodes", "public"))
        for d in (refs, decodes, public):
            d.mkdir(exist_ok=True)
        (refs / "m.json").write_text(json.dumps([
            {"start": 0, "end": 1, "speaker": "S1", "text": "the committee agreed"},
            {"start": 1, "end": 2, "speaker": "S2", "text": "yes indeed"},
            {"start": 2, "end": 3, "speaker": "S1", "text": "on zebra marmalade tuesday afternoon"},
            {"start": 5, "end": 6, "speaker": "S1", "text": "at the end of the day"}]))
        (decodes / "m.json").write_text(json.dumps({"pieces": [{"start": 0, "speaker": "S1", "text": "purple walrus"},
                                                                {"start": 1, "speaker": "S1", "text": "negotiated seven yellow lanterns"}]}))
        # Public text like AMI: one or two words an entry. It has nothing of the above.
        (public / "p.json").write_text(json.dumps([{"start": i, "speaker": "A", "text": w} for i, w in enumerate("nothing to see here at all today".split())]))
        patch = mock.patch.dict(os.environ, {"SCR1759_PRIVATE_REFS": str(refs), "SCR1759_PRIVATE_DECODES": str(decodes), "SCR1759_PUBLIC_REFS": str(public)})
        patch.start()
        self.addCleanup(patch.stop)
        private_check._index.cache_clear()


_ROWS = {}
_FOLDER = tempfile.mkdtemp(prefix="scr1759-rows-")
atexit.register(shutil.rmtree, _FOLDER, True)


def rows_for(set_name, worse=None, one_speaker=()):
    """Real score() rows (K5) for every recording of a set, from made-up references: each run has a share of its words wrong
    (0.20 unless `worse` gives another share for a recording); `one_speaker` lists recordings whose run puts everybody in one speaker."""
    worse = worse or {}
    key = (set_name, tuple(sorted(worse.items())), tuple(sorted(one_speaker)))
    if key not in _ROWS:
        out = []
        for n, rec in enumerate(sets.ids(set_name)):
            entries = made_up.long_entries(seed=n + 1, minutes=2)
            meeting = made_up.make_row(Path(_FOLDER) / set_name, rec, entries, language="th" if set_name.endswith("-th") else "en", set_name=set_name, group=sets.group_of(rec))
            lines = made_up.lines_with_errors(entries, worse.get(rec, 0.20), seed=n)
            turns = made_up.turns_of(entries)
            if rec in one_speaker:
                turns = [[a, b, "p0"] for a, b, _ in turns]
            out.append(scoring.score(meeting, {"meeting": rec, "lines": lines, "turns": turns}))
        _ROWS[key] = out
    return _ROWS[key]


def models_for(set_name, models, **kw):
    """{`<set>:<model>`: rows}: the same rows under each model (`kw` goes to rows_for for the first model only, `other` for the rest)."""
    return {f"{set_name}:{m}": rows_for(set_name, **(kw if i == 0 else {})) for i, m in enumerate(models)}


class ManifestRows(Temp):
    def manifest(self, set_name, mutate=None):
        rows = []
        for i in sets.SETS[set_name]:
            rows.append({"id": i, "set": set_name, "language": set_name.rsplit("-", 1)[1], "audio": str(FIXTURE / "audio.wav"), "reference": str(FIXTURE / "reference.json"),
                         "rttm": str(FIXTURE / "reference.rttm"), "duration_s": 60.0, "speakers": 2, "group": sets.group_of(i), "heard_before": sets.heard_before_of(i)})
        if mutate:
            mutate(rows)
        path = sets.manifest_path(set_name)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("".join(json.dumps(r) + "\n" for r in rows))

    def test_manifest_row_is_checked(self):
        self.manifest("new-en")
        rows = sets.recordings("new-en")  # the good manifest loads, so the failures below are about the planted fault
        self.assertEqual([r["id"] for r in rows], sets.SETS["new-en"])
        self.assertEqual({r["group"] for r in rows}, {"ES2011", "TS3004"})
        self.assertEqual({r["id"]: r["heard_before"] for r in rows}["TS3004b"], True)  # TS3004a is in check-en
        self.assertEqual({r["id"]: r["heard_before"] for r in rows}["ES2011a"], False)

        def missing_file(rows):
            rows[2]["audio"] = str(self.tmp / "nope.wav")

        def wrong_rate(rows):
            sf.write(self.tmp / "slow.wav", np.zeros(8000 * 60, dtype="float32"), 8000)
            rows[3]["audio"] = str(self.tmp / "slow.wav")

        def wrong_speakers(rows):
            rows[4]["speakers"] = 3

        for fault, bad, word in ((missing_file, "ES2011c", "missing"), (wrong_rate, "ES2011d", "16 kHz"), (wrong_speakers, "TS3004b", "speakers")):
            with self.subTest(fault.__name__):
                self.manifest("new-en", fault)
                with self.assertRaises(sets.BadRow) as cm:
                    sets.recordings("new-en")
                self.assertTrue(str(cm.exception).startswith(bad), str(cm.exception))
                self.assertIn(word, str(cm.exception))

    def test_group_and_heard_before_must_be_there_and_agree_with_the_table(self):
        def wrong_group(rows):
            rows[0]["group"] = "th-S001"

        def wrong_heard(rows):
            rows[4]["heard_before"] = False  # TS3004b: its people are in TS3004a

        def no_group(rows):
            del rows[1]["group"]

        def no_heard(rows):
            del rows[2]["heard_before"]

        self.manifest("new-en")
        sets.recordings("new-en")
        for fault, bad, word in ((wrong_group, "ES2011a", "group"), (wrong_heard, "TS3004b", "heard_before"), (no_group, "ES2011b", "group"), (no_heard, "ES2011c", "heard_before")):
            with self.subTest(fault.__name__):
                self.manifest("new-en", fault)
                with self.assertRaises(sets.BadRow) as cm:
                    sets.recordings("new-en")
                self.assertTrue(str(cm.exception).startswith(bad) and word in str(cm.exception), str(cm.exception))

    def test_manifest_with_a_row_missing_is_not_prepared(self):
        self.manifest("new-en", lambda rows: rows.pop())
        with self.assertRaises(sets.NotPrepared) as cm:
            sets.recordings("new-en")
        self.assertIn("TS3004d", str(cm.exception))


class Groups(unittest.TestCase):
    def test_the_tables_agree(self):
        self.assertEqual(sets.table_problems(), [])
        # The check can see a fault: put a person of ES2011 into another group's recording, and drop a recording from every group.
        people = {**sets.PEOPLE, "TS3004b": sets.PEOPLE["ES2011a"]}
        with mock.patch.object(sets, "PEOPLE", people):
            self.assertTrue(any("person" in p for p in sets.table_problems()))
        groups = {**sets.GROUPS, "ES2011": ["ES2011a", "ES2011b", "ES2011c"]}
        with mock.patch.object(sets, "GROUPS", groups):
            self.assertTrue(any("ES2011d" in p for p in sets.table_problems()))

    def test_thai_groups_are_who_is_in_the_session(self):
        by = lambda name: {sets.group_of(i) for i in sets.ids(name)}  # noqa: E731
        self.assertEqual(by("new-th"), {"th-S001", "th-S007-S008-S009", "th-S040-S041-S042", "th-S043-S044-S045"})
        self.assertEqual(len(by("reserve-th")), 6)
        self.assertEqual(by("tune-th"), {"th-S011-S012", "th-S013-S014"})
        self.assertEqual(sets.group_of("Hijack_S008_T016"), sets.group_of("Hijack_S009_T070"))

    def test_heard_before_follows_the_people(self):
        got = {i: sets.heard_before_of(i) for i in sets.ids("reserve-en")}
        self.assertEqual(got, {"IB4001": True, "IB4002": True, "IB4003": False, "IB4004": False, "IB4010": True, "IB4011": True})  # FIE038 is in IS1008a
        self.assertEqual({i: sets.heard_before_of(i) for i in ("ES2011a", "TS3004b")}, {"ES2011a": False, "TS3004b": True})
        self.assertFalse(sets.heard_before_of("Hijack_S008_T016"))  # S007 is in the same set, not an earlier one


class Reserve(Temp):
    def test_reserve_is_locked(self):
        for name in ("reserve-en", "reserve-th", "reserve"):
            with self.subTest(name), self.assertRaises(sets.ReserveLocked):
                sets.recordings(name)  # nothing is prepared, and it is still ReserveLocked and not NotPrepared
        with mock.patch.dict(os.environ, {"SCR1759_RESERVE": "yes"}), self.assertRaises(sets.ReserveLocked):
            sets.recordings("reserve-en")  # only "1" opens it
        with mock.patch.dict(os.environ, {"SCR1759_RESERVE": "1"}):
            for name in ("reserve-en", "reserve-th"):
                with self.subTest(name), self.assertRaises(sets.NotPrepared) as cm:
                    sets.recordings(name)
                self.assertIn(name, str(cm.exception))
        with self.assertRaises(sets.NotPrepared):  # the other sets are not locked
            sets.recordings("new-th")

    def test_the_lock_is_in_the_inner_functions_too(self):
        for set_name in ("reserve-en", "reserve-th"):
            with self.subTest(set_name):
                with self.assertRaises(sets.ReserveLocked):
                    sets._rows(set_name)
                with self.assertRaises(sets.ReserveLocked):
                    sets.manifest_path(set_name)
        self.assertEqual(sets.manifest_path("new-en").name, "manifest-new-en.jsonl")

    def test_nobody_is_in_new_and_reserve(self):
        for a in ("new-en", "new-th", "new"):
            for b in ("reserve-en", "reserve-th", "reserve"):
                with self.subTest(a=a, b=b):
                    self.assertEqual(sets.overlap(a, b), set())
        # The check can see an overlap. English: one of the four ES2011 recordings goes to the reserve.
        for moved, still_in, expected in (("ES2011d", "new-en", "ES2011"), ("Hijack_S009_T070", "new-th", "th-S007-S008-S009")):
            lang = "en" if moved.startswith("ES") else "th"
            planted = {**sets.SETS, f"new-{lang}": [i for i in sets.SETS[f"new-{lang}"] if i != moved], f"reserve-{lang}": sets.SETS[f"reserve-{lang}"] + [moved]}
            with self.subTest(moved=moved), mock.patch.object(sets, "SETS", planted):
                # S009 moves to the reserve while S007 and S008 (the same three people) stay in new: the groups and the people overlap.
                found = sets.overlap("new", "reserve")
                self.assertIn(expected, found)
                self.assertTrue(any(f.startswith("person:") for f in found), found)

    def test_one_thai_person_in_both_is_caught(self):
        # A single person in two sessions: give S022 (reserve) the speaker code F25 of the new S040 to S042 people.
        people = {**sets.PEOPLE, "Hijack_S022_T019": sets.PEOPLE["Hijack_S022_T019"] + " F25"}
        with mock.patch.object(sets, "PEOPLE", people):
            self.assertEqual(sets.overlap("new-th", "reserve-th"), {"person:F25"})


class RealSetsOnHost(unittest.TestCase):
    def test_tune_and_check_come_from_the_old_test_set(self):
        for name, count in (("tune-internal", 3), ("tune-en", 3), ("tune-th", 4), ("check-internal", 2), ("check-en", 4), ("check-th", 2)):
            rows = sets.recordings(name)
            self.assertEqual(len(rows), count, name)
            self.assertEqual({r["set"] for r in rows}, {name})
            self.assertTrue(all(k in r for r in rows for k in sets.FIELDS + ("group", "heard_before")))
        self.assertEqual(len(sets.recordings("tune")), 10)
        self.assertEqual(len(sets.recordings("check")), 8)


def named(bars, name, **change):
    return [{**b, **change} if b["name"] == name else b for b in bars]


FROM_ROWS = {n for table in verdict.bars_spec()["from_rows"].values() for n in table}


def measured(change, break_one=None, small_one=None):
    """The change's own bars, each just passing (the general bars and the from_rows bars are worked out by verdict; for those only n is given),
    with one that fails or has too few cases when asked."""
    out = []
    for s in verdict.split_spec(change)[1]:
        n = s["min_n"] if s["min_n"] is not None else 20
        if s["name"] == "th-speaker-error-down-10min":  # its n is counted from the rows
            out.append({"name": s["name"]})
            continue
        if s["name"] in FROM_ROWS:
            trio = {"word-error-not-up", "agreement-gain", "agreement-gain-interval-low"}  # these three count the same cases
            few = small_one == s["name"] or (small_one in trio and s["name"] in trio)
            out.append({"name": s["name"], "n": n - 1 if few else n})
            continue
        value = {"at-most": s["limit"], "at-least": s["limit"], "above": s["limit"] + 1}[s["direction"]]
        if s["name"] == break_one:
            value = value + 5 if s["direction"] == "at-most" else value - 5
        if s["name"] == small_one:
            n = max(n - 1, 0)
            value = value + 5 if s["direction"] == "at-most" else value - 5  # would fail if it were judged
        low = value - 1 if s["unit"] == "points" else max(0, value - 1)
        out.append({"name": s["name"], "value": value, "n": n, "interval": [low, value + 1]})
    return out


def together_bars(change, break_one=None, small_one=None):
    out = []
    for s in verdict.bars_spec()["together"]:
        value = {"at-most": s["limit"], "at-least": s["limit"], "above": s["limit"] + 1}[s["direction"]]
        n = s["min_n"] if s["min_n"] is not None else s["min_n_by_change"][change]
        if s["name"] == break_one:
            value = value + 5 if s["direction"] == "at-most" else value - 5
        if s["name"] == small_one:
            n -= 1
        out.append({"name": s["name"], "value": value, "n": n, "interval": [max(0, value - 1), value + 1]})
    return out


EN_MODELS, TH_MODELS = ["parakeet", "whisper-small"], ["thai", "whisper-small"]


def all_in(set_name, share):
    return {r: share for r in sets.ids(set_name)}


class Verdicts(Temp):
    def setUp(self):
        super().setUp()
        self.write_private_sources()
        self.code, self.frozen = git("rev-parse", "HEAD"), git("rev-parse", "HEAD~1")
        arms = self.tmp / "arms"
        arms.mkdir()
        for change in ("SCR-1751", "SCR-1752", "SCR-1753", "SCR-1756"):
            (arms / f"{change.lower()}.json").write_text(json.dumps({"name": change.lower(), "change": change, "join": None, "piece": [], "lines": None, "engine": "1.12.35"}))
        (arms / "app.json").write_text((HERE / "arms" / "app.json").read_text())
        patch = mock.patch.object(verdict, "ARMS", arms)
        patch.start()
        self.addCleanup(patch.stop)
        # the app's rows (20% of the words wrong), and parakeet's rows 1 point better on every recording
        self.pk_base = models_for("new-en", ["parakeet"])
        self.pk = models_for("new-en", ["parakeet"], worse=all_in("new-en", 0.19))
        self.en = models_for("new-en", EN_MODELS)
        self.th = models_for("new-th", TH_MODELS)

    def write(self, bars, change="SCR-1753", notes=("a plain note",), **kw):
        no_arm = change in verdict.bars_spec()["no_arm"]
        kw = {"frozen_commit": self.frozen, "code_commit": self.code, "base_rows_by_set": {} if no_arm else self.pk_base, "arm": None if no_arm else change.lower(), **kw}
        rows = kw.pop("rows", {} if no_arm else self.pk)
        return verdict.write(change, kw.pop("arm"), rows, bars, kw.pop("not_tested", []), list(notes), **kw)

    def status(self, v):
        return {b["name"]: b["status"] for b in v["bars"]}

    def test_verdict_follows_the_bars(self):
        good = measured("SCR-1753")
        v = verdict.load(self.write(good))
        self.assertEqual(v["verdict"], "build")
        self.assertEqual(set(self.status(v).values()), {"passed"})
        self.assertEqual(set(self.status(v)) - {b["name"] for b in good}, {"word-error-worse-new-en", "speaker-error-worse-new-en"})  # worked out by verdict
        self.assertTrue(any("word-error-worse-new-th" in t for t in v["not_tested"]))  # the th bars were dropped and said so
        # a recording that got worse is named
        one = models_for("new-en", ["parakeet"], worse={**all_in("new-en", 0.19), "ES2011a": 0.21})
        v = verdict.load(self.write(good, rows=one))
        self.assertEqual({(w["set"], w["meeting"], w["what"]) for w in v["worse"]}, {("new-en:parakeet", "ES2011a", "word error")})
        # a bar left out is not judged, not passed
        v = verdict.load(self.write([b for b in good if b["name"] != "words-lost-per-recovered"]))
        self.assertEqual((self.status(v)["words-lost-per-recovered"], v["verdict"]), ("not-judged", "needs-more"))
        # a failed bar gives dont-build, and wins over a not-judged one
        v = verdict.load(self.write(named(named(measured("SCR-1753", small_one="agreement-gain"), "words-lost-per-recovered", value=0.5, interval=[0.4, 0.6]), "x", n=0)))
        self.assertEqual((self.status(v)["words-lost-per-recovered"], self.status(v)["agreement-gain"], v["verdict"]), ("failed", "not-judged", "dont-build"))
        # a bar below min_n is never failed, even when the rows would fail it
        worse = models_for("new-en", ["parakeet"], worse=all_in("new-en", 0.30))
        v = verdict.load(self.write(measured("SCR-1753", small_one="agreement-gain"), rows=worse))
        self.assertEqual((self.status(v)["agreement-gain"], self.status(v)["word-error-not-up"], self.status(v)["word-error-worse-new-en"]), ("not-judged", "not-judged", "failed"))
        # at the limit passes; `above` needs more than the limit
        spec = {s["name"]: s for s in verdict.spec_for("SCR-1753")}
        self.assertEqual(verdict.judge(spec["agreement-gain"], {"value": 0.5, "n": 20, "interval": [0.2, 1.0]})["status"], "passed")
        self.assertEqual(verdict.judge(spec["agreement-gain-interval-low"], {"value": 0.0, "n": 20, "interval": [0.0, 0.4]})["status"], "failed")
        self.assertEqual(verdict.judge(spec["agreement-gain-interval-low"], {"value": 0.01, "n": 20, "interval": [0.01, 0.4]})["status"], "passed")
        with self.assertRaises(verdict.Refused):
            self.write(good + [{"name": "made-up-bar", "value": 1, "n": 1}])
        with self.assertRaises(verdict.Refused):
            self.write(good + [good[3]])

    def test_the_general_bars_come_from_the_rows(self):
        good = measured("SCR-1753")
        for name in ("word-error-worse-new-en", "speaker-error-worse-new-en"):
            with self.subTest(name), self.assertRaises(verdict.Refused):  # the caller cannot type the figure
                self.write(good + [{"name": name, "value": 0.0, "n": 7, "interval": [-0.1, 0.1]}])
        # SCR-1756 lists both models: every recording 70 points worse in one while the other is fine, the worst model counts, and all 7 are named
        both = {**self.en, **self.th}
        base = {**self.en, **self.th}
        bad = {**both, "new-en:whisper-small": rows_for("new-en", worse=all_in("new-en", 0.90))}
        v = verdict.load(self.write(measured("SCR-1756"), "SCR-1756", rows=bad, base_rows_by_set=base))
        got = {b["name"]: b for b in v["bars"]}["word-error-worse-new-en"]
        self.assertEqual((got["status"], v["verdict"]), ("failed", "dont-build"))
        self.assertGreater(got["value"], 60)
        self.assertEqual(len(got["interval"]), 2)
        self.assertEqual({w["meeting"] for w in v["worse"] if w["set"] == "new-en:whisper-small"}, set(sets.ids("new-en")))
        # speaker error: a model that puts everybody in one speaker is worse
        one = {"new-en:parakeet": rows_for("new-en", one_speaker=sets.ids("new-en"))}
        v = verdict.load(self.write(good, rows=one))
        self.assertEqual(self.status(v)["speaker-error-worse-new-en"], "failed")

    def test_general_bars_stay_for_a_set_the_changes_own_bars_use(self):
        bad = {"new-en:parakeet": rows_for("new-en", worse=all_in("new-en", 0.90))}
        for change in ("SCR-1753", "SCR-1752"):
            with self.subTest(change):
                v = verdict.load(self.write(measured(change), change, affects=["tune-en"], rows=bad))  # a real set, but not the one the change uses
                self.assertEqual((self.status(v)["word-error-worse-new-en"], v["verdict"]), ("failed", "dont-build"))
                self.assertTrue(any("word-error-worse-new-th" in t for t in v["not_tested"]))  # the change lists no Thai model, so those bars go

    def test_affects_drops_only_the_bars_every_change_has(self):
        # SCR-1753 says Thai only: its own English bars still count, so with no figure for them the verdict is not a build.
        v = verdict.load(self.write([], affects=["new-th"]))
        self.assertEqual((v["verdict"], self.status(v)["agreement-gain"]), ("needs-more", "not-judged"))
        self.assertIn("word-error-worse-new-en", self.status(v))
        # SCR-1751 says new-en only: its Thai own bars still count.
        rows, base = self.rows_1751()
        v = verdict.load(self.write([b for b in measured("SCR-1751") if not b["name"].startswith("th-")], "SCR-1751", rows=rows, base_rows_by_set=base, affects=["new-en"]))
        self.assertEqual((v["verdict"], self.status(v)["th-speaker-error-down-5min"]), ("needs-more", "not-judged"))
        # a misspelt set, a set that is no set, and nothing at all are refused
        for bad in (["new-eng"], [], ["new-en", "ES2011"], ["quiet"]):
            with self.subTest(bad), self.assertRaises(verdict.Refused):
                self.write(measured("SCR-1752"), "SCR-1752", affects=bad)

    def rows_1751(self, change_helps=True):
        """SCR-1751's rows: parakeet unchanged on new-en; on new-th the app puts everybody in one speaker and thai does not (or does too)."""
        every = sets.ids("new-th")
        base = {"new-en:parakeet": rows_for("new-en"), "new-th:thai": rows_for("new-th", one_speaker=every)}
        rows = {"new-en:parakeet": rows_for("new-en"), "new-th:thai": rows_for("new-th") if change_helps else rows_for("new-th", one_speaker=every)}
        return rows, base

    def test_rows_must_be_exactly_the_sets_recordings(self):
        good = measured("SCR-1753")
        seven = self.pk["new-en:parakeet"]
        cut = lambda t: {k: v[:1] for k, v in t.items()}  # noqa: E731
        for what, rows, base in (
                ("no rows", {}, {}),
                ("one row of seven", cut(self.pk), cut(self.pk_base)),
                ("a row twice", {"new-en:parakeet": seven[:6] + [seven[0]]}, self.pk_base),
                ("tune rows under new-en", {k: rows_for("tune-en") for k in self.pk}, {k: rows_for("tune-en") for k in self.pk}),
                ("base differs", self.pk, {"new-en:parakeet": self.pk_base["new-en:parakeet"][:6]}),
                ("keys differ", self.pk, {**self.pk_base, "new-en:whisper-small": self.pk_base["new-en:parakeet"]}),
                ("a set no bar uses", {**self.pk, "new-th:thai": rows_for("new-th")}, {**self.pk_base, "new-th:thai": rows_for("new-th")}),
                ("a row that says another set", {"new-en:parakeet": [{**seven[0], "set": "new-th"}] + seven[1:]}, self.pk_base)):
            with self.subTest(what), self.assertRaises(verdict.Refused):
                self.write(good, rows=rows, base_rows_by_set=base)

    def test_models_come_from_the_changes_own_list(self):
        listed = verdict.models_of
        self.assertEqual({c: listed(c) for c in ("SCR-1751", "SCR-1752", "SCR-1753", "SCR-1756", "SCR-1755")},
                         {"SCR-1751": {"new-en": ["parakeet"], "new-th": ["thai"]}, "SCR-1752": {"new-en": ["parakeet"]}, "SCR-1753": {"new-en": ["parakeet"]},
                          "SCR-1756": {"new-en": ["parakeet", "whisper-small"], "new-th": ["thai", "whisper-small"]}, "SCR-1755": {}})
        good = measured("SCR-1753")
        for what, key in (("a misspelt model", "new-en:paraket"), ("no model after the colon", "new-en:"), ("no model at all", "new-en"), ("the Thai model on English", "new-en:thai"),
                          ("a model off this change's list", "new-en:whisper-small")):
            with self.subTest(what), self.assertRaises(verdict.Refused):
                self.write(good, rows={key: self.pk["new-en:parakeet"]}, base_rows_by_set={key: self.pk_base["new-en:parakeet"]})
        with self.assertRaises(TypeError):  # the caller cannot pass a list of its own
            verdict.write("SCR-1753", "scr-1753", self.pk, good, [], [], frozen_commit=self.frozen, base_rows_by_set=self.pk_base, models={"new-en": ["whisper-small"]})
        # a model that is not on the list is named, and SCR-1753 and SCR-1752 reach build with parakeet alone
        for change in ("SCR-1753", "SCR-1752"):
            v = verdict.load(self.write(measured(change), change))
            self.assertEqual(v["verdict"], "build", change)
            self.assertTrue(any("new-en:whisper-small" in t and "not on this change's model list" in t for t in v["not_tested"]), change)
        # SCR-1751 is judged on parakeet (new-en) and thai (new-th), not on whisper-small
        rows, base = self.rows_1751()
        v = verdict.load(self.write(measured("SCR-1751"), "SCR-1751", rows=rows, base_rows_by_set=base))
        self.assertEqual(v["verdict"], "build")
        self.assertTrue(any("new-th:whisper-small" in t for t in v["not_tested"]) and any("new-en:whisper-small" in t for t in v["not_tested"]))
        # a model that is on the list and has no rows stays not-judged and is named: SCR-1756 needs both models
        both = {**models_for("new-en", ["parakeet"]), **models_for("new-th", ["thai"])}
        v = verdict.load(self.write(measured("SCR-1756"), "SCR-1756", rows=both, base_rows_by_set=both))
        self.assertEqual(v["verdict"], "needs-more")
        self.assertEqual((self.status(v)["word-error-worse-new-en"], self.status(v)["word-error-worse-new-th"]), ("not-judged", "not-judged"))
        self.assertTrue(any("new-en:whisper-small" in t for t in v["not_tested"]) and any("new-th:whisper-small" in t for t in v["not_tested"]))
        swapped = {**models_for("new-en", TH_MODELS), **models_for("new-th", EN_MODELS)}
        with self.assertRaises(verdict.Refused):
            self.write(measured("SCR-1756"), "SCR-1756", rows=swapped, base_rows_by_set=swapped)

    def test_changes_with_no_app_arm(self):
        for change in ("SCR-1754", "SCR-1755", "SCR-1757"):
            good = measured(change)
            with self.subTest(change):
                v = verdict.load(self.write(good, change))
                self.assertEqual((v["verdict"], v["arm"], v["sets"]), ("build", None, {}))
                self.assertEqual(set(self.status(v)), {b["name"] for b in good})  # no general bars
                self.assertTrue(any("no app arm" in t for t in v["not_tested"]))
                # an arm, rows, base rows or affects are refused for a change that has none
                for what, kw in (("an arm", {"arm": "scr-1752"}), ("the app arm", {"arm": "app"}), ("rows", {"rows": self.pk, "base_rows_by_set": self.pk_base}),
                                 ("base rows", {"base_rows_by_set": self.pk_base}), ("affects", {"affects": ["new-en"]})):
                    with self.subTest(what), self.assertRaises(verdict.Refused):
                        self.write(good, change, **kw)
                # no figures at all: the verdict is needs-more, never a build
                v = verdict.load(self.write([], change))
                self.assertEqual((v["verdict"], {b["status"] for b in v["bars"]}), ("needs-more", {"not-judged"}))
        # the other changes need an arm
        for arm in (None, ""):
            with self.assertRaises(verdict.Refused):
                self.write(measured("SCR-1752"), "SCR-1752", arm=arm)

    def test_the_computed_own_bars_come_from_the_rows(self):
        good = measured("SCR-1753")
        for name in ("word-error-not-up", "agreement-gain", "agreement-gain-interval-low"):
            for extra in ({"value": 0.0}, {"interval": [0.0, 1.0]}, {"value": 0.6, "interval": [0.2, 1.0]}):
                with self.subTest(f"{name} {sorted(extra)}"), self.assertRaises(verdict.Refused):
                    self.write(named(good, name, **extra))
        v = verdict.load(self.write(good))
        got = {b["name"]: b for b in v["bars"]}
        words, agree = scoring.compare(self.pk_base["new-en:parakeet"], self.pk["new-en:parakeet"], "words"), scoring.compare(self.pk_base["new-en:parakeet"], self.pk["new-en:parakeet"], "agree_ref")
        self.assertEqual((got["word-error-not-up"]["value"], got["agreement-gain"]["value"], got["agreement-gain-interval-low"]["value"]), (words["diff"], agree["diff"], agree["low"]))
        self.assertEqual(got["agreement-gain"]["interval"], [agree["low"], agree["high"]])
        self.assertEqual(got["agreement-gain"]["n"], 20)  # the caller's n
        self.assertLess(got["word-error-not-up"]["value"], 0)
        # one recording made worse for parakeet: the figures follow the rows (the figures were typed before)
        worse = models_for("new-en", ["parakeet"], worse={**all_in("new-en", 0.19), "ES2011a": 0.60})
        v = verdict.load(self.write(good, rows=worse))
        got = {b["name"]: b for b in v["bars"]}
        words = scoring.compare(self.pk_base["new-en:parakeet"], worse["new-en:parakeet"], "words")
        self.assertEqual(got["word-error-not-up"]["value"], words["diff"])
        self.assertGreater(got["word-error-not-up"]["value"], 0)
        self.assertEqual((got["word-error-not-up"]["status"], v["verdict"]), ("failed", "dont-build"))
        self.assertLess(got["agreement-gain"]["value"], 0.5)
        # no parakeet rows for the bar's key cannot happen (the set needs rows), but a change with no n gives n 0
        v = verdict.load(self.write([b for b in good if b["name"] != "agreement-gain"]))
        self.assertEqual((self.status(v)["agreement-gain"], v["verdict"]), ("not-judged", "needs-more"))
        # SCR-1751's 10 minute gain: the app's speaker error minus the change's, from the new-th:thai rows
        rows, base = self.rows_1751()
        bars = measured("SCR-1751")
        for extra in ({"value": 5.0}, {"interval": [1.0, 9.0]}):
            with self.subTest(extra), self.assertRaises(verdict.Refused):
                self.write(named(bars, "th-speaker-error-down-10min", **extra), "SCR-1751", rows=rows, base_rows_by_set=base)
        v = verdict.load(self.write(bars, "SCR-1751", rows=rows, base_rows_by_set=base))
        got = {b["name"]: b for b in v["bars"]}["th-speaker-error-down-10min"]
        c = scoring.compare(base["new-th:thai"], rows["new-th:thai"], "speaker")
        self.assertEqual((got["value"], got["interval"], got["status"]), (-c["diff"], [-c["high"], -c["low"]], "passed"))
        self.assertGreater(got["value"], 3.0)
        flat, base = self.rows_1751(change_helps=False)  # thai no better than the app: the same bar fails
        v = verdict.load(self.write(bars, "SCR-1751", rows=flat, base_rows_by_set=base))
        self.assertEqual((self.status(v)["th-speaker-error-down-10min"], v["verdict"]), ("failed", "dont-build"))

    def test_the_10_minute_n_is_the_recordings_with_too_few_people(self):
        bars = measured("SCR-1751")
        ids = sets.ids("new-th")

        def rows_with(k):  # the app finds one person in k recordings; the change does not
            return {"new-en:parakeet": rows_for("new-en"), "new-th:thai": rows_for("new-th")}, {"new-en:parakeet": rows_for("new-en"), "new-th:thai": rows_for("new-th", one_speaker=ids[:k])}
        for k, status, verdict_ in ((2, "not-judged", "needs-more"), (3, "passed", "build")):
            rows, base = rows_with(k)
            v = verdict.load(self.write(bars, "SCR-1751", rows=rows, base_rows_by_set=base))
            got = {b["name"]: b for b in v["bars"]}["th-speaker-error-down-10min"]
            with self.subTest(k):
                self.assertEqual((got["n"], got["status"], v["verdict"]), (k, status, verdict_))
        # the caller cannot give n for it, nor a value
        rows, base = rows_with(3)
        for extra in ({"n": 10}, {"n": 0}, {"n": 3, "value": 5.0}):
            with self.subTest(extra), self.assertRaises(verdict.Refused):
                self.write(named(bars, "th-speaker-error-down-10min", **extra), "SCR-1751", rows=rows, base_rows_by_set=base)

    def test_scr1753_computed_bars_share_one_n(self):
        good = measured("SCR-1753")
        names = ("word-error-not-up", "agreement-gain", "agreement-gain-interval-low")
        got = {b["name"]: b["n"] for b in verdict.load(self.write(good))["bars"]}
        self.assertEqual({got[n] for n in names}, {20})
        with self.assertRaises(verdict.Refused):
            self.write(named(good, "agreement-gain", n=25))
        with self.assertRaises(verdict.Refused):
            self.write(named(good, "word-error-not-up", n=19))

    def scenario(self, change):
        """What a task's script gives write(): rows, base rows, the bar to break, and the bar that can have too few cases."""
        both, base_both = {**self.en, **self.th}, {**self.en, **self.th}
        if change == "SCR-1751":
            rows, base = self.rows_1751()
            return dict(rows=rows, base_rows_by_set=base), "th-speaker-error-down-5min", "people-count-never-more"
        if change == "SCR-1752":
            return dict(), "empty-pieces-back", "recovered-words-match"
        if change == "SCR-1753":
            return dict(), "words-lost-per-recovered", "words-lost-per-recovered"
        if change == "SCR-1756":
            return dict(rows=both, base_rows_by_set=base_both), "real-lines-removed", "made-up-lines-removed"
        return dict(), {"SCR-1754": "silent-clips-repeating-list", "SCR-1755": "loops-refused", "SCR-1757": "bad-rules-failing"}[change], \
            {"SCR-1754": "listed-terms-right-gain", "SCR-1755": "lost-negation-refused-en", "SCR-1757": "same-speakers-ts-cs"}[change]

    def test_every_change_can_write_its_verdict_the_way_its_brief_will(self):
        for change in ("SCR-1751", "SCR-1752", "SCR-1753", "SCR-1754", "SCR-1755", "SCR-1756", "SCR-1757"):
            kw, break_one, small_one = self.scenario(change)
            with self.subTest(change):
                v = verdict.load(self.write(measured(change), change, **kw))  # passing figures: build
                self.assertEqual((v["verdict"], {b["status"] for b in v["bars"]}), ("build", {"passed"}))
                self.assertEqual(v["arm"], None if change in verdict.bars_spec()["no_arm"] else change.lower())
                v = verdict.load(self.write(measured(change, break_one=break_one), change, **kw))  # one failing bar: dont-build
                self.assertEqual((v["verdict"], [b["name"] for b in v["bars"] if b["status"] == "failed"]), ("dont-build", [break_one]))
                v = verdict.load(self.write(measured(change, small_one=small_one), change, **kw))  # too few cases: needs-more
                self.assertEqual((v["verdict"], [b["name"] for b in v["bars"] if b["status"] == "not-judged"]), ("needs-more", [small_one]))

    def test_final_turns_a_build_into_needs_more(self):
        good = measured("SCR-1752")
        self.assertEqual(verdict.load(self.write(good, "SCR-1752"))["verdict"], "build")
        together = together_bars("SCR-1752")
        self.assertEqual(verdict.final("SCR-1752", together)["verdict"], "build")
        self.assertEqual(verdict.final("SCR-1752", together_bars("SCR-1752", break_one="reserve-speaker-error-worse-th"))["verdict"], "needs-more")
        again = verdict.final("SCR-1752", together)  # runs again from the verdict before the combined run
        self.assertEqual((again["verdict"], again["alone"]), ("build", "build"))
        self.assertEqual(verdict.final("SCR-1752", together_bars("SCR-1752", small_one="fixes-share-of-alone"))["verdict"], "needs-more")  # not judged is not a pass
        self.assertEqual(verdict.final("SCR-1752", together[:-1])["verdict"], "needs-more")  # a combined bar nobody measured is not a pass
        # a dont-build stays one, and so does a needs-more
        self.write(named(good, "empty-pieces-back", value=0.0, interval=[0.0, 1.0]), "SCR-1752")
        self.assertEqual(verdict.final("SCR-1752", together)["verdict"], "dont-build")
        self.write(good[:-1], "SCR-1752")
        self.assertEqual(verdict.final("SCR-1752", together)["verdict"], "needs-more")

    def test_the_share_of_alone_minimum_is_in_bars_json(self):
        self.write(measured("SCR-1752"), "SCR-1752")
        together = together_bars("SCR-1752")
        for bad in (1, 0, 20, None):  # the caller cannot choose a minimum, not even the right one
            with self.subTest(bad), self.assertRaises(verdict.Refused):
                verdict.final("SCR-1752", named(together, "fixes-share-of-alone", min_n=bad))
        got = {b["name"]: b for b in verdict.final("SCR-1752", together)["together"]}["fixes-share-of-alone"]
        self.assertEqual((got["min_n"], got["status"]), (20, "passed"))
        self.assertEqual({b["name"]: b for b in verdict.final("SCR-1752", named(together, "fixes-share-of-alone", n=1))["together"]}["fixes-share-of-alone"]["status"], "not-judged")  # 1 of 1 is not enough
        rows, base = self.rows_1751()
        self.write(measured("SCR-1751"), "SCR-1751", rows=rows, base_rows_by_set=base)
        got = {b["name"]: b for b in verdict.final("SCR-1751", together_bars("SCR-1751"))["together"]}["fixes-share-of-alone"]
        self.assertEqual((got["min_n"], got["status"]), (3, "passed"))
        self.write(measured("SCR-1753"), "SCR-1753")
        self.assertEqual({b["name"]: b["min_n"] for b in verdict.final("SCR-1753", together_bars("SCR-1753"))["together"]}["fixes-share-of-alone"], 20)
        with self.assertRaises(verdict.Refused):  # a change that is not in the table has no minimum
            self.write(measured("SCR-1755"), "SCR-1755")
            verdict.final("SCR-1755", together_bars("SCR-1752"))

    def test_a_todo_has_no_task_key(self):
        for line in (HERE / "verdict.py").read_text().splitlines():
            if "TODO" in line:
                self.assertIsNone(re.search(r"\b[A-Z]{2,5}-\d+\b", line), "a TODO names no task")

    def test_a_gain_and_its_interval_must_agree(self):
        # a gain bar and its interval bar come from one figure; verdict works both out itself now, and check_pairs still guards the rule
        spec = [{"name": "agreement-gain", "value": 2.0, "n": 20, "interval": [-1.0, 5.0]}, {"name": "agreement-gain-interval-low", "value": 1.0, "n": 20, "interval": [0.0, 2.0]}]
        with self.assertRaises(verdict.Refused):
            verdict.check_pairs(spec)
        verdict.check_pairs([{**spec[0], "interval": [1.0, 5.0]}, spec[1]])

    def test_numbers_must_be_numbers(self):
        good = measured("SCR-1752")
        nan, inf = float("nan"), float("inf")
        bar = "recovered-words-match"  # a percent bar that has no partner bar
        for what, bars in (("n is NaN", named(good, bar, n=nan)), ("n is negative", named(good, bar, n=-1)), ("n is 2.5", named(good, bar, n=2.5)),
                           ("n is True", named(good, bar, n=True)), ("value is NaN", named(good, bar, value=nan)),
                           ("value is infinite", named(good, bar, value=inf, interval=[60.0, inf])),
                           ("interval end is NaN", named(good, bar, interval=[59.0, nan])), ("interval end is infinite", named(good, bar, interval=[59.0, inf])),
                           ("a share below zero", named(good, bar, value=-5.0, interval=[-6.0, 1.0])), ("a share interval below zero", named(good, bar, value=5.0, interval=[-1.0, 6.0])),
                           ("the value outside its interval", named(good, bar, value=60.0, interval=[10.0, 20.0]))):
            with self.subTest(what), self.assertRaises(verdict.Refused):
                self.write(bars, "SCR-1752")
        # a computed bar also takes n only as a whole number
        with self.assertRaises(verdict.Refused):
            self.write(named(measured("SCR-1753"), "agreement-gain", n=nan))
        # points may be negative: a loss is a figure
        spec = {s["name"]: s for s in verdict.spec_for("SCR-1751")}["th-speaker-error-down-5min"]
        self.assertEqual(verdict.judge(spec, {"value": -0.2, "n": 20, "interval": [-1.0, 0.5]})["status"], "failed")

    def test_a_key_with_a_model_is_refused_where_bars_list_no_model(self):
        rows = {"new-en:parakeet": self.pk["new-en:parakeet"]}
        verdict.check_rows(rows, rows, {"new-en"}, {"new-en": {"parakeet"}})  # fine where the bars list it
        with self.assertRaises(verdict.Refused):
            verdict.check_rows(rows, rows, {"new-en"}, {"new-en": set()})
        with self.assertRaises(verdict.Refused):
            verdict.check_rows({"new-en": self.pk["new-en:parakeet"]}, {"new-en": self.pk["new-en:parakeet"]}, {"new-en"}, {"new-en": {"parakeet"}})

    def test_the_arm_must_be_the_changes_own(self):
        good = measured("SCR-1753")
        with self.assertRaises(verdict.Refused) as cm:
            self.write(good, arm="app")
        self.assertIn("app", str(cm.exception))
        with self.assertRaises(verdict.Refused):  # an arm of another change
            self.write(good, arm="scr-1752")
        self.assertEqual(verdict.load(self.write(good))["arm"], "scr-1753")

    def test_intervals(self):
        good = measured("SCR-1752")
        for what, bad in (("none with a value in percent", None), ("text", ["low", "high"]), ("one number", [1.0]), ("backwards", [2.0, 1.0]), ("a string", "0.1 to 0.2")):
            with self.subTest(what), self.assertRaises(verdict.Refused):
                self.write(named(good, "recovered-words-match", interval=bad), "SCR-1752")
        v = verdict.load(self.write(named(good, "quiet-clips-stored-line", value=2.0, interval=[0.1, 3.0]), "SCR-1752"))
        self.assertEqual({b["name"]: b["interval"] for b in v["bars"]}["quiet-clips-stored-line"], [0.1, 3.0])

    def test_the_half_percent_bar_judges_the_share_and_shows_the_interval(self):
        for k, n, status in ((0, 600, "passed"), (1, 600, "passed"), (3, 600, "passed"), (4, 600, "failed"), (1, 599, "not-judged")):
            bars = measured("SCR-1755")
            for lang in ("en", "th"):
                bars = named(bars, f"good-lines-refused-{lang}", value=100 * k / n, n=n, interval=verdict.rate_interval(k, n))
            v = verdict.load(self.write(bars, "SCR-1755"))
            with self.subTest(k=k, n=n):
                self.assertEqual(self.status(v)["good-lines-refused-en"], status)
                self.assertEqual({b["name"]: b["interval"] for b in v["bars"]}["good-lines-refused-en"], verdict.rate_interval(k, n))
        self.assertEqual(verdict.load(self.write(bars, "SCR-1755"))["verdict"], "needs-more")  # the last case above

    def test_verdict_round_trip(self):
        good = measured("SCR-1752")
        path = self.write(good, "SCR-1752")
        got = verdict.load(path)
        self.assertEqual(got, verdict.load("SCR-1752"))
        self.assertEqual(got, json.loads(path.read_text()))
        self.assertEqual(got["sets"], json.loads(json.dumps(self.pk)))
        self.assertEqual((got["change"], got["arm"], got["code_commit"], got["frozen_commit"], got["notes"]), ("SCR-1752", "scr-1752", self.code, self.frozen, ["a plain note"]))
        self.assertEqual({b["name"]: (b["value"], b["n"], b["interval"]) for b in got["bars"] if b["name"] in {m["name"] for m in good}},
                         {m["name"]: (m["value"], m["n"], m["interval"]) for m in good})
        self.assertEqual(verdict.load(self.write(good, "SCR-1752")), got)  # the same input writes the same verdict
        self.assertEqual(verdict.final("SCR-1752", together_bars("SCR-1752")), verdict.load("SCR-1752"))  # final saves what it returns
        v = verdict.load(self.write(measured("SCR-1754"), "SCR-1754"))  # a change with no arm too
        self.assertEqual(v, verdict.load("SCR-1754"))

    def test_refuses_what_must_not_be_saved(self):
        good = measured("SCR-1752")
        with self.assertRaises(verdict.Refused) as cm:
            self.write(good, "SCR-1752", notes=["the committee agreed on zebra marmalade tuesday afternoon"])
        self.assertNotIn("zebra", str(cm.exception))
        with self.assertRaises(verdict.Refused):
            self.write(good, "SCR-1752", not_tested=["purple walrus negotiated seven yellow lanterns"])
        self.write(good, "SCR-1752", notes=["at the end of the day"])  # an everyday phrase is fine
        text = "the committee agreed on zebra marmalade tuesday afternoon"
        for what, mutate, why in (("a field that is not in a Row", {"text": "hello"}, "no field"), ("text in references", {"references": {"second": text}}, "holds text"),
                                  ("private words in the meeting name", {"meeting": text}, "internal reference"), ("private words in the group", {"group": text}, "internal reference"),
                                  ("text in a block", {"blocks": {"0": {"tokens": 1, "note": "hello"}}}, "holds text")):
            bad = list(self.pk["new-en:parakeet"])
            bad[0] = {**bad[0], **mutate}
            with self.subTest(what), self.assertRaisesRegex(verdict.Refused, why):
                self.write(good, "SCR-1752", rows={"new-en:parakeet": bad})
        with self.assertRaises(verdict.Refused) as cm:  # the freeze must come before the code
            self.write(good, "SCR-1752", frozen_commit=self.code, code_commit=self.frozen)
        self.assertIn("ancestor", str(cm.exception))
        self.assertTrue(verdict.load(self.write(good, "SCR-1752", frozen_commit=self.code, code_commit=self.code)))  # the same commit counts
        with self.assertRaises(verdict.Refused):
            self.write(good, "SCR-1752", frozen_commit="0" * 40)

    def test_a_real_score_row_passes_check_row(self):
        # Rows from scoring.score (K5), one per recording, and a pooled one.
        rows = rows_for("new-th") + rows_for("tune-internal")
        for r in rows:
            verdict.check_row(r, "x")
        verdict.check_row(scoring.pooled(rows_for("new-en")), "x")
        r = rows[0]
        for extra in ({"model": "parakeet"}, {"words": 3}):
            with self.assertRaises(verdict.Refused):
                verdict.check_row({**r, **extra}, "x")
        with self.assertRaisesRegex(verdict.Refused, "holds text"):
            verdict.check_row({**r, "references": {"second": {**r["references"]["second"], "note": "hello"}}} if r["references"] else {**r, "references": {"second": "hello"}}, "x")

    def test_rate_upper_is_600_lines(self):
        self.assertLessEqual(verdict.rate_upper(0, 600), 0.5)
        self.assertGreater(verdict.rate_upper(0, 590), 0.5)
        self.assertGreater(verdict.rate_upper(1, 600), 0.5)
        self.assertAlmostEqual(verdict.rate_upper(0, 600), 100 * (1 - 0.05 ** (1 / 600)), places=6)
        low, high = verdict.rate_interval(5, 100)
        self.assertAlmostEqual(low, 1.6432, places=3)
        self.assertAlmostEqual(high, 11.2835, places=3)
        self.assertEqual(verdict.rate_interval(0, 600)[0], 0.0)


class PrivateCheck(Temp):
    def run_cli(self, *args, env=None, cwd=None):
        proc = subprocess.run([PY, "-B", str(HERE / "private_check.py"), *map(str, args)], capture_output=True, text=True, env={**os.environ, **(env or {})}, cwd=cwd)
        return proc.returncode, proc.stdout

    def test_private_check_without_references(self):
        nothing = {"SCR1759_PRIVATE_REFS": str(self.tmp / "none"), "SCR1759_PRIVATE_DECODES": str(self.tmp / "none"), "SCR1759_PUBLIC_REFS": str(self.tmp / "none")}
        f = self.tmp / "x.txt"
        f.write_text("the committee agreed on zebra marmalade tuesday afternoon")
        code, out = self.run_cli(f, env=nothing)
        self.assertEqual(code, 2)
        self.assertEqual(out, "")
        with mock.patch.dict(os.environ, nothing), contextlib.redirect_stderr(io.StringIO()):
            private_check._index.cache_clear()
            self.assertEqual(private_check.main([str(f)]), 2)
        # with the sources there, the same file is found: exit 1, so the 2 above is about the missing sources
        self.write_private_sources()
        code, out = self.run_cli(f)
        self.assertEqual((code, out), (1, f"{f}:1\n"))

    def test_planted_lines_are_found_and_everyday_phrases_are_not(self):
        self.write_private_sources()
        f = self.tmp / "x.md"
        f.write_text("fine line\nat the end of the day\nthe committee agreed on zebra\nmarmalade tuesday afternoon\nPurple walrus, negotiated seven (yellow) lanterns!\n")
        self.assertEqual(private_check.hits(private_check.file_lines(f)), [3, 5])  # line 2 is an everyday phrase; 3 starts a run that wraps
        self.assertEqual(private_check.hits(private_check.file_lines(f), exclude_public=False), [2, 3, 5])  # the plain rule would flag the phrase
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(private_check.main([str(f)]), 1)

    def test_runs_across_neighbouring_entries_and_one_speaker_are_indexed(self):
        self.write_private_sources()
        # Entries "the committee agreed" (S1), "yes indeed" (S2), "on zebra marmalade tuesday afternoon" (S1).
        for what, text in (("one speaker's two entries, quoted without the other speaker", "the committee agreed on zebra marmalade"),
                           ("neighbouring entries of two speakers, quoted together", "committee agreed yes indeed on"),
                           ("a quote across two decode pieces", "purple walrus negotiated seven yellow")):
            f = self.tmp / "q.md"
            f.write_text(text + "\n")
            with self.subTest(what):
                self.assertEqual(private_check.hits(private_check.file_lines(f)), [1])
        f.write_text("committee agreed yes ordinary words here\n")  # a run that is nowhere is not flagged
        self.assertEqual(private_check.hits(private_check.file_lines(f)), [])

    def test_text_that_is_also_public_is_not_flagged(self):
        self.write_private_sources()
        # AMI-like public text: one word an entry, one speaker. Its words joined per speaker hold the same five words as a decode piece pair.
        (self.tmp / "public" / "q.json").write_text(json.dumps([{"start": i, "speaker": "B", "text": w} for i, w in enumerate("purple walrus negotiated seven yellow".split())]
                                                              + [{"start": 9, "speaker": "A", "text": "x"}]))
        private_check._index.cache_clear()
        f = self.tmp / "y.md"
        f.write_text("purple walrus negotiated seven yellow\nthe committee agreed on zebra\n")
        self.assertEqual(private_check.hits(private_check.file_lines(f)), [2])
        self.assertEqual(private_check.hits(private_check.file_lines(f), exclude_public=False), [1, 2])
        # Joined per speaker, not entry by entry: the five words sit in five entries, so entry-wise they would give no run.
        self.assertIn(("purple", "walrus", "negotiated", "seven", "yellow"), private_check.public_runs([self.tmp / "public"]))

    def test_it_exits_2_when_it_cannot_check(self):
        self.write_private_sources()
        repo = self.tmp / "repo"
        repo.mkdir()
        run = lambda *a: subprocess.run(["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t", *a], check=True, capture_output=True)  # noqa: E731
        run("init", "-q")
        (repo / "a.md").write_text("first\n")
        run("add", "."), run("commit", "-qm", "one")
        run("commit", "-q", "--allow-empty", "-m", "two")
        self.assertEqual(self.run_cli(repo)[0], 2)  # a folder
        self.assertEqual(self.run_cli("HEAD~1..HEAD", cwd=repo)[0], 2)  # an empty diff
        self.assertEqual(self.run_cli("HEAD", cwd=repo)[0], 2)  # a single revision is not a range
        self.assertEqual(self.run_cli("nonsense..other", cwd=repo)[0], 2)  # a range git cannot read
        self.assertEqual(self.run_cli("--changes", cwd=repo)[0], 2)  # nothing changed
        (repo / "a.md").write_text("first\nthe committee agreed on zebra marmalade tuesday afternoon\n")
        self.assertEqual(self.run_cli("HEAD", cwd=repo)[0], 2)  # a single revision would miss untracked files, so it is not accepted
        self.assertEqual(self.run_cli("--changes", cwd=repo)[0], 1)

    def test_changes_covers_untracked_staged_and_unstaged_files(self):
        self.write_private_sources()
        repo = self.tmp / "repo"
        repo.mkdir()
        run = lambda *a: subprocess.run(["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t", *a], check=True, capture_output=True)  # noqa: E731
        run("init", "-q")
        (repo / "a.md").write_text("first line\n")
        run("add", "."), run("commit", "-qm", "one")
        planted = "the committee agreed on zebra marmalade tuesday afternoon\n"
        (repo / "new.md").write_text(planted)  # untracked
        self.assertEqual(self.run_cli("--changes", cwd=repo), (1, "new.md:1\n"))
        run("add", "new.md")  # staged
        self.assertEqual(self.run_cli("--changes", cwd=repo), (1, "new.md:1\n"))
        run("commit", "-qm", "two")
        (repo / "a.md").write_text("first line\n" + planted)  # unstaged change to a tracked file
        self.assertEqual(self.run_cli("--changes", cwd=repo), (1, "a.md:2\n"))
        (repo / "a.md").write_text("first line\nnothing to see\n")
        self.assertEqual(self.run_cli("--changes", cwd=repo), (0, ""))
        run("commit", "-qam", "three")
        (repo / "b.md").write_text(planted)
        run("add", "b.md"), run("commit", "-qm", "four")
        self.assertEqual(self.run_cli("HEAD~1..HEAD", cwd=repo), (1, "b.md:1\n"))  # a committed range still works

    def test_changes_works_from_a_subfolder_and_covers_new_files_anywhere(self):
        self.write_private_sources()
        repo = self.tmp / "repo"
        (repo / "sub").mkdir(parents=True)
        run = lambda *a: subprocess.run(["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t", *a], check=True, capture_output=True)  # noqa: E731
        run("init", "-q")
        (repo / "x.md").write_text("nothing to see\n")  # a file at the top with the name of the new one below
        run("add", "."), run("commit", "-qm", "one")
        planted = "the committee agreed on zebra marmalade tuesday afternoon\n"
        (repo / "sub" / "x.md").write_text(planted)  # new, in the folder we run from, same name as the committed one at the top
        (repo / "sub" / "fine.md").write_text("an ordinary new file\n")
        self.assertEqual(self.run_cli("--changes", cwd=repo / "sub"), (1, "sub/x.md:1\n"))
        (repo / "sub" / "x.md").write_text("nothing here\n")
        (repo / "elsewhere").mkdir()
        (repo / "elsewhere" / "y.md").write_text(planted)  # new, in another folder
        self.assertEqual(self.run_cli("--changes", cwd=repo / "sub"), (1, "elsewhere/y.md:1\n"))
        (repo / "x.md").write_text("nothing to see\n" + planted)  # a tracked file changed at the top
        code, out = self.run_cli("--changes", cwd=repo / "sub")
        self.assertEqual((code, sorted(out.split())), (1, ["elsewhere/y.md:1", "x.md:2"]))

    def test_a_git_range_checks_added_lines_only(self):
        self.write_private_sources()
        repo = self.tmp / "repo"
        repo.mkdir()
        run = lambda *a: subprocess.run(["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t", *a], check=True, capture_output=True)  # noqa: E731
        run("init", "-q")
        (repo / "a.md").write_text("the committee agreed on zebra marmalade tuesday afternoon\n")
        run("add", "."), run("commit", "-qm", "one")
        (repo / "a.md").write_text("the committee agreed on zebra marmalade tuesday afternoon\nok\npurple walrus negotiated seven yellow lanterns\n")
        run("commit", "-qam", "two")
        self.assertEqual(self.run_cli("HEAD~1..HEAD", cwd=repo), (1, "a.md:3\n"))


class PrivateCheckOnHost(unittest.TestCase):
    def pick(self, folders, what):
        """The first line of the sources with 8 or more words and a private run that is not ordinary. Taken at run time; never printed."""
        private, ordinary = private_check.index()
        for file, text in private_check.source_lines(folders, what):
            w = private_check.words(text)
            if len(w) >= 8 and any(r in private and r not in ordinary for r in private_check.runs(w)):
                return file, text
        self.fail(f"no usable line in {what}")

    def test_private_check_finds_a_planted_line(self):
        with tempfile.TemporaryDirectory() as d:
            for folders, what in ((private_check.private_ref_dirs(), "internal references"), (private_check.private_decode_dirs(), "internal decodes")):
                file, text = self.pick(folders, what)
                f = Path(d) / "planted.md"
                f.write_text("a harmless first line\n" + text + "\nand a harmless last line\n")
                self.assertEqual(private_check.hits(private_check.file_lines(f)), [2], f"{what}: planted line from {file} ({len(text)} characters) not found")
                out = io.StringIO()
                with contextlib.redirect_stdout(out):
                    self.assertEqual(private_check.main([str(f)]), 1)
                self.assertEqual(out.getvalue(), f"{f}:2\n")  # the file and the line number, nothing else
            # 200 real AMI lines (what one person said in a row) pass. The plain rule flags some of them: that is what the exclusion is for.
            lines = []
            for _, found in private_check.source_entries(private_check.public_ref_dirs(), "public references"):
                if any(isinstance(s, str) and re.fullmatch(r"[FM][A-Z]{2}\d{3}", s) for _, s, _ in found[:5]):  # AMI speaker ids look like FEE013
                    lines += [l for l in private_check.speaker_lines(found) if len(private_check.words(l)) >= 5]
            self.assertGreaterEqual(len(lines), 200)
            plain = [i for i, l in enumerate(lines) if private_check.hits([(1, l)], exclude_public=False)]
            self.assertGreaterEqual(len(plain), 1, "the plain rule flagged no AMI line, so the exclusion is not shown to matter")
            self.assertEqual([i for i, l in enumerate(lines) if private_check.hits([(1, l)])], [])
            rest = [i for i in range(len(lines)) if i not in plain]
            need = 200 - len(plain[:100])
            sample = plain[:100] + rest[:: len(rest) // need][:need]
            self.assertEqual(len(sample), 200)
            f = Path(d) / "public.md"
            # The check also reads runs across line ends. These lines never stood next to each other, so a word that is in no source keeps them apart.
            f.write_text("\nzzqx\n".join(lines[i] for i in sample) + "\n")
            self.assertEqual(private_check.hits(private_check.file_lines(f)), [])
            self.assertEqual(len(private_check.hits(private_check.file_lines(f), exclude_public=False)) > 0, True)
            # A line made of everyday phrases passes; the plain rule flags the ones that also occur in an internal reference.
            private, _ = private_check.index()
            phrases = [l for l in (HERE / "common_phrases.txt").read_text().splitlines() if l and not l.startswith("#")]
            shared = [p for p in phrases if any(r in private for r in private_check.runs(private_check.words(p)))]
            self.assertGreaterEqual(len(shared), 1, "no everyday phrase occurs in an internal reference, so the exclusion is not shown to matter")
            f.write_text(" zzqx ".join(shared) + "\n" + " zzqx ".join(phrases) + "\n")
            self.assertEqual(private_check.hits(private_check.file_lines(f)), [])
            self.assertEqual(private_check.hits(private_check.file_lines(f), exclude_public=False)[:1], [1])
            print(f"private check: {len(plain)} of {len(lines)} AMI lines flagged by the plain rule, 0 by the check; {len(shared)} of {len(phrases)} everyday phrases are in an internal reference", file=sys.stderr)

    def test_short_neighbouring_lines_quoted_together_are_caught(self):
        """Pairs of neighbouring reference entries, each under five words, whose words together make a private run that is not ordinary."""
        private, ordinary = private_check.index()
        pairs = []
        for _, found in private_check.source_entries(private_check.private_ref_dirs(), "internal references"):
            for (_, _, a), (_, _, b) in zip(found, found[1:]):
                wa, wb = private_check.words(a), private_check.words(b)
                joined = wa + wb
                if 0 < len(wa) < 5 and 0 < len(wb) < 5 and any(r in private and r not in ordinary for r in private_check.runs(joined)):
                    pairs.append((a, b))
        self.assertGreaterEqual(len(pairs), 10, "too few short neighbouring pairs to test with")
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "pairs.md"
            missed = 0
            for a, b in pairs[:40]:
                f.write_text(a + "\n" + b + "\n")
                missed += not private_check.hits(private_check.file_lines(f))
            self.assertEqual(missed, 0, f"{missed} of {min(40, len(pairs))} neighbouring pairs were not caught")
            print(f"private check: {min(40, len(pairs))} short neighbouring pairs, all caught", file=sys.stderr)

    def test_the_sources_are_there(self):
        private, ordinary = private_check.index()
        self.assertGreater(len(private), 1000)
        self.assertGreater(len(ordinary), 1000)


class Problems(Temp):
    def test_loader_finds_files_by_name_and_checks_the_shape(self):
        d = self.tmp / "problems"
        d.mkdir()
        (d / "gaps.py").write_text("def problem(meeting, base_run, run):\n    return {'cases': 4, 'fixed': 3, 'harmed': 1}\n")
        (d / "bad_shape.py").write_text("def problem(meeting, base_run, run):\n    return {'cases': 4, 'fixed': 5, 'harmed': 0}\n")
        (d / "no_function.py").write_text("x = 1\n")
        self.assertEqual(problems.names(d), ["bad_shape", "gaps", "no_function"])
        self.assertEqual(problems.problem("gaps", "m", {}, {}, directory=d), {"cases": 4, "fixed": 3, "harmed": 1})
        for name, error in (("bad_shape", ValueError), ("no_function", LookupError), ("empty_phrases", LookupError)):
            with self.subTest(name), self.assertRaises(error):
                problems.problem(name, "m", {}, {}, directory=d)
        self.assertEqual(problems.names(), [p for p in problems.names() if (problems.DIR / f"{p}.py").exists()])


class Fixture(unittest.TestCase):
    def test_the_made_up_recording_is_what_the_rules_expect(self):
        info = sf.info(FIXTURE / "audio.wav")
        self.assertEqual((info.samplerate, info.channels, round(info.frames / info.samplerate)), (16000, 1, 60))
        windows = json.loads((FIXTURE / "windows.json").read_text())
        self.assertEqual(len(windows), 2)
        self.assertEqual(len({l.split()[7] for l in (FIXTURE / "reference.rttm").read_text().splitlines()}), 2)
        arm = json.loads((HERE / "arms" / "app.json").read_text())
        self.assertEqual((arm["name"], arm["join"], arm["piece"], arm["lines"]), ("app", None, [], None))


if __name__ == "__main__":
    unittest.main()
