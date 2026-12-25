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
    return {"id": f"x.{kind}.{count}.{start}", "kind": kind, "count": count, "phrase": phrase, "start": start, "end": end,
            "model": "whisper-small", "set": "new-en", "meeting": "x", "text": phrase, "levelDb": -20, **extra}


def labelled(c, hand=(), other=(), voice=2.0, name="hand"):
    return {**c, **m.label(c, "en", {name: list(hand)}, {"parakeet": list(other)}, voice)}


class Labels(unittest.TestCase):
    def test_labels_come_from_evidence(self):
        many = " ".join(["I think"] * 8)
        cases = {
            "real": labelled(cand(), hand=[said(10, many)]),
            "made-up": labelled(cand(), hand=[said(10, "I think the plan is fine")]),
            "unclear": labelled(cand(), hand=[said(10, "I think I think I think I think")]),
        }
        for want, got in cases.items():
            self.assertEqual(got["label"], want)
        self.assertEqual(labelled(cand("polite", 1, "Thank you."), hand=[said(10, "okay")], other=[said(10, "thank you")])["label"], "unclear")
        self.assertEqual(labelled(cand("polite", 1, "Thank you."), hand=[said(10, "thank you")])["label"], "real")
        self.assertEqual(labelled(cand("ending", 1, "Thanks for watching."), hand=[said(10, "okay")])["label"], "made-up")
        self.assertEqual(labelled(cand("polite", 1, "Bye."), name="benchmark")["label"], "unclear")  # loud, and no one has words there
        self.assertEqual(labelled(cand("polite", 1, "Bye."), name="benchmark", voice=0.0)["label"], "made-up")
        self.assertEqual(labelled(cand(), hand=[said(100, many)])["label"], "unclear")  # the copies are a long way off
        for got in cases.values():
            self.assertEqual(set(got["evidence"]), {"reference_copies", "reference_has_words", "other_model_copies", "voice_s"})
            self.assertNotRegex(json.dumps(got["evidence"]), "(?i)rule|limit|module|cut")

    def test_two_speakers_repeating_in_turn_are_not_one_loop(self):
        entries = [said(10 + k * 0.1, "yes", speaker=f"s{k % 2}") for k in range(4)]
        self.assertEqual(m.heard("en", entries, ["yes"]), 2)


class ClipLabels(unittest.TestCase):
    def test_a_clip_line_is_not_made_up_just_for_being_there(self):
        meeting, noise = {"source": "ami", "kind": "short"}, {"source": "made", "kind": "silence"}
        loop, ending = cand(count=8, phrase="I think"), cand("ending", 1, "Thanks for watching.")
        heard = [{"text": " ".join(["I think"] * 8)}]
        self.assertEqual(m.clip_label(loop, meeting, heard, 2.0)["label"], "real")
        self.assertEqual(m.clip_label(loop, meeting, [], 2.0)["label"], "unclear")
        self.assertEqual(m.clip_label(loop, meeting, [], 0.0)["label"], "made-up")
        self.assertEqual(m.clip_label(loop, noise, [], 2.0)["label"], "made-up")
        self.assertEqual(m.clip_label(ending, meeting, [], 2.0)["label"], "made-up")
        self.assertEqual(m.clip_label(ending, meeting, [{"text": "thanks for watching"}], 0.0)["label"], "real")
        self.assertEqual(set(m.clip_label(loop, meeting, [], 0.0)["evidence"]),
                         {"clip_source", "clip_kind", "voice_s", "other_model_copies", "video_ending"})


class Verdict(unittest.TestCase):
    def status(self, cands, answers):
        with mock.patch.object(m.listen, "labels", return_value=answers):
            got = m.bars(cands, 6)
        return {b["name"]: b["status"] for b in verdict.judge_all(verdict.spec_for("SCR-1756")[-2:], got, "SCR-1756")}

    def test_joels_labels_change_the_verdict(self):
        unclear = labelled(cand(start=50, end=54), hand=[said(50, "I think I think I think I think")])
        self.assertEqual(unclear["label"], "unclear")
        cands = [labelled(cand(start=10 + 100 * k, end=14 + 100 * k), hand=[said(10 + 100 * k, "no")]) for k in range(20)] + [unclear]
        self.assertEqual(self.status(cands, {})["real-lines-removed"], "not-judged")
        self.assertEqual(self.status(cands, {unclear["id"]: "made-up"})["real-lines-removed"], "passed")
        self.assertEqual(self.status(cands, {unclear["id"]: "real"})["real-lines-removed"], "failed")
        self.assertEqual(self.status(cands, {unclear["id"]: "cant-tell"})["real-lines-removed"], "not-judged")
        real = labelled(cand(start=5000, end=5004), hand=[said(5000, " ".join(["I think"] * 8))])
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
