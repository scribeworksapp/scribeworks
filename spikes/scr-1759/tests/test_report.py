"""SCR-1794: the results documents say what the saved JSON says, for all seven changes.

Classes ending OnHost read the run folder of this host and are skipped where it is not there.
"""
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import report

HERE = Path(__file__).resolve().parent.parent
DENY_LIST = Path.home() / "_PROJECTS/scribeworks-dropped-words-video/checks/video-data.md"
ON_THE_LIST_AND_NEEDED = {"thai", "scr-"}  # a language and our own task keys, not brands


HEADLINES = {
    "v.spk.app": "53.1", "v.spk.rule": "40.0", "v.th.app": "24.6", "v.th.rule": "26.4",
    "e.back": "9", "e.speech": "68", "e.own.back": "8", "e.own.speech": "12", "e.pub.back": "3", "e.pub.speech": "21",
    "p.gain": "0.14", "p.own": "0.42", "p.pub": "0.13", "p.filled": "19",
    "c.terms": "454", "c.said": "1,076", "c.right.none": "588", "c.right.list": "652", "c.n": "756", "c.inv.list": "17", "c.inv.none": "12",
    "l.refused": "131", "l.total": "143", "m.removed": "70", "m.n": "78", "t.bad": "4",
    "k.en": "27.8", "k.agree": "0.16", "k.filled": "27", "k.unmatched": "26", "k.added": "91", "k.own": "9",
    "verdict:SCR-1751": "don't build as tested", "verdict:SCR-1753": "needs more", "verdict:SCR-1757": "build",
}


def have_run() -> bool:
    return (report.run_dir() / "verdicts").is_dir()


def fake_run(root: Path, verdicts: dict[str, str] | None = None, after: dict[str, str] | None = None) -> Path:
    """A run folder with a made-up verdict file for each change."""
    (root / "verdicts").mkdir(parents=True)
    for change in report.CHANGES:
        data = {"verdict": (verdicts or {}).get(change, "dont-build"), "notes": [],
                "bars": [{"name": "gain", "value": 0.14}],
                "worse": [{"meeting": "M1", "set": "s", "what": "word error", "points": 2.5}]}
        (root / "verdicts" / f"{change}.json").write_text(json.dumps(data))
    changes = {k: {"verdict_after": v} for k, v in (after or {}).items()}
    (root / "together.json").write_text(json.dumps({"results": {"changes": changes}}))
    return root


class Fixture(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.tmp = Path(folder.name)


class TestSources(Fixture):
    def test_every_number_has_a_source(self):
        templates = report.templates()
        self.assertEqual(3, len(templates))
        for name, template in templates.items():
            self.assertEqual([], report.unsourced_digits(template), name)
            for hole in report.HOLE.findall(template):
                known = hole in report.FIGURES or hole in report.NOTE_FIGURES or hole.startswith(("verdict:", "worse:"))
                self.assertTrue(known, f"{name}: {hole}")
        self.assertEqual(["It rose 7 points."], report.unsourced_digits("It rose 7 points."))

        report.FIGURES["test.gain"] = report.bar("SCR-1753", "gain", fmt="f2")
        self.addCleanup(report.FIGURES.pop, "test.gain")
        root = fake_run(self.tmp / "run")
        template = "The gain was {{test.gain}} points."
        document = report.render(template, root)
        self.assertEqual([("test.gain", "0.14")], report.check(document, template, root))
        with self.assertRaisesRegex(report.Wrong, "test.gain"):
            report.check(document.replace("0.14", "0.41"), template, root)


class TestSevenVerdicts(Fixture):
    def test_all_seven_have_a_verdict(self):
        templates = report.templates()
        results = next(t for n, t in templates.items() if n.startswith("results-"))
        texts = next(t for n, t in templates.items() if n.startswith("feature-texts-"))
        order = results.split("## One table")[0]
        decisions = texts.split("## Decisions to record")[1]
        for change in report.CHANGES:
            rows = [line for line in order.splitlines() if line.startswith("|") and f" {change} " in line]
            self.assertEqual(1, len(rows), change)
            self.assertIn(f"{{{{verdict:{change}}}}}", rows[0])
            self.assertEqual(1, len(re.findall(rf"Build {change}\b", decisions)), change)
            self.assertEqual(1, len(re.findall(rf"## Comment and status line on {change}\b", texts)), change)

        root = fake_run(self.tmp / "run", {"SCR-1753": "build", "SCR-1757": "build"}, {"SCR-1753": "needs-more"})
        self.assertEqual("needs more / build", report.render("{{verdict:SCR-1753}} / {{verdict:SCR-1757}}", root))


class TestWorse(Fixture):
    def test_worse_recordings_are_named(self):
        root = fake_run(self.tmp / "run")
        self.assertEqual("- M1: 2.50", report.render("{{worse:SCR-1751}}", root))


class TestMissing(Fixture):
    def test_missing_verdict_stops_the_report(self):
        root = fake_run(self.tmp / "run")
        (root / "verdicts/SCR-1754.json").unlink()
        with self.assertRaisesRegex(report.MissingVerdict, "SCR-1754"):
            report.render("nothing about that change", root)
        done = subprocess.run([sys.executable, "-B", str(HERE / "report.py"), "--run", str(root),
                               "--out", str(self.tmp / "out")], capture_output=True, text=True, timeout=30)
        self.assertNotEqual(0, done.returncode)
        self.assertIn("SCR-1754", done.stderr)
        self.assertEqual([], list((self.tmp / "out").glob("*.md")))


@unittest.skipUnless(have_run(), "the run folder is on the home host")
class TestDocumentsOnHost(Fixture):
    def setUp(self):
        super().setUp()
        self.root = report.run_dir()
        self.documents = {name: (template, report.render(template, self.root))
                          for name, template in report.templates().items()}

    def test_every_number_has_a_source(self):
        load = report.loader(self.root)
        for name in [*report.FIGURES, *report.NOTE_FIGURES]:
            report.figure(load, name)
        for name, (template, document) in self.documents.items():
            seen = report.check(document, template, self.root)
            self.assertGreater(len(seen), 20, name)
            figure = next(shown for hole, shown in seen if hole == "v.spk.rule")
            with self.assertRaises(report.Wrong):
                report.check(document.replace(figure, "12.3", 1), template, self.root)

    def test_all_seven_have_a_verdict(self):
        results = next(d for n, (_, d) in self.documents.items() if n.startswith("results-"))
        order = results.split("## One table")[0]
        for change in report.CHANGES:
            rows = [line for line in order.splitlines() if f" {change} " in line and line.startswith("|")]
            self.assertEqual(1, len(rows), change)
            own = json.loads((self.root / "verdicts" / f"{change}.json").read_text())["verdict"]
            self.assertTrue(rows[0].endswith(f"| {report.WORDS[own]} |"), rows[0])

    def test_worse_recordings_are_named(self):
        results = next(d for n, (_, d) in self.documents.items() if n.startswith("results-"))
        named = 0
        for change in report.CHANGES:
            section = results.split(f"### {change},")[1].split("\n### ")[0].split("\n## ")[0]
            for entry in json.loads((self.root / "verdicts" / f"{change}.json").read_text())["worse"]:
                self.assertIn(f"- {entry['meeting']}: {entry['points']:.2f}", section, change)
                named += 1
        self.assertGreater(named, 0)

    def test_headline_figures_are_the_known_ones(self):
        # The page and the check read one table of paths, so a wrong path would pass both. These are typed here.
        load = report.loader(self.root)
        for name, value in HEADLINES.items():
            self.assertEqual(value, report.figure(load, name), name)

    def test_private_check_passes_and_no_brand_name(self):
        for name, (_, document) in self.documents.items():
            path = self.tmp / f"{name}.md"
            path.write_text(document, encoding="utf-8")
            done = subprocess.run([sys.executable, "-B", str(HERE / "private_check.py"), str(path)],
                                  capture_output=True, text=True, timeout=50)
            self.assertEqual(0, done.returncode, done.stdout + done.stderr)
        if not DENY_LIST.is_file():
            self.skipTest("the deny-list is on the home host")
        line = DENY_LIST.read_text(encoding="utf-8").split("## Deny-list")[1].strip().splitlines()[0]
        denied = {word.strip() for word in line.split(",")} - ON_THE_LIST_AND_NEEDED
        for name, (_, document) in self.documents.items():
            found = [n for n, word in enumerate(sorted(denied)) if word in document.lower()]
            self.assertEqual([], found, f"{name}: entries of the deny-list, by number in sorted order")


if __name__ == "__main__":
    unittest.main()
