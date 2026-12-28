"""SCR-1827: names only against the tested rule. cd spikes/scr-1759 && python -m unittest tests.test_names_only"""
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))

import names_only  # noqa: E402  (first: it puts spikes/scr-1355 on the path)
import runner  # noqa: E402


def run_of(pieces, turns):
    """A stand-in saved run: pieces as (text, tokens, times), each 10 s long, and its turns."""
    out = {"pieces": [], "raw_lines": [], "turns": turns}
    for i, (text, tokens, times) in enumerate(pieces):
        start = 10 * i
        out["pieces"].append({"i": i, "start": start, "end": start + 10, "text": text, "tokens": tokens, "times": times})
        if text:
            out["raw_lines"].append({"i": i, "start": start, "end": start + 10, "text": text, "speaker": 1, "levelDb": -20.0,
                                     "language": "en"})
    return out


class Choice(unittest.TestCase):
    def thai(self, today, rule, whole, split):
        return names_only.choose_thai({"today": today, "rule": rule, "whole": whole, "split": split})

    def test_the_highest_score_wins(self):
        self.assertEqual(self.thai(64, 80, 70, 78.9), "rule")
        self.assertEqual(self.thai(81, 80, 70, 79), "today")

    def test_names_only_within_a_point_wins_and_whole_goes_first(self):
        self.assertEqual(self.thai(64, 80, 70, 79), "split")
        self.assertEqual(self.thai(64, 80, 79, 79.5), "whole")
        self.assertEqual(self.thai(64, 80, 79.5, 90), "split")
        self.assertEqual(self.thai(64, 80, 89, 90), "whole")

    def test_parakeet_follows_unless_it_costs_more_than_a_point(self):
        scores = {"today": 60, "rule": 66, "whole": 65, "split": 67}
        self.assertEqual(names_only.choose_parakeet("whole", scores), "rule")
        self.assertEqual(names_only.choose_parakeet("split", scores), "split")
        self.assertEqual(names_only.choose_parakeet("whole", {**scores, "whole": 66}), "whole")

    def test_whisper_needs_more_than_a_point_on_the_average_of_the_two_sets(self):
        def pick(en_whole, th_whole):
            return names_only.choose_whisper({"rule": 60, "whole": en_whole}, {"rule": 70, "whole": th_whole})
        self.assertEqual(pick(61, 71), "rule")  # exactly 1.0 higher
        self.assertEqual(pick(63, 70), "whole")  # 1.5 higher on average
        self.assertEqual(pick(63, 68), "rule")  # the English set alone would pass


class Counts(unittest.TestCase):
    def test_counts_are_added_before_the_share(self):
        row = dict.fromkeys(("aligned", "wrong_who", "errors", "missing", "people_found", "people_on_lines", "people_real"), 0)
        pooled = names_only.total([{**row, "unit": "word", "right": 1, "ref": 10}, {**row, "unit": "word", "right": 90, "ref": 100}])
        self.assertAlmostEqual(names_only.share(pooled, "c4"), 100 * 91 / 110)


class BadTimes(unittest.TestCase):
    """Error state: tokens and times that differ in length."""

    def test_a_piece_with_mismatched_times_is_counted_named_and_kept_whole(self):
        turns = [[0, 3000, 1], [3000, 10000, 2], [10000, 13000, 1], [13000, 20000, 2]]
        app_run = run_of([("a b", [" a", " b"], [1]), ("c d", [" c", " d"], [1, 8])], turns)
        got = names_only.raw_version("split", app_run, {"turns": turns})
        self.assertEqual(got["unsplit"], [(0, "length-mismatch")])
        self.assertEqual([(p["segment"]["text"], p["segment"]["speaker"]) for p in got["pushes"]], [("a b", 2), ("c", 1), ("d", 2)])
        note = names_only.unsplit_note([("made-up", i, why) for i, why in got["unsplit"]], 2)
        self.assertIn("1 of 2", note)
        self.assertIn("made-up, piece 0: length-mismatch", note)


class OnHost(unittest.TestCase):
    def test_whole_lines_keep_the_text(self):
        checked = 0
        for model in ("thai", "parakeet", "whisper-small"):
            folder = runner.run_path(runner.run_dir(), "app", names_only.WINDOW, model, "x").parent
            ids = sorted(f.stem for f in folder.glob("*.json"))
            if model == "whisper-small":  # the rule was only ever run on the new sets with this model
                ids = [m["id"] for s in names_only.SETS[model] for m in names_only.recordings(s)]
            for rec in ids:
                app_run = names_only.saved("app", model, rec)
                got = names_only.raw_version("whole", app_run, names_only.saved("similar-voices", model, rec))
                wanted = [(runner.round_ms(r["start"] * 1000), runner.round_ms(r["end"] * 1000), app_run["pieces"][r["i"]]["text"])
                          for r in app_run["raw_lines"]]
                self.assertEqual(len(wanted), sum(1 for p in app_run["pieces"] if p["text"]), f"{model} {rec}")
                kept = [(p["segment"]["startMs"], p["segment"]["endMs"], p["segment"]["text"]) for p in got["pushes"]]
                self.assertTrue(kept == wanted, f"{model} {rec}: the pieces or their text differ")  # no words in the message
                checked += 1
        self.assertEqual(checked, 16 + 19 + 17)

    def test_repeats_the_known_figures(self):
        meetings = names_only.recordings("new-th")
        self.assertEqual(len(meetings), 10)
        with names_only.AfterDecode() as step:
            got = names_only.evaluate("thai", "new-th", step, meetings, ["today", "rule"])
        for version, known in (("today", 64.2), ("rule", 78.5)):
            score = names_only.share(names_only.total(got[version]["rows"]), "c4")
            self.assertLessEqual(abs(score - known), 0.1, f"{version}: {score}")
        # The path the four versions go through gives back the lines the two saved runs ended with.
        for version, arm in (("today", "app"), ("rule", "similar-voices")):
            for m, lines in zip(meetings, got[version]["lines"]):
                self.assertTrue(lines == names_only.saved(arm, "thai", m["id"])["lines"], f"{arm} {m['id']}: lines differ")


if __name__ == "__main__":
    unittest.main()
