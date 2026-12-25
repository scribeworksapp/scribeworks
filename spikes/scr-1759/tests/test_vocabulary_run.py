"""SCR-1792. The fake server stands in for OpenRouter: no real key, and nothing leaves the host. OnHost reads the real run."""
import json
import os
import sys
import tempfile
import unittest
import unittest.mock
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))

import fake_speech_server  # noqa: E402
import verdict  # noqa: E402
import vocabulary as v  # noqa: E402
import vocabulary_run as r  # noqa: E402

KEY = "sk-test-0123456789-never-shown"
MODELS = {
    "keyterms": {"id": "v/keyterms", "field": "keyterms", "only": None, "usd_per_s": 0.001, "min_s": 0, "list_surcharge": 0},
    "prompt": {"id": "v/prompt", "field": "prompt", "only": "host-a", "usd_per_s": 0.001, "min_s": 0, "list_surcharge": 0},
    "neither": {"id": "v/neither", "field": "prompt", "only": None, "usd_per_s": 0.001, "min_s": 0, "list_surcharge": 0},
}
RECS = ("ES2004a", "IS1009a")


def second_of(i: int) -> np.ndarray:
    """A second of audio that no other item has."""
    return np.full(16000, (i + 1) / 1000, np.float32)


def fields(request) -> dict:
    return {p[0]: p[3].decode() for p in request["parts"] if p[0] != "file"}


def listed(request) -> list[str]:
    parts = [p[3].decode() for p in request["parts"] if p[0] == "keyterms[]"]
    return parts or ([fields(request)["prompt"]] if "prompt" in fields(request) else [])


class Case(unittest.TestCase):
    """Two made-up English recordings under public ids. Phrase i says "Zorblat" from 1.0 to 1.4 s."""

    PHRASES = 10  # per recording

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.run_dir = self.tmp / "run"
        env = unittest.mock.patch.dict(os.environ, {"SCR1759_RUN": str(self.run_dir)})
        env.start()
        self.addCleanup(env.stop)
        self.folder = r.folder()
        self.fake = fake_speech_server.FakeSpeech()
        self.fake.__enter__()
        self.addCleanup(self.fake.__exit__, None, None, None)
        self.rows, self.lists = {}, {}
        for rec in RECS:
            reference = self.tmp / f"{rec}.json"
            reference.write_text(json.dumps([{"start": 1.0, "end": 1.4, "text": "Zorblat", "speaker": "s"}]))
            self.rows[rec] = {"id": rec, "set": "tune-en", "language": "en", "reference": str(reference), "duration_s": 10}
            self.lists[rec] = {"language": "en", "right": ["Zorblat"], "wrong": ["Quux"], "classes": {"Zorblat": "name", "Quux": "other"}}
        self.build(MODELS, self.PHRASES)
        self.fake.default = self.answer

    def build(self, models, n):
        phrases = [{"id": f"{rec}-{i:02}", "meeting": rec, "start_ms": 0, "end_ms": 2000, "has_term": True} for rec in RECS for i in range(n)]
        self.plan = {"models": models, "phrases": phrases, "clips": [{"id": "clip", "meeting": RECS[0], "list": RECS[0]}]}
        self.todo = [(p["id"], p["meeting"], p["meeting"], (lambda i=i: second_of(i)), "en") for i, p in enumerate(phrases)]
        self.todo.append(("clip", RECS[0], RECS[0], lambda: second_of(500), "en"))

    def answer(self, request):
        """The listed words come back; with no list, nothing is heard."""
        words = " ".join(listed(request)) if fields(request)["model"] != "v/neither" else ""
        return 200, {"text": words, "usage": {"cost": 0.0001}}

    def sender(self, limit=10.0, models=None):
        return r.RunSender(KEY, raw=self.folder / "raw", attempts=self.folder / "attempts.jsonl", limit_usd=limit,
                           ledger=self.folder / "spend.jsonl", models=models or self.plan["models"], base_url=self.fake.url, timeout=5)

    def send(self, **kwargs):
        return r.send_all(self.sender(), self.plan, self.lists, self.folder / "replies", self.todo, lambda x: x, wait=0, workers=1, **kwargs)

    def score(self):
        return r.score(self.plan, self.lists, self.rows, self.folder, "HEAD")

    def ledger(self) -> list[dict]:
        return [json.loads(x) for x in (self.folder / "spend.jsonl").read_text().splitlines()]


class SavingTest(Case):
    def test_a_cost_that_came_as_text_is_counted_and_the_reply_kept(self):
        self.build({"keyterms": MODELS["keyterms"]}, 1)
        self.fake.default = lambda request: (200, {"text": "a", "usage": {"cost": "0.5"}})
        self.assertEqual(self.send(), "complete")
        replies = list((self.folder / "replies").rglob("*.json"))
        self.assertEqual({json.loads(p.read_text())["cost_usd"] for p in replies}, {0.5})
        self.assertEqual(len(replies), 9)
        self.assertAlmostEqual(sum(x["usd"] for x in self.ledger()), 9 * 0.5)  # the overrun above the 0.001 booked is added

    def test_a_cost_that_is_no_number_keeps_the_reply_and_the_reservation(self):
        self.build({"keyterms": MODELS["keyterms"]}, 1)
        self.fake.default = lambda request: (200, {"text": "a", "usage": {"cost": "free"}})
        self.assertEqual(self.send(), "complete")
        self.assertAlmostEqual(sum(x["usd"] for x in self.ledger()), 9 * 0.001)
        self.assertEqual(r.number("free"), None)
        self.assertEqual((r.number("1e-4"), r.number(True), r.number(float("nan")), r.number("-1")), (0.0001, None, None, None))

    def test_the_reply_is_on_disk_before_the_cost_is_read(self):
        self.build({"keyterms": MODELS["keyterms"]}, 1)
        seen = []

        def fails(x):
            seen.append(len(list((self.folder / "raw").glob("*.json"))))
            raise TypeError("cost")

        with unittest.mock.patch.object(r, "number", fails), self.assertRaises(TypeError):
            self.send()
        self.assertEqual(seen[0], 1)

    def test_a_run_started_again_sends_nothing_twice(self):
        self.assertEqual(self.send(), "complete")
        total = len(self.plan["models"]) * 3 * len(self.todo)
        self.assertEqual(len(self.fake.requests), total)
        replies = sorted((self.folder / "replies").rglob("*.json"))
        replies[0].unlink()  # killed after the reply arrived and before its file was written
        replies[1].write_text(replies[1].read_text()[:20])  # killed while the file was written
        self.assertEqual(self.send(), "complete")
        self.assertEqual(len(self.fake.requests), total)
        self.assertEqual(len(list((self.folder / "replies").rglob("*.json"))), total)

    def test_failures_are_tried_again_in_a_later_pass_only(self):
        self.build({"keyterms": MODELS["keyterms"]}, 1)
        self.fake.script = [404]
        self.assertEqual(self.send(), "complete")
        self.assertEqual(len(self.fake.requests), 10)
        self.fake.default = lambda request: (404, {})
        self.build({"prompt": MODELS["prompt"]}, 1)
        self.assertEqual(self.send(passes=2), "left-failures")

    def test_the_limit_ends_the_run(self):
        sender = self.sender(limit=0.0025)
        self.assertEqual(r.send_all(sender, self.plan, self.lists, self.folder / "replies", self.todo, lambda x: x, wait=0, workers=1), "limit")
        self.assertEqual(len(self.fake.requests), 2)


class OneInTwentyTest(Case):
    """20 phrases and no clip: 60 requests a model, 40 of them with a list. 3 failures are 1 in 20; 4 are more."""

    def setUp(self):
        super().setUp()
        self.plan["clips"], self.todo = [], self.todo[:-1]

    def failing(self, model, count, status, with_list_only=False):
        left = {"n": count}
        dead = set()

        def reply(request):
            if fields(request)["model"] == model and (listed(request) or not with_list_only):
                key = r.request_hash(request["parts"])
                if key in dead or left["n"]:
                    if key not in dead:
                        left["n"] -= 1
                        dead.add(key)
                    return status, {}
            return self.answer(request)

        self.fake.default = reply
        self.send()
        return self.score()

    def test_a_model_that_fails_more_than_1_in_20_is_reported_failed_and_not_scored(self):
        out = self.failing("v/keyterms", 4, 404)
        one = out["models"]["keyterms"]
        self.assertEqual((one["result"], one["funnel"]["failed"], one["funnel"]["scored"]), ("failed", 4, 0))
        self.assertFalse({"figures", "clips", "recordings"} & set(one))
        self.assertEqual({b["status"] for b in out["bars"]}, {"not-judged"})
        self.assertEqual(out["verdict"], "needs-more")
        self.assertTrue(any(x.startswith("v/keyterms: failed") for x in out["not_tested"]), out["not_tested"])
        self.assertEqual(out["models"]["prompt"]["result"], "tested")

    def test_1_in_20_is_still_scored(self):
        one = self.failing("v/keyterms", 3, 404)["models"]["keyterms"]
        self.assertEqual((one["result"], one["funnel"]["failed"]), ("tested", 3))
        self.assertLess(one["funnel"]["scored"], 60)

    def test_lists_refused_more_than_1_in_20_are_not_tested(self):
        one = self.failing("v/keyterms", 3, 400, with_list_only=True)["models"]["keyterms"]  # 3 of 40 lists
        self.assertEqual((one["result"], one["funnel"]["refused"]), ("not tested", 3))
        self.assertNotIn("figures", one)

    def test_a_refused_list_is_never_counted_as_sent(self):
        one = self.failing("v/keyterms", 2, 400, with_list_only=True)["models"]["keyterms"]  # 2 of 40 lists: 1 in 20
        self.assertEqual((one["result"], one["funnel"]["refused"]), ("tested", 2))
        hit = 20 - one["funnel"]["scored"] // 3
        self.assertGreater(hit, 0)
        judged = one["figures"]["all"]["judged"]
        self.assertEqual((judged["said"], judged["arms"]["right"]["right"]), (20 - hit, 20 - hit))

    def test_a_run_that_stopped_halfway_is_not_tested(self):
        sender = self.sender(limit=0.09)
        self.assertEqual(r.send_all(sender, self.plan, self.lists, self.folder / "replies", self.todo, lambda x: x, wait=0, workers=1), "limit")
        out = self.score()
        self.assertEqual({m["result"] for m in out["models"].values()}, {"not tested"})
        self.assertEqual(out["verdict"], "needs-more")
        self.assertLess(out["models"]["keyterms"]["funnel"]["sent"], 60)


class ScoreTest(Case):
    PHRASES = 60  # per recording: 120 spoken terms, above the 100 the bars need

    def setUp(self):
        super().setUp()
        clips = [{"id": f"clip{i:02}", "meeting": RECS[i % 2], "list": RECS[i % 2]} for i in range(60)]
        self.plan["clips"] = clips
        self.todo = self.todo[:-1] + [(c["id"], c["meeting"], c["list"], (lambda i=i: second_of(500 + i)), "en") for i, c in enumerate(clips)]

    def heard(self, right_for):
        """Model v/keyterms hears the listed word on the recordings in `right_for` with a list; nobody hears it otherwise, and
        clips come back empty."""
        phrase = {r.request_hash([("x", "", None, v.wav_bytes(second_of(i)))]): p for i, p in enumerate(self.plan["phrases"])}

        def reply(request):
            wav = next(p for p in request["parts"] if p[0] == "file")[3]
            p = phrase.get(r.request_hash([("x", "", None, wav)]))
            words = listed(request)
            ok = p and p["meeting"] in right_for and words == ["Zorblat"]
            return 200, {"text": "Zorblat" if ok else "", "usage": {"cost": "0.0001"}}

        self.fake.default = reply
        self.send()
        return self.score()

    def bars(self, out):
        return {b["name"]: (b["value"], b["n"], b["status"]) for b in out["bars"]}

    def test_a_gain_on_every_recording_builds_and_names_are_claimed(self):
        out = self.heard(RECS)
        self.assertEqual(self.bars(out), {"listed-terms-right-gain": (100.0, 120, "passed"), "invented-listed-terms-not-more": (0, 120, "passed"),
                                          "silent-clips-repeating-list": (0, 60, "passed")})
        self.assertEqual(out["verdict"], "build")
        self.assertTrue(r.names_claim(out["models"]["keyterms"]).startswith("Names got better: +100.0"))
        self.assertEqual(out["models"]["prompt"]["changed_text"]["wrong"]["changed"], 0)
        self.assertEqual(out["models"]["keyterms"]["changed_text"]["right"]["changed"], 120)
        funnel = out["models"]["neither"]["funnel"]
        self.assertEqual([funnel[k] for k in ("planned", "sent", "answered", "refused", "failed", "scored")], [540, 540, 540, 0, 0, 540])
        page = r.page(out)
        self.assertIn("120/120, 100.0%", page)
        self.assertIn("# Vocabulary test (SCR-1754): build", page)
        self.assertAlmostEqual(out["cost"]["reported_usd"], out["cost"]["paid_replies"] * 0.0001)
        self.assertGreater(out["cost"]["ledger_usd"], out["cost"]["reported_usd"])

    def test_the_interval_is_over_whole_recordings_and_names_need_it_above_0(self):
        out = self.heard(RECS[:1])  # one recording gains everything, the other nothing
        gain = next(b for b in out["bars"] if b["name"] == "listed-terms-right-gain")
        self.assertEqual((gain["value"], gain["interval"], gain["status"]), (50.0, [0.0, 100.0], "passed"))
        self.assertTrue(r.names_claim(out["models"]["keyterms"]).startswith("Names were not shown to get better (+50.0"))
        self.assertEqual(out["models"]["keyterms"]["recordings"][RECS[1]]["right|right|judged|right"], 0)

    def test_no_room_to_gain_is_not_judged(self):
        def reply(request):
            return 200, {"text": "Zorblat" if len(next(p for p in request["parts"] if p[0] == "file")[3]) else ""}

        self.fake.default = reply
        self.send()
        out = self.score()
        self.assertEqual(self.bars(out)["listed-terms-right-gain"], (None, 0, "not-judged"))
        self.assertTrue(any("no room to gain" in n for n in out["notes"]), out["notes"])
        self.assertEqual(out["verdict"], "dont-build")  # the clips repeat the word too

    def test_fewer_invented_terms_show_as_0_and_a_list_on_a_silent_clip_fails(self):
        self.lists[RECS[0]]["right"] = ["Zorblat", "Quux"]
        self.lists[RECS[0]]["wrong"] = ["Flim", "Flam"]
        self.lists[RECS[0]]["classes"] = {"Zorblat": "name", "Quux": "other", "Flim": "other", "Flam": "other"}

        def reply(request):
            return 200, {"text": " ".join(listed(request)) if listed(request) else "Quux Quux"}

        self.fake.default = reply
        self.send()
        out = self.score()
        self.assertEqual(self.bars(out)["invented-listed-terms-not-more"][0::2], (0, "passed"))
        self.assertTrue(any("fewer listed terms were invented" in n for n in out["notes"]), out["notes"])
        self.assertEqual(self.bars(out)["silent-clips-repeating-list"], (60, 60, "failed"))
        self.assertEqual(out["verdict"], "dont-build")


    def test_more_invented_terms_with_the_list_fail_the_verdict_with_their_count(self):
        # With a list the word comes back twice where it was said once: every term is right, and one more is invented per phrase.
        self.fake.default = lambda request: (200, {"text": "Zorblat Zorblat" if listed(request) == ["Zorblat"] else ""})
        self.send()
        out = self.score()
        self.assertEqual(self.bars(out), {"listed-terms-right-gain": (100.0, 120, "passed"),
                                          "invented-listed-terms-not-more": (120, 120, "failed"),
                                          "silent-clips-repeating-list": (60, 60, "failed")})
        self.assertEqual(out["verdict"], "dont-build")

    def test_the_model_with_the_documented_list_decides_and_not_the_second(self):
        clips = {v.wav_bytes(second_of(500 + i)) for i in range(60)}

        def reply(request):
            wav = next(p for p in request["parts"] if p[0] == "file")[3]
            hears = fields(request)["model"] == "v/prompt" and listed(request) == ["Zorblat"] and wav not in clips
            return 200, {"text": "Zorblat" if hears else ""}

        self.fake.default = reply
        self.send()
        out = self.score()
        self.assertEqual(out["models"]["prompt"]["pass"], "build")  # the second model would pass every bar
        self.assertEqual(self.bars(out)["listed-terms-right-gain"], (0.0, 120, "failed"))
        self.assertEqual(out["verdict"], "dont-build")


class TrialTest(Case):
    def setUp(self):
        super().setUp()
        self.plan["phrases"].append({"id": "th", "meeting": "Hijack_S011_T051", "start_ms": 0, "end_ms": 2000, "has_term": True})
        self.todo.append(("th", "Hijack_S011_T051", "Hijack_S011_T051", lambda: second_of(900), "th"))
        self.lists["Hijack_S011_T051"] = self.lists[RECS[0]]

    def trial(self, reply):
        self.fake.default = reply
        return r.run_trial(self.sender(), self.plan, self.lists, self.folder / "replies", self.todo, lambda x: x)

    def cost(self, times):
        return lambda request: (200, {"text": "a", "usage": {"cost": 0.001 * times}})

    def test_the_trial_is_10_requests_a_model_and_the_run_keeps_them(self):
        got = self.trial(self.cost(1.4))
        self.assertEqual((got["stop"], [m["requests"] for m in got["models"].values()], len(self.fake.requests)), ([], [10, 10, 10], 30))
        self.assertAlmostEqual(got["models"]["keyterms"]["times_plan"], 1.4)
        self.send()
        self.assertEqual(len(self.fake.requests), 3 * 3 * len(self.todo))

    def test_the_trial_stops_on_a_cost_over_one_and_a_half_times_the_plan(self):
        self.assertEqual(len(self.trial(self.cost(1.6))["stop"]), 3)

    def test_the_trial_stops_on_a_refused_list_and_on_a_model_that_is_gone(self):
        def reply(request):
            model = fields(request)["model"]
            if model == "v/neither":
                return 404, {}
            return (400, {}) if model == "v/keyterms" and listed(request) else (200, {"text": "a"})

        got = self.trial(reply)
        self.assertEqual(sorted(s.split()[0] for s in got["stop"]), ["v/keyterms", "v/neither"])


class NoKeyTest(Case):
    def test_no_key_ending(self):
        # A small plan in place of the saved one and no app, so that a run that went on without a key would reach the fake server.
        app = unittest.mock.Mock(gained=lambda x: x)
        patches = {"load_plan": lambda: self.plan, "load_lists": lambda: self.lists, "items": lambda plan, app: self.todo, "App": lambda: app}
        for command in ("run", "trial"):
            with unittest.mock.patch.multiple(v, **patches):
                self.assertEqual(r.main([command], env={}, base_url=self.fake.url), 0)
            self.assertEqual(self.fake.connections, 0, command)
        saved = json.loads((self.run_dir / "verdicts/SCR-1754.json").read_text())
        self.assertEqual(saved["verdict"], "needs-more")
        self.assertIn("no key yet", saved["not_tested"])
        self.assertEqual((self.fake.connections, len(self.fake.requests)), (0, 0))
        self.assertFalse((self.folder / "spend.jsonl").exists())
        self.sender().send(RECS[0], second_of(0), ["en"], "keyterms")
        self.assertEqual(self.fake.connections, 1)  # the count does see a connection


def not_public(ledger_lines: list[dict]) -> list[str]:
    """The meetings of the request log (the ledger) that are not on the public list."""
    return sorted({x["what"].split()[1] for x in ledger_lines} - v.public_meetings())


class RunOnHost(unittest.TestCase):
    """The real run's ledger, which books every request before it is sent."""

    def setUp(self):
        path = Path.home() / "_REPOS/scr-1759-run/vocabulary/spend.jsonl"
        if not path.exists():
            self.skipTest("nothing has been sent on this host")
        self.ledger = [json.loads(x) for x in path.read_text().splitlines()]
        self.folder = path.parent

    def test_only_public_audio_was_sent(self):
        self.assertGreater(len(self.ledger), 0)
        self.assertEqual(not_public(self.ledger), [])
        for planted in ("A", "H1602"):
            self.assertEqual(not_public(self.ledger + [{"what": f"m {planted} 1.000s"}]), [planted])

    def test_spend_is_under_the_limit(self):
        booked = sum(x["usd"] for x in self.ledger)
        self.assertLessEqual(booked, r.LIMIT_USD)
        reported = sum(r.RunSender._read(json.loads(p.read_text()))["usage"]["cost"] or 0 for p in (self.folder / "raw").glob("*.json"))
        self.assertGreater(booked, 0)
        self.assertLessEqual(reported, booked + 1e-9)


if __name__ == "__main__":
    unittest.main()
