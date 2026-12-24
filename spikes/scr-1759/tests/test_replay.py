"""SCR-1776: the speaker test itself. The classes ending in OnHost need the public recordings' saved windows, today's app runs,
node and dotnet; the rest run on the made-up recording in fixtures/."""
import contextlib
import io
import json
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))

import replay  # noqa: E402

FIXTURE = HERE / "fixtures" / "meeting"
BAD = HERE / "rules" / "bad"
BAD_RULES = ("threshold-03", "threshold-08", "never-join-in-window", "swap-after-first-window")
ROW = {"id": "made-up", "set": "tune-en", "language": "en", "rttm": str(FIXTURE / "reference.rttm"), "duration_s": 60.0, "speakers": 2}


def bad(name):
    return BAD / f"{name}.ts"


def quietly(argv):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = replay.main(argv)
    return code, out.getvalue(), err.getvalue()


class MadeUp(unittest.TestCase):
    def setUp(self):
        self.folder = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.folder)
        windows = json.loads((FIXTURE / "windows.json").read_text())
        for m in replay.WINDOWS:
            (self.folder / f"made-up-w{m}.json").write_text(json.dumps({"windows": windows, "complete": True}))

    def test_scorer_notices_a_swap(self):
        windows = replay.load_all([ROW], folder=self.folder)
        app = replay.join_ts(windows)
        halfway = replay.join_ts(windows, bad("swap-after-first-window"))
        renamed = {k: [(s, e, {1: 2, 2: 1}[who]) for s, e, who in turns] for k, turns in app.items()}
        self.assertNotEqual(renamed, app)
        limits = {"margin_points": replay.MARGIN_POINTS, "today": replay.figures([ROW], app)}
        self.assertEqual(replay.judge([ROW], replay.figures([ROW], renamed), limits)["broken"], [])
        self.assertEqual(replay.figures([ROW], renamed), replay.figures([ROW], app))
        self.assertEqual(replay.judge([ROW], replay.figures([ROW], halfway), limits)["broken"], ["tune-en:w10", "tune-en:w5"])

    def test_a_broken_limit_exits_1(self):
        limits = self.folder / "limits.json"
        app = replay.figures([ROW], replay.join_ts(replay.load_all([ROW], folder=self.folder)))
        limits.write_text(json.dumps({"margin_points": 1.0, "today": {f"made-up:w{m}": app["made-up", m] for m in replay.WINDOWS}}))
        argv = ["--windows", str(self.folder), "--limit", str(limits)]
        with mock.patch.object(replay, "public_rows", lambda only=None: [ROW]):
            self.assertEqual(quietly(argv)[0], 0)
            code, out, _ = quietly(argv + ["--join", str(bad("swap-after-first-window"))])
        self.assertEqual(code, 1)
        self.assertIn("BROKEN", out)

    def test_the_smallest_set_is_the_fewest_recordings_that_catch_every_rule(self):
        rows = [{"id": i, "set": "tune-en"} for i in ("first", "second", "third")]
        # one tenth of the time wrong today; `broken` names the recordings a rule makes worse
        figure = lambda wrong: {"total": 100.0, "wrong": wrong, "people": 2}
        limits = {"margin_points": 1.0, "today": {(r["id"], m): figure(10.0) for r in rows for m in replay.WINDOWS}}
        rule = lambda *broken: {(r["id"], m): figure(40.0 if r["id"] in broken else 10.0) for r in rows for m in replay.WINDOWS}
        sizes = {"first": 30, "second": 20, "third": 10}
        one = replay.smallest(rows, {"a": rule("first", "second"), "b": rule("second", "first")}, limits, sizes)
        self.assertEqual((one["needed"], one["choices"], one["ids"]), (1, 2, ["second"]))
        two = replay.smallest(rows, {"a": rule("first"), "b": rule("third")}, limits, sizes)
        self.assertEqual((two["needed"], sorted(two["ids"]), two["bytes"]), (2, ["first", "third"], 40))
        self.assertIsNone(replay.smallest(rows, {"a": rule()}, limits, sizes))

    def test_a_damaged_window_file_fails_with_its_name(self):
        good = (self.folder / "made-up-w5.json").read_text()
        no_speakers = json.loads(good)
        del no_speakers["windows"][1]["speakers"]
        half_made = {**json.loads(good), "complete": False}
        short_print = json.loads(good)
        short_print["windows"][0]["speakers"][0]["centroid"].pop()
        for text in (good[: len(good) // 2], json.dumps(no_speakers), json.dumps(half_made), json.dumps(short_print), None):
            path = self.folder / "made-up-w5.json"
            path.unlink(missing_ok=True) if text is None else path.write_text(text)
            with mock.patch.object(replay, "public_rows", lambda only=None: [ROW]):
                code, out, err = quietly(["--windows", str(self.folder), "--limit", str(self.folder / "none.json")])
                with self.assertRaisesRegex(replay.CannotCheck, "made-up-w5.json"):
                    replay.load_all([ROW], folder=self.folder)
            self.assertEqual(code, 2)
            self.assertEqual(out, "")
        # with limits that exist, the damaged file is still what stops it
        (self.folder / "limits.json").write_text(json.dumps({"margin_points": 1.0, "today": {}}))
        path.write_text("{")
        with mock.patch.object(replay, "public_rows", lambda only=None: [ROW]):
            code, _, err = quietly(["--windows", str(self.folder), "--limit", str(self.folder / "limits.json")])
        self.assertEqual(code, 2)
        self.assertIn("damaged window file", err)
        self.assertIn("made-up-w5.json", err)

    def test_a_difference_between_typescript_and_csharp_exits_1(self):
        limits = self.folder / "limits.json"
        app = replay.figures([ROW], replay.join_ts(replay.load_all([ROW], folder=self.folder)))
        limits.write_text(json.dumps({"margin_points": 1.0, "today": {f"made-up:w{m}": app["made-up", m] for m in replay.WINDOWS}}))
        argv = ["--windows", str(self.folder), "--limit", str(limits), "--csharp"]
        same = lambda windows: replay.join_ts(windows)
        other = lambda windows: {k: (v[:-1] + [(v[-1][0], v[-1][1], v[-1][2] + 1)] if k[1] == 5 else v) for k, v in replay.join_ts(windows).items()}
        with mock.patch.object(replay, "public_rows", lambda only=None: [ROW]):
            with mock.patch.object(replay, "join_cs", same):
                self.assertEqual(quietly(argv)[0], 0)
            with mock.patch.object(replay, "join_cs", other):
                code, out, _ = quietly(argv)
        self.assertEqual(code, 1, out)
        self.assertNotIn("BROKEN", out)  # only the difference fails it
        self.assertIn("1 of 2 window files differ", out)

    def test_a_rise_of_more_than_1_point_breaks_and_a_smaller_one_does_not(self):
        figure = lambda wrong: {(ROW["id"], m): {"total": 100.0, "wrong": wrong, "people": 2} for m in replay.WINDOWS}
        with mock.patch.object(replay, "today", lambda rows: figure(10.0)):
            limits = replay.read_limits(replay.write_limits(self.folder / "limits.json", [ROW]))
        self.assertEqual(replay.judge([ROW], figure(10.99), limits)["broken"], [])
        self.assertEqual(replay.judge([ROW], figure(11.01), limits)["broken"], ["tune-en:w10", "tune-en:w5"])

    def test_two_voices_of_one_window_are_never_joined(self):
        voice = [1.0, 0.0]
        turns = [{"startMs": 0, "endMs": 20000, "local": 0}, {"startMs": 20000, "endMs": 40000, "local": 1}]
        window = {"index": 0, "startMs": 0, "endMs": 40000, "turns": turns,
                  "speakers": [{"local": i, "centroid": voice, "speechMs": 20000} for i in (0, 1)]}
        people = lambda module: {who for _, _, who in replay.join_ts({1: [window]}, module)[1]}
        self.assertEqual(people(None), {1})
        self.assertEqual(people(bad("never-join-in-window")), {1, 2})


class PublicRecordingsOnHost(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = Path(tempfile.mkdtemp())
        cls.rows = replay.public_rows()
        cls.limits = replay.write_limits(cls.folder / "limits.json", cls.rows)
        cls.windows = replay.load_all(cls.rows)
        cls.turns = replay.join_ts(cls.windows)
        cls.figures = replay.figures(cls.rows, cls.turns)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder)

    def test_repeats_today(self):
        self.assertEqual(len(self.rows), 30)
        self.assertEqual(len(self.turns), 60)
        today = replay.today(self.rows)
        for row in self.rows:
            for m in replay.WINDOWS:
                key = row["id"], m
                self.assertEqual(self.turns[key], replay.app_run_turns(row, m), key)
                self.assertEqual(self.figures[key], today[key], key)
        # the figures SCR-1757 wrote down on 24 December, 10 minute windows
        published = {36.9: [r["id"] for r in self.rows if r["set"] == "tune-th"], 28.1: [r["id"] for r in self.rows if r["set"] == "check-th"],
                     18.6: ["ES2004a", "IS1009a", "TS3003a"], 17.4: ["EN2002b", "IS1009b"], 18.3: ["IS1008a", "TS3004a"]}
        for value, ids in published.items():
            self.assertEqual(round(replay.percent([self.figures[i, 10] for i in ids]), 1), value, ids)
        path = replay.runner.run_dir() / "baseline.json"
        if not path.is_file():
            print(f"\nbaseline.json: NOT COMPARED, {path} is not there yet. Compared with today's app runs only.", file=sys.stderr)
            return
        saved, compared = json.loads(path.read_text())["rows"], 0
        for row in self.rows:
            for m in replay.WINDOWS:
                theirs = saved.get(f"{row['set']}:{replay.MODELS[row['language']]}:w{m}", {}).get(row["id"])
                if theirs is None:
                    continue
                s = theirs["speaker"]
                self.assertAlmostEqual(self.figures[row["id"], m]["total"], s["total"], places=6, msg=(row["id"], m))
                self.assertAlmostEqual(self.figures[row["id"], m]["wrong"], s["missed"] + s["false_alarm"] + s["confusion"], places=6, msg=(row["id"], m))
                compared += 1
        print(f"\nbaseline.json: compared {compared} of 60 speaker figures", file=sys.stderr)
        self.assertGreaterEqual(compared, 30, "baseline.json holds fewer figures than the 10 minute runs")

    def test_app_rule_passes(self):
        code, out, err = quietly(["--limit", str(self.limits), "--csharp"])
        self.assertEqual(code, 0, out + err)
        self.assertIn("0 of 12 set limits broken; 0 of 60", out)
        self.assertIn("0 of 60 window files differ", out)

    def test_typescript_and_csharp_agree(self):
        self.assertEqual(len(self.windows), 60)
        server = replay.join_cs(self.windows)
        self.assertEqual(replay.differing(self.turns, server), [])
        planted = replay.join_ts(self.windows, bad("threshold-08"))
        self.assertTrue(replay.differing(planted, server), "the comparison sees no difference with a different join")

    def test_each_bad_rule_fails(self):
        for name in BAD_RULES:
            with self.subTest(name):
                code, out, err = quietly(["--limit", str(self.limits), "--join", str(bad(name))])
                self.assertEqual(code, 1, out + err)
                self.assertIn("BROKEN", out)

    def test_rounding_the_voice_prints_changes_no_speaker(self):
        replay.export(self.rows, self.folder / "rounded")
        small = replay.load_all(self.rows, folder=self.folder / "rounded")
        self.assertNotEqual(small, self.windows)
        self.assertEqual(replay.differing(self.turns, replay.join_ts(small)), [])

    def test_under_a_minute(self):
        replay.csharp.build()
        started = time.monotonic()
        done = subprocess.run(["taskset", "-c", "0,1", sys.executable, "-B", str(HERE / "replay.py"), "--csharp", "--limit", str(self.limits)],
                              capture_output=True, text=True, timeout=600)
        took = time.monotonic() - started
        print(f"\nwhole run with C#, 2 cores: {took:.1f} s", file=sys.stderr)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertLess(took, 60)


if __name__ == "__main__":
    unittest.main()
