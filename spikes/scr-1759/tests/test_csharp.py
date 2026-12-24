import fcntl
import json
import subprocess
import sys
import os
import tempfile
import time
import uuid
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import csharp  # noqa: E402

GOLDEN = HERE.parent.parent / "src/contracts/speakers/join-golden.json"


def run_program(*args):
    return subprocess.run(["dotnet", str(csharp.build() / "Runner.dll"), *args], env=csharp._env(), capture_output=True, text=True, timeout=60)


class CSharpRunner(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        csharp.build()

    def test_join_golden(self):
        cases = json.loads(GOLDEN.read_text())["cases"]
        self.assertEqual(13, len(cases))
        got = csharp.join([{"windows": c["windows"], "options": c["options"]} for c in cases])
        self.assertEqual(len(cases), len(got))
        for case, one in zip(cases, got):
            want = case["expected"]
            self.assertEqual(want["count"], one["count"], case["name"])
            self.assertEqual([[t["startMs"], t["endMs"], t["speaker"]] for t in want["turns"]],
                             [[t["startMs"], t["endMs"], t["speaker"]] for t in one["turns"]], case["name"])
            self.assertEqual(want["speakerOf"], one["speakerOf"], case["name"])

    def test_guard_matches_the_apps_own_tests(self):
        # MeaningGuardTests.cs: its first five tests, then the Thai one, one case per assertion.
        r1 = "so um the the team will ship the new billing page on friday and then we will watch the errors"
        c1 = "The team will ship the new billing page on Friday, and we will then watch for errors."
        r5 = "one two three four five six seven eight nine ten"
        c5 = "one two three four five six seven eight"
        thai = "วันนี้เราจะคุยกันเรื่องงบประมาณของโครงการใหม่"
        rows = [
            ("polished-reword", r1, c1, "Polished", True),
            ("other-verbatim", "the budget is twelve thousand dollars", "Lunch will be served at noon.", "Verbatim", False),
            ("other-light", "the budget is twelve thousand dollars", "Lunch will be served at noon.", "Light", False),
            ("other-polished", "the budget is twelve thousand dollars", "Lunch will be served at noon.", "Polished", False),
            ("fillers-light", "um uh so like we ship it", "We ship it.", "Light", True),
            ("only-fillers", "um", "", "Verbatim", True),
            ("drops-verbatim", r5, c5, "Verbatim", False),
            ("drops-light", r5, c5, "Light", True),
            ("thai-keep", thai, "วันนี้เราจะคุยกันเรื่องงบประมาณของโครงการใหม่ค่ะ", "Light", True),
            ("thai-change", thai, "พรุ่งนี้ฝนจะตกหนักทั่วภาคเหนือ", "Light", False),
        ]
        got = csharp.guard("app", [{"id": i, "raw": r, "clean": c, "mode": m} for i, r, c, m, _ in rows])
        self.assertEqual([i for i, *_ in rows], [g["id"] for g in got])
        for (i, _, _, _, want), g in zip(rows, got):
            self.assertEqual(want, g["keep"], i)
            self.assertEqual("kept" if want else "rejected", g["reason"], i)

    def test_new_guard_is_found_by_name(self):
        case = {"id": "x", "raw": "the budget is twelve thousand dollars", "clean": "Lunch will be served at noon.", "mode": "Light"}
        self.assertFalse(csharp.guard("app", [case])[0]["keep"])
        got = csharp.guard("example-keep-all", [case])
        self.assertTrue(got[0]["keep"])
        self.assertEqual("kept", got[0]["reason"])
        self.assertTrue((HERE / "cs/Examples/KeepAllGuard.cs").exists())

    def test_a_guard_file_added_edited_restored_and_deleted_is_always_current(self):
        # Fixed name and texts, so later runs reuse the builds this one made.
        unique = "tlive"
        path = HERE / "cs" / "TmpLiveGuard.cs"

        def source(keep, reason):
            return ("using System.Text.Json;\nusing ScribeWorks.WebApi.Features.Cleanup.Engine;\nnamespace Scr1759.Runner;\n"
                    f"public sealed class TmpLiveGuard : IGuard {{ public string Name => \"{unique}\";\n"
                    f"  public (bool Keep, string Reason) Judge(string raw, string clean, CleanupMode mode, JsonElement options) => ({keep}, \"{reason}\"); }}\n")

        case = {"id": 1, "raw": "a b c", "clean": "a b c", "mode": "Light"}
        path.unlink(missing_ok=True)
        try:
            with self.assertRaisesRegex(RuntimeError, "unknown guard"):
                csharp.guard(unique, [case])
            path.write_text(source("true", "kept"))
            self.assertEqual([{"id": 1, "keep": True, "reason": "kept"}], csharp.guard(unique, [case]))
            old_text = source("true", "kept")
            path.write_text(source("false", "rejected"))
            self.assertEqual([{"id": 1, "keep": False, "reason": "rejected"}], csharp.guard(unique, [case]))
            # The older text back, with a file time older than every build so far: a file-time check would miss it.
            path.write_text(old_text)
            os.utime(path, (1_000_000_000, 1_000_000_000))
            self.assertEqual([{"id": 1, "keep": True, "reason": "kept"}], csharp.guard(unique, [case]))
        finally:
            path.unlink(missing_ok=True)
        with self.assertRaisesRegex(RuntimeError, "unknown guard"):
            csharp.guard(unique, [case])

    def test_the_build_folder_is_named_by_the_sources(self):
        before = csharp.source_hash()
        self.assertEqual(before, csharp.source_hash())
        self.assertTrue((csharp.build() / "built.ok").exists())
        self.assertEqual(before, csharp.build().name)
        path = HERE / "cs" / f"Tmp{uuid.uuid4().hex[:8]}.txt"
        try:
            path.write_text("x")
            self.assertNotEqual(before, csharp.source_hash())
        finally:
            path.unlink(missing_ok=True)
        self.assertEqual(before, csharp.source_hash())

    def test_a_case_with_no_raw_or_clean_gives_a_message_and_exit_1(self):
        for missing in ("raw", "clean"):
            case = {"id": 1, "raw": "SECRETWORD one", "clean": "SECRETWORD two", "mode": "Light"}
            del case[missing]
            with tempfile.TemporaryDirectory() as tmp:
                inp, out = Path(tmp) / "in.json", Path(tmp) / "out.json"
                inp.write_text(json.dumps({"guard": "app", "cases": [case]}))
                done = run_program("guard", str(inp), str(out))
                self.assertEqual(1, done.returncode, done.stderr)
                self.assertIn(f"guard case 0: missing '{missing}'", done.stderr)
                self.assertNotIn("SECRETWORD", done.stderr)
                self.assertFalse(out.exists())

    def test_join_takes_the_servers_default_options(self):
        golden = json.loads(GOLDEN.read_text())["cases"][0]
        explicit = csharp.join([{"windows": golden["windows"], "options": golden["options"]}])
        default = csharp.join([{"windows": golden["windows"], "options": "default"}])
        self.assertEqual(explicit, default)
        self.assertEqual(2, default[0]["count"])
        # Settings that do differ from the default must change the answer, so "default" is not ignored.
        stricter = dict(golden["options"], threshold=1.01)
        self.assertNotEqual(2, csharp.join([{"windows": golden["windows"], "options": stricter}])[0]["count"])

    def test_prompt_is_the_servers(self):
        first = 'You clean up a speech-to-text transcript. It comes as numbered lines like "[12] text".'
        lines = [{"index": 12, "text": "hello there"}, {"index": 13, "text": "second one"}]
        got = csharp.prompt([{"id": m, "mode": m, "lines": lines} for m in ("Light", "Verbatim", "Polished")])
        self.assertEqual(["Light", "Verbatim", "Polished"], [g["id"] for g in got])
        for g in got:
            system, user = g["messages"]
            self.assertEqual(("system", "user"), (system["role"], user["role"]))
            self.assertTrue(system["content"].startswith(first), g["id"])
            self.assertIn(f"Mode: {g['id']}.", system["content"])
            self.assertEqual("[12] hello there\n[13] second one", user["content"])
        self.assertNotIn("Vocabulary", got[0]["messages"][0]["content"])

    def test_speed(self):
        base = [("the budget is twelve thousand dollars", "The budget is twelve thousand dollars.", "Light"),
                ("um uh so like we ship it", "We ship it.", "Light"),
                ("one two three four five six seven eight nine ten", "one two three four five six seven eight", "Verbatim"),
                ("the budget is twelve thousand dollars", "Lunch will be served at noon.", "Polished")]
        cases = [{"id": n, "raw": base[n % 4][0], "clean": base[n % 4][1], "mode": base[n % 4][2]} for n in range(2000)]
        start = time.monotonic()
        got = csharp.guard("app", cases)
        took = time.monotonic() - start
        self.assertEqual(2000, len(got))
        self.assertEqual([True, True, False, False], [g["keep"] for g in got[:4]])
        self.assertLess(took, 10, f"2000 guard cases took {took:.1f}s")

    def check_fails(self, command, payload, message):
        with tempfile.TemporaryDirectory() as tmp:
            inp, out = Path(tmp) / "in.json", Path(tmp) / "out.json"
            inp.write_text(payload)
            done = run_program(command, str(inp), str(out))
            self.assertEqual(1, done.returncode, done.stderr)
            self.assertIn(message, done.stderr)
            self.assertFalse(out.exists())

    def test_unknown_guard_exits_1(self):
        self.check_fails("guard", json.dumps({"guard": "nope", "cases": []}), "unknown guard 'nope'")

    def test_unknown_mode_exits_1(self):
        case = {"id": 1, "raw": "a", "clean": "a", "mode": "Loud"}
        self.check_fails("guard", json.dumps({"guard": "app", "cases": [case]}), "unknown mode 'Loud'")
        self.check_fails("prompt", json.dumps([{"id": 1, "mode": "7", "lines": []}]), "unknown mode '7'")

    def test_broken_json_exits_1(self):
        self.check_fails("join", "[{not json", "not valid JSON")

    def test_python_raises_with_the_programs_error(self):
        with self.assertRaisesRegex(RuntimeError, "unknown guard 'nope'"):
            csharp.guard("nope", [])


class BuildFolderLogic(unittest.TestCase):
    """build() with a stand-in for the dotnet call: no real build, its own build folder."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self._builds, self._run = csharp.BUILDS, csharp._run_build
        csharp.BUILDS = Path(self.tmp.name) / "builds"
        self.addCleanup(self.restore)
        self.file = HERE / "cs" / "TmpMidBuild.txt"
        self.addCleanup(lambda: self.file.unlink(missing_ok=True))
        self.file.write_text("a")
        self.calls = 0

    def restore(self):
        csharp.BUILDS, csharp._run_build = self._builds, self._run

    def stand_in(self, during):
        def run(target):
            self.calls += 1
            target.mkdir(parents=True)
            (target / "Runner.dll").write_text("x")
            during(self.calls)
        csharp._run_build = run

    def test_a_file_changed_during_the_build_gives_another_build(self):
        self.stand_in(lambda n: self.file.write_text("b") if n == 1 else None)
        target = csharp.build()
        self.assertEqual(2, self.calls)
        self.assertEqual(csharp.source_hash(), target.name)
        self.assertEqual(["Runner.dll", "built.ok"], sorted(f.name for f in target.iterdir()))
        self.assertEqual([target.name], [d.name for d in csharp.BUILDS.iterdir() if d.is_dir()])

    def test_a_file_changed_and_put_back_during_the_build_gives_another_build(self):
        def during(n):
            if n == 1:
                self.file.write_text("b")
                self.file.write_text("a")
        before = csharp.source_hash()
        self.stand_in(during)
        target = csharp.build()
        self.assertEqual(before, target.name)
        self.assertEqual(2, self.calls)

    def test_a_file_that_keeps_changing_fails_after_three_builds_and_leaves_no_folder(self):
        self.stand_in(lambda n: self.file.write_text(f"v{n}"))
        with self.assertRaisesRegex(RuntimeError, "changed during each of 3 builds"):
            csharp.build()
        self.assertEqual(3, self.calls)
        self.assertEqual([], [d for d in csharp.BUILDS.iterdir() if d.is_dir()])

    def test_an_unchanged_build_is_used_again_without_building(self):
        self.stand_in(lambda n: None)
        first = csharp.build()
        self.assertEqual(first, csharp.build())
        self.assertEqual(1, self.calls)

    def test_prune_keeps_the_last_used_five_leaves_a_held_one_and_removes_killed_builds(self):
        csharp.BUILDS.mkdir(parents=True)
        now = time.time()
        for n in range(8):
            d = csharp.BUILDS / f"b{n}"
            d.mkdir()
            (d / "built.ok").write_text("x")
            (d / ".use").write_text("")
            os.utime(d / ".use", (now - 100 + n, now - 100 + n))   # b7 used last, b0 first
        (csharp.BUILDS / "killed").mkdir()
        (csharp.BUILDS / "killed" / "Runner.dll").write_text("half")
        held = open(csharp.BUILDS / "b0" / ".use", "a+")
        fcntl.flock(held, fcntl.LOCK_SH)
        self.addCleanup(held.close)
        csharp._prune("b7")
        left = sorted(d.name for d in csharp.BUILDS.iterdir() if d.is_dir())
        # newest five (b3..b7), plus b0 because a program holds it; b1, b2 and the killed build are gone
        self.assertEqual(["b0", "b3", "b4", "b5", "b6", "b7"], left)


if __name__ == "__main__":
    unittest.main()
