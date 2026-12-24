"""Tests of the rules: recordings, verdicts, the privacy check and the problem loader.
Run: cd spikes/scr-1759 && timeout 120 <python> -m unittest tests.test_rules
Tests that need an internal recording or reference are in classes whose name ends in OnHost. They print counts, never words."""
import contextlib
import io
import json
import os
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

    def write_private_sources(self, ref_text="the committee agreed on zebra marmalade tuesday afternoon"):
        """Made-up internal sources, so tests that are not OnHost need nothing from the host."""
        refs, decodes, public = (self.tmp / n for n in ("refs", "decodes", "public"))
        for d in (refs, decodes, public):
            d.mkdir(exist_ok=True)
        (refs / "m.json").write_text(json.dumps([{"start": 0, "end": 1, "text": ref_text}, {"start": 1, "end": 2, "text": "at the end of the day"}]))
        (decodes / "m.json").write_text(json.dumps({"pieces": [{"text": "purple walrus negotiated seven yellow lanterns"}]}))
        (public / "p.json").write_text(json.dumps([{"text": "nothing to see here at all today"}]))
        patch = mock.patch.dict(os.environ, {"SCR1759_PRIVATE_REFS": str(refs), "SCR1759_PRIVATE_DECODES": str(decodes), "SCR1759_PUBLIC_REFS": str(public)})
        patch.start()
        self.addCleanup(patch.stop)


class ManifestRows(Temp):
    def manifest(self, set_name, mutate=None):
        rows = []
        for i in sets.SETS[set_name]:
            lang = set_name.rsplit("-", 1)[1]
            rows.append({"id": i, "set": set_name, "language": lang, "audio": str(FIXTURE / "audio.wav"), "reference": str(FIXTURE / "reference.json"),
                         "rttm": str(FIXTURE / "reference.rttm"), "duration_s": 60.0, "speakers": 2})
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

    def test_manifest_with_a_row_missing_is_not_prepared(self):
        self.manifest("new-en", lambda rows: rows.pop())
        with self.assertRaises(sets.NotPrepared) as cm:
            sets.recordings("new-en")
        self.assertIn("TS3004d", str(cm.exception))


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

    def test_nobody_is_in_new_and_reserve(self):
        for a in ("new-en", "new-th", "new"):
            for b in ("reserve-en", "reserve-th", "reserve"):
                with self.subTest(a=a, b=b):
                    self.assertEqual(sets.overlap(a, b), set())
        # The check can see an overlap: put an ES2011 recording (same people as ES2011a to d) in the reserve.
        planted = {**sets.SETS, "reserve-en": sets.SETS["reserve-en"] + ["ES2011e"]}
        with mock.patch.object(sets, "SETS", planted):
            self.assertEqual(sets.overlap("new", "reserve"), {"ES2011"})
        planted = {**sets.SETS, "reserve-th": sets.SETS["reserve-th"] + ["Hijack_S001_T099"]}
        with mock.patch.object(sets, "SETS", planted):
            self.assertEqual(sets.overlap("new-th", "reserve-th"), {"S001"})


class RealSetsOnHost(unittest.TestCase):
    def test_tune_and_check_come_from_the_old_test_set(self):
        for name, count in (("tune-internal", 3), ("tune-en", 3), ("tune-th", 4), ("check-internal", 2), ("check-en", 4), ("check-th", 2)):
            rows = sets.recordings(name)
            self.assertEqual(len(rows), count, name)
            self.assertEqual({r["set"] for r in rows}, {name})
            self.assertTrue(all(k in r for r in rows for k in sets.FIELDS + ("group", "heard_before")))
        self.assertEqual(len(sets.recordings("tune")), 10)
        self.assertEqual(len(sets.recordings("check")), 8)


def row(meeting, error=0.2, speaker=0.1, set_name="new-en"):
    return {"meeting": meeting, "set": set_name, "language": "en", "unit": "word", "ref_tokens": 1000, "found_tokens": 990, "error": error, "missing": 5,
            "wrong": 5, "added": 2, "agree_ref": 0.9, "agree_run": 0.95, "speaker": {"total": 600, "missed": 6, "false_alarm": 6, "confusion": 48, "error": speaker, "people_found": 4, "people_real": 4},
            "wrong_speaker": 0.03, "blocks": 12, "vs_base": None, "references": {}}


def measured(change, affects=None, break_one=None, small_one=None):
    """Bars that just pass (for the sets in `affects`), with one that fails or has too few cases when asked."""
    out = []
    for s in verdict.spec_for(change):
        if affects is not None and s["sets"] and not set(s["sets"]) & set(affects):
            continue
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
        self.rows = {"new-en": [row("ES2011a", 0.21), row("ES2011b", 0.19)]}
        self.base = {"new-en": [row("ES2011a", 0.20), row("ES2011b", 0.20)]}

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
        for bad in ({**row("ES2011a"), "text": "hello"}, {**row("ES2011a"), "references": {"second": "the committee agreed on zebra marmalade tuesday afternoon"}},
                    {**row("ES2011a"), "meeting": "the committee agreed on zebra marmalade tuesday afternoon"}):
            with self.subTest(list(bad)[-1]), self.assertRaises(verdict.Refused):
                self.write(good, "SCR-1752", rows={"new-en": [bad]}, base_rows_by_set={"new-en": [row("ES2011a")]})
        with self.assertRaises(verdict.Refused) as cm:  # the freeze must come before the code
            self.write(good, "SCR-1752", frozen_commit=self.code, code_commit=self.frozen)
        self.assertIn("ancestor", str(cm.exception))
        self.assertTrue(verdict.load(self.write(good, "SCR-1752", frozen_commit=self.code, code_commit=self.code)))  # the same commit counts
        with self.assertRaises(verdict.Refused):
            self.write(good, "SCR-1752", frozen_commit="0" * 40)

    def test_rate_upper_is_600_lines(self):
        self.assertLessEqual(verdict.rate_upper(0, 600), 0.5)
        self.assertGreater(verdict.rate_upper(0, 590), 0.5)
        self.assertGreater(verdict.rate_upper(1, 600), 0.5)
        self.assertAlmostEqual(verdict.rate_upper(0, 600), 100 * (1 - 0.05 ** (1 / 600)), places=6)


class PrivateCheck(Temp):
    def run_cli(self, path, env=None):
        proc = subprocess.run([PY, "-B", str(HERE / "private_check.py"), str(path)], capture_output=True, text=True, env={**os.environ, **(env or {})})
        return proc.returncode, proc.stdout

    def test_private_check_without_references(self):
        nothing = {"SCR1759_PRIVATE_REFS": str(self.tmp / "none"), "SCR1759_PRIVATE_DECODES": str(self.tmp / "none"), "SCR1759_PUBLIC_REFS": str(self.tmp / "none")}
        f = self.tmp / "x.txt"
        f.write_text("the committee agreed on zebra marmalade tuesday afternoon")
        code, out = self.run_cli(f, nothing)
        self.assertEqual(code, 2)
        self.assertEqual(out, "")
        with mock.patch.dict(os.environ, nothing), contextlib.redirect_stderr(io.StringIO()):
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

    def test_text_that_is_also_public_is_not_flagged(self):
        self.write_private_sources()
        (self.tmp / "public" / "q.json").write_text(json.dumps([{"text": "purple walrus negotiated seven yellow"}]))  # a public line with the same five words
        private_check._index.cache_clear()
        f = self.tmp / "y.md"
        f.write_text("purple walrus negotiated seven yellow\nthe committee agreed on zebra\n")
        self.assertEqual(private_check.hits(private_check.file_lines(f)), [2])
        self.assertEqual(private_check.hits(private_check.file_lines(f), exclude_public=False), [1, 2])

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
        cwd = os.getcwd()
        os.chdir(repo)
        try:
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                code = private_check.main(["HEAD~1..HEAD"])
        finally:
            os.chdir(cwd)
        self.assertEqual((code, out.getvalue()), (1, "a.md:3\n"))


class PrivateCheckOnHost(unittest.TestCase):
    def pick(self, folders, what, public, everyday):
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
                file, text = self.pick(folders, what, None, None)
                f = Path(d) / "planted.md"
                f.write_text("a harmless first line\n" + text + "\nand a harmless last line\n")
                self.assertEqual(private_check.hits(private_check.file_lines(f)), [2], f"{what}: planted line from {file} ({len(text)} characters) not found")
                out = io.StringIO()
                with contextlib.redirect_stdout(out):
                    self.assertEqual(private_check.main([str(f)]), 1)
                self.assertEqual(out.getvalue(), f"{f}:2\n")  # the file and the line number, nothing else
            # 200 public lines pass; so does a line made of everyday phrases
            public = [t for _, t in private_check.source_lines(private_check.public_ref_dirs(), "public references") if len(private_check.words(t)) >= 5]
            self.assertGreaterEqual(len(public), 200)
            sample = public[:: len(public) // 200][:200]
            self.assertEqual(len(sample), 200)
            f = Path(d) / "public.md"
            f.write_text("\n".join(sample) + "\n")
            self.assertEqual(private_check.hits(private_check.file_lines(f)), [])
            self.assertEqual(private_check.hits(list(enumerate(public, 1))), [])
            # A line made of everyday phrases passes. The plain five-word rule flags the phrases that also occur in an internal reference,
            # so this shows the exclusion does something and the finder finds something when there is something to find.
            private, _ = private_check.index()
            phrases = [l for l in (HERE / "common_phrases.txt").read_text().splitlines() if l and not l.startswith("#")]
            shared = [p for p in phrases if any(r in private for r in private_check.runs(private_check.words(p)))]
            self.assertGreaterEqual(len(shared), 1, "no everyday phrase occurs in an internal reference, so the exclusion is not shown to matter")
            f.write_text(" zzqx ".join(shared) + "\n" + " zzqx ".join(phrases) + "\n")
            self.assertEqual(private_check.hits(private_check.file_lines(f)), [])
            self.assertEqual(private_check.hits(private_check.file_lines(f), exclude_public=False)[:1], [1])
            print(f"private check: {len(shared)} of {len(phrases)} everyday phrases are in an internal reference; 200 of {len(public)} public lines tried", file=sys.stderr)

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
