import json
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import csharp  # noqa: E402

GOLDEN = HERE.parent.parent / "src/contracts/speakers/join-golden.json"


def run_program(*args):
    return subprocess.run(["dotnet", str(csharp.build()), *args], env=csharp._env(), capture_output=True, text=True, timeout=60)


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


if __name__ == "__main__":
    unittest.main()
