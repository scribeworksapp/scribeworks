"""Tests of SCR-1752's rule in the runner, its problem count and its proof. The OnHost classes need the speech models, the
saved runs and the proof log on the home host; the rest use made-up sound and a fake engine."""
import json
import os
import shutil
import subprocess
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
import empty_test  # noqa: E402
import freeze  # noqa: E402
import runner  # noqa: E402
from problems import empty_phrases  # noqa: E402

ARM = "empty-retry"


def voiced(seconds=3.0, seed=3):
    """Loud noise for the first half, near silence after: 1.5 s of voice by the app's measure."""
    x = np.random.default_rng(seed).normal(0, 0.001, int(seconds * 16000))
    x[: len(x) // 2] *= 100
    return x.astype("float32")


class Engine:
    """Says nothing to audio that starts with sound, and `after` to audio that starts with added silence."""

    def __init__(self, after="alpha bravo"):
        self.after = after

    def __call__(self, version, model, language):
        return self

    def decode(self, x):
        silent_start = not np.any(x[:1000])
        if silent_start and isinstance(self.after, Exception):
            raise self.after
        text = self.after if silent_start else ""
        return {"text": text, "lang": "en", "tokens": [], "times": [], "durations": [], "seconds": 0.01, "decodedSamples": len(x)}

    def close(self):
        pass


class Clips(unittest.TestCase):
    """run_clip in a run folder of its own. The arm must be committed, as for any clip run."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="empty-test-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        before = os.environ.get("SCR1759_RUN")
        os.environ["SCR1759_RUN"] = str(self.tmp / "run")
        self.addCleanup(lambda: os.environ.pop("SCR1759_RUN") if before is None else os.environ.__setitem__("SCR1759_RUN", before))

    def clip(self, name, x, **more):
        wav = self.tmp / f"{name}.wav"
        sf.write(wav, x, 16000, subtype="FLOAT")
        return {"id": name, "from_set": "tune-en", "stretch": name, "language": "en", "seconds": len(x) / 16000, "audio": str(wav), **more}

    def run_clips(self, clips, engine):
        pool = engine_pool.EnginePool(runner.run_dir(), factory=engine)
        self.addCleanup(pool.close)
        return {c["id"]: runner.run_clip(c, "parakeet", ARM, pool=pool) for c in clips}


class NoiseCount(Clips):
    def test_noise_check_can_fail(self):
        quiet = [self.clip("hush", np.zeros(48000, "float32"))]
        nothing = self.run_clips(quiet, Engine())
        self.assertEqual(empty_test.noise_count(quiet, nothing)["lines"], 0)
        self.assertEqual(empty_test.noise_count(quiet, nothing)["ran"], 0)  # no voice, so the retry never ran
        planted = quiet + [self.clip("spoken", voiced())]
        counted = empty_test.noise_count(planted, self.run_clips(planted, Engine()))
        self.assertEqual((counted["clips"], counted["ran"], counted["lines"], counted["line_ids"]), (2, 1, 1, ["spoken"]))

    def test_a_clip_that_stays_empty_is_run_but_not_counted_as_a_line(self):
        clips = [self.clip("hum", voiced(seed=4))]
        counted = empty_test.noise_count(clips, self.run_clips(clips, Engine(after="")))
        self.assertEqual((counted["ran"], counted["lines"]), (1, 0))


class PlantedClipOnHost(Clips):
    """The same check with real speech and the real model: a tuning piece that only the retry brought back, planted as a clip."""

    def setUp(self):
        saved = runner.run_dir() / "runs" / f"{ARM}-w10" / "parakeet"
        super().setUp()
        for meeting in empty_test.sets.recordings("tune-en"):
            pieces = json.loads((saved / f"{meeting['id']}.json").read_text())["pieces"]
            back = [p for p in pieces if p["notes"].get("emptyRetry") == "kept"]
            if back:
                a, b = (round(back[0][k] * 16000) for k in ("start", "end"))
                x, _ = sf.read(meeting["audio"], start=a, stop=b, dtype="float32")
                self.spoken = self.clip("planted", x)
                return
        self.fail("no tuning piece came back")

    def test_the_noise_count_goes_up_for_a_real_spoken_clip(self):
        quiet = [self.clip("hush", np.zeros(48000, "float32"))]
        real = lambda engine, model, language: engine_pool.RealEngine(engine, model, language, self.tmp)
        self.assertEqual(empty_test.noise_count(quiet, self.run_clips(quiet, real))["lines"], 0)
        planted = quiet + [self.spoken]
        counted = empty_test.noise_count(planted, self.run_clips(planted, real))
        self.assertEqual((counted["ran"], counted["lines"], counted["line_ids"]), (1, 1, ["planted"]))


class ErrorState(Clips):
    def test_failing_second_decode_fails_the_run(self):
        clip = self.clip("broken", voiced(seed=5))
        with self.assertRaisesRegex(Exception, "engine died"):
            self.run_clips([clip], Engine(after=RuntimeError("engine died")))
        self.assertFalse(runner.run_path(runner.run_dir(), ARM, "clips", "parakeet", "broken").exists())


class Problem(unittest.TestCase):
    def setUp(self):
        tmp = Path(tempfile.mkdtemp(prefix="empty-ref-"))
        self.addCleanup(shutil.rmtree, tmp, True)
        words = [(1.0, "we"), (1.3, "agreed"), (1.6, "friday"), (21.0, "later")]
        (tmp / "r.json").write_text(json.dumps([{"start": s, "end": s + 0.3, "text": t} for s, t in words]))
        self.meeting = {"reference": str(tmp / "r.json")}
        piece = lambda start, end, text, **notes: {"start": start, "end": end, "text": text, "notes": notes}
        self.base = {"pieces": [piece(0, 3, ""), piece(10, 13, ""), piece(20, 23, "later")]}
        self.run_ = {"pieces": [piece(0, 3, "we agreed monday", emptyRetry="kept"), piece(10, 13, "ghost", emptyRetry="kept"),
                                piece(20, 23, "later")]}

    def test_counts_cases_fixed_and_harmed(self):
        # One empty piece with speech, brought back; "monday" and the word on the quiet piece are not in the reference.
        self.assertEqual(empty_phrases.problem(self.meeting, self.base, self.run_), {"cases": 1, "fixed": 1, "harmed": 2})

    def test_a_run_that_stays_empty_fixes_nothing(self):
        self.assertEqual(empty_phrases.problem(self.meeting, self.base, self.base), {"cases": 1, "fixed": 0, "harmed": 0})

    def test_a_word_far_from_the_piece_does_not_count(self):
        self.run_["pieces"][0]["text"] = "later"
        self.assertEqual(empty_phrases.problem(self.meeting, self.base, self.run_)["harmed"], 2)


class ProofOnHost(unittest.TestCase):
    def test_new_set_ran_once_after_the_freeze(self):
        rows = [r for r in freeze.history("SCR-1752") if r["set"].startswith("new")]
        self.assertEqual({r["arm"] for r in rows}, {ARM})
        self.assertEqual({r["arm_hash"] for r in rows}, {freeze.arm_hash(ARM)})
        self.assertEqual({r["meeting"] for r in rows if r["set"] == "new-en"}, set(empty_test.sets.SETS["new-en"]))
        self.assertEqual(len({r["meeting"] for r in rows if r["set"] == "new-quiet"}), len(empty_test.quiet_clips()))
        committed = subprocess.run(["git", "-C", str(HERE), "log", "-1", "--format=%cI", "--", f"arms/{ARM}.json", "rules/empty-retry.ts"],
                                   capture_output=True, text=True, check=True).stdout.strip()
        first = min(datetime.fromisoformat(r["at"]) for r in rows)
        self.assertGreater(first, datetime.fromisoformat(committed))


if __name__ == "__main__":
    unittest.main()
