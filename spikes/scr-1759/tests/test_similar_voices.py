"""SCR-1775: the similar-voices test (SCR-1751). cd spikes/scr-1759 && python -m unittest tests.test_similar_voices"""
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))

import runner  # noqa: E402  (first: it puts spikes/scr-1355 on the path)
import common  # noqa: E402
import problems  # noqa: E402
import sets  # noqa: E402
import speakers_test  # noqa: E402


def turns(*speakers):
    return [[k * 1000, (k + 1) * 1000, who] for k, who in enumerate(speakers)]


def meeting(folder, lines, speakers, name="made-up", seconds=20.0):
    rttm = Path(folder) / f"{name}.rttm"
    rttm.write_text("".join(f"SPEAKER {name} 1 {s} {e - s} <NA> <NA> {who} <NA> <NA>\n" for s, e, who in lines))
    return {"id": name, "rttm": str(rttm), "duration_s": seconds, "speakers": speakers, "group": "g"}


class Problem(unittest.TestCase):
    def count(self, real, before, after):
        return problems.problem("similar_voices", {"speakers": real}, {"turns": turns(*before)}, {"turns": turns(*after)})

    def test_too_few_people_is_a_case_and_the_right_number_fixes_it(self):
        self.assertEqual(self.count(3, [1], [1, 2, 3]), {"cases": 1, "fixed": 1, "harmed": 0})

    def test_a_case_still_wrong_is_not_fixed(self):
        self.assertEqual(self.count(3, [1], [1, 2]), {"cases": 1, "fixed": 0, "harmed": 0})
        self.assertEqual(self.count(3, [1], [1, 2, 3, 4]), {"cases": 1, "fixed": 0, "harmed": 0})

    def test_splitting_a_recording_that_was_right_is_harm(self):
        self.assertEqual(self.count(2, [1, 2], [1, 2, 3]), {"cases": 0, "fixed": 0, "harmed": 1})


class Figures(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        # A speaks 0 to 10 s, B 5 to 15 s: both at once from 5 to 10.
        self.m = meeting(self.folder.name, [(0, 10, "A"), (5, 15, "B")], 2)
        self.all_one = [(0, 15000, 1)]

    def test_one_person_time_leaves_out_where_two_speak(self):
        got = speakers_test.one_person(self.m, self.all_one)["seconds"]
        self.assertAlmostEqual(got["total"], 9.0)  # 0.25 to 4.75 and 10.25 to 14.75
        self.assertAlmostEqual(got["confusion"], 4.5)
        self.assertAlmostEqual(got["missed"], 0.0)

    def test_one_person_blocks_add_up_to_its_seconds(self):
        got = speakers_test.one_person(self.m, self.all_one)
        self.assertAlmostEqual(sum(b["spk_total"] for b in got["blocks"].values()), got["seconds"]["total"])
        self.assertAlmostEqual(sum(b["spk_error"] for b in got["blocks"].values()), 4.5)

    def test_floor_is_the_second_voice_of_the_overlap(self):
        self.assertAlmostEqual(speakers_test.floor([self.m]), 100 * 4.5 / 18.0)

    def test_thai_sessions_are_told_apart(self):
        kinds = {i: speakers_test.kind({"id": "Hijack_" + i, "speakers": 3}) for i in ("S040_T008", "S043_T018", "S001_T057")}
        self.assertEqual(kinds, {"S040_T008": "three women", "S043_T018": "three men", "S001_T057": "mixed"})
        self.assertEqual(speakers_test.kind({"id": "Hijack_S040_T008", "speakers": 2}), "two people")


class PeopleCountBars(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.m = meeting(self.folder.name, [(0, 10, "A"), (10, 20, "B")], 2)
        self.right = [(0, 10000, 1), (10000, 20000, 2)]
        self.one = [(0, 20000, 1)]

    def test_more_people_than_asked_is_counted_once_per_recording(self):
        three = [(0, 5000, 1), (5000, 10000, 2), (10000, 20000, 3)]
        never, _ = speakers_test.people_bars([("new-th", n, self.m, self.right, three) for n in (2, 3)])
        self.assertEqual((never["value"], never["n"]), (1, 1))
        never, _ = speakers_test.people_bars([("new-th", 3, self.m, self.right, three)])
        self.assertEqual(never["value"], 0)

    def test_the_worst_set_and_count_is_the_value(self):
        other = meeting(self.folder.name, [(0, 10, "A"), (10, 20, "B")], 2, name="other")
        _, worse = speakers_test.people_bars([("new-en", 2, self.m, self.one, self.right), ("new-th", 3, other, self.right, self.one)])
        self.assertEqual((worse["set"], worse["count"], worse["n"]), ("new-th", 3, 2))
        self.assertGreater(worse["value"], 40)


HOST = (common.PAIRED / "audio" / "A.wav").exists() and (runner.run_dir() / "data" / "manifest-new-th.jsonl").is_file()


@unittest.skipUnless(HOST, "needs the recordings of the home host")
class RepeatOnHost(unittest.TestCase):
    def figures(self, ids, arm, window):
        rows = speakers_test.recordings(ids)
        return round(speakers_test.error([speakers_test.spk(m, speakers_test.get(m, arm, window)["turns"]) for m in rows]), 1)

    def test_repeats_the_first_test(self):
        for name, ids in speakers_test.COLUMNS.items():
            with self.subTest(name):
                got = (self.figures(ids, "app", 10), self.figures(ids, speakers_test.ARM, 10))
                self.assertEqual(got, speakers_test.EXPECTED[name])
        with self.subTest("Thai tuning, 5 minute windows"):
            ids = speakers_test.COLUMNS["Thai tuning"]
            self.assertEqual((self.figures(ids, "app", 5), self.figures(ids, speakers_test.ARM, 5)), (36.8, 23.9))


def committed_at() -> datetime:
    out = subprocess.run(["git", "-C", str(HERE), "show", "-s", "--format=%cI", speakers_test.frozen_commit()],
                         capture_output=True, text=True, check=True).stdout.strip()
    return datetime.fromisoformat(out)


@unittest.skipUnless(HOST, "needs the proof log of the home host")
class ProofOnHost(unittest.TestCase):
    def test_new_sets_ran_once_after_the_freeze(self):
        rows = [r for r in runner.freeze.history(speakers_test.CHANGE) if r["set"].startswith("new-")]
        self.assertEqual({r["meeting"] for r in rows}, set(sets.ids("new")), "every new recording is in the log")
        self.assertEqual({r["arm_hash"] for r in rows}, {runner.freeze.arm_hash(speakers_test.ARM)}, "one hash, the committed arm's")
        for f in runner.freeze._files_of(speakers_test.ARM, HERE):
            self.assertTrue(runner.freeze._is_committed(f, HERE), f.name)
        first = min(datetime.fromisoformat(r["at"]) for r in rows)
        self.assertLess(committed_at(), first, "the freeze commit is older than every run on new")


if __name__ == "__main__":
    unittest.main()
