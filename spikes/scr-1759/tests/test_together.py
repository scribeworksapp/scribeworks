"""Tests of together.py, the combined run on the locked recordings (SCR-1788). They run on made-up recordings and need no model;
the classes ending in OnHost read the home host's verdicts, saved runs and proof log."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock

import numpy as np
from scipy.signal import fftconvolve

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "tests"))

import made_up  # noqa: E402
import together  # noqa: E402
from test_runner import FIXTURE, Case, arm_json, make_base  # noqa: E402

RETRY = {"module": "rules/empty-retry.ts", "options": {"sideS": 2, "minTotalS": 8}}
GAPS = {"module": "rules/gap-fill.ts", "options": {"gapS": 0.8, "padS": 1.5}}
# The arm each change's own test froze, which its arm of the combined run copies.
FROZEN_ARMS = {"together-SCR-1753": "gap-g800-p1500", "together-SCR-1756": "made-up-lines"}


def verdicts(**said):
    """Made-up verdict files: every change left out, but for those given as SCR_1753=("needs-more", "arm name")."""
    out = {c: {"change": c, "verdict": "dont-build", "arm": None} for c in together.CHANGES}
    for key, (verdict, arm) in said.items():
        out[key.replace("_", "-")].update(verdict=verdict, arm=arm, frozen_commit="abc")
    return out


class Arms(unittest.TestCase):
    def test_the_arms_come_from_the_verdicts(self):
        arms, left = together.pick_arms(verdicts(SCR_1753=("needs-more", "gap-g800-p1500"), SCR_1757=("build", None)))
        self.assertEqual([(a["name"], a["change"], a["source"]) for a in arms], [("together-SCR-1753", "together-SCR-1753", "gap-g800-p1500")])
        self.assertEqual(sorted(x["change"] for x in left), sorted(set(together.CHANGES) - {"SCR-1753"}))
        arms, _ = together.pick_arms(verdicts(SCR_1753=("needs-more", "gap-g800-p1500"), SCR_1756=("needs-more", "made-up-lines")))
        self.assertEqual([a["of"] for a in arms], ["SCR-1753", "SCR-1756"])
        arms, _ = together.pick_arms(verdicts(SCR_1756=("dont-build", "made-up-lines")))
        self.assertEqual(arms, [])

    def test_the_verdict_from_before_the_combined_run_counts(self):
        given = verdicts(SCR_1753=("needs-more", "gap-g800-p1500"))
        given["SCR-1753"]["alone"] = "dont-build"
        self.assertEqual(together.pick_arms(given)[0], [])

    def test_cleanup_is_never_an_arm(self):
        self.assertEqual(together.pick_arms(verdicts(SCR_1755=("needs-more", "some-arm")))[0], [])

    def test_nothing_is_left_out_silently(self):
        given = verdicts()
        del given["SCR-1756"]
        with self.assertRaisesRegex(together.Refused, "SCR-1756 has no verdict"):
            together.pick_arms(given)
        with self.assertRaisesRegex(together.Refused, "combined arm"):
            together.pick_arms(verdicts(SCR_1752=("build", "empty-retry")))


class Frozen(unittest.TestCase):
    """Acceptance test 1, the part that needs no host."""

    def setUp(self):
        files = {"arms/gap.json": arm_json("gap", [GAPS], change="SCR-1753"), "rules/gap-fill.ts": "export const a = 1;\n"}
        self.base = make_base(files)
        self.addCleanup(shutil.rmtree, self.base.parents[1], True)
        self.commit = subprocess.run(["git", "-C", str(self.base), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
        self.arm = {"name": "together-SCR-1753", "change": "together-SCR-1753", "of": "SCR-1753", "source": "gap"}
        self.verdict = {"options": {"join": None, "piece": [GAPS], "lines": None}, "frozen_commit": self.commit}
        together.write_arms([self.arm], self.base)

    def test_values_are_the_frozen_ones(self):
        together.check_frozen(self.arm, self.verdict, self.base)
        arms = sorted((HERE / "arms").glob("together-*.json"))
        self.assertTrue(arms)
        for path in arms:  # each arm of the repository against the frozen arm file of its change
            mine, own = (json.loads((HERE / "arms" / f"{n}.json").read_text()) for n in (path.stem, FROZEN_ARMS[path.stem]))
            self.assertEqual({**mine, "name": own["name"], "change": own["change"]}, own, path.name)

    def test_another_value_is_refused(self):
        path = self.base / "arms" / "together-SCR-1753.json"
        path.write_text(path.read_text().replace("0.8", "0.5"))
        with self.assertRaisesRegex(together.Refused, "more than its name"):
            together.check_frozen(self.arm, self.verdict, self.base)

    def test_a_value_other_than_the_verdicts_is_refused(self):
        self.verdict["options"]["piece"] = [{**GAPS, "options": {"gapS": 0.5, "padS": 1.5}}]
        with self.assertRaisesRegex(together.Refused, "not those in the verdict"):
            together.check_frozen(self.arm, self.verdict, self.base)

    def test_a_module_changed_after_the_freeze_is_refused(self):
        (self.base / "rules" / "gap-fill.ts").write_text("export const a = 2;\n")
        with self.assertRaisesRegex(together.Refused, "changed since its freeze"):
            together.check_frozen(self.arm, self.verdict, self.base)


class Proof(unittest.TestCase):
    """Which runs are skipped, and that the proof behind it can also say no."""

    def test_the_gap_rule_passes_the_other_models_through(self):
        data = {"join": None, "piece": [GAPS], "lines": None}
        self.assertFalse(together.passes_through(data, "parakeet"))
        self.assertTrue(together.passes_through(data, "whisper-small"))
        self.assertTrue(together.passes_through(data, "thai"))

    def test_a_module_that_looks_or_changes_is_not_skipped(self):
        tail = "export function createPiece(next) {{\n  return async (input) => {{\n    const piece = await next(input);\n    {}\n  }};\n}}\n"
        bodies = {"looks-at-audio": "return input.raw.length > 1 ? piece : piece;", "looks-at-text": "return piece.text ? piece : piece;",
                  "copies": "return { ...piece };", "decodes": "await input.decode(new Float32Array(1)); return piece;",
                  "same": "return input.modelId === 'x' ? null : piece;"}
        base = make_base({f"rules/{n}.ts": tail.format(b) for n, b in bodies.items()})
        self.addCleanup(shutil.rmtree, base.parents[1], True)
        got = {n: together.passes_through({"join": None, "piece": [{"module": f"rules/{n}.ts"}], "lines": None}, "thai", base) for n in bodies}
        self.assertEqual(got, {"looks-at-audio": False, "looks-at-text": False, "copies": False, "decodes": False, "same": True})

    def test_a_join_or_lines_module_is_never_skipped(self):
        for role in ("join", "lines"):
            data = {"join": None, "piece": [], "lines": None, role: {"module": "rules/x.ts", "options": {}}}
            self.assertFalse(together.passes_through(data, "thai"))


# ---------------------------------------------------------------- the order of two piece rules

WORD_S, STEP_S, WHOLE_S = 0.4, 0.8, 5.0
MUTE_TURN = 2  # a long stretch that starts at this turn comes back empty until silence is added around it


class Speech:
    """A fake engine that knows where in the made-up recording its samples come from, and says the words that sit there. A long
    stretch loses two words in the middle (the gap rule's case); one turn says nothing without silence around it (the retry's)."""

    def __init__(self, audio):
        from runner import common
        self.audio = np.asarray(common.load_audio(str(audio)), np.float64)
        self.turns = [(e["start"], e["end"]) for e in json.loads((FIXTURE / "reference.json").read_text())]

    def __call__(self, version, model, language):
        return self

    def decode(self, x):
        x = np.asarray(x, np.float64)
        nz = np.flatnonzero(x)
        front, core = nz[0], x[nz[0]:nz[-1] + 1]
        energy = np.maximum(fftconvolve(self.audio ** 2, np.ones(len(core)), "valid"), 1e-12)
        at = int(np.argmax(fftconvolve(self.audio, core[::-1], "valid") / np.sqrt(energy)))
        a, b = at / 16000, (at + len(core)) / 16000
        long, padded = b - a > WHOLE_S, front > 16000
        words = []
        mute = long and not padded and abs(a - self.turns[MUTE_TURN][0]) < 0.5
        for i, (start, end) in enumerate(self.turns if not mute else []):
            j, t = 0, start + 0.25
            while t + WORD_S < end:
                if a <= t + WORD_S / 2 <= b and not (long and j in (3, 4)):
                    words.append((f"w{i}x{j}", t - a + front / 16000))
                j, t = j + 1, t + STEP_S
        return {"text": " ".join(w for w, _ in words), "lang": "en", "tokens": [f" {w}" for w, _ in words], "times": [t for _, t in words],
                "durations": [WORD_S] * len(words), "seconds": 0.01, "decodedSamples": len(x)}

    def close(self):
        pass


def with_pauses(path):
    """The made-up recording with a short pause after each word, as speech has: its turns are steady tones without one."""
    import soundfile as sf
    audio, rate = sf.read(FIXTURE / "audio.wav", dtype="float32")
    quiet = np.random.default_rng(1788).normal(0, 0.002, len(audio)).astype("float32")
    for e in json.loads((FIXTURE / "reference.json").read_text()):
        t = e["start"] + 0.25
        while t + WORD_S < e["end"]:
            a, b = int((t + 0.65) * rate), int((t + STEP_S) * rate)
            audio[a:b] = quiet[a:b]
            t += STEP_S
    sf.write(path, audio, rate, subtype="FLOAT")
    return path


class Order(Case):
    """Acceptance test 2."""

    def texts(self, audio):
        import engine_pool
        import runner
        row = {**self.row(), "audio": str(audio)}
        out = {}
        for name, stack in (("none", []), ("retry", [RETRY]), ("gaps", [GAPS]), ("retry-gaps", [RETRY, GAPS]), ("gaps-retry", [GAPS, RETRY])):
            path = self.tmp / f"{name}.json"
            path.write_text(arm_json(name, stack))
            pool = engine_pool.EnginePool(runner.run_dir(), factory=Speech(audio))
            run = runner.run(row, "parakeet", path, pool=pool, log=lambda *_: None)
            out[name] = " ".join(line["text"] for line in run["lines"]).split()
        return out

    def test_stack_has_no_order_surprise(self):
        got = self.texts(with_pauses(self.tmp / "pauses.wav"))
        self.assertEqual(got["retry-gaps"], got["gaps-retry"])
        # Both rules did something, and each did it inside the stack: otherwise any order would agree.
        retried = {w for w in got["retry"] if w not in got["none"]}
        filled = {w for w in got["gaps"] if w not in got["none"]}
        self.assertTrue(retried and filled)
        self.assertLessEqual(retried | filled, set(got["retry-gaps"]))
        self.assertIn(f"w{MUTE_TURN}x3", got["retry-gaps"], "the gap rule filled the piece the retry brought back")

    def test_on_sound_with_no_pause_the_order_does_matter(self):
        # The gap rule judges voice against the quietest tenth of the audio it is given. Inside the retry it is given the
        # padded audio, whose added silence is the quietest there is, so it takes a gap for voiced that it would not outside.
        got = self.texts(FIXTURE / "audio.wav")
        self.assertEqual(sorted(set(got["retry-gaps"]) - set(got["gaps-retry"])), [f"w{MUTE_TURN}x3", f"w{MUTE_TURN}x4"])


# ---------------------------------------------------------------- scoring, on made-up recordings

class Made(unittest.TestCase):
    ARM = {"name": "together-SCR-1753", "change": "together-SCR-1753", "of": "SCR-1753", "source": "gap-g800-p1500", "verdict_alone": "needs-more",
           "runs": [{"set": "reserve-en", "model": "parakeet", "runs": True}, {"set": "reserve-en", "model": "whisper-small", "runs": False},
                    {"set": "reserve-th", "model": "thai", "runs": False}, {"set": "reserve-th", "model": "whisper-small", "runs": False}]}
    PLAN = {"arms": [ARM], "sets": {"reserve-en": [], "reserve-th": []},
            "app_models": {"reserve-en": ["parakeet", "whisper-small"], "reserve-th": ["thai", "whisper-small"]}}

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="together-test-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        env = mock.patch.dict(os.environ, {"SCR1759_RUN": str(self.tmp)})
        env.start()
        self.addCleanup(env.stop)
        self.entries, self.meetings = {}, {"reserve-en": [], "reserve-th": []}
        for n, (rec, set_name, language) in enumerate((("IB4001", "reserve-en", "en"), ("IB4002", "reserve-en", "en"), ("IB4003", "reserve-en", "en"),
                                                       ("Hijack_S004_T029", "reserve-th", "th"))):
            self.entries[rec] = made_up.long_entries(n + 1, minutes=3)
            self.meetings[set_name].append(made_up.make_row(self.tmp / "ref", rec, self.entries[rec], language, set_name, "g1"))
        self.root = self.tmp / "reserve"
        for set_name, rows in self.meetings.items():
            for row in rows:
                for model in self.PLAN["app_models"][set_name]:
                    self.save(together.app_run(self.root, model, row["id"]), row["id"], 0.2)

    def rows_of(self, set_name):
        return self.meetings[set_name]

    def save(self, path, rec, errors, decode_s=10.0):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"meeting": rec, "arm": path.parent.parent.name.rsplit("-", 1)[0], "decode_s": decode_s,
                                    "decoded_samples": int(decode_s * 16000),
                                    "lines": made_up.lines_with_errors(self.entries[rec], errors, 3), "turns": made_up.turns_of(self.entries[rec])}))

    def score(self):
        return together.score_runs(self.PLAN, self.root, self.rows_of, lambda name, meeting, base, run: {"cases": 2, "fixed": 1, "harmed": 0})


class Failed(Made):
    """Acceptance test 5."""

    def test_a_recording_that_fails_in_one_arm_is_left_out_of_every_total_and_named(self):
        def run(row, model, arm, log):
            if row["id"] == "IB4002":
                raise RuntimeError("the engine stopped")
            self.save(together.arm_run(self.root, arm, model, row["id"]), row["id"], 0.1)

        failed = together.run_arms(self.PLAN, self.rows_of, run, say=lambda _: None)
        self.assertEqual(failed, [{"meeting": "IB4002", "model": "parakeet", "arm": "together-SCR-1753", "error": "RuntimeError"}])
        results = self.score()
        self.assertEqual(results["excluded"], {"IB4002": ["together-SCR-1753 parakeet"]})
        for arm in ("app", "together-SCR-1753"):
            for key, table in results["rows"][arm].items():
                self.assertNotIn("IB4002", table, f"{arm} {key}")
        self.assertEqual(results["figures"]["app"]["reserve-en:whisper-small"]["all"]["recordings"], 2)
        self.assertEqual(results["figures"]["together-SCR-1753"]["reserve-en:parakeet"]["all"]["recordings"], 2)
        results.update(changes={}, app_on_new={})
        state = {"plan": {**self.PLAN, "left_out": []}, "results": results, "scored_at": "2000-01-01", "planned_at": "2000-01-01", "code_commit": "0"}
        text = together.report_text(state)
        self.assertIn("IB4002 (together-SCR-1753 parakeet)", text)
        self.assertIn("| reserve-en:parakeet | IB4001 |", text)
        self.assertNotIn("| IB4002 |", text)


class Figures(Made):
    def setUp(self):
        super().setUp()
        for row in self.meetings["reserve-en"]:
            self.save(together.arm_run(self.root, "together-SCR-1753", "parakeet", row["id"]), row["id"], 0.25, decode_s=12.0)

    def test_the_bars_come_from_the_rows(self):
        results = self.score()
        bars, _ = together.together_bars(self.ARM, results)
        by = {b["name"]: b for b in bars}
        self.assertAlmostEqual(by["reserve-word-error-worse-en"]["value"], 5.0, delta=0.2)  # 0.20 to 0.25 of the words wrong
        self.assertEqual(by["reserve-word-error-worse-en"]["n"], 3)
        self.assertEqual(by["reserve-word-error-worse-th"]["value"], 0.0)  # nothing there can run the rule
        self.assertNotIn("fixes-share-of-alone", by)
        self.assertEqual(results["decoding"]["together-SCR-1753"]["reserve-en:parakeet"]["IB4001"]["extra_decoded_audio_s"], 2.0)
        self.assertIn("IB4003", results["figures"]["app"]["reserve-en:parakeet"])
        self.assertEqual(results["figures"]["app"]["reserve-en:parakeet"]["IB4003"]["recordings"], 1)

    def test_final_is_tried_on_a_copy(self):
        path = self.tmp / "verdicts" / "SCR-1753.json"
        path.parent.mkdir()
        path.write_text(json.dumps({"change": "SCR-1753", "verdict": "needs-more", "bars": []}))
        before = path.read_bytes()
        got = together.changes_of(self.PLAN, self.score())["SCR-1753"]
        self.assertEqual(path.read_bytes(), before)
        self.assertEqual(os.environ["SCR1759_RUN"], str(self.tmp))
        by = {b["name"]: b for b in got["bars"]}
        self.assertEqual(by["reserve-word-error-worse-en"]["status"], "not-judged")  # 3 recordings of the 6 the bar needs
        self.assertEqual(by["fixes-share-of-alone"]["status"], "not-judged")
        self.assertEqual((got["status"], got["verdict_after"]), ("failed" if "failed" in {b["status"] for b in got["bars"]} else "not-judged", "needs-more"))


class Once(Made):
    def test_nothing_is_planned_or_run_again_once_scored(self):
        (self.tmp / "together.json").write_text(json.dumps({"plan": {}, "results": {}}))
        with self.assertRaisesRegex(together.Refused, "already scored"):
            together.plan(verdicts=verdicts())
        with self.assertRaisesRegex(together.Refused, "scored once"):
            together.checked_state()

    def test_run_and_score_need_the_unlock(self):
        import sets
        with mock.patch.dict(os.environ, {"SCR1759_RESERVE": "0"}):
            for step in (together.run_all, together.score_once):
                with self.assertRaises(sets.ReserveLocked):
                    step()


# ---------------------------------------------------------------- on the home host

def state_or_skip(test, key):
    state = together.load_state()
    if key not in state:
        test.skipTest(f"together.json has no {key} yet: the locked run has not happened")
    return state


def log_rows():
    return [json.loads(line) for line in together.freeze.log_path().read_text().splitlines() if line.strip()]


class FrozenOnHost(unittest.TestCase):
    """Acceptance test 1, against the real verdicts and the proof log."""

    def test_the_arms_hold_the_verdicts_values(self):
        given = together.read_verdicts()
        for arm in together.pick_arms(given)[0]:
            together.check_frozen(arm, given[arm["of"]])

    def test_the_commits_are_older_than_the_first_locked_run(self):
        state = state_or_skip(self, "ran_at")
        names = {a["name"] for a in state["plan"]["arms"]}
        if not names:
            self.skipTest("no arm but the app's ran")
        first = min(datetime.fromisoformat(r["at"]) for r in log_rows() if r["change"] in names)
        for arm in state["plan"]["arms"]:
            files = together.freeze._files_of(arm["name"], HERE) + together.freeze._files_of(arm["source"], HERE)
            for f in [HERE / "together.py", *files]:
                made = subprocess.run(["git", "-C", str(HERE), "log", "-1", "--format=%cI", "--", str(f)], capture_output=True, text=True, check=True).stdout.strip()
                self.assertLess(datetime.fromisoformat(made), first, f.name)


class RanOnceOnHost(unittest.TestCase):
    """Acceptance test 3."""

    def test_locked_sets_ran_once(self):
        state = state_or_skip(self, "ran_at")
        rows = [r for r in log_rows() if r["set"].startswith("reserve-")]
        want = {(a["name"], i["set"], m, i["model"]) for a in state["plan"]["arms"] for i in a["runs"] if i["runs"] for m in state["plan"]["sets"][i["set"]]}
        got = [(r["change"], r["set"], r["meeting"], r["model"]) for r in rows if r["change"] != "app"]
        self.assertEqual(sorted(got), sorted(want))
        root = together.freeze.run_dir() / "reserve" / "runs"
        saved = {str(p.relative_to(root)) for p in root.rglob("*.json")}
        app = {f"app-w{w}/{m}/{r}.json" for s, ids in state["plan"]["sets"].items() for r in ids
               for m, w in [(m, 10) for m in state["plan"]["app_models"][s]] + [(together.baseline.SPEAKER_MODEL[s.split("-")[1]], 5)]}
        arms = {f"{change}-w10/{model}/{meeting}.json" for change, _, meeting, model in want}
        self.assertEqual(saved, app | arms)


class AppOnHost(unittest.TestCase):
    """Acceptance test 4: today's app on the `new` sets is still what baseline.json says."""

    def test_app_arm_is_unchanged(self):
        import runner
        import scoring
        import sets
        root = together.freeze.run_dir()
        data = json.loads((root / "baseline.json").read_text())
        hash_ = together.freeze.arm_hash("app")
        checked = 0
        for set_name in ("new-en", "new-th"):
            for meeting in sets.recordings(set_name):
                for key, table in data["rows"].items():
                    name, model, window = key.split(":")
                    if name != set_name:
                        continue
                    run = json.loads(runner.run_path(root, "app", window, model, meeting["id"]).read_text())
                    parts = runner.inputs(meeting["audio"], model, "1.12.35", True, meeting["language"])
                    self.assertEqual((run["arm_hash"], run["inputs_hash"]), (hash_, runner.inputs_hash(parts)), f"{key} {meeting['id']}")
                    row = scoring.score(meeting, run)
                    if key in data["speakers_only"]:
                        row = together.baseline.without_words(row)
                    self.assertTrue(json.loads(json.dumps(row)) == table[meeting["id"]], f"{key} {meeting['id']}: another figure than in baseline.json")
                    checked += 1
        self.assertEqual(checked, 7 * 3 + 10 * 3)


if __name__ == "__main__":
    unittest.main()
