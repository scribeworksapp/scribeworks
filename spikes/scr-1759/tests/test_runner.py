"""Tests of runner.py (K4). Tests 2 to 10 run the made-up recording in fixtures/meeting with a fake engine and need no model;
the classes ending in OnHost need the speech models and the internal meetings on the home host."""
import hashlib
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import runner  # noqa: E402
import engine_pool  # noqa: E402
import freeze  # noqa: E402
import models  # noqa: E402
import slots  # noqa: E402

FIXTURE = HERE / "fixtures" / "meeting"
PY = sys.executable


class FakeEngine:
    """Text from the samples' hash, so a changed piece reads differently. Counts every decode it does in `log`."""

    def __init__(self, log, fail_after=None):
        self.log, self.fail_after, self.done = log, fail_after, 0

    def __call__(self, version, model, language):
        return self

    def decode(self, x):
        if self.fail_after is not None and self.done >= self.fail_after:
            raise RuntimeError("the engine was killed")
        self.done += 1
        self.log.append("decode")
        tag = "w" + hashlib.sha256(x.tobytes()).hexdigest()[:6]
        return {"text": f"{tag} alpha bravo", "lang": "en", "tokens": [f" {tag}", " alpha", " bravo"], "times": [0.0, 0.3, 0.6],
                "durations": [0.2, 0.2, 0.2], "seconds": 0.01, "decodedSamples": len(x)}

    def close(self):
        pass


def make_base(files: dict) -> Path:
    """A git repository with `files` committed: the arm files and their modules. The caller removes it."""
    top = Path(tempfile.mkdtemp(prefix="runner-test-"))
    base = top / "spikes" / "scr-1759"
    for name, text in files.items():
        (base / name).parent.mkdir(parents=True, exist_ok=True)
        (base / name).write_text(text)
    for cmd in (["init", "-q"], ["config", "user.email", "t@example.com"], ["config", "user.name", "t"], ["add", "-A"], ["commit", "-qm", "x"]):
        subprocess.run(["git", "-C", str(top), *cmd], check=True, capture_output=True)
    return base


def arm_json(name, piece=(), join=None, lines=None, change=None):
    return json.dumps({"name": name, "change": change or name, "join": join, "piece": list(piece), "lines": lines, "engine": "1.12.35"})


def mark_module(mark, version=1):
    return (f"// version {version}\nexport function createPiece(next) {{\n  return async (input) => {{\n    const piece = await next(input);\n"
            f"    return {{ ...piece, notes: {{ ...piece.notes, order: String(piece.notes?.order ?? '') + '{mark}', v: {version} }} }};\n  }};\n}}\n")


class Case(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="runner-run-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self._env = os.environ.get("SCR1759_RUN")
        os.environ["SCR1759_RUN"] = str(self.tmp / "run")
        self.addCleanup(self._restore)
        self.bases = []
        self.log = []

    def _restore(self):
        if self._env is None:
            os.environ.pop("SCR1759_RUN", None)
        else:
            os.environ["SCR1759_RUN"] = self._env
        for b in self.bases:
            shutil.rmtree(b.parents[1], True)

    def base(self, files):
        b = make_base(files)
        self.bases.append(b)
        return b

    def row(self, set_name="tune-en", language="en"):
        row = {"id": "fixture", "set": set_name, "language": language, "audio": str(FIXTURE / "audio.wav"), "duration_s": 60.0, "speakers": 2}
        # The saved speaker windows, as the finder would have made them: no speaker model is needed.
        path = runner._windows_cache(runner.run_dir() if not set_name.startswith("reserve") else runner.run_dir() / "reserve", row, 10)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"windows": json.loads((FIXTURE / "windows.json").read_text()), "complete": True}))
        return row

    def clip(self, from_set="tune-en", **more):
        import numpy as np
        import soundfile as sf
        wav = self.tmp / "quiet.wav"
        sf.write(wav, np.random.default_rng(1).normal(0, 0.0003, 16000 * 3).astype("float32"), 16000, subtype="FLOAT")
        return {"id": "q1", "source": "made", "kind": "noise", "from_meeting": None, "from_set": from_set, "start": 0, "end": 3,
                "seconds": 3, "audio": str(wav), "language": "en", **more}

    def pool(self, **kw):
        return engine_pool.EnginePool(runner.run_dir(), factory=FakeEngine(self.log, **kw))

    def go(self, arm="app", base=HERE, model="parakeet", row=None, pool=None, **kw):
        return runner.run(row or self.row(), model, arm, base=base, pool=pool or self.pool(), log=lambda *_: None, **kw)


class StackTests(Case):
    def test_stack_order(self):
        base = self.base({"arms/two.json": arm_json("two", [{"module": "rules/a.ts", "options": {}}, {"module": "rules/b.ts", "options": {}}]),
                          "arms/rev.json": arm_json("rev", [{"module": "rules/b.ts", "options": {}}, {"module": "rules/a.ts", "options": {}}]),
                          "rules/a.ts": mark_module("A"), "rules/b.ts": mark_module("B")})
        two, rev = self.go("two", base), self.go("rev", base)
        self.assertGreater(len(two["pieces"]), 3)
        # The first module in the list is the outermost, so it adds its mark last.
        self.assertEqual({p["notes"]["order"] for p in two["pieces"]}, {"BA"})
        self.assertEqual({p["notes"]["order"] for p in rev["pieces"]}, {"AB"})
        # The app's own decode is innermost: its notes are still there.
        self.assertTrue(all(p["notes"]["decodes"] == 1 for p in two["pieces"]))

    def test_options_reach_the_module(self):
        module = ("let calls = 0;\nlet value = null;\nexport function configure(options) { calls++; value = options.value; }\n"
                  "export function createPiece(next) {\n  return async (input) => {\n    const piece = await next(input);\n"
                  "    return { ...piece, notes: { ...piece.notes, calls, value } };\n  };\n}\n")
        base = self.base({"arms/o.json": arm_json("o", [{"module": "rules/o.ts", "options": {"value": 42}}]), "rules/o.ts": module})
        out = self.go("o", base)
        self.assertGreater(len(out["pieces"]), 3)
        self.assertEqual({(p["notes"]["calls"], p["notes"]["value"]) for p in out["pieces"]}, {(1, 42)})

    def test_changed_module_is_a_new_run(self):
        base = self.base({"arms/m.json": arm_json("m", [{"module": "rules/m.ts", "options": {}}]), "rules/m.ts": mark_module("M", 1)})
        first = self.go("m", base)
        again = self.go("m", base)  # same files: the saved run is read, nothing decodes
        decodes = len(self.log)
        self.assertEqual(again["arm_hash"], first["arm_hash"])
        self.assertEqual(self.go("m", base)["made_at"], first["made_at"])
        (base / "rules" / "m.ts").write_text(mark_module("M", 2))
        second = self.go("m", base)
        self.assertNotEqual(second["arm_hash"], first["arm_hash"])
        self.assertEqual({p["notes"]["v"] for p in second["pieces"]}, {2})
        self.assertGreater(len(self.log), decodes - 1)  # the new run ran (its decodes come from the cache, which is fine)
        self.assertNotEqual(second["made_at"], first["made_at"])

    def test_module_error_stops_the_run(self):
        module = "export function createPiece(next) { return async () => { throw new Error('boom-1759'); }; }\n"
        base = self.base({"arms/e.json": arm_json("e", [{"module": "rules/e.ts", "options": {}}]), "rules/e.ts": module})
        with self.assertRaises(runner.ModuleError) as caught:
            self.go("e", base)
        self.assertIn("boom-1759", str(caught.exception))
        self.assertEqual(list(runner.run_dir().glob("runs/**/*.json")), [])

    def test_people_count_reaches_the_join(self):
        free, two = self.go(), None
        self.assertEqual(free["people"], 2)
        one = self.go(people=1)
        self.assertEqual((one["people"], one["people_asked"]), (1, 1))
        self.assertEqual(one["arm_hash"], free["arm_hash"])
        self.assertEqual({t[2] for t in one["turns"]}, {1})
        self.assertTrue((runner.run_dir() / "runs" / "app-w10-p1" / "parakeet" / "fixture.json").is_file())
        self.assertTrue((runner.run_dir() / "runs" / "app-w10" / "parakeet" / "fixture.json").is_file())


class DecodeTests(Case):
    def test_killed_run_continues(self):
        total = self.pool()
        self.go(pool=total)
        every = total.misses
        self.assertGreater(every, 4)
        total.close()
        shutil.rmtree(runner.run_dir() / "runs")
        for f in (runner.run_dir() / "cache").glob("decodes.sqlite*"):
            f.unlink()
        half = every // 2
        with self.assertRaises(RuntimeError):
            self.go(pool=self.pool(fail_after=half))
        self.assertEqual(list(runner.run_dir().glob("runs/**/*.json")), [])
        self.log.clear()
        second = self.pool()
        self.go(pool=second)
        self.assertEqual(second.misses, every - half)
        self.assertEqual(len(self.log), every - half)

    def test_a_clip_is_one_piece(self):
        import numpy as np
        import soundfile as sf
        quiet = np.random.default_rng(1).normal(0, 0.0003, 16000 * 3).astype("float32")
        wav = self.tmp / "quiet.wav"
        sf.write(wav, quiet, 16000, subtype="FLOAT")
        module = ("let seen = 0;\nexport function createPiece(next) {\n  return async (input) => {\n    seen++;\n    const piece = await next(input);\n"
                  "    return { ...piece, notes: { ...piece.notes, seen } };\n  };\n}\n")
        base = self.base({"arms/c.json": arm_json("c", [{"module": "rules/c.ts", "options": {}}]), "rules/c.ts": module})
        clip = {"id": "q1", "source": "made", "kind": "noise", "from_meeting": None, "from_set": "tune-en", "start": 0, "end": 3, "seconds": 3, "audio": str(wav),
                "language": "en"}
        # The cutter finds no phrase in this noise.
        import cutter
        import core
        self.assertEqual(cutter.phrases_for(quiet, {**core.CUT})[0], [])
        out = runner.run_clip(clip, "parakeet", "c", base=base, pool=self.pool())
        self.assertEqual(len(out["pieces"]), 1)
        self.assertEqual(out["pieces"][0]["notes"]["seen"], 1)
        self.assertEqual((out["pieces"][0]["start"], out["pieces"][0]["end"]), (0, 3))
        self.assertEqual((out["turns"], out["people"]), ([], 0))
        self.assertTrue((runner.run_dir() / "runs" / "c-clips" / "parakeet" / "q1.json").is_file())

    def test_thai_gets_the_apps_phrase_length(self):
        host = runner.Host()
        try:
            caps = {m: runner.phrase_cap_s(m, host) for m in ("thai", "parakeet", "whisper-small")}
        finally:
            host.close()
        self.assertEqual(caps, {"thai": 28.0, "parakeet": 15.0, "whisper-small": 15.0})
        seen = []
        real = runner.cutter.phrases_for
        with mock.patch.object(runner.cutter, "phrases_for", side_effect=lambda x, s: seen.append(s["cap_s"]) or real(x, s)):
            self.go(model="thai", row=self.row(language="th"))
            self.go(model="parakeet")
        self.assertEqual(seen, [28.0, 15.0])


class DroppedTests(Case):
    def test_dropped_lines_are_listed(self):
        raw = [{"i": k, "text": t} for k, t in enumerate(["one two three", "four five six", "seven eight", "nine ten", "eleven twelve"])]
        out = [{"text": "four"}, {"text": "Seven, eight nine ten"}, {"text": "eleven twelve"}]
        self.assertEqual(runner.dropped_lines(raw, out), [{"raw_line": 0, "what": "all"}, {"raw_line": 1, "what": "part"}])
        self.assertEqual(runner.dropped_lines(raw, [{"text": t} for t in ("one two three", "four five six", "seven eight nine ten", "eleven twelve")]), [])

    def test_a_lines_module_that_drops_is_seen(self):
        module = ("export function createAfterDecode(onSegment) {\n  let n = 0, held = null;\n  return {\n    push({ segment }) {\n      n++;\n"
                  "      if (n === 1) return;\n      if (n === 2) return onSegment({ ...segment, text: segment.text.split(' ')[0] });\n"
                  "      if (n === 3) { held = segment; return; }\n      if (n === 4) { onSegment({ ...held, endMs: segment.endMs, text: held.text + ' ' + segment.text }); return; }\n"
                  "      onSegment(segment);\n    },\n    flush() {},\n  };\n}\n")
        base = self.base({"arms/l.json": arm_json("l", lines={"module": "rules/l.ts", "options": {}}), "rules/l.ts": module})
        out = self.go("l", base)
        self.assertGreater(len(out["raw_lines"]), 5)
        first, second = out["raw_lines"][0]["i"], out["raw_lines"][1]["i"]
        self.assertEqual(out["dropped"], [{"raw_line": first, "what": "all"}, {"raw_line": second, "what": "part"}])
        self.assertEqual(len(out["lines"]), len(out["raw_lines"]) - 2)


class FreezeTests(Case):
    def test_freeze_is_asked(self):
        row = self.row("new-en")
        events = self.log
        with mock.patch.object(freeze, "check", side_effect=lambda *a, **k: events.append("check")), \
                mock.patch.object(freeze, "record", side_effect=lambda *a, **k: events.append("record")):
            self.go(row=row)
        self.assertEqual(events[:3], ["check", "record", "decode"])
        self.assertEqual(events.count("check"), 1)
        self.assertEqual(events.count("record"), 1)

    def test_an_arm_that_check_refuses_decodes_nothing(self):
        base = self.base({"arms/x.json": arm_json("x")})
        (base / "rules").mkdir()
        (base / "rules" / "x.ts").write_text(mark_module("X"))
        (base / "arms" / "x.json").write_text(arm_json("x", [{"module": "rules/x.ts", "options": {}}]))  # changed, not committed
        with self.assertRaises(freeze.NotCommitted):
            self.go("x", base, row=self.row("new-en"))
        self.assertEqual(self.log, [])
        self.assertFalse(freeze.log_path().exists())

    def test_reserve_stays_locked(self):
        env = {k: v for k, v in os.environ.items() if k != "SCR1759_RESERVE"}
        done = subprocess.run([PY, "-B", str(HERE / "runner.py"), "app", "parakeet", "reserve-en"], capture_output=True, text=True, env=env, timeout=110)
        self.assertNotEqual(done.returncode, 0)
        self.assertIn("ReserveLocked", done.stderr)
        # And a row of a reserve set cannot be run without the variable either.
        with self.assertRaises(runner.sets.ReserveLocked):
            self.go(row={**self.row(), "set": "reserve-en"})
        self.assertEqual(self.log, [])


class ChildProcessTests(Case):
    def test_children_end_with_a_killed_parent(self):
        code = ("import sys, time; sys.path.insert(0, %r); import runner, engine_pool, subprocess\n"
                "h = runner.Host(); other = engine_pool.spawn_child(['sleep', '600'])\n"
                "print(h.process.pid, other.pid, flush=True); time.sleep(600)\n") % str(HERE)
        parent = subprocess.Popen([PY, "-B", "-c", code], stdout=subprocess.PIPE, text=True)
        try:
            pids = [int(p) for p in parent.stdout.readline().split()]
            self.assertEqual(len(pids), 2)
            for pid in pids:
                os.kill(pid, 0)  # alive
            parent.send_signal(signal.SIGKILL)
            parent.wait()
            for _ in range(100):
                gone = [not self._alive(p) for p in pids]
                if all(gone):
                    break
                time.sleep(0.1)
            self.assertEqual(gone, [True, True], f"children {pids} still running after the parent was killed")
        finally:
            parent.kill()

    @staticmethod
    def _alive(pid):
        try:
            with open(f"/proc/{pid}/stat") as fh:
                return fh.read().rsplit(")", 1)[1].split()[0] != "Z"
        except (FileNotFoundError, ProcessLookupError):  # the process can go between the open and the read
            return False

    def test_the_other_engine_needs_its_venv(self):
        with self.assertRaises(engine_pool.EngineMissing) as caught:
            engine_pool.OtherEngine("1.13.5", "parakeet", "en", self.tmp / "run")
        self.assertIn("python3 -m venv", str(caught.exception))
        self.assertIn(".venv1135", str(caught.exception))


class InputsTests(Case):
    """A saved run is read back only when everything that shaped it is the same."""

    def again(self, change, arm="app", base=HERE, set_name="tune-en"):
        row = self.row(set_name)
        first = self.go(arm, base, row=row)
        self.assertEqual(self.go(arm, base, row=row)["made_at"], first["made_at"], "the same inputs must read the saved run")
        change()
        second = self.go(arm, base, row=row)
        self.assertNotEqual(second["made_at"], first["made_at"], "the changed input must make a new run")
        self.assertNotEqual(second["inputs_hash"], first["inputs_hash"])
        self.assertEqual(second["arm_hash"], first["arm_hash"])

    def test_changed_app_source_is_a_new_run(self):
        src = self.tmp / "src"
        src.mkdir()
        (src / "a.ts").write_text("export const a = 1\n")
        base = self.base({"arms/x.json": arm_json("x")})
        with mock.patch.object(runner, "APP_SRC", src):
            # On a `new` set, with a committed arm: a changed source is not AlreadyProven, the arm is the same.
            self.again(lambda: (src / "a.ts").write_text("export const a = 2\n"), "x", base, "new-en")

    def rules_dir(self):
        rules = self.tmp / "rules"
        rules.mkdir()
        (rules / "app-join.ts").write_text("export const j = 1\n")
        (rules / "app-piece.ts").write_text("import { h } from './helper'\nexport const p = h\n")
        (rules / "app-lines.ts").write_text("export const l = 1\n")
        (rules / "helper.ts").write_text("export const h = 1\n")
        (rules / "other.ts").write_text("export const o = 1\n")
        return rules

    def test_changed_rule_module_is_a_new_run(self):
        rules = self.rules_dir()
        with mock.patch.object(runner, "RULES", rules):
            self.again(lambda: (rules / "app-lines.ts").write_text("export const l = 2\n"))

    def test_changed_file_a_rule_module_imports_is_a_new_run(self):
        rules = self.rules_dir()
        with mock.patch.object(runner, "RULES", rules):
            self.again(lambda: (rules / "helper.ts").write_text("export const h = 2\n"))

    def test_a_new_or_other_file_in_rules_reuses_the_saved_run(self):
        rules = self.rules_dir()
        with mock.patch.object(runner, "RULES", rules):
            first = self.go()
            (rules / "another-lane.ts").write_text("export const x = 1\n")
            (rules / "other.ts").write_text("export const o = 2\n")
            freeze_rows = len(freeze.history("app"))
            again = self.go()
        self.assertEqual(again["made_at"], first["made_at"])
        self.assertEqual(again["inputs_hash"], first["inputs_hash"])
        self.assertEqual(len(freeze.history("app")), freeze_rows)

    def test_changed_python_file_is_a_new_run(self):
        own = self.tmp / "cutter.py"
        own.write_text("a = 1\n")
        with mock.patch.object(runner, "python_files", lambda: [own]):
            self.again(lambda: own.write_text("a = 2\n"))

    def test_every_python_file_the_runner_uses_is_hashed(self):
        code = ("import sys, runner, json\n"
                "from pathlib import Path\n"
                "dirs = [str(d) for d in runner.PYTHON_DIRS]\n"
                "print(json.dumps(sorted(m.__file__ for m in sys.modules.values() if getattr(m, '__file__', None) and any(m.__file__.startswith(d + '/') for d in dirs))))\n")
        done = subprocess.run([PY, "-B", "-c", code], capture_output=True, text=True, cwd=HERE, timeout=100, env={**os.environ, "PYTHONPATH": str(HERE)})
        self.assertEqual(done.returncode, 0, done.stderr[-300:])
        loaded = {Path(p) for p in json.loads(done.stdout.splitlines()[-1])}
        hashed = set(runner.python_files())
        self.assertGreater(len(loaded), 5)
        self.assertEqual(sorted(p.name for p in loaded - hashed), [])
        # Imported inside a function, so not loaded here: still hashed.
        self.assertTrue({"decoder.py", "engine.py", "cutter.py", "speakers.py", "finder.py", "models.py", "common.py", "core.py",
                         "runner.py", "engine_pool.py"} <= {p.name for p in hashed})

    def test_a_changed_language_is_a_new_run(self):
        first = self.go(model="whisper-small")
        second = self.go(model="whisper-small", row=self.row(language="th"))
        self.assertNotEqual(second["made_at"], first["made_at"])
        self.assertEqual(second["inputs"]["language"], "th")

    def test_the_log_row_has_the_inputs_hash(self):
        out = self.go()
        rows = freeze.history("app")
        self.assertEqual([r["inputs_hash"] for r in rows], [out["inputs_hash"]])

    def test_speaker_windows_are_kept_per_speaker_model(self):
        row = self.row()
        here = runner._windows_cache(runner.run_dir(), row, 10)
        copy = self.tmp / "segmentation.onnx"
        shutil.copy(models.SPEAKER_FILES["segmentation"], copy)
        with open(copy, "r+b") as f:
            f.write(b"changed!")
        with mock.patch.object(models, "SPEAKER_FILES", {**models.SPEAKER_FILES, "segmentation": copy}):
            other = runner._windows_cache(runner.run_dir(), row, 10)
        self.assertNotEqual(here, other)
        self.assertEqual(here.name, other.name)

    def test_changed_runner_file_is_a_new_run(self):
        own = self.tmp / "own.py"
        own.write_text("a = 1\n")
        with mock.patch.object(runner, "OWN_FILES", [own]):
            self.again(lambda: own.write_text("a = 2\n"))

    def test_changed_audio_is_a_new_run(self):
        import soundfile as sf
        wav = self.tmp / "audio.wav"
        shutil.copy(FIXTURE / "audio.wav", wav)
        row = {**self.row(), "audio": str(wav)}
        # The saved windows are found by the audio's fingerprint, so the changed audio needs its own.
        first = self.go(row=row)
        x, rate = sf.read(wav, dtype="float32")
        x[:1000] = 0
        sf.write(wav, x, rate, subtype="PCM_16")
        runner.common.fingerprint.cache_clear()
        row2 = self.row()
        row2["audio"] = str(wav)
        windows = runner._windows_cache(runner.run_dir(), row2, 10)
        windows.parent.mkdir(parents=True, exist_ok=True)
        windows.write_text(json.dumps({"windows": json.loads((FIXTURE / "windows.json").read_text()), "complete": True}))
        second = self.go(row=row2)
        self.assertNotEqual(second["made_at"], first["made_at"])
        self.assertNotEqual(second["inputs"]["audio"], first["inputs"]["audio"])

    def test_changed_model_file_is_a_new_run(self):
        copy = self.tmp / "encoder.onnx"
        shutil.copy(models.FILES["parakeet"]["encoder"], copy)
        files = {**models.FILES, "parakeet": {**models.FILES["parakeet"], "encoder": copy}}

        def edit():
            with open(copy, "r+b") as f:
                f.write(b"changed!")
        with mock.patch.object(models, "FILES", files):
            self.again(edit)

    def test_decode_key_has_the_model_file_and_the_threads(self):
        x = runner.np.arange(100, dtype="float32")
        base = engine_pool.Cache.key("1.12.35", "parakeet", "en", x)
        self.assertEqual(base, engine_pool.Cache.key("1.12.35", "parakeet", "en", x))
        with mock.patch.object(models, "THREADS", models.THREADS + 1):
            self.assertNotEqual(base, engine_pool.Cache.key("1.12.35", "parakeet", "en", x))
        copy = self.tmp / "encoder.onnx"
        shutil.copy(models.FILES["parakeet"]["encoder"], copy)
        with open(copy, "r+b") as f:
            f.write(b"changed!")
        with mock.patch.object(models, "FILES", {**models.FILES, "parakeet": {**models.FILES["parakeet"], "encoder": copy}}):
            self.assertNotEqual(base, engine_pool.Cache.key("1.12.35", "parakeet", "en", x))


class ReserveTests(Case):
    def test_a_reserve_run_keeps_to_reserve_and_the_run_folder_for_venvs(self):
        seen = []

        def engine(version, model, language, run_dir):
            seen.append(Path(run_dir))
            return FakeEngine(self.log)

        with mock.patch.dict(os.environ, {"SCR1759_RESERVE": "1"}), mock.patch.object(engine_pool, "RealEngine", engine):
            row = self.row("reserve-en")
            out = runner.run(row, "parakeet", "app", log=lambda *_: None)
        run = runner.run_dir()
        self.assertGreater(len(out["pieces"]), 3)
        self.assertEqual(seen, [run])  # engines look for their venv in the run folder, never under reserve/
        self.assertTrue((run / "reserve" / "cache" / "decodes.sqlite").is_file())
        self.assertFalse((run / "cache" / "decodes.sqlite").exists())
        self.assertTrue((run / "reserve" / "runs" / "app-w10" / "parakeet" / "fixture.json").is_file())

    def test_the_other_engine_venv_is_in_the_run_folder(self):
        run = runner.run_dir()
        pool = engine_pool.EnginePool(run, cache_dir=run / "reserve" / "cache")
        with self.assertRaises(engine_pool.EngineMissing) as caught:
            pool.decode("1.13.5", "parakeet", "en", runner.np.zeros(1600, "float32"))
        pool.close()
        self.assertIn(f"{run}/.venv1135", str(caught.exception))
        self.assertNotIn("reserve", str(caught.exception))

    def test_a_reserve_clip_is_locked_and_goes_to_reserve(self):
        clip = self.clip(from_set="reserve-en")
        env = {k: v for k, v in os.environ.items() if k != "SCR1759_RESERVE"}
        with mock.patch.dict(os.environ, env, clear=True), self.assertRaises(runner.sets.ReserveLocked):
            runner.run_clip(clip, "parakeet", "app", pool=self.pool())
        self.assertEqual(self.log, [])
        with mock.patch.dict(os.environ, {"SCR1759_RESERVE": "1"}):
            runner.run_clip(clip, "parakeet", "app", pool=self.pool())
        self.assertTrue((runner.run_dir() / "reserve" / "runs" / "app-clips" / "parakeet" / "q1.json").is_file())
        self.assertFalse((runner.run_dir() / "runs").exists())


class ClipFreezeTests(Case):
    """Every quiet clip run counts as proof (the `new` family), whatever its from_set."""

    def committed(self, options):
        return self.base({"arms/c.json": arm_json("c", [{"module": "rules/c.ts", "options": options}]), "rules/c.ts": mark_module("C")})

    def test_a_clip_run_is_logged_as_new(self):
        base = self.committed({"v": 1})
        for k, from_set in enumerate(("tune-en", "check-en", "quiet-only", "made")):
            runner.run_clip({**self.clip(from_set=from_set), "id": f"q{k}"}, "parakeet", "c", base=base, pool=self.pool())
        self.assertEqual({r["set"] for r in freeze.history("c")}, {"new-quiet"})
        self.assertEqual(len(freeze.history("c")), 4)

    def test_an_uncommitted_arm_is_refused_on_a_clip(self):
        base = self.committed({"v": 1})
        (base / "arms" / "c.json").write_text(arm_json("c", [{"module": "rules/c.ts", "options": {"v": 2}}]))
        with self.assertRaises(freeze.NotCommitted):
            runner.run_clip(self.clip(), "parakeet", "c", base=base, pool=self.pool())
        self.assertEqual(self.log, [])

    def test_other_values_for_the_same_change_are_refused_on_a_clip(self):
        base = self.committed({"v": 1})
        runner.run_clip(self.clip(), "parakeet", "c", base=base, pool=self.pool())
        (base / "arms" / "c.json").write_text(arm_json("c", [{"module": "rules/c.ts", "options": {"v": 2}}]))
        top = base.parents[1]
        for cmd in (["add", "-A"], ["commit", "-qm", "other values"]):
            subprocess.run(["git", "-C", str(top), *cmd], check=True, capture_output=True)
        self.log.clear()
        with self.assertRaises(freeze.AlreadyProven):
            runner.run_clip({**self.clip(), "id": "q2"}, "parakeet", "c", base=base, pool=self.pool())
        self.assertEqual(self.log, [])

    def test_a_clip_needs_a_language(self):
        clip = self.clip()
        del clip["language"]
        with self.assertRaises(ValueError) as caught:
            runner.run_clip(clip, "parakeet", "app", pool=self.pool())
        self.assertIn("q1", str(caught.exception))
        self.assertEqual(self.log, [])


class CommandLineTests(unittest.TestCase):
    def test_an_id_asks_only_for_its_own_set(self):
        asked = []

        def rows(name):
            asked.append(name)
            return [{"id": i} for i in runner.sets.SETS[name]]

        with mock.patch.object(runner.sets, "recordings", rows):
            self.assertEqual(runner.recording("ES2004a"), {"id": "ES2004a"})
        self.assertEqual(asked, ["tune-en"])
        with self.assertRaises(SystemExit):
            runner.recording("nonsense")


REAL_RUN = Path.home() / "_REPOS" / "scr-1759-run"


def real_locks():
    """The real decode queue, whatever SCR1759_RUN is: a test that decodes on the host takes a real slot, so the host never gets a
    third decode next to two real runs."""
    return mock.patch.object(slots, "_locks_dir", lambda: (REAL_RUN / "locks").mkdir(parents=True, exist_ok=True) or REAL_RUN / "locks")


class AppArmOnHost(unittest.TestCase):
    """The `app` arm gives what the earlier harness (SCR-1555's saved pieces) gave, piece by piece, for meeting A. The saved Run is
    deleted first, so the pieces are made now; only the decode cache (keyed on the samples) is kept."""

    SCRATCH = REAL_RUN / "test-scratch"

    def check(self, model, engine_model):
        import sets
        old = json.loads((Path.home() / "_REPOS/scr-1555-run/pieces" / f"A__{engine_model}.json").read_text())["pieces"]
        row = next(r for r in sets.recordings("tune-internal") if r["id"] == "A")
        self.SCRATCH.mkdir(parents=True, exist_ok=True)
        (self.SCRATCH / "runs" / "app-w10" / model / "A.json").unlink(missing_ok=True)
        with mock.patch.dict(os.environ, {"SCR1759_RUN": str(self.SCRATCH)}), real_locks():
            got = runner.run(row, model, "app", log=lambda *_: None)
        mine = [(round(p["start"] * 16000), round(p["end"] * 16000), hashlib.sha256(p["text"].encode()).hexdigest()) for p in got["pieces"]]
        theirs = [(p["a"], p["b"], hashlib.sha256(p["text"].encode()).hexdigest()) for p in old]
        self.assertEqual(len(mine), len(theirs), f"A {model}: {len(mine)} pieces now, {len(theirs)} before")
        for k, (m, t) in enumerate(zip(mine, theirs)):
            self.assertEqual(m, t, f"A {model} piece {k}: samples {m[:2]} now, {t[:2]} before; text hash same: {m[2] == t[2]}; "
                                    f"lengths now {len(got['pieces'][k]['text'])}, before {len(old[k]['text'])}")

    def test_app_arm_equals_the_earlier_harness_parakeet(self):
        self.check("parakeet", "parakeet")

    def test_app_arm_equals_the_earlier_harness_whisper(self):
        self.check("whisper-small", "whisper-small")

    def test_on_host_tests_take_the_real_queue(self):
        with mock.patch.dict(os.environ, {"SCR1759_RUN": str(self.SCRATCH)}), real_locks():
            self.assertEqual(slots._locks_dir(), REAL_RUN / "locks")
            with slots.slot():
                pass


class CutterOnHost(unittest.TestCase):
    def test_python_cutter_matches_the_app_exactly_at_both_caps(self):
        import numpy as np
        import sets
        import common
        import core
        import cutter
        row = sets.recordings("tune-th")[0]
        x = common.load_audio(row["audio"])
        host = runner.Host()
        try:
            for cap_s in (15.0, 28.0):
                with tempfile.NamedTemporaryFile(suffix=".f32") as f:
                    f.write(np.ascontiguousarray(x, np.float32).tobytes())
                    f.flush()
                    theirs = host.call("cut", file=f.name, capMs=cap_s * 1000)["phrases"]
                ours = cutter.phrases_for(x, {**core.CUT, "cap_s": cap_s})[0]
                self.assertEqual(len(ours), len(theirs), f"cap {cap_s}: {len(ours)} phrases here, {len(theirs)} in the app")
                # Exactly equal: 20 ms moves a phrase's end enough to change what the model hears.
                worst = max(max(abs(p.start_ms - t[0]), abs(p.end_ms - t[1])) for p, t in zip(ours, theirs))
                self.assertEqual(worst, 0, f"cap {cap_s}: worst cut off by {worst} ms")
        finally:
            host.close()


class DroppedSpeed(unittest.TestCase):
    def test_a_whole_meeting_of_lines_is_fast(self):
        import random
        rng = random.Random(1)
        words = [f"w{rng.randrange(400)}" for _ in range(40000)]
        raw = [{"i": k, "text": " ".join(words[k * 10:(k + 1) * 10])} for k in range(4000)]
        out = [r for k, r in enumerate(raw) if k % 50]
        t0 = time.time()
        found = runner.dropped_lines(raw, out)
        self.assertEqual([d["raw_line"] for d in found], [k for k in range(4000) if k % 50 == 0])
        self.assertLess(time.time() - t0, 20)


if __name__ == "__main__":
    unittest.main()
