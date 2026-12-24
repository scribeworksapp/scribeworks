"""Tests of engine_test.py (SCR-1780). The classes ending in OnHost need the two engines, the models and the runs of
`engine_test.py tune|new|clips` in the run folder; the rest run on the made-up recording with stand-in engines."""
import hashlib
import json
import sys
import unittest
from datetime import datetime
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import engine_pool  # noqa: E402
import engine_test  # noqa: E402
import freeze  # noqa: E402
import runner  # noqa: E402
import sets  # noqa: E402
from tests.test_runner import Case, arm_json  # noqa: E402

PY = sys.executable
TODAY, NEWER, ARM = engine_test.TODAY, engine_test.NEWER, engine_test.ARM
# A stand-in worker: answers `good` pieces as engine.py does, then says why on stderr and dies.
CRASHING = """import json, struct, sys
good = int(sys.argv[1])
while size := sys.stdin.buffer.read(8):
    sys.stdin.buffer.read(4 * struct.unpack("<q", size)[0])
    if not good:
        print("the worker fell over", file=sys.stderr)
        sys.exit(3)
    good -= 1
    print(json.dumps({"text": "alpha bravo", "lang": "", "tokens": [" alpha", " bravo"], "times": [0.0, 0.3], "durations": [0.2, 0.2],
                      "seconds": 0.01, "retried": False}), flush=True)
"""


class Named:
    """Stand-in engines whose text says which engine version made it."""

    def __init__(self, log):
        self.log = log

    def __call__(self, version, model, language):
        def decode(x):
            self.log.append((version, hashlib.sha256(x.tobytes()).hexdigest()))
            word = "old" if version == TODAY else "newer"
            return {"text": word, "lang": "en", "tokens": [f" {word}"], "times": [0.0], "durations": [0.2], "seconds": 0.01,
                    "decodedSamples": len(x)}

        engine = type("E", (), {})()
        engine.decode, engine.close = decode, lambda: None
        return engine


class Venvs(Case):
    def venv(self, name, command) -> Path:
        """A folder with a bin/python that runs `command`."""
        python = self.tmp / name / "bin" / "python"
        python.parent.mkdir(parents=True)
        python.write_text(f"#!/bin/sh\n{command}\n")
        python.chmod(0o755)
        return self.tmp / name


class VersionTests(Venvs):
    def test_versions_a_mix_up_fails(self):
        today = self.venv("today", f'exec {PY} "$@"')
        with self.assertRaisesRegex(RuntimeError, f"{NEWER}.*{TODAY}"):
            engine_test.versions({TODAY: today, NEWER: today})
        self.assertEqual(engine_test.versions({TODAY: today}), {TODAY: TODAY})

    def test_versions_a_worker_on_the_wrong_engine_decodes_nothing(self):
        today = self.venv("today", f'exec {PY} "$@"')
        pool = engine_pool.EnginePool(runner.run_dir(), factory=engine_test.factory(today))
        self.addCleanup(pool.close)
        with self.assertRaisesRegex(RuntimeError, f"this venv has sherpa-onnx {TODAY}, not {NEWER}"):
            self.go(ARM, pool=pool)
        self.assertEqual(list(runner.run_dir().glob(f"runs/{ARM}-*/*/*.json")), [])


class VersionsOnHost(unittest.TestCase):
    def test_versions(self):
        self.assertEqual(engine_test.versions(), {TODAY: TODAY, NEWER: NEWER})


class InputTests(Case):
    def test_same_input(self):
        log = []
        row = self.row()
        app_pool = engine_test.Recording(runner.run_dir(), Named(log))
        app = self.go("app", row=row, pool=app_pool)
        newer_pool = engine_test.Recording(runner.run_dir(), Named(log))
        newer = self.go(ARM, row=row, pool=newer_pool)
        self.assertGreater(len(app_pool.seen), 3)
        self.assertEqual([sha for sha, _ in newer_pool.seen], [sha for sha, _ in app_pool.seen])
        # And as the engines themselves got them.
        self.assertEqual([sha for v, sha in log if v == NEWER], [sha for v, sha in log if v == TODAY])
        self.assertTrue(all(old for _, old in newer_pool.seen))
        self.assertFalse(any(old for _, old in app_pool.seen))  # an empty cache: the flag can say no
        self.assertEqual({p["text"] for p in app["pieces"]}, {"old"})
        self.assertEqual({p["text"] for p in newer["pieces"]}, {"newer"})

    def test_a_newer_decode_is_never_served_from_the_apps_and_the_other_way_round(self):
        for first, second in ((TODAY, NEWER), (NEWER, TODAY)):
            log = []
            pool = engine_pool.EnginePool(self.tmp / first, factory=Named(log))
            samples = np.array([0.1, 0.2, 0.3], np.float32)
            texts = [pool.decode(v, "parakeet", "en", samples)["text"] for v in (first, second, first, second)]
            pool.close()
            self.assertEqual([v for v, _ in log], [first, second])
            self.assertEqual(texts[:2], texts[2:])
            self.assertNotEqual(texts[0], texts[1])

    def test_a_saved_run_is_not_reused_for_the_other_engine(self):
        def arm(engine):
            return json.dumps({**json.loads(arm_json("x")), "engine": engine})

        base = self.base({"arms/x.json": arm(TODAY)})
        row, log = self.row(), []
        for engine, word in ((TODAY, "old"), (NEWER, "newer"), (TODAY, "old")):
            (base / "arms" / "x.json").write_text(arm(engine))
            out = self.go("x", base, row=row, pool=engine_pool.EnginePool(runner.run_dir(), factory=Named(log)))
            self.assertEqual((out["engine"], {p["text"] for p in out["pieces"]}), (engine, {word}))


class CrashTests(Venvs):
    def test_a_crash_of_the_other_engine_fails_the_run_and_saves_nothing(self):
        script = self.tmp / "crashing.py"
        script.write_text(CRASHING)
        for good in (0, 2):
            venv = self.venv(f"crash{good}", f"exec {PY} -B {script} {good}")
            pool = engine_pool.EnginePool(self.tmp / f"cache{good}", factory=engine_test.factory(venv))
            self.addCleanup(pool.close)
            with self.assertRaisesRegex(RuntimeError, f"engine {NEWER}: its process ended with 3: the worker fell over"):
                self.go(ARM, pool=pool)
            self.assertEqual(pool.misses, good)  # it died part way through
            self.assertEqual(list(runner.run_dir().glob("runs/*/*/*.json")), [])


def piece(start, text):
    return {"start": start, "end": start + 2.0, "text": text}


class FigureTests(unittest.TestCase):
    REFERENCE = [{"start": s + 0.5, "end": s + 0.9, "text": w} for s, w in ((0, "alpha"), (3, "bravo"), (6, "charlie"), (9, "delta"))]

    def test_pieces_that_come_back_and_pieces_that_go_empty_are_counted(self):
        base = [piece(0, ""), piece(3, "a"), piece(6, "charlie echo"), piece(9, "delta"), piece(20, "")]
        new = [piece(0, "alpha golf"), piece(3, ""), piece(6, "charlie foxtrot"), piece(9, ""), piece(20, "hotel")]
        got = engine_test.piece_figures(self.REFERENCE, base, new)
        self.assertEqual({k: got[k] for k in ("empty", "empty_speech", "back_speech", "back_no_speech", "back_words", "back_matched",
                                              "back_speech_words", "back_speech_matched", "newly_empty", "newly_empty_words",
                                              "newly_empty_matched", "filled_other_words", "base_words_gone", "new_words_added")},
                         {"empty": 3, "empty_speech": 2, "back_speech": 1, "back_no_speech": 1, "back_words": 3, "back_matched": 1,
                          "back_speech_words": 2, "back_speech_matched": 1, "newly_empty": 1, "newly_empty_words": 1,
                          "newly_empty_matched": 1, "filled_other_words": 2, "base_words_gone": 2, "new_words_added": 1})

    def test_runs_with_other_pieces_are_refused(self):
        with self.assertRaisesRegex(RuntimeError, "same pieces"):
            engine_test.piece_figures(self.REFERENCE, [piece(0, "")], [piece(1, "")])

    def test_a_route_that_changes_a_run_is_seen(self):
        run = {"pieces": [1, 2], "raw_lines": [], "dropped": [], "lines": [1], "turns": [], "people": 1, "decoded_samples": 5}
        self.assertFalse(any(engine_test.differences(run, run).values()))
        got = engine_test.differences(run, {**run, "pieces": [1, 3], "lines": [], "people": 2})
        self.assertEqual((got["pieces"], got["lines"], got["people"]), (1, 1, 1))

    def test_clip_figures_count_judged_clips_by_clip_and_by_stretch(self):
        def clip(i, judged, voice, stretch="s1", source="ami"):
            return {"id": i, "judged": judged, "voice_seconds": voice, "source": source, **({"stretch": stretch} if stretch else {})}

        clips = [clip("a", True, 2.0), clip("b", True, 0.0), clip("c", False, 2.0), clip("d", True, 2.0, "s2"), clip("m", True, 0.0, None, "made")]
        stored = {"a": {"app": 0, "newer": 1}, "b": {"app": 1, "newer": 1}, "c": {"app": 0, "newer": 1}, "d": {"app": 1, "newer": 0},
                  "m": {"app": 0, "newer": 0}}
        got = engine_test.clip_figures(clips, stored, ["a"])
        self.assertEqual(got["judged"], {"clips": 4, "stretches": 3, "app": 2, "app_stretches": 2, "newer": 2, "newer_stretches": 1,
                                         "gained": 1, "lost": 1})
        self.assertEqual((got["judged_without_the_twelve"]["newer"], got["all_clips"]["newer"], got["judged_voiced"]["clips"]), (1, 3, 2))

    def test_the_twelve_clips_are_read_from_the_protocol(self):
        ids = engine_test.twelve()
        self.assertEqual((len(set(ids)), ids[0][:7], ids[-1][:7]), (12, "EN2002b", "ES2014d"))


class NewSetOnHost(unittest.TestCase):
    """From the proof log and what `engine_test.py` saved."""

    def test_new_set_ran_once_after_the_freeze(self):
        rows = freeze.history(ARM)
        for set_name, want in (("new-en", set(sets.ids("new-en"))), (runner.CLIP_SET, {c["id"] for c in engine_test.quiet_clips()})):
            there = [r for r in rows if r["set"] == set_name]
            self.assertEqual({r["meeting"] for r in there}, want, set_name)
            self.assertEqual({r["arm_hash"] for r in there}, {freeze.arm_hash(ARM)}, set_name)
        committed = freeze._git(HERE, "log", "-1", "--format=%cI", "--", f"arms/{ARM}.json").stdout.strip()
        first = min(r["at"] for r in rows if r["set"] not in ("tune-internal", "tune-en"))
        self.assertLess(datetime.fromisoformat(committed), datetime.fromisoformat(first))

    def test_same_input_in_the_saved_runs(self):
        ids = [m["id"] for n in ("tune-internal", "tune-en", "new-en") for m in sets.recordings(n)]
        for kind, names in (("recordings", ids), ("clips", [c["id"] for c in engine_test.quiet_clips()])):
            for name in names:
                got = engine_test.samples_of(kind, name)
                self.assertEqual((got["seen_by_app"], len(got["sha256"])), (got["pieces"], got["pieces"]), name)
                self.assertGreater(got["pieces"], 0, name)


if __name__ == "__main__":
    unittest.main()
