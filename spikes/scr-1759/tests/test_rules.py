"""Tests of the rules: recordings, verdicts, the privacy check and the problem loader.
Run: cd spikes/scr-1759 && timeout 120 <python> -m unittest tests.test_rules
Tests that need an internal recording or reference are in classes whose name ends in OnHost. They print counts, never words."""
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
import sets  # noqa: E402
import verdict  # noqa: E402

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


def row(meeting, error=0.2, speaker=0.1, set_name="new-en", group="ES2011"):
    """A Row of the shape the scorer gives (K5, amended): group is text, aligned a number, blocks and references hold counts."""
    block = {"tokens": 1000, "errors": 200, "aligned": 900, "wrong_speaker": 30, "ref_agree_tokens": 1000, "ref_matched": 900, "run_tokens": 990, "run_matched": 900,
             "spk_total": 600.0, "spk_error": 60.0}
    ref = {"ref_tokens": 1000, "error": 0.21, "agree_ref": 0.9, "agree_run": 0.9, "ref_agree_tokens": 1000, "ref_matched": 900, "run_tokens": 990, "run_matched": 900}
    return {"meeting": meeting, "set": set_name, "language": set_name.rsplit("-", 1)[-1], "group": group, "unit": "word", "ref_tokens": 1000, "found_tokens": 990, "error": error,
            "missing": 0.05, "wrong": 0.05, "added": 0.02, "agree_ref": 0.9, "agree_run": 0.95, "aligned": 900, "wrong_speaker": 0.03, "blocks": {"0": block, "1": block},
            "vs_base": None, "references": {"second": ref},
            "speaker": {"total": 600.0, "missed": 6.0, "false_alarm": 6.0, "confusion": 48.0, "error": speaker, "people_found": 4, "people_real": 4}}


def rows_for(set_name, worse=None):
    """Rows for every recording of a set; `worse` maps a meeting to its word error (the others are 0.20)."""
    worse = worse or {}
    return [row(i, worse.get(i, 0.20), set_name=set_name, group=sets.group_of(i)) for i in sets.ids(set_name)]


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
            planted_new = {**planted, f"new-{lang}": sets.SETS[f"new-{lang}"]}  # the moved one stays in new as well
            with self.subTest(moved=moved), mock.patch.object(sets, "SETS", planted):
                # S009 moves to the reserve while S007 and S008 (the same three people) stay in new: the groups and the people overlap.
                found = sets.overlap("new", "reserve")
                self.assertIn(expected, found)
                self.assertTrue(any(f.startswith("person:") for f in found), found)
            del planted_new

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


def measured(change, affects=None, break_one=None, small_one=None):
    """Bars that just pass, for the bars this change keeps when it says it affects `affects`; with one that fails or has too few cases when asked."""
    every, own = verdict.split_spec(change)
    if affects is not None:
        every = [s for s in every if not s["sets"] or set(s["sets"]) & set(affects)]
    out = []
    for s in every + own:
        value = {"at-most": s["limit"], "at-least": s["limit"], "above": s["limit"] + 1}[s["direction"]]
        n = s["min_n"] if s["min_n"] is not None else 10
        if s["name"] == break_one:
            value = value + 5 if s["direction"] == "at-most" else value - 5
        if s["name"] == small_one:
            n = max(n - 1, 0)
            value = value + 5 if s["direction"] == "at-most" else value - 5  # would fail if it were judged
        entry = {"name": s["name"], "value": value, "n": n, "interval": [value - 1, value + 1]}
        if s["min_n"] is None:
            entry["min_n"] = 10
        out.append(entry)
    return out


def named(bars, name, **change):
    return [{**b, **change} if b["name"] == name else b for b in bars]


class Verdicts(Temp):
    EN = ["new-en"]

    def setUp(self):
        super().setUp()
        self.write_private_sources()
        self.code, self.frozen = git("rev-parse", "HEAD"), git("rev-parse", "HEAD~1")
        self.rows = {"new-en": rows_for("new-en", {"ES2011a": 0.21})}
        self.base = {"new-en": rows_for("new-en")}

    def write(self, bars, change="SCR-1753", notes=("a plain note",), **kw):
        kw = {"affects": self.EN, "frozen_commit": self.frozen, "code_commit": self.code, "base_rows_by_set": self.base, **kw}
        return verdict.write(change, "app", kw.pop("rows", self.rows), bars, kw.pop("not_tested", []), list(notes), **kw)

    def status(self, v):
        return {b["name"]: b["status"] for b in v["bars"]}

    def test_verdict_follows_the_bars(self):
        good = measured("SCR-1753", self.EN)
        v = verdict.load(self.write(good))
        self.assertEqual(v["verdict"], "build")
        self.assertEqual(set(self.status(v).values()), {"passed"})
        self.assertTrue(any("word-error-worse-new-th" in t for t in v["not_tested"]))  # the th bars were dropped and said so
        self.assertEqual(sorted((w["meeting"], w["what"], w["points"]) for w in v["worse"]), [("ES2011a", "word error", 1.0)])  # the recording that got worse is named
        # a bar left out is not judged, not passed
        v = verdict.load(self.write([b for b in good if b["name"] != "words-lost-per-recovered"]))
        self.assertEqual((self.status(v)["words-lost-per-recovered"], v["verdict"]), ("not-judged", "needs-more"))
        # a failed bar gives dont-build, and wins over a not-judged one
        v = verdict.load(self.write(named([b for b in good if b["name"] != "words-lost-per-recovered"], "agreement-gain", value=0.1)))
        self.assertEqual((self.status(v)["agreement-gain"], v["verdict"]), ("failed", "dont-build"))
        # a bar below min_n is never failed, even with a value that would fail it
        v = verdict.load(self.write(measured("SCR-1753", self.EN, small_one="agreement-gain")))
        self.assertEqual((self.status(v)["agreement-gain"], v["verdict"]), ("not-judged", "needs-more"))
        v = verdict.load(self.write(named(good, "agreement-gain", value=None)))
        self.assertEqual(self.status(v)["agreement-gain"], "not-judged")
        # at the limit passes; `above` needs more than the limit
        self.assertEqual(self.status(verdict.load(self.write(named(good, "agreement-gain", value=0.5))))["agreement-gain"], "passed")
        self.assertEqual(self.status(verdict.load(self.write(named(good, "agreement-gain-interval-low", value=0.0))))["agreement-gain-interval-low"], "failed")
        self.assertEqual(self.status(verdict.load(self.write(named(good, "word-error-worse-new-en", value=1.01))))["word-error-worse-new-en"], "failed")
        with self.assertRaises(verdict.Refused):
            self.write(good + [{"name": "made-up-bar", "value": 1, "n": 1}])
        with self.assertRaises(verdict.Refused):
            self.write(good + [good[0]])

    def test_affects_drops_only_the_bars_every_change_has(self):
        # SCR-1753 says it affects Thai only: its own English bars still count, so with only the general bars the verdict is not a build.
        rows = {"new-en": self.rows["new-en"], "new-th": rows_for("new-th")}
        base = {"new-en": self.base["new-en"], "new-th": rows_for("new-th")}
        general_only = [b for b in measured("SCR-1753", ["new-th"]) if b["name"] in {s["name"] for s in verdict.bars_spec()["every"]}]
        v = verdict.load(self.write(general_only, affects=["new-th"], rows=rows, base_rows_by_set=base))
        self.assertEqual(v["verdict"], "needs-more")
        self.assertEqual(self.status(v)["agreement-gain"], "not-judged")
        self.assertTrue(any("word-error-worse-new-en" in t for t in v["not_tested"]))  # the general English bars are the ones dropped
        self.assertFalse(any("agreement-gain" in t for t in v["not_tested"]))
        # SCR-1751 says new-en only: its two Thai bars still count.
        v = verdict.load(self.write([b for b in measured("SCR-1751", ["new-en"]) if not b["name"].startswith("th-")], "SCR-1751", rows={"new-en": self.rows["new-en"], "new-th": rows_for("new-th")}, base_rows_by_set=base))
        self.assertEqual(v["verdict"], "needs-more")
        self.assertEqual(self.status(v)["th-speaker-error-down-10min"], "not-judged")
        # a misspelt set, a set that is no set, and nothing at all are refused
        for bad in (["new-eng"], [], ["new-en", "ES2011"], ["quiet"]):
            with self.subTest(bad), self.assertRaises(verdict.Refused):
                self.write(measured("SCR-1752", self.EN), "SCR-1752", affects=bad)
        # a set the bars never use drops every bar of "every": allowed, and the change's own bars decide
        v = verdict.load(self.write(measured("SCR-1755", ["tune-en"]), "SCR-1755", affects=["tune-en"], rows={}, base_rows_by_set={}))
        self.assertEqual(v["verdict"], "build")

    def test_rows_must_be_exactly_the_sets_recordings(self):
        good = measured("SCR-1753", self.EN)
        seven = self.rows["new-en"]
        for what, rows, base in (
                ("no rows", {}, {}),
                ("one row of seven", {"new-en": seven[:1]}, {"new-en": self.base["new-en"][:1]}),
                ("a row twice", {"new-en": seven[:6] + [seven[0]]}, self.base),
                ("tune rows under new-en", {"new-en": rows_for("tune-en")}, {"new-en": rows_for("tune-en")}),
                ("base differs", self.rows, {"new-en": self.base["new-en"][:6]}),
                ("keys differ", self.rows, {"new-en:parakeet": self.base["new-en"]}),
                ("a set no bar uses", {**self.rows, "new-th": rows_for("new-th")}, {**self.base, "new-th": rows_for("new-th")}),
                ("a row that says another set", {"new-en": [{**seven[0], "set": "new-th"}] + seven[1:]}, self.base)):
            with self.subTest(what), self.assertRaises(verdict.Refused):
                self.write(good, rows=rows, base_rows_by_set=base)
        # Two models are given as <set>:<model>; each worse recording is named with its own key.
        parakeet, whisper = rows_for("new-en", {"ES2011b": 0.23}), rows_for("new-en", {"ES2011c": 0.25})
        # The two bases differ (the second model starts worse on ES2011b), so a base that one model's rows overwrite for the other would give a different answer.
        v = verdict.load(self.write(good, rows={"new-en:parakeet": parakeet, "new-en:whisper-small": whisper},
                                    base_rows_by_set={"new-en:parakeet": rows_for("new-en"), "new-en:whisper-small": rows_for("new-en", {"ES2011b": 0.26})}))
        self.assertEqual(sorted((w["set"], w["meeting"]) for w in v["worse"]), [("new-en:parakeet", "ES2011b"), ("new-en:whisper-small", "ES2011c")])

    def test_final_turns_a_build_into_needs_more(self):
        good = measured("SCR-1752", self.EN)
        self.assertEqual(verdict.load(self.write(good, "SCR-1752"))["verdict"], "build")
        together = measured("together")
        self.assertEqual(verdict.final("SCR-1752", together)["verdict"], "build")
        self.assertEqual(verdict.final("SCR-1752", measured("together", break_one="reserve-speaker-error-worse-th"))["verdict"], "needs-more")
        again = verdict.final("SCR-1752", together)  # runs again from the verdict before the combined run
        self.assertEqual((again["verdict"], again["alone"]), ("build", "build"))
        self.assertEqual(verdict.final("SCR-1752", measured("together", small_one="fixes-share-of-alone"))["verdict"], "needs-more")  # not judged is not a pass
        self.assertEqual(verdict.final("SCR-1752", together[:-1])["verdict"], "needs-more")  # a combined bar nobody measured is not a pass
        # a dont-build stays one, and so does a needs-more
        self.write(named(good, "empty-pieces-back", value=0.0), "SCR-1752")
        self.assertEqual(verdict.final("SCR-1752", together)["verdict"], "dont-build")
        self.write(good[:-1], "SCR-1752")
        self.assertEqual(verdict.final("SCR-1752", together)["verdict"], "needs-more")

    def test_the_share_of_alone_bar_needs_a_real_minimum(self):
        self.write(measured("SCR-1752", self.EN), "SCR-1752")
        together = measured("together")
        for bad in (0, -1, None, "10", True, 1.5):
            with self.subTest(bad), self.assertRaises(verdict.Refused):
                verdict.final("SCR-1752", named(together, "fixes-share-of-alone", min_n=bad, n=0))
        self.assertEqual(verdict.final("SCR-1752", named(together, "fixes-share-of-alone", min_n=1, n=1))["verdict"], "build")
        # without the bar at all it is just not judged
        self.assertEqual(verdict.final("SCR-1752", together[:-1])["together"][-1]["status"], "not-judged")

    def test_intervals(self):
        good = measured("SCR-1753", self.EN)
        for what, bad in (("none with a value in points", None), ("text", ["low", "high"]), ("one number", [1.0]), ("backwards", [2.0, 1.0]), ("a string", "0.1 to 0.2")):
            with self.subTest(what), self.assertRaises(verdict.Refused):
                self.write(named(good, "agreement-gain", interval=bad))
        v = verdict.load(self.write(named(measured("SCR-1752", self.EN), "quiet-clips-stored-line", interval=[0.1, 3.0]), "SCR-1752"))  # a number pair is fine
        self.assertEqual({b["name"]: b["interval"] for b in v["bars"]}["quiet-clips-stored-line"], [0.1, 3.0])
        # counts need no interval
        v = verdict.load(self.write(named(measured("SCR-1752", self.EN), "people-count-never-more", interval=None) if False else measured("SCR-1752", self.EN), "SCR-1752"))
        self.assertEqual(v["verdict"], "build")

    def test_the_half_percent_bar_judges_the_share_and_shows_the_interval(self):
        every_off = dict(affects=["tune-en"], rows={}, base_rows_by_set={})
        for k, n, status in ((0, 600, "passed"), (1, 600, "passed"), (3, 600, "passed"), (4, 600, "failed"), (1, 599, "not-judged")):
            bars = measured("SCR-1755", ["tune-en"])
            for lang in ("en", "th"):
                bars = named(bars, f"good-lines-refused-{lang}", value=100 * k / n, n=n, interval=verdict.rate_interval(k, n))
            v = verdict.load(self.write(bars, "SCR-1755", **every_off))
            with self.subTest(k=k, n=n):
                self.assertEqual(self.status(v)["good-lines-refused-en"], status)
                self.assertEqual({b["name"]: b["interval"] for b in v["bars"]}["good-lines-refused-en"], verdict.rate_interval(k, n))
        self.assertEqual(verdict.load(self.write(bars, "SCR-1755", **every_off))["verdict"], "needs-more")  # the last case above

    def test_verdict_round_trip(self):
        good = measured("SCR-1752", self.EN)
        path = self.write(good, "SCR-1752")
        got = verdict.load(path)
        self.assertEqual(got, verdict.load("SCR-1752"))
        self.assertEqual(got, json.loads(path.read_text()))
        self.assertEqual(got["sets"], self.rows)
        self.assertEqual((got["change"], got["arm"], got["code_commit"], got["frozen_commit"], got["notes"]), ("SCR-1752", "app", self.code, self.frozen, ["a plain note"]))
        self.assertEqual({b["name"]: (b["value"], b["n"], b["interval"]) for b in got["bars"]}, {m["name"]: (m["value"], m["n"], m["interval"]) for m in good})
        self.assertEqual(verdict.load(self.write(good, "SCR-1752")), got)  # the same input writes the same verdict
        self.assertEqual(verdict.final("SCR-1752", measured("together")), verdict.load("SCR-1752"))  # final saves what it returns

    def test_refuses_what_must_not_be_saved(self):
        good = measured("SCR-1752", self.EN)
        with self.assertRaises(verdict.Refused) as cm:
            self.write(good, "SCR-1752", notes=["the committee agreed on zebra marmalade tuesday afternoon"])
        self.assertNotIn("zebra", str(cm.exception))
        with self.assertRaises(verdict.Refused):
            self.write(good, "SCR-1752", not_tested=["purple walrus negotiated seven yellow lanterns"])
        self.write(good, "SCR-1752", notes=["at the end of the day"])  # an everyday phrase is fine
        text = "the committee agreed on zebra marmalade tuesday afternoon"
        for what, mutate in (("a field that is not in a Row", {"text": "hello"}), ("text in references", {"references": {"second": text}}),
                             ("private words in the meeting name", {"meeting": text}), ("private words in the group", {"group": text}),
                             ("text in a block", {"blocks": {"0": {"tokens": 1, "note": "hello"}}})):
            bad = rows_for("new-en")
            bad[0] = {**bad[0], **mutate}
            with self.subTest(what), self.assertRaises(verdict.Refused):
                self.write(good, "SCR-1752", rows={"new-en": bad})
        with self.assertRaises(verdict.Refused) as cm:  # the freeze must come before the code
            self.write(good, "SCR-1752", frozen_commit=self.code, code_commit=self.frozen)
        self.assertIn("ancestor", str(cm.exception))
        self.assertTrue(verdict.load(self.write(good, "SCR-1752", frozen_commit=self.code, code_commit=self.code)))  # the same commit counts
        with self.assertRaises(verdict.Refused):
            self.write(good, "SCR-1752", frozen_commit="0" * 40)

    def test_a_real_shaped_row_is_accepted(self):
        # The scorer's rows (K5, amended): group is text or None, aligned is a number, blocks and references hold counts. Pooled rows have meeting "pooled".
        r = row("ES2011a")
        verdict.check_row(r, "x")
        verdict.check_row({**r, "group": None, "meeting": "pooled", "set": "pooled", "blocks": {"ES2011a:0": r["blocks"]["0"]}}, "x")
        for extra in ({"model": "parakeet"}, {"words": 3}):
            with self.assertRaises(verdict.Refused):
                verdict.check_row({**r, **extra}, "x")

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
            f.write_text("\n".join(lines[i] for i in sample) + "\n")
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
