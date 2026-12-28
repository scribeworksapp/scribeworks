"""SCR-1833: the comparison of shipped_check.py can fail, and a made-up mix with a known number of people is counted right.

Everything here is made up: no recording is read. The join and the transcriber are the app's own, run by the driver.
"""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import shipped_check as check  # noqa: E402

SIMILAR = 0.6  # over today's threshold (0.5) and under the rule's (0.7)


def voice(first: int, like_first: float = 0.0) -> list:
    """A voice print of its own, or one that is `like_first` alike to the voice `first` (the next axis holds the rest)."""
    v = [0.0] * 8
    v[first] = like_first or 1.0
    if like_first:
        v[first + 1] = (1 - like_first**2) ** 0.5
    return v


def session(prints: list, names: list) -> tuple:
    """(windows, reference) of one window in which each voice speaks for 100 s, one after the other."""
    turns = [{"startMs": k * 100_000, "endMs": (k + 1) * 100_000, "local": k} for k in range(len(prints))]
    speakers = [{"local": k, "centroid": p, "speechMs": 100_000} for k, p in enumerate(prints)]
    reference = [(k * 100.0, (k + 1) * 100.0, name) for k, name in enumerate(names)]
    return [{"index": 0, "startMs": 0, "endMs": 600_000, "turns": turns, "speakers": speakers}], reference


# Two similar voices and a third; a second session with other people and other voices.
FIRST = session([voice(0), voice(0, SIMILAR), voice(2)], ["P1", "P2", "P3"])
SECOND = session([voice(3), voice(3, SIMILAR), voice(5)], ["P4", "P5", "P6"])


class CanFail(unittest.TestCase):
    def test_one_changed_speaker_in_a_copy_of_the_turns_is_found(self):
        with check.App() as app:
            turns = app.join(FIRST[0])["turns"]
        copy = [list(t) for t in turns]
        self.assertIsNone(check.first_turn_difference(turns, copy))
        copy[1][2] += 1
        self.assertEqual({"turn": 1, "a": turns[1], "b": copy[1]}, check.first_turn_difference(turns, copy))

    def test_a_missing_turn_is_found(self):
        self.assertEqual(1, check.first_turn_difference([[0, 1, 1], [1, 2, 2]], [[0, 1, 1]])["turn"])

    def test_a_changed_line_is_found_without_its_words(self):
        app = [[0, 1000, "made up", 1]]
        self.assertIsNone(check.first_line_difference(app, [check.line_key({"start": 0, "end": 0.9995, "text": "made up", "speaker": 1})]))
        for changed, what in (([0, 1000, "made up", 2], "speaker"), ([0, 1000, "made", 1], "text"), ([0, 999, "made up", 1], "end")):
            difference = check.first_line_difference(app, [changed])
            self.assertEqual(what, difference["what"])
            self.assertNotIn("made", str(difference))

    def test_the_apps_transcriber_gives_the_saved_piece_back_and_a_piece_of_another_length_is_reported(self):
        # 2 s of quiet, 3 s of noise, 2 s of quiet: one phrase.
        noise = np.random.default_rng(1)
        audio = np.concatenate([noise.normal(0, level, seconds * 16000) for seconds, level in ((2, 1e-4), (3, 0.2), (2, 1e-4))])
        with tempfile.TemporaryDirectory() as folder, check.App() as app:
            path = Path(folder) / "audio.f32"
            audio.astype(np.float32).tofile(path)
            app.call("audio", file=str(path))

            def run(pieces):
                return app.call("run", modelId="parakeet-tdt-0.6b-int8", language="en", windows=FIRST[0], numClusters=None, pieces=pieces)

            given = run([])["mismatch"]["given"]
            piece = {"samples": given, "text": "made up", "tokens": ["▁made", "▁up"], "times": [0.1, 0.5], "language": "en"}
            right = run([piece])
            wrong = run([{**piece, "samples": given + 1}])
        self.assertIsNone(right["mismatch"])
        self.assertEqual([["made up", 1]], [[line[2], line[3]] for line in right["lines"]])
        self.assertEqual({"piece": 0, "saved": given + 1, "given": given}, wrong["mismatch"])


class NoPieces(unittest.TestCase):
    def test_a_recording_without_the_pieces_check_3_expects_is_a_failure(self):
        # Every saved run stopped after the speaker join, as an overwritten one does.
        row = {"id": "x", "set": "new-en", "language": "en", "audio": "made-up"}
        with mock.patch.object(check, "saved", return_value={"speakers_only": True}), \
                mock.patch.object(check.common, "load_audio", return_value=np.zeros(16000, np.float32)):
            out = {"3": check.check_text(row)}
        self.assertEqual(["check 3: x w10 parakeet {'what': 'no saved run with pieces'}",
                          "check 3: x w10 whisper-small {'what': 'no saved run with pieces'}"], check.failures(out))

    def test_whisper_is_expected_on_the_new_recordings_only(self):
        row = {"id": "x", "set": "tune-th", "language": "th"}
        self.assertEqual(["thai"], [m["model"] for m in check.missing_text(row, [])])
        self.assertEqual([], check.missing_text(row, [("thai", "w10", 10, None, {}, {})]))


class MadeUpMixes(unittest.TestCase):
    def test_a_voice_belongs_to_the_person_it_overlaps_most(self):
        windows, _ = FIRST
        owner = check.voice_people(windows, [(0.0, 40.0, "a"), (40.0, 100.0, "b"), (100.0, 200.0, "a")])
        self.assertEqual({(0, 0): "b", (0, 1): "a", (0, 2): None}, owner)

    def test_mixes_of_one_two_and_six_people_are_counted_right(self):
        found = {}
        with check.App() as app:
            for kind, name, real, windows in check.mixes({"first": FIRST, "second": SECOND}):
                found[name] = (kind, real, app.join(windows, rule=False)["count"], app.join(windows)["count"])
        self.assertEqual(13, len(found))  # 3 and 3 of each session, and the two side by side
        self.assertEqual(("one person", 1, 1, 1), found["first P1"])
        self.assertEqual(("two people", 2, 1, 2), found["first P1+P2"])  # today joins the two similar voices
        self.assertEqual(("two people", 2, 2, 2), found["second P4+P6"])
        self.assertEqual(("six people", 6, 4, 6), found["first + second"])

    def test_the_voices_of_two_recordings_stay_apart_window_by_window(self):
        first, second = FIRST[0], [*SECOND[0], {**SECOND[0][0], "index": 1, "startMs": 600_000, "endMs": 700_000}]
        together = check.side_by_side(first, second)
        self.assertEqual([0, 1], [w["index"] for w in together])
        self.assertEqual(list(range(6)), [s["local"] for s in together[0]["speakers"]])
        self.assertEqual([3, 4, 5], [t["local"] for t in together[0]["turns"]][3:])
        self.assertEqual(3, len(together[1]["speakers"]))

    def test_one_more_mix_with_too_many_people_misses_the_pass_rule(self):
        rows = [{"real": 2, "today": 1, "rule": 2}, {"real": 2, "today": 2, "rule": 3}]
        verdict = check.mix_verdict(rows)
        self.assertEqual((0, 1, False), (verdict["today"]["too_many"], verdict["rule"]["too_many"], verdict["passed"]))
        self.assertTrue(check.mix_verdict(rows[:1])["passed"])


class SplitPeople(unittest.TestCase):
    def test_today_is_the_apps_join_with_the_rule_off_not_the_saved_run(self):
        # A saved `app` run that was overwritten: five speakers, where today's join finds two.
        overwritten = {"turns": [[k, k + 1, k] for k in range(5)]}
        row = {"id": "x", "set": "tune-en", "language": "en", "speakers": 3}
        with mock.patch.object(check, "saved", return_value=overwritten), \
                mock.patch.object(check, "windows_of", return_value=FIRST[0]), check.App() as app:
            found = check.check_split_people(row, app)
        self.assertEqual([(2, 3), (2, 3)], [(r["today"], r["rule"]) for r in found])

    def test_a_recording_added_to_the_list_misses_the_pass_rule(self):
        def row(rec_id, today, rule, set_name="new-en"):
            return {"id": rec_id, "set": set_name, "window": 10, "real": 4, "today": today, "rule": rule}

        same = [row(f"r{k}", 5, 5) for k in range(4)]
        self.assertTrue(check.split_verdict(same)["passed"])
        verdict = check.split_verdict([*same, row("x", 4, 5, "tune-en")])
        self.assertEqual((["x"], False), ([r["id"] for r in verdict["added"]], verdict["passed"]))


if __name__ == "__main__":
    unittest.main()
