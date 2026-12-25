import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import cleanup_test as t  # noqa: E402

FROZEN = json.loads(t.FROZEN.read_text()) if t.FROZEN.is_file() else t.BRIEF


def line(id, raw, clean, mode="Light"):
    return {"id": id, "raw": raw, "clean": clean, "mode": mode}


def kept(cases, options=FROZEN):
    return sorted(k for k, (keep, _) in t.judge_lines(t.GUARD, cases, options).items() if keep)


class BadLines(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.made = t.load_cases()

    def test_every_loop_is_caught(self):
        loops = self.made["loops"]
        self.assertGreaterEqual(len(loops), 60)
        self.assertEqual({c["kind"].split("-")[0] for c in loops}, {"word", "phrase", "sentence", "reply"})
        self.assertEqual(kept(loops), [])
        # without the length rule the same lines get through, so it is that rule that catches them
        self.assertGreater(len(kept(loops, FROZEN | {"factor": 1000, "extra": 1_000_000})), len(loops) // 2)

    def test_every_lost_negation_is_caught(self):
        for language, least in (("en", 100), ("th", 60)):
            lines = [c for c in self.made["lost"] if c["language"] == language]
            self.assertGreaterEqual(len(lines), least)
            pattern = t.make_cases.TH_NEGATION if language == "th" else t.make_cases.EN_NEGATION
            self.assertEqual([c["id"] for c in lines if len(pattern.findall(c["raw"])) != 1 or pattern.findall(c["clean"])], [])
            self.assertEqual(kept(lines), [], language)


class GoodLines(unittest.TestCase):
    def test_good_pairs_are_kept(self):
        made = t.load_cases()
        self.assertEqual(len(made["good"]), 4)
        self.assertEqual(kept(made["good"]), sorted(c["id"] for c in made["good"]))
        # The brief's own short forms: today's check refuses them, and the new rules add no reason of their own.
        today, mine = t.judge_lines("app", made["short_forms"]), t.judge_lines(t.GUARD, made["short_forms"], FROZEN)
        self.assertEqual({k: v[0] for k, v in today.items()}, {"short-repeat": False, "short-cannot": False})
        self.assertEqual({v[1] for v in mine.values()}, {"app"})

    def test_the_number_and_set_variants_refuse_a_dropped_repeat(self):
        good = t.load_cases()["good"]
        for variant in ("number", "set"):
            self.assertNotIn("good-repeat", kept(good, FROZEN | {"negations": variant}), variant)

    def test_a_negation_written_another_way_is_the_same_in_every_variant(self):
        tail = " the new build to the customer before the end of the week"
        same = [line("not", "we do not ship" + tail, "We don't ship" + tail + "."),
                line("cannot", "we can not ship" + tail, "We cannot ship" + tail + "."),
                line("no-apostrophe", "we isnt shipping" + tail, "We isn't shipping" + tail + "."),
                line("th", "เรายังไม่ได้ส่งรายงานให้ลูกค้าเลยนะ", "เรายังไม่ได้ส่งรายงานให้ลูกค้าเลยนะ")]
        for variant in ("none", "number", "set"):
            self.assertEqual(kept(same, FROZEN | {"negations": variant}), ["cannot", "no-apostrophe", "not", "th"], variant)

    def test_thai_words_that_only_look_like_a_negation_do_not_count(self):
        # อย่าง and มิ้ม hold the letters of อย่า and มิ
        cases = [line("yang", "ทําแบบนี้อย่างที่เราคุยกันไว้เมื่อวานนะครับ", "ทําแบบนี้ที่เราคุยกันไว้เมื่อวานนะครับ"),
                 line("mim", "พี่มิ้มเอารายงานมาส่งให้เราเมื่อวานนะครับ", "พี่เอารายงานมาส่งให้เราเมื่อวานนะครับ"),
                 line("ya", "อย่าส่งรายงานให้ลูกค้าก่อนวันศุกร์นะครับ", "ส่งรายงานให้ลูกค้าก่อนวันศุกร์นะครับ")]
        self.assertEqual(kept(cases), ["mim", "yang"])

    def test_polished_has_no_negation_rule_unless_asked(self):
        case = [line("p", "the build did not work on the server today", "The build did work on the server today.", "Polished")]
        self.assertEqual(kept(case), ["p"])
        self.assertEqual(kept(case, FROZEN | {"polishedNegations": True}), [])


class Limits(unittest.TestCase):
    def test_a_line_that_gained_its_first_negation_is_refused(self):
        # Today's check keeps an added ไม่ only in a long line (under 3% new character pairs).
        head = "เมื่อวานนี้ทีมของเราประชุมกันที่สำนักงานใหญ่ตั้งแต่ช่วงเช้าจนถึงช่วงบ่ายเพื่อคุยเรื่องแผนงานของปีหน้าและงบประมาณที่ต้องใช้ในแต่ละแผนก"
        tail = "หลังจากนั้นหัวหน้าฝ่ายการตลาดก็สรุปผลการสำรวจความพึงพอใจของลูกค้าให้ทุกคนฟังอย่างละเอียดพร้อมตัวอย่างหลายข้อ"
        cases = [line("en", "we ship the new build to the customer on Friday", "We do not ship the new build to the customer on Friday."),
                 line("th", head + "เราส่งรายงานให้ลูกค้าแล้ว" + tail, head + "เราไม่ส่งรายงานให้ลูกค้าแล้ว" + tail)]
        self.assertEqual(sorted(k for k, v in t.judge_lines("app", cases).items() if v[0]), ["en", "th"])
        self.assertEqual(kept(cases), [])

    def test_the_length_limit_is_twice_the_raw_line_plus_40(self):
        raw = "we should ship the new build on Friday"
        limit = 2 * len(raw) + 40
        # full stops add length and no word, so today's check keeps both
        cases = [line(name, raw, raw + "." * (size - len(raw))) for name, size in (("at", limit), ("over", limit + 1))]
        self.assertEqual({v[0] for v in t.judge_lines("app", cases).values()}, {True})
        for options in (FROZEN, {}):
            self.assertEqual(kept(cases, options), ["at"], options)


class LoopMark(unittest.TestCase):
    def test_short_repeats_are_in_the_loop_mark(self):
        row = lambda n, today, guard: {"n": n, "today": today, "guard": guard}
        scored = {"loops:en": row(12, 1, 12), "loops:th": row(10, 2, 10), "loops:en:real": row(2, 0, 2),
                  "brief_repeats:en": row(5, 1, 3), "brief_repeats:th": row(5, 2, 4)}
        got = t.loop_mark(scored, [{"today": "rejected", "guard": "app"}, {"today": "kept", "guard": "too-long"}], 1)
        self.assertEqual(got["made_short_repeats"], row(10, 3, 7))
        self.assertEqual(got["total"], row(35, 7, 32))


class NegationCounts(unittest.TestCase):
    def test_lines_today_refuses_are_counted_too(self):
        tail = " the new build to the customer before the end of the week"
        cases = [("gone-kept", "we will not ship" + tail, "We will ship" + tail),
                 ("gone-refused", "we will not ship it", "something else entirely was written here"),
                 ("some", "no we will not ship" + tail, "We will not ship" + tail),
                 ("gained", "ship it", "do not ship it whatever anyone else here may say")]
        pairs = [{"id": i, "raw": r, "clean": c, "mode": "Light", "language": "en"} for i, r, c in cases]
        got = t.negation_counts(pairs, set())["en:Light"]
        self.assertEqual(got, {"lines": 4,
                               "all_gone": 2, "all_gone_refused_today": 1, "all_gone_refused_guard": 2,
                               "some_gone": 1, "some_gone_refused_today": 0, "some_gone_refused_guard": 0,
                               "gained_first": 1, "gained_first_refused_today": 1, "gained_first_refused_guard": 1})


class Guard(unittest.TestCase):
    def test_rules_only_add(self):
        made = t.load_cases()
        cases = [c for g, v in made.items() if isinstance(v, list) for c in v]
        cases += [dict(c, id=c["id"] + "-v", mode="Verbatim") for c in cases[:200]]
        today, mine = t.judge_lines("app", cases), t.judge_lines(t.GUARD, cases, FROZEN)
        refused = [k for k, (keep, _) in today.items() if not keep]
        self.assertGreater(len(refused), 0)
        self.assertEqual([k for k in refused if mine[k][0]], [])
        self.assertGreater(sum(not mine[k][0] for k in mine if today[k][0]), 0)

    def test_empty_and_only_fillers_behave_as_today(self):
        cases = [line("empty-clean", "we will send the report on Friday", ""), line("fillers", "um uh er", ""),
                 line("fillers-th", "เอ่ออืม", ""), line("both-empty", "", "")]
        today, mine = t.judge_lines("app", cases), t.judge_lines(t.GUARD, cases, FROZEN)
        self.assertEqual({k: v[0] for k, v in mine.items()}, {k: v[0] for k, v in today.items()})
        self.assertEqual({today["empty-clean"][0], today["fillers"][0]}, {True, False})


class Funnel(unittest.TestCase):
    """The counting on made-up replies."""

    def setUp(self):
        self.folder = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.folder)

    def pair(self, set_name, n, raw, clean):
        language = set_name.rsplit("-", 1)[-1]
        return {"id": f"{set_name}:M:x:Light:{n}", "meeting": "M", "set": set_name, "language": language, "mode": "Light",
                "model": "x", "raw": raw, "clean": clean}

    def write(self, pairs, cut=(), pending=0):
        (self.folder / "pairs.jsonl").write_text("".join(json.dumps(p) + "\n" for p in pairs))
        (self.folder / "cut-off.json").write_text(json.dumps(list(cut)))
        job = {"picked": 1, "pending": pending, "runs_missing": []}
        (self.folder / "counts.json").write_text(json.dumps({"jobs": {j: job for j in t.CUT_JOBS}}))

    def lines(self, set_name):
        return [self.pair(set_name, 1, "we should not ship on Friday at all", "We should ship on Friday at all."),
                self.pair(set_name, 2, "we should ship on Friday", "We should ship on Friday."),
                self.pair(set_name, 3, "we should ship on Friday", "Something else was said here entirely."),
                self.pair(set_name, 4, "we go now", "we go now " * 30)]

    def test_choosing_sees_no_new_lines(self):
        self.write(self.lines("tune-en") + self.lines("new-en"), cut=["tune-en:M:x:Light:4", "new-en:M:x:Light:4"])
        pairs, cut = t.read_pairs(("tune", "check"), self.folder)
        self.assertEqual({p["set"] for p in pairs}, {"tune-en"})
        self.assertEqual(cut, {"tune-en:M:x:Light:4"})

    def test_natural_loops_and_todays_refusals_are_counted_apart(self):
        self.write(self.lines("new-en"), cut=["new-en:M:x:Light:4"])
        pairs, cut = t.read_pairs(("new",), self.folder)
        got = t.funnel(pairs, cut, FROZEN)["counts"]["new:en:Light"]
        self.assertEqual(got, {"lines": 4, "natural_loops": 1, "natural_loops_refused_today": 0, "natural_loops_refused": 1,
                               "refused_today": 1, "kept_today": 2, "newly_refused": 1, "newly_negation-lost": 1})

    def test_shares_need_a_label_for_every_refused_line(self):
        self.write(self.lines("new-en") + self.lines("new-th"))
        pairs, cut = t.read_pairs(("new",), self.folder)
        result = t.funnel(pairs, cut, FROZEN)
        ids = [x["id"] for x in result["newly_refused"]]
        with self.assertRaises(RuntimeError):
            t.shares(result, {})
        got = t.shares(result, {i: ["unclear" if ":4" in i else "bad", ""] for i in ids})["en"]
        self.assertEqual(got, {"bad": 1, "wrong": 0, "unclear": 1, "errors": 1, "judged": 2, "left_out": 0})

    def test_lines_of_a_cut_off_reply_are_not_good_lines(self):
        self.write(self.lines("new-en") + self.lines("new-th"), cut=["new-en:M:x:Light:2", "new-en:M:x:Light:3", "new-en:M:x:Light:4"])
        pairs, cut = t.read_pairs(("new",), self.folder)
        left_out = t.from_cut_replies(pairs, cut)
        # line 3 is refused today and line 4 is a natural loop: neither was among the good lines to begin with
        self.assertEqual(left_out, {"new-en:M:x:Light:2"})
        result = t.funnel(pairs, cut, FROZEN)
        labels = {x["id"]: ["bad", ""] for x in result["newly_refused"]}
        self.assertEqual(t.shares(result, labels, left_out)["en"]["judged"], t.shares(result, labels)["en"]["judged"] - 1)


    def test_a_loop_that_starts_from_a_stutter_is_still_a_loop(self):
        stutter = self.pair("new-en", 5, "so then " + "na " * 12, "so then " + "na " * 400)
        same = self.pair("new-en", 6, "so then " + "na " * 12, "So then " + "na " * 12)
        cut = {stutter["id"], same["id"]}
        self.assertTrue(t.is_natural_loop(stutter, cut))
        self.assertFalse(t.is_natural_loop(same, cut))
        self.assertFalse(t.is_natural_loop(stutter, set()))


class JudgingOnHost(unittest.TestCase):
    def test_judged_once_after_the_freeze(self):
        with tempfile.TemporaryDirectory() as tmp:
            funnel = Funnel()
            funnel.folder = Path(tmp) / "cleanup"
            funnel.folder.mkdir()
            funnel.write(funnel.lines("new-en"))
            frozen = Path(tmp) / "frozen.json"
            frozen.write_text(json.dumps(FROZEN))
            out, files = Path(tmp) / "out", [t.GUARD_FILES[0], frozen]
            args = {"folder": funnel.folder, "out": out, "files": files, "committed": lambda _: "c" * 40,
                    "service_active": lambda: False}
            first = t.judge(**args)["run"]
            self.assertEqual(first["commit"], "c" * 40)
            self.assertTrue(first["at"])
            t.judge(**args)  # the same guard may run again
            frozen.write_text(json.dumps(FROZEN | {"extra": 80}))
            with self.assertRaises(t.AlreadyJudged):
                t.judge(**args)
            self.assertEqual(len((out / "judge-log.jsonl").read_text().splitlines()), 2)
            # the real check refuses a file that is not the committed one
            with self.assertRaises((t.NotFrozen, ValueError)):
                t.judge(folder=funnel.folder, out=out, files=files, service_active=lambda: False)
            stray = t.HERE / "cleanup_cases" / "not-committed.tmp"
            stray.write_text("x")
            self.addCleanup(stray.unlink)
            with self.assertRaises(t.NotFrozen):
                t.check_committed([stray])


class TodayOnHost(unittest.TestCase):
    def test_todays_check_misses_them(self):
        real = t.real_loops()
        lengths = [(len(c["raw"]), len(c["clean"])) for c in real]
        self.assertEqual({k: v[0] for k, v in t.judge_lines("app", real).items()}, {"real-loop-0": True, "real-loop-1": True},
                         f"characters: {lengths}")
        self.assertEqual(set(t.judge_lines(t.GUARD, real, FROZEN).values()), {(False, "too-long")}, f"characters: {lengths}")


if __name__ == "__main__":
    unittest.main()
