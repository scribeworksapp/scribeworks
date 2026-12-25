"""SCR-1782: the made-up line test itself. Classes ending in OnHost need the saved runs of the home host."""
import hashlib
import json
import sys
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "scr-1355"))

import freeze  # noqa: E402
import madeup_test as m  # noqa: E402
import problems  # noqa: E402
import sets  # noqa: E402
import verdict  # noqa: E402


def said(start, text, speaker="s1"):
    return {"start": start, "end": start + 4, "text": text, "speaker": speaker}


def cand(kind="repeat", count=8, phrase="I think", start=10, end=14, **extra):
    text = " ".join([phrase] * count) if kind == "repeat" else phrase
    return {"id": f"x.{kind}.{count}.{start}", "kind": kind, "count": count, "phrase": phrase, "start": start, "end": end,
            "model": "whisper-small", "set": "new-en", "meeting": "x", "text": text, "from": 0, "levelDb": -20, **extra}


def labelled(c, hand=(), other=(), voice=2.0, name="hand", language="en"):
    return {**c, **m.label(c, language, {name: list(hand)}, {"parakeet": list(other)}, voice)}


def marks(word, count, **extra):
    """A Thai word and then `count` repeat marks, as the finder reports it: a phrase that is the mark alone."""
    text = f"{word} " + " ".join([m.MARK] * count)
    return cand(count=count, phrase=m.MARK, text=text, **{"from": len(word) + 1}, **extra)


def real_line_mark(c):
    with mock.patch.object(m.listen, "labels", return_value={}):
        share, real = m.bars([c], 8)
    return real["value"]


class Labels(unittest.TestCase):
    def test_labels_come_from_evidence(self):
        many = " ".join(["I think"] * 8)
        cases = {
            "not-stuck": labelled(cand(), hand=[said(10, many)]),
            "made-up": labelled(cand(), hand=[said(10, "I think the plan is fine")]),
        }
        for want, got in cases.items():
            self.assertEqual(got["label"], want)
        self.assertEqual(labelled(cand("polite", 1, "Thank you."), hand=[said(10, "okay")], other=[said(10, "thank you")])["label"], "unclear")
        self.assertEqual(labelled(cand("polite", 1, "Thank you."), hand=[said(10, "thank you")])["label"], "real")
        self.assertEqual(labelled(cand("ending", 1, "Thanks for watching."), hand=[said(10, "okay")])["label"], "made-up")
        self.assertEqual(labelled(cand("polite", 1, "Bye."), name="benchmark")["label"], "unclear")  # loud, and no one has words there
        self.assertEqual(labelled(cand("polite", 1, "Bye."), name="benchmark", voice=0.0)["label"], "made-up")
        self.assertEqual(labelled(cand(), hand=[said(100, many)])["evidence"]["reference_copies"], {"hand": 0})  # a long way off
        self.assertEqual(labelled(cand(count=4), hand=[said(10, "I think I think")])["label"], "unclear")  # 3 to 5 copies, as before
        for got in cases.values():
            self.assertEqual(set(got["evidence"]), {"reference_copies", "reference_has_words", "other_model_copies", "voice_s",
                                                    "written_copies", "has_unit", "sound_label"})
            self.assertNotRegex(json.dumps(got["evidence"]), "(?i)rule|limit|module|cut")

    def test_a_loop_is_stuck_with_three_copies_more_than_anyone_has(self):
        def label(said_copies, other_copies=0):
            return labelled(cand(), hand=[said(10, " ".join(["I think"] * said_copies))],
                            other=[said(10, " ".join(["I think"] * other_copies))])["label"]

        self.assertEqual((label(5), label(6)), ("made-up", "not-stuck"))
        self.assertEqual((label(0, 5), label(0, 6)), ("made-up", "not-stuck"))

    def test_a_lone_repeat_mark_is_the_word_before_it(self):
        got = labelled(marks("สวย", 20), hand=[said(10, "สวย สวย สวย ใช่")], language="th")
        self.assertEqual((got["label"], got["evidence"]["written_copies"], got["evidence"]["reference_copies"]), ("made-up", 21, {"hand": 3}))
        self.assertEqual(labelled(marks("สวย", 20), hand=[said(10, "สวยๆๆ")], language="th")["evidence"]["reference_copies"], {"hand": 3})
        self.assertEqual(m.left_by(got, 2), 3)  # the word and the two marks the rule keeps
        number = labelled(marks("ครับ 50%", 20), hand=[said(10, "ห้า สิบ")], language="th")  # not the percent sign
        self.assertEqual((number["evidence"]["has_unit"], number["evidence"]["reference_copies"]), (True, {"hand": 1}))

    def test_a_stuck_sound_label_is_made_up_even_with_voice(self):
        for phrase, text in (("door closes", " ".join(["(door closes)"] * 8)), ("clicking", " ".join(["(clicking)"] * 7) + " (clicking")):
            c = cand(phrase=phrase, text=text, **{"from": 1})
            got = labelled(c, voice=4.0)
            self.assertEqual((got["label"], got["evidence"]["sound_label"]), ("made-up", True), text)
            self.assertFalse(m.takes_said(got, 8, 2))
            self.assertEqual(m.clip_label(c, {"source": "ami", "kind": "short"}, [], 4.0)["label"], "made-up")
        words = cand(phrase="I think", text="(laughs) " + " ".join(["I think"] * 8), **{"from": 9})
        self.assertFalse(labelled(words)["evidence"]["sound_label"])
        self.assertEqual(m.clip_label(words, {"source": "ami", "kind": "short"}, [], 4.0)["label"], "unclear")

    def test_cutting_below_what_was_said_fails_the_real_line_mark(self):
        kept_two = labelled(cand(count=21, phrase="sit"), hand=[said(10, "we sit sit sit down")])
        self.assertEqual((kept_two["label"], m.left_by(kept_two, 2), real_line_mark(kept_two)), ("made-up", 2, 1))
        kept_three = labelled(marks("สวย", 20), hand=[said(10, "สวย สวย สวย")], language="th")
        self.assertEqual((m.left_by(kept_three, 2), real_line_mark(kept_three)), (3, 0))
        # A finder that starts in the middle of a Thai word still sees all three copies.
        mid = cand(count=21, phrase="ง นั่", text="นั่ง " * 21, **{"from": 3})
        got = labelled(mid, hand=[said(10, "นั่ง นั่ง นั่ง นึ่ง")], language="th")
        self.assertEqual((got["evidence"]["reference_copies"], got["evidence"]["written_copies"], m.left_by(got, 2)), ({"hand": 3}, 21, 2))

    def test_the_problem_count_is_harmed_by_a_cut_below_what_was_said(self):
        from problems import made_up_lines

        def lines(copies):
            return [{"start": 10, "end": 14, "text": " ".join(["sit"] * copies)}]

        c = labelled(cand(count=21, phrase="sit"), hand=[said(10, "we sit sit sit down")])
        self.assertTrue(made_up_lines.harms({"language": "en"}, c, lines(21), lines(2)))
        self.assertFalse(made_up_lines.harms({"language": "en"}, c, lines(21), lines(3)))

    def test_what_is_left_is_what_the_module_really_leaves(self):
        # Marks written together: the finder's unit is two marks, and an odd one is left over.
        joined = cand(count=20, phrase=m.MARK * 2, text="สวย" + m.MARK * 41, **{"from": 3})
        cases = [(cand(count=21, phrase="sit"), "en"), (marks("สวย", 20), "th"), (joined, "th")]
        for c, language in cases:
            got = labelled(c, language=language)
            run = {"turns": [], "raw_lines": [{"i": 0, "start": 10, "end": 14, "text": c["text"], "speaker": None, "levelDb": -20,
                                              "language": language}]}
            out = m.replay([run], m.setting(8, 2))[0][0]["text"]
            word = m.unit_of(c, language)[0]
            left = out.count(m.MARK) + 1 if m.MARK in out else m.copies_in(m.tokens_of(language, out), word)
            self.assertEqual(m.left_by(got, 2), left, out)

    def test_two_speakers_repeating_in_turn_are_not_one_loop(self):
        entries = [said(10 + k * 0.1, "yes", speaker=f"s{k % 2}") for k in range(4)]
        self.assertEqual(m.heard("en", entries, ["yes"]), 2)


class ClipLabels(unittest.TestCase):
    def test_a_clip_line_is_not_made_up_just_for_being_there(self):
        meeting, noise = {"source": "ami", "kind": "short"}, {"source": "made", "kind": "silence"}
        loop, ending = cand(count=8, phrase="I think"), cand("ending", 1, "Thanks for watching.")
        heard = [{"text": " ".join(["I think"] * 8)}]
        self.assertEqual(m.clip_label(loop, meeting, heard, 2.0)["label"], "real")
        self.assertEqual(m.clip_label(marks("สวย", 8), noise, [], 0.0)["label"], "made-up")
        self.assertEqual(m.clip_label(loop, meeting, [], 2.0)["label"], "unclear")
        self.assertEqual(m.clip_label(loop, meeting, [], 0.0)["label"], "made-up")
        self.assertEqual(m.clip_label(loop, noise, [], 2.0)["label"], "made-up")
        self.assertEqual(m.clip_label(ending, meeting, [], 2.0)["label"], "made-up")
        self.assertEqual(m.clip_label(ending, meeting, [{"text": "thanks for watching"}], 0.0)["label"], "real")
        self.assertEqual(set(m.clip_label(loop, meeting, [], 0.0)["evidence"]),
                         {"clip_source", "clip_kind", "voice_s", "other_model_copies", "video_ending", "written_copies", "has_unit",
                          "sound_label"})


class Verdict(unittest.TestCase):
    def status(self, cands, answers):
        with mock.patch.object(m.listen, "labels", return_value=answers):
            got = m.bars(cands, 6)
        return {b["name"]: b["status"] for b in verdict.judge_all(verdict.spec_for("SCR-1756")[-2:], got, "SCR-1756")}

    def test_joels_labels_change_the_verdict(self):
        unclear = labelled(cand("ending", 1, "Thanks for watching.", start=50, end=54), hand=[said(50, "okay")],
                           other=[said(50, "thanks for watching")])
        self.assertEqual(unclear["label"], "unclear")
        cands = [labelled(cand(start=10 + 100 * k, end=14 + 100 * k), hand=[said(10 + 100 * k, "no")]) for k in range(20)] + [unclear]
        self.assertEqual(self.status(cands, {})["real-lines-removed"], "not-judged")
        self.assertEqual(self.status(cands, {unclear["id"]: "made-up"})["real-lines-removed"], "passed")
        self.assertEqual(self.status(cands, {unclear["id"]: "real"})["real-lines-removed"], "failed")
        self.assertEqual(self.status(cands, {unclear["id"]: "cant-tell"})["real-lines-removed"], "not-judged")
        real = labelled(cand("ending", 1, "Thanks for watching.", start=5000, end=5004), hand=[said(5000, "thanks for watching")])
        self.assertEqual(self.status(cands + [real], {})["real-lines-removed"], "failed")  # a known loss is not hidden by an open one

    def test_an_answer_never_overrules_the_evidence(self):
        made = labelled(cand(), hand=[said(10, "no")])
        with mock.patch.object(m.listen, "labels", return_value={made["id"]: "real"}):
            self.assertEqual(m.with_answers([made])[0]["label"], "made-up")

    def test_under_twenty_cases_is_not_judged_and_a_missed_case_fails(self):
        few = [labelled(cand(start=100 * k, end=100 * k + 4), hand=[said(100 * k, "no")]) for k in range(19)]
        self.assertEqual(self.status(few, {})["made-up-lines-removed"], "not-judged")
        short = [labelled(cand(count=7, start=2000 + 100 * k, end=2004 + 100 * k), hand=[said(2000 + 100 * k, "no")]) for k in range(5)]
        with mock.patch.object(m.listen, "labels", return_value={}):
            share = m.bars(few + short, 8)[0]
        self.assertEqual((share["n"], round(share["value"], 1)), (24, 79.2))

    def test_the_choice_drops_a_setting_that_loses_a_word(self):
        def row(limit, keep, removed, lost=0):
            return {"limit": limit, "keep": keep, "aimed_made_up_removed": removed, "words_lost": lost, "cut": {}}

        table = {"a": row(6, 1, 3, lost=1), "b": row(6, 2, 3, lost=1), "c": row(8, 2, 2), "d": row(10, 2, 1)}
        self.assertEqual(m.choose(table), ("c", True))
        self.assertEqual(m.choose({n: row(s["limit"], s["keep"], 0) for n, s in table.items()}), ("b", True))


class Settings(unittest.TestCase):
    def test_a_loop_cut_below_what_was_said_counts_as_a_real_line_in_the_choice(self):
        c = labelled(cand(count=21, phrase="sit"), hand=[said(10, "we sit sit sit down")])
        with mock.patch.object(m.sets, "recordings", return_value=[]), mock.patch.object(m, "replay", return_value=[]):
            table = m.measure_settings(["tune-en"], [c])
        self.assertEqual({tuple(row["cut"].items()) for row in table.values()}, {(("real", 1),)})


class Queue(unittest.TestCase):
    def test_only_lines_that_decide_a_bar_are_queued(self):
        unclear = {"label": "unclear", "evidence": {}}
        cands = [cand(start=1, **unclear), cand(count=4, start=2, **unclear), cand(start=3, label="real"), cand(start=4, set="tune-en", **unclear),
                 cand("polite", 1, "Bye.", start=5, **unclear), cand(start=6, set="new-quiet", judged=False, **unclear),
                 {**cand(start=7, set="new-quiet", judged=True, **unclear), "id": "whisper-small.EN1-1-2-long.0.0"}]
        with mock.patch.object(m.listen, "add") as add:
            self.assertEqual(m.queue(cands), 2)
        self.assertEqual(sorted(i["id"] for call in add.call_args_list for i in call.args[1]), sorted([cands[0]["id"], cands[-1]["id"]]))


class Funnel(unittest.TestCase):
    def test_every_difference_from_the_app_is_counted_by_reason(self):
        texts = ["Thanks for watching!", "hello " * 9, "Thank you.", "fine", "Bye. " * 7]
        levels = [-10, -10, -50, -10, -50]
        run = {"turns": [], "raw_lines": [{"i": i, "start": i, "end": i + 1, "text": t, "speaker": None, "levelDb": level, "language": "en"}
                                          for i, (t, level) in enumerate(zip(texts, levels))]}
        got = m.funnel(run, 6, {"repeatLimit": 6, "keep": 2, "videoEndings": True})
        # "Bye." seven times, quiet: cut to "Bye. Bye.", which the app then drops as a quiet polite phrase. Counted apart.
        self.assertEqual(got, {"lines_seen": 5, "flagged_by_change": 3, "dropped_by_app_quiet_or_noise": 1, "flagged_but_unchanged": 0,
                               "removed_whole:ending": 1, "removed_whole:quiet-after-cutting": 1, "cut:repeat": 1})


class OffEqualsTheAppOnHost(unittest.TestCase):
    """Acceptance 2: with every rule off, the module's stored lines are the app's, on every saved app run."""

    def test_every_saved_run_by_hash(self):
        proven = any(r["set"].startswith("new") for r in freeze.history(m.CHANGE))  # nothing of `new` is read before the freeze
        files = []
        for name in sets.SETS:
            if name.startswith("reserve-") or (name.startswith("new-") and not proven):
                continue
            for rec in sets.ids(name):
                files += [m.run_file("app", model, rec) for model in ("parakeet", "whisper-small", "thai")]
        if proven:
            files += sorted((m.run_dir() / "runs" / "app-clips" / "whisper-small").glob("*.json"))
        runs = [json.loads(f.read_text()) for f in files if f.is_file()]
        self.assertGreater(len(runs), 20)
        digest = lambda value: hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()
        pushes = [m.pushes_of(r) for r in runs]
        mine = m.node("lines", options=m.OFF, runs=pushes)
        app = m.node("app", runs=pushes)
        self.assertEqual([digest(x) for x in mine], [digest(x) for x in app])
        differ = [f"{r['meeting']} {r['model']}" for r, x in zip(runs, app) if digest(m.as_lines(x)) != digest(r["lines"])]
        self.assertEqual(differ, [])
        print(f"\n{len(runs)} saved app runs compared")


class ProblemOnHost(unittest.TestCase):
    def test_the_count_finds_cases_and_credits_only_a_run_that_cut_them(self):
        meeting = sets.recordings("tune-th")[0]
        base = m.load_run("app", "whisper-small", meeting["id"])
        run = {**base, "lines": m.replay([base], m.frozen_options())[0]}
        same = problems.problem("made_up_lines", meeting, base, base)
        got = problems.problem("made_up_lines", meeting, base, run)
        self.assertGreater(same["cases"], 0)
        self.assertEqual((same["fixed"], same["harmed"]), (0, 0))
        self.assertGreater(got["fixed"], 0)


class ProofOnHost(unittest.TestCase):
    def test_new_set_ran_once_after_the_freeze(self):
        froze = {}
        for arm, change in ((m.FROZEN, m.CHANGE), (m.SECOND, f"{m.CHANGE}-limit-6")):
            rows = [r for r in freeze.history(change) if r["set"].startswith("new")]
            self.assertTrue(rows, f"{arm} has not run on new")
            self.assertEqual({r["arm"] for r in rows}, {arm})
            self.assertEqual({r["arm_hash"] for r in rows}, {freeze.arm_hash(arm)})
            froze[arm] = datetime.fromisoformat(freeze._git(HERE, "show", "-s", "--format=%cI", m.commit_of(arm)).stdout.strip())
            for r in rows:
                self.assertGreater(datetime.fromisoformat(r["at"]), froze[arm])
        for name in ("labels-new", "labels-clips"):
            found = json.loads(m.results(name).read_text())["candidates"]
            self.assertTrue(found, name)
            for c in found:
                self.assertGreater(datetime.fromisoformat(c["labelled_at"]), max(froze.values()), name)


if __name__ == "__main__":
    unittest.main()
