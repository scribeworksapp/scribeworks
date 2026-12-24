"""Tests of SCR-1753 (SCR-1779): the gap rule in the runner, what it adds, what it counts and the proof log.
The classes ending in OnHost read the saved runs, the recordings and the proof log of the home host."""
import hashlib
import json
import os
import shutil
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import engine_pool  # noqa: E402
import freeze  # noqa: E402
import gaps_test  # noqa: E402
import problems  # noqa: E402
import runner  # noqa: E402
import scoring  # noqa: E402
import sets  # noqa: E402

FIXTURE = HERE / "fixtures" / "meeting"
ARM = gaps_test.EARLIER_ARM


def without_added(piece: dict) -> str:
    text = piece["text"]
    for span in reversed([s for s in str(piece["notes"].get("added", "")).split(",") if s]):
        at, length = map(int, span.split("+"))
        text = text[:at] + text[at + length:]
    return text


def digest(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


class Engine:
    """A phrase decodes to "alpha" at its start and "bravo" at its end. A window of the phrase just decoded also hears "zulu"."""

    def __init__(self, short_times=False):
        self.last, self.short_times, self.again = b"", short_times, 0

    def __call__(self, *_):
        return self

    def decode(self, x):
        data, seconds = x.tobytes(), len(x) / 16000
        window = len(data) < len(self.last) and data in self.last
        if window:
            self.again += 1
            words = [" alpha", " zulu", " bravo"]
        else:
            self.last = data
            words = [" alpha", " bravo"]
        times = [0.0, 0.3, 0.6] if window else [0.0, max(0.3, seconds - 2.5)]
        return {"text": "".join(words).strip(), "lang": "en", "tokens": words, "times": times[:1] if self.short_times else times,
                "durations": [0.2] * len(words), "seconds": 0.01, "decodedSamples": len(x)}

    def close(self):
        pass


class Fixture(unittest.TestCase):
    """The made-up recording through the real runner, host and rule, with a fake engine."""

    def setUp(self):
        tmp = Path(tempfile.mkdtemp(prefix="gaps-test-"))
        self.addCleanup(shutil.rmtree, tmp, True)
        before = os.environ.get("SCR1759_RUN")
        os.environ["SCR1759_RUN"] = str(tmp / "run")
        # The fixture's tones have no quiet between them for the voice measure to stand on, so: noise, loud 1 s in every 1.5 s of a turn.
        x = np.random.default_rng(1779).normal(0, 0.002, 60 * 16000)
        for turn in json.loads((FIXTURE / "reference.json").read_text()):
            a, b = int(turn["start"] * 16000), int(turn["end"] * 16000)
            x[a:b] *= np.where((np.arange(b - a) % 24000) < 16000, 100, 1)
        sf.write(tmp / "audio.wav", x.astype("float32"), 16000, subtype="FLOAT")
        self.addCleanup(lambda: os.environ.pop("SCR1759_RUN") if before is None else os.environ.__setitem__("SCR1759_RUN", before))
        self.row = {"id": "fixture", "set": "tune-en", "language": "en", "audio": str(tmp / "audio.wav"),
                    "reference": str(FIXTURE / "reference.json"), "duration_s": 60.0, "speakers": 2}
        path = runner._windows_cache(runner.run_dir(), self.row, 10)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"windows": json.loads((FIXTURE / "windows.json").read_text()), "complete": True}))

    def go(self, arm, engine):
        pool = engine_pool.EnginePool(runner.run_dir() / f"pool-{arm}-{id(engine)}", factory=engine)
        return runner.run(self.row, "parakeet", arm, pool=pool, log=lambda *_: None)

    def test_text_only_grows(self):
        base, run = self.go("app", Engine()), self.go(ARM, Engine())
        filled = sum(p["notes"].get("filled", 0) for p in run["pieces"])
        self.assertGreater(filled, 0)  # the rule did add words, so the next line says something
        self.assertEqual([digest(without_added(p)) for p in run["pieces"]], [digest(p["text"]) for p in base["pieces"]])
        self.assertEqual(sum(p["text"].count("zulu") for p in run["pieces"]), filled)
        self.assertGreater(run["decoded_samples"], base["decoded_samples"])

    def test_tokens_and_times_of_different_lengths_fail_the_run(self):
        with self.assertRaisesRegex(runner.ModuleError, "2 tokens, 1 times"):
            self.go(ARM, Engine(short_times=True))


def meeting_with(tmp: Path, entries) -> dict:
    (tmp / "reference.json").write_text(json.dumps(entries))
    return {"id": "made-up", "language": "en", "audio": str(FIXTURE / "audio.wav"), "reference": str(tmp / "reference.json")}


class Problem(unittest.TestCase):
    """problems/gaps.py on a made-up run over the fixture's first tone burst (2 to 8 s), with a gap from 2.4 to 7.5 s in today's run."""

    def test_cases_fixed_and_harmed(self):
        tmp = Path(tempfile.mkdtemp(prefix="gaps-problem-"))
        self.addCleanup(shutil.rmtree, tmp, True)
        piece = {"start": 1.0, "end": 9.0, "text": "one six", "tokens": [" one", " six"], "times": [1.2, 6.6], "durations": [0.2, 0.2]}
        meeting = meeting_with(tmp, [{"start": 2.0, "end": 8.0, "speaker": "a", "text": "one two three four five six"}])
        base = {"arm": "app", "pieces": [piece], "lines": [{"text": "one six"}]}
        run = {"arm": ARM, "lines": [{"text": "one two four"}]}
        self.assertEqual(problems.problem("gaps", meeting, base, run), {"cases": 4, "fixed": 2, "harmed": 1})
        self.assertEqual(problems.problem("gaps", meeting, base, {**run, "lines": base["lines"]}), {"cases": 4, "fixed": 0, "harmed": 0})

    def test_an_arm_without_the_rule_has_no_gaps_to_count(self):
        with self.assertRaisesRegex(ValueError, "no rules/gap-fill.ts"):
            problems.problem("gaps", {"audio": ""}, {}, {"arm": "app"})


class Choosing(unittest.TestCase):
    def table(self, **arms):
        return {a: {n: {"recovered": r, "lost": lo, "error_change": e, "agree_gain": g, "extra_share": x} for n in gaps_test.CHOOSE_ON}
                for a, (r, lo, e, g, x) in arms.items()}

    def test_the_rule_written_before_the_figures(self):
        self.assertEqual(gaps_test.choose(self.table(a=(50, 1, -0.1, 0.6, 0.3), b=(90, 20, -0.1, 0.9, 0.3))), ("a", True))  # b loses too many
        self.assertEqual(gaps_test.choose(self.table(a=(50, 1, -0.1, 0.6, 0.3), b=(50, 1, 0.1, 0.9, 0.3))), ("a", True))  # b's word error goes up
        self.assertEqual(gaps_test.choose(self.table(a=(50, 1, 0, 0.62, 0.5), b=(50, 1, 0, 0.60, 0.3))), ("b", True))  # a tie: less decoding
        self.assertEqual(gaps_test.choose(self.table(a=(10, 5, 0.1, 0.6, 0.3), b=(10, 2, 0.1, 0.2, 0.3))), ("b", False))


class Sorting(unittest.TestCase):
    def test_a_word_that_moved_in_the_alignment_is_not_gone(self):
        def sort(ref, base, run, later=0.0):
            return [w for w, _ in gaps_test.sort_lost(ref.split(), base.split(), run.split(), [later] * len(run.split()), [0.0] * len(base.split()))]

        self.assertEqual(sort("a b c", "a b c", "a c"), ["gone"])  # the finder finds a removed word
        self.assertEqual(sort("a b c", "a b c", "a b c"), [])
        # "k" is still in the text where it was, but the scorer now pairs "m n" and drops it.
        self.assertEqual(sort("k m n", "k", "m n k"), ["still-there"])
        self.assertEqual(sort("a b c", "a b c", "c a b"), ["unclear"])
        self.assertEqual(sort("a b c", "a b c", "c a b", later=30.0), ["gone"])


class Funnel(unittest.TestCase):
    """What `funnel` calls filled, dropped and nothing new, on one gap between "ship" and "on"."""

    words = [{"word": w, "start": t, "end": t + 0.2} for w, t in (("we", 0.0), ("ship", 0.2), ("on", 2.2), ("friday", 2.4))]

    def judge(self, said):
        heard = {"text": " ".join(w for w, _ in said), "tokens": [f" {w}" for w, _ in said], "times": [t for _, t in said],
                 "durations": [0.2] * len(said)}
        return gaps_test.judge_gap(self.words, {"after": 1, "start": 0.4, "end": 2.2}, 0.0, 1.5, heard)

    def test_new_words_beside_a_word_heard_differently_count_as_dropped(self):
        plain = [("we", 0.0), ("ship", 0.2), ("the", 0.8), ("build", 1.2), ("on", 2.2), ("friday", 2.4)]
        self.assertEqual(self.judge(plain), {"filled": 1, "added": 2, "dropped": 0})
        other = [("we", 0.0), ("ship", 0.2), ("the", 0.8), ("build", 1.2), ("in", 2.2), ("friday", 2.4)]
        self.assertEqual(self.judge(other), {"filled": 0, "added": 0, "dropped": 2})  # "in" lies outside the gap
        self.assertEqual(self.judge([("we", 0.0), ("ship", 0.2), ("on", 2.2), ("friday", 2.4)]), {"filled": 0, "added": 0, "dropped": 0})


class RepeatsOnHost(unittest.TestCase):
    def test_repeats_the_earlier_figures(self):
        for name, earlier in gaps_test.EARLIER.items():
            s = gaps_test.summary(gaps_test.measure(name, ARM))
            for reference, gain in earlier["gain"].items():
                self.assertAlmostEqual(s["gain_by_reference"][reference], gain, delta=gaps_test.WITHIN_POINTS, msg=f"{name} {reference}")


class SavedRunsOnHost(unittest.TestCase):
    def test_text_only_grows(self):
        checked = filled = 0
        for folder in sorted((runner.run_dir() / "runs").glob("gap-*-w10/parakeet")):
            for file in sorted(folder.glob("*.json")):
                run = json.loads(file.read_text())
                base = json.loads((runner.run_dir() / "runs" / "app-w10" / "parakeet" / file.name).read_text())
                self.assertEqual(len(run["pieces"]), len(base["pieces"]), file.stem)
                for mine, theirs in zip(run["pieces"], base["pieces"]):
                    self.assertEqual(digest(without_added(mine)), digest(theirs["text"]), f"{file.stem} piece {mine['i']}: {len(mine['text'])} chars")
                    filled += mine["notes"].get("filled", 0)
                checked += 1
        self.assertGreaterEqual(checked, 4 * 6)
        self.assertGreater(filled, 0)

    def test_new_set_ran_once_after_the_freeze(self):
        rows = [r for r in freeze.history(gaps_test.CHANGE) if r["set"].startswith("new")]
        self.assertEqual(sorted(r["meeting"] for r in rows), sorted(sets.SETS["new-en"]))
        self.assertEqual({r["arm"] for r in rows}, {gaps_test.FROZEN})
        self.assertEqual({r["arm_hash"] for r in rows}, {freeze.arm_hash(gaps_test.FROZEN)})
        frozen_at = datetime.fromisoformat(gaps_test.git("log", "-1", "--format=%cI", gaps_test.freeze_commit()))
        self.assertTrue(all(datetime.fromisoformat(r["at"]) > frozen_at for r in rows))


if __name__ == "__main__":
    unittest.main()
