"""Tests of baseline.py. Classes ending in OnHost read the saved baseline of the home host (run `baseline.py build` first)."""
import copy
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import baseline  # noqa: E402
import freeze  # noqa: E402
import runner  # noqa: E402
import sets  # noqa: E402
from tests import made_up  # noqa: E402


class Folder(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)
        self._env = os.environ.get("SCR1759_RUN")
        os.environ["SCR1759_RUN"] = str(self.dir / "run")
        self.addCleanup(self.restore)

    def restore(self):
        if self._env is None:
            os.environ.pop("SCR1759_RUN", None)
        else:
            os.environ["SCR1759_RUN"] = self._env

    def rows(self):
        entries = [{"start": 0.0, "end": 4.0, "speaker": "p0", "text": "red blue green pink"},
                   {"start": 5.0, "end": 9.0, "speaker": "p1", "text": "gold gray rose tan"}]
        return [made_up.make_row(self.dir, name, entries, set_name="tune-en") for name in ("m1", "m2")]

    def save(self, row, item, lines=None, turns=None):
        path = baseline._run_file(self.dir / "run", item, row["id"])
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"meeting": row["id"], "lines": lines or [], "turns": turns or [[0, 4000, "a"], [5000, 9000, "b"]]}))


ITEM = {"set": "tune-en", "model": "parakeet", "window": 10, "speakers_only": False}


class PlanTests(unittest.TestCase):
    def test_plan_lists_every_model_and_window_and_no_reserve(self):
        items = baseline.plan()
        keys = {(i["set"], i["model"], i["window"]) for i in items}
        self.assertIn(("tune-th", "thai", 10), keys)
        self.assertIn(("tune-th", "whisper-small", 10), keys)
        self.assertIn(("check-internal", "parakeet", 10), keys)
        self.assertIn(("new-en", "parakeet", 5), keys)
        self.assertIn(("new-th", "thai", 5), keys)
        self.assertNotIn(("tune-en", "parakeet", 5), keys)
        self.assertFalse([i for i in items if i["set"].startswith("reserve")])
        self.assertTrue(all(i["speakers_only"] == (i["window"] == 5) for i in items))
        self.assertEqual(len(items), 8 * 2 + 2)


class BuildTests(Folder):
    def test_build_scores_saved_runs_and_pools_them(self):
        rows = self.rows()
        for r in rows:
            self.save(r, ITEM)
        data = baseline.build([ITEM], self.dir / "run", rows_of=lambda name: rows)
        key = "tune-en:parakeet:w10"
        self.assertEqual(set(data["rows"][key]), {"m1", "m2"})
        self.assertEqual(data["pooled"][key]["meeting"], "pooled")
        self.assertEqual(data["failed"], [])
        self.assertAlmostEqual(data["pooled"][key]["speaker"]["error"], 0.0, places=1)

    def test_each_window_scores_its_own_file_and_only_10_minutes_has_words(self):
        rows = self.rows()[:1]
        five = {**ITEM, "window": 5, "speakers_only": True}
        words = [{"start": 0.0, "end": 4.0, "speaker": "a", "text": "red blue green pink"}]
        self.save(rows[0], ITEM, lines=words)
        self.save(rows[0], five, turns=[[0, 4000, "a"], [5000, 9000, "a"]])  # one person too few, unlike the 10 minute file
        data = baseline.build([ITEM, five], self.dir / "run", rows_of=lambda name: rows)
        for place in ("rows", "pooled"):
            pick = (lambda key: data[place][key]["m1"]) if place == "rows" else (lambda key: data[place][key])
            ten, short = pick("tune-en:parakeet:w10"), pick("tune-en:parakeet:w5")
            self.assertEqual((ten["found_tokens"], ten["error"], ten["missing"]), (4, 0.5, 0.5), place)
            self.assertEqual((ten["speaker"]["people_found"], short["speaker"]["people_found"]), (2, 1), place)
            self.assertAlmostEqual(ten["speaker"]["error"], 0.0, places=1)
            self.assertGreater(short["speaker"]["error"], 0.4)
            self.assertEqual([short[f] for f in baseline.WORD_FIELDS], [None] * len(baseline.WORD_FIELDS), place)
            for block in short["blocks"].values():
                self.assertEqual([block[f] for f in baseline.WORD_BLOCK_FIELDS], [None] * len(baseline.WORD_BLOCK_FIELDS))
                self.assertGreater(block["spk_total"], 0)
            self.assertEqual(short["ref_tokens"], 8)
        self.assertIn("| 5 min | 1 | - |", baseline.table(data))

    def test_a_failed_recording_is_named_and_the_others_finish(self):
        rows = self.rows()
        self.save(rows[0], ITEM)
        baseline._note_error(rows[1], "parakeet", 10, RuntimeError("secret words"))
        data = baseline.build([ITEM], self.dir / "run", rows_of=lambda name: rows)
        self.assertEqual([f["meeting"] for f in data["failed"]], ["m2"])
        self.assertEqual(data["failed"][0]["error"], "RuntimeError")
        self.assertNotIn("secret", json.dumps(data))
        self.assertEqual(set(data["rows"]["tune-en:parakeet:w10"]), {"m1"})

    def test_a_missing_run_without_a_note_says_so(self):
        rows = self.rows()
        data = baseline.build([ITEM], self.dir / "run", rows_of=lambda name: rows)
        self.assertEqual({f["error"] for f in data["failed"]}, {"no saved run"})
        self.assertEqual(data["pooled"], {})

    def test_execute_notes_a_throwing_run_and_goes_on(self):
        rows = self.rows()
        seen, said = [], []

        def fake_run(row, model, arm, window, speakers_only=False, log=None):
            seen.append(row["id"])
            if row["id"] == "m1":
                raise RuntimeError("words that must not be kept")
        with mock.patch.object(runner, "run", fake_run), mock.patch.object(sets, "recordings", lambda name: rows):
            failed = baseline.execute([ITEM], say=said.append)
        self.assertEqual(seen, ["m1", "m2"])
        self.assertEqual([f["meeting"] for f in failed], ["m1"])
        self.assertEqual(said, ["m2 parakeet w10"])
        self.assertNotIn("words that", baseline.errors_path().read_text())

    def test_build_refuses_a_reserve_set(self):
        with self.assertRaises(ValueError):
            baseline.build([{**ITEM, "set": "reserve-en"}], self.dir / "run", rows_of=lambda name: [])

    def test_the_table_names_failures(self):
        rows = self.rows()
        self.save(rows[0], ITEM)
        text = baseline.table(baseline.build([ITEM], self.dir / "run", rows_of=lambda name: rows))
        self.assertIn("| tune-en | parakeet | 10 min | 1 |", text)
        self.assertIn("Failed: m2", text)


class ReserveCheckTests(Folder):
    def test_a_planted_reserve_id_is_found_and_a_clean_baseline_is_not(self):
        clean = {"rows": {"tune-en:parakeet:w10": {"m1": {}}}, "pooled": {}, "failed": []}
        self.assertEqual(baseline.reserve_found(clean), [])
        for place in ("rows", "failed"):
            planted = copy.deepcopy(clean)
            if place == "rows":
                planted["rows"]["tune-en:parakeet:w10"]["IB4001"] = {}
            else:
                planted["failed"].append({"meeting": "Hijack_S004_T029"})
            self.assertEqual(len(baseline.reserve_found(planted)), 1, place)
            with self.assertRaises(ValueError):
                baseline.write(planted, self.dir)
        self.assertFalse((self.dir / "baseline.json").exists())

    def test_an_id_only_in_a_pooled_row_and_a_bare_reserve_key_are_found(self):
        pooled = {"rows": {}, "pooled": {"tune-en:parakeet:w10": {"blocks": {"IB4001:0": {}}}}, "failed": []}
        self.assertEqual(baseline.reserve_found(pooled), ["IB4001"])
        for name in ("reserve-en", "reserve-th"):
            self.assertEqual(baseline.reserve_found({"rows": {name: {}}}), [name])
            self.assertEqual(baseline.reserve_found({"rows": {f"{name}:thai:w10": {}}}), [name])


class BaselineOnHost(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = freeze.run_dir() / "baseline.json"
        if not path.is_file():
            raise unittest.SkipTest("no baseline.json yet: run baseline.py build")
        cls.data = json.loads(path.read_text())

    def test_baseline_is_complete(self):
        self.assertEqual(self.data["failed"], [])
        for item in baseline.plan():
            key = f"{item['set']}:{item['model']}:w{item['window']}"
            wanted = {r["id"] for r in sets.recordings(item["set"])}
            self.assertEqual(set(self.data["rows"][key]), wanted, key)
            self.assertIn(key, self.data["pooled"])
        self.assertEqual(len(self.data["rows"]), len(baseline.plan()))

    def test_old_figures_still_hold(self):
        error = lambda key: round(self.data["pooled"][key]["speaker"]["error"] * 100, 1)
        self.assertEqual(error("tune-th:thai:w10"), 36.9)
        self.assertEqual(error("tune-en:parakeet:w10"), 18.6)
        self.assertEqual(error("tune-internal:parakeet:w10"), 22.8)

    def test_reserve_was_not_scored(self):
        self.assertEqual(baseline.reserve_found(self.data), [])
        planted = copy.deepcopy(self.data)
        planted["rows"]["new-en:parakeet:w10"]["IB4001"] = {}
        self.assertEqual(baseline.reserve_found(planted), ["IB4001"])


if __name__ == "__main__":
    unittest.main()
