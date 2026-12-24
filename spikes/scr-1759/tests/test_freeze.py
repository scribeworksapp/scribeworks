import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import freeze  # noqa: E402


def git(repo, *a):
    subprocess.run(["git", "-C", str(repo), *a], check=True, capture_output=True)


class Repo(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.top = Path(self.tmp.name) / "repo"
        self.base = self.top / "spikes" / "scr-1759"
        (self.base / "rules").mkdir(parents=True)
        (self.base / "arms").mkdir()
        (self.top / "src").mkdir()
        (self.top / "src" / "app.ts").write_text("export const a = 1\n")
        self.run_dir = Path(self.tmp.name) / "run"
        self._old = os.environ.get("SCR1759_RUN")
        os.environ["SCR1759_RUN"] = str(self.run_dir)
        self.addCleanup(self._restore)
        git(self.top, "init", "-q")
        git(self.top, "config", "user.email", "t@example.com")
        git(self.top, "config", "user.name", "t")
        (self.base / "rules" / "helper.ts").write_text("export const h = 1\n")
        (self.base / "rules" / "mod.ts").write_text("import { h } from './helper'\nexport const m = h\n")
        self.write_arm("SCR-1", {"k": 1})
        self.write_arm("app", None, change="app", module=False)
        self.commit()

    def _restore(self):
        if self._old is None:
            os.environ.pop("SCR1759_RUN", None)
        else:
            os.environ["SCR1759_RUN"] = self._old

    def write_arm(self, name, options, change=None, module=True):
        arm = {"name": name, "change": change or name, "join": None, "piece": [],
               "lines": {"module": "rules/mod.ts", "options": options} if module else None,
               "engine": "1.12.35"}
        (self.base / "arms" / f"{name}.json").write_text(json.dumps(arm))

    def commit(self):
        git(self.top, "add", "-A")
        git(self.top, "commit", "-q", "-m", "x")

    def check(self, arm, s):
        freeze.check(arm, s, base=self.base)

    def hash(self, arm):
        return freeze.arm_hash(arm, base=self.base)

    def record(self, arm, s):
        return freeze.record(arm, s, "m1", "parakeet", base=self.base)


class TestFreeze(Repo):
    def test_uncommitted_arm_is_refused(self):
        self.write_arm("SCR-2", {"k": 1})
        with self.assertRaises(freeze.NotCommitted):
            self.check("SCR-2", "new-en")
        self.check("SCR-2", "tune-en")
        self.commit()
        self.check("SCR-2", "new-en")
        # a committed arm whose module has an uncommitted edit
        (self.base / "rules" / "mod.ts").write_text("export const m = 2\n")
        with self.assertRaises(freeze.NotCommitted):
            self.check("SCR-2", "reserve-th")
        self.check("SCR-2", "tune-en")
        self.check("SCR-2", "check-th")

    def test_uncommitted_import_is_refused(self):
        (self.base / "rules" / "helper.ts").write_text("export const h = 5\n")
        with self.assertRaises(freeze.NotCommitted):
            self.check("SCR-1", "new-th")

    def test_other_values_are_refused(self):
        self.record("SCR-1", "new-en")
        self.record("SCR-1", "new-th")  # same values again: fine
        self.write_arm("SCR-1", {"k": 2})
        self.commit()
        with self.assertRaises(freeze.AlreadyProven):
            self.check("SCR-1", "new-en")
        with self.assertRaises(freeze.AlreadyProven):
            self.record("SCR-1", "new-th")
        self.check("SCR-1", "tune-en")
        self.write_arm("SCR-1", {"k": 1})
        self.commit()
        self.check("SCR-1", "new-en")  # the same hash is allowed again
        self.assertEqual(len(freeze.history("SCR-1")), 2)

    def test_app_arm_is_free(self):
        for s in ("new-en", "reserve-th", "tune-en", "check-th"):
            self.check("app", s)
        self.record("app", "new-en")
        (self.base / "arms" / "app.json").write_text(json.dumps(
            {"name": "app", "change": "app", "join": None, "piece": [], "lines": None, "engine": "x"}))
        self.record("app", "new-en")  # uncommitted and changed: still free
        self.assertEqual(len(freeze.history("app")), 2)

    def test_a_changed_import_changes_the_hash(self):
        before = self.hash("SCR-1")
        (self.base / "rules" / "helper.ts").write_text("export const h = 2\n")
        self.assertNotEqual(before, self.hash("SCR-1"))
        # a file in rules/ nobody imports does not matter
        mid = self.hash("SCR-1")
        (self.base / "rules" / "other.ts").write_text("export const o = 1\n")
        self.assertEqual(mid, self.hash("SCR-1"))

    def test_hash_does_not_depend_on_where_the_checkout_is(self):
        other = Path(self.tmp.name) / "copy"
        subprocess.run(["cp", "-r", str(self.top), str(other)], check=True)
        self.assertEqual(self.hash("SCR-1"), freeze.arm_hash("SCR-1", base=other / "spikes" / "scr-1759"))

    def test_log_row_has_the_contract_fields_and_src_commit(self):
        row = self.record("SCR-1", "new-en")
        self.assertEqual(set(row), {"change", "arm", "arm_hash", "commit", "set", "meeting", "model", "at"})
        head = subprocess.run(["git", "-C", str(self.top), "log", "-1", "--format=%H", "--", "src"],
                              capture_output=True, text=True).stdout.strip()
        self.assertEqual(row["commit"], head)

    def test_two_writers(self):
        code = (
            "import sys, json; sys.path.insert(0, sys.argv[1]); import freeze\n"
            "for i in range(200):\n"
            "    freeze.record('SCR-1', 'tune-en', f'{sys.argv[3]}-{i}', 'parakeet', base=__import__('pathlib').Path(sys.argv[2]))\n"
        )
        ps = [subprocess.Popen([sys.executable, "-c", code, str(HERE), str(self.base), tag]) for tag in "ab"]
        for p in ps:
            self.assertEqual(p.wait(timeout=100), 0)
        rows = [json.loads(line) for line in (self.run_dir / "proof-log.jsonl").read_text().splitlines()]
        self.assertEqual(len(rows), 400)
        self.assertEqual(len({r["meeting"] for r in rows}), 400)

    def test_racing_writers_cannot_log_two_hashes_for_one_change(self):
        names = [f"SCR-r{i}" for i in range(40)]
        for n in names:
            self.write_arm(n + "a", {"v": "a"}, change=n)
            self.write_arm(n + "b", {"v": "b"}, change=n)
        self.commit()
        code = (
            "import sys, pathlib; sys.path.insert(0, sys.argv[1]); import freeze\n"
            "base = pathlib.Path(sys.argv[2]); suffix = sys.argv[3]\n"
            "for n in sys.argv[4:]:\n"
            "    try: freeze.record(n + suffix, 'new-en', 'm', 'parakeet', base=base)\n"
            "    except freeze.AlreadyProven: pass\n"
        )
        ps = [subprocess.Popen([sys.executable, "-c", code, str(HERE), str(self.base), s, *names]) for s in "ab"]
        for p in ps:
            self.assertEqual(p.wait(timeout=100), 0)
        for n in names:
            self.assertEqual(len({r["arm_hash"] for r in freeze.history(n)}), 1, n)

    def test_missing_module_names_the_arm_file(self):
        arm = self.base / "arms" / "bad.json"
        arm.write_text(json.dumps({"name": "bad", "change": "bad", "join": None, "piece": [],
                                   "lines": {"module": "rules/nope.ts", "options": {}}, "engine": "x"}))
        with self.assertRaises(FileNotFoundError) as cm:
            self.hash("bad")
        self.assertIn("bad.json", str(cm.exception))
        self.assertIn("nope.ts", str(cm.exception))

    def test_missing_import_names_the_module(self):
        (self.base / "rules" / "mod.ts").write_text("import { z } from './gone'\n")
        with self.assertRaises(FileNotFoundError) as cm:
            self.hash("SCR-1")
        self.assertIn("mod.ts", str(cm.exception))

    def test_broken_log_line_names_the_log(self):
        self.record("SCR-1", "tune-en")
        with open(self.run_dir / "proof-log.jsonl", "a") as fh:
            fh.write("{not json\n")
        for fn in (lambda: freeze.history("SCR-1"), lambda: self.record("SCR-1", "tune-en")):
            with self.assertRaises(ValueError) as cm:
                fn()
            self.assertIn("proof-log.jsonl", str(cm.exception))
            self.assertIn("line 2", str(cm.exception))


HOLD = (
    "import sys, time; sys.path.insert(0, sys.argv[1]); import slots\n"
    "with slots.slot():\n"
    "    open(sys.argv[2], 'w').write('in'); sys.stdout.flush()\n"
    "    time.sleep(60)\n"
)


class TestSlots(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.env = dict(os.environ, SCR1759_RUN=self.tmp.name)
        self.procs = []
        self.addCleanup(self._kill)

    def _kill(self):
        for p in self.procs:
            if p.poll() is None:
                p.kill()
                p.wait()

    def start(self, tag):
        marker = Path(self.tmp.name) / f"{tag}.in"
        p = subprocess.Popen([sys.executable, "-c", HOLD, str(HERE), str(marker)], env=self.env)
        self.procs.append(p)
        return p, marker

    def wait_for(self, marker, secs=10):
        end = time.time() + secs
        while time.time() < end:
            if marker.exists():
                return True
            time.sleep(0.05)
        return False

    def test_third_process_waits(self):
        p1, m1 = self.start("1")
        p2, m2 = self.start("2")
        self.assertTrue(self.wait_for(m1) and self.wait_for(m2))
        p3, m3 = self.start("3")
        self.assertFalse(self.wait_for(m3, 1.5))  # waits while two hold
        p1.kill()
        p1.wait()
        self.assertTrue(self.wait_for(m3))  # killed process freed its slot
        self.assertIsNone(p3.poll())
        self.assertIsNone(p2.poll())

    def test_slot_is_released_on_exit(self):
        sys.path.insert(0, str(HERE))
        import slots
        os.environ["SCR1759_RUN"] = self.tmp.name
        try:
            for _ in range(5):
                with slots.slot():
                    pass
        finally:
            os.environ.pop("SCR1759_RUN", None)


if __name__ == "__main__":
    unittest.main()
