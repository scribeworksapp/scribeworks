"""SCR-1786. Classes ending in OnHost need the public recordings and their references; the rest need no recording and no model."""
import base64
import contextlib
import hashlib
import io
import json
import re
import sys
import tempfile
import unittest
import unittest.mock
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))

import fake_speech_server  # noqa: E402
import vocabulary as v  # noqa: E402

GOLDEN = json.loads((HERE / "vocab/app_request.json").read_text())
KEY = "sk-test-0123456789-never-shown"
MODELS = {
    "keyterms": {"id": "v/keyterms", "field": "keyterms", "only": None, "usd_per_s": 0.001, "min_s": 0, "list_surcharge": 0},
    "prompt": {"id": "v/prompt", "field": "prompt", "only": "host-a", "usd_per_s": 0.001, "min_s": 10, "list_surcharge": 0},
    "neither": {"id": "v/neither", "field": "prompt", "only": None, "usd_per_s": 0.001, "min_s": 0, "list_surcharge": 0},
}
SECOND = np.zeros(16000, np.float32)  # costs 0.001 USD with "keyterms"
ID = "ES2004a"


class Case(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.fake = fake_speech_server.FakeSpeech()
        self.fake.__enter__()
        self.addCleanup(self.fake.__exit__, None, None, None)

    def sender(self, limit=10.0, timeout=5.0, models=MODELS, key=KEY):
        return v.Sender(key, limit_usd=limit, ledger=self.tmp / "ledger.jsonl", models=models, base_url=self.fake.url, timeout=timeout)


class RequestTest(Case):
    def test_request_matches_the_apps(self):
        samples = np.array(GOLDEN["samples"], np.float32)
        for case in GOLDEN["cases"]:
            parts = v.request_parts(v.wav_bytes(samples), GOLDEN["model"], v.language_for(case["codes"]), open_router=case["open_router"])
            self.assertEqual(v.multipart(parts, case["boundary"]), base64.b64decode(case["body"]), case["codes"])

        # Through the sender and a socket: the app's parts in the app's order, then only the word list.
        app = fake_speech_server.parse_multipart(base64.b64decode(GOLDEN["cases"][0]["body"]), f'boundary="{GOLDEN["cases"][0]["boundary"]}"')
        models = {"m": {**MODELS["keyterms"], "id": GOLDEN["model"]}}
        terms = ["Zorblat", "Quux Device", "ข้าวมันไก่"]
        sender = self.sender(models=models, key="test-key")
        sender.send(ID, samples, ["th"], "m", terms)
        sender.send(ID, samples, ["th"], "m", terms, field="prompt")
        sender.send(ID, samples, ["th"], "m")
        keyterms, prompt, plain = [r["parts"] for r in self.fake.requests]
        self.assertEqual(plain, app)
        self.assertEqual(keyterms[: len(app)], app)
        self.assertEqual([(p[0], p[3].decode()) for p in keyterms[len(app):]], [("keyterms[]", t) for t in terms])
        self.assertEqual(prompt[: len(app)], app)
        self.assertEqual([(p[0], p[3].decode()) for p in prompt[len(app):]], [("prompt", "Zorblat, Quux Device, ข้าวมันไก่")])
        self.assertEqual(self.fake.requests[0]["headers"]["Authorization"], GOLDEN["cases"][0]["authorization"])
        self.assertEqual(self.fake.requests[0]["path"], "/api/v1/audio/transcriptions")

    def test_a_pinned_host_changes_only_the_provider_field(self):
        sender = self.sender()
        sender.send(ID, SECOND, ["en"], "keyterms")
        sender.send(ID, SECOND, ["en"], "prompt")
        free, pinned = [{p[0]: p[3] for p in r["parts"]} for r in self.fake.requests]
        self.assertEqual([n for n in free if free[n] != pinned[n]], ["model", "provider"])
        self.assertEqual(json.loads(pinned["provider"]), {"zdr": True, "data_collection": "deny", "only": ["host-a"]})

    def test_the_golden_request_was_captured_from_todays_server_code(self):
        root = HERE.parents[1]
        for path, sha in GOLDEN["sources"].items():
            self.assertEqual(hashlib.sha256((root / path).read_bytes()).hexdigest(), sha, f"{path} changed: capture the request again")

    def test_the_audio_sent_is_the_apps_gain_of_the_phrase(self):
        app = v.App()
        self.addCleanup(app.close)
        quiet = (0.001 * np.sin(np.arange(16000) / 7)).astype(np.float32)
        loud = (0.5 * np.sin(np.arange(16000) / 7)).astype(np.float32)
        self.assertGreater(np.abs(app.gained(quiet)).max(), 0.05)
        np.testing.assert_array_equal(app.gained(loud), loud)


class ErrorTest(Case):
    def test_refusal_is_sent_again_without_the_list(self):
        self.fake.script = [400, (200, {"text": " hi ", "usage": {"cost": 0.0005}})]
        got = self.sender().send(ID, SECOND, ["en"], "keyterms", ["Zorblat"])
        self.assertEqual([[p[0] for p in r["parts"] if p[0] == "keyterms[]"] for r in self.fake.requests], [["keyterms[]"], []])
        self.assertEqual((got["status"], got["text"], got["refused"], got["attempts"], got["cost_usd"]), ("ok", "hi", True, 2, 0.0005))

    def test_a_refusal_without_a_list_is_not_sent_again(self):
        self.fake.script = [400, 400, 400]
        got = self.sender().send(ID, SECOND, ["en"], "keyterms")
        self.assertEqual((got["status"], got["refused"], got["http"], len(self.fake.requests)), ("failed", False, 400, 1))

    def test_any_other_refusal_is_not_sent_again(self):
        self.fake.script = [404]
        got = self.sender().send(ID, SECOND, ["en"], "keyterms", ["Zorblat"])
        self.assertEqual((got["status"], got["refused"], len(self.fake.requests)), ("failed", False, 1))

    def test_a_timeout_and_a_500_are_tried_once_more_and_then_reported(self):
        for script, kind, http in ((["hang", "hang", "hang"], "TimedOut", None), ([500, 500, 500], "ServerError", 500)):
            with self.subTest(kind):
                before, self.fake.script = len(self.fake.requests), list(script)
                got = self.sender(timeout=0.3).send(ID, SECOND, ["en"], "keyterms")
                self.assertEqual((got["status"], got["kind"], got["http"], got["attempts"]), ("failed", kind, http, 2))
                self.assertEqual(len(self.fake.requests) - before, 2)
        self.fake.script = [500, (200, {"text": "second time"})]
        self.assertEqual(self.sender().send(ID, SECOND, ["en"], "keyterms")["text"], "second time")

    def test_the_key_never_appears_in_a_log_or_an_error(self):
        echo = {"error": {"message": f"bad key {KEY}"}}
        self.fake.script = [(500, echo), (500, echo), (400, echo), (400, echo), "hang", "hang", (401, echo)]
        out, seen = io.StringIO(), []
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            sender = self.sender(timeout=0.3)
            for terms in ([], ["Zorblat"], []):
                seen.append(json.dumps(sender.send(ID, SECOND, ["en"], "keyterms", terms)))
            with self.assertRaises(v.KeyRefused) as raised:
                sender.send(ID, SECOND, ["en"], "keyterms")
        self.assertIn(KEY, self.fake.requests[0]["headers"]["Authorization"])  # the finder has something to find
        everything = out.getvalue() + "".join(seen) + str(raised.exception) + repr(sender) + (self.tmp / "ledger.jsonl").read_text()
        self.assertNotIn(KEY, everything)


class LimitTest(Case):
    def test_limit_stops_before_the_request(self):
        sender = self.sender(limit=0.0025)
        sender.send(ID, SECOND, ["en"], "keyterms")
        sender.send(ID, SECOND, ["en"], "keyterms")
        with self.assertRaises(v.LimitReached):
            sender.send(ID, SECOND, ["en"], "keyterms")
        self.assertEqual((len(self.fake.requests), self.fake.connections), (2, 2))

    def test_the_limit_holds_for_retries_and_for_a_later_run(self):
        self.fake.script = [500, 500]
        with self.assertRaises(v.LimitReached):
            self.sender(limit=0.0015).send(ID, SECOND, ["en"], "keyterms")
        self.assertEqual(len(self.fake.requests), 1)
        with self.assertRaises(v.LimitReached):
            self.sender(limit=0.0015).send(ID, SECOND, ["en"], "keyterms")
        self.assertEqual(len(self.fake.requests), 1)

    def test_the_minimum_billed_seconds_and_a_dearer_reported_cost_count(self):
        sender = self.sender(limit=1.0)
        self.fake.script = [(200, {"text": "a", "usage": {"cost": 0.05}})]
        sender.send(ID, SECOND, ["en"], "prompt")
        self.assertAlmostEqual(sender.spent, 0.05)
        sender.send(ID, SECOND, ["en"], "prompt")
        self.assertAlmostEqual(sender.spent, 0.06)

    def test_the_limit_is_required(self):
        with self.assertRaises(TypeError):
            v.Sender(KEY, ledger=self.tmp / "l", models=MODELS)
        with self.assertRaises(ValueError):
            self.sender(limit=0)


class PrivacyTest(Case):
    def test_internal_meetings_are_refused(self):
        sender = self.sender()
        for meeting in ("A", "B", "C", "H1602", "H1701", "ES2011a", "IB4001", "made-up"):
            with self.subTest(meeting), self.assertRaises(v.NotPublic):
                sender.send(meeting, SECOND, ["en"], "keyterms")
        self.assertEqual((self.fake.connections, sender.spent), (0, 0.0))
        sender.send(ID, SECOND, ["en"], "keyterms")
        self.assertEqual(self.fake.connections, 1)  # the count does count


class CounterTest(unittest.TestCase):
    EN = [{"start": 10.0, "end": 10.4, "text": "Zorblat"}, {"start": 30.0, "end": 30.4, "text": "L_C_D_"}]
    TH = [{"start": 10.0, "end": 12.0, "text": "เรา กิน ข้าวมันไก่ กัน"}]

    def one(self, text, term, start=9.0, end=12.0, reference=None, language="en"):
        reference = reference or (self.EN if language == "en" else self.TH)
        return tuple(v.counters(text, [term], {term: v.occurrences(reference, term, language)}, start, end, language).values())

    def test_counters(self):
        # (said, right, invented)
        cases = {
            "right": (self.one("the zorblat, yes", "Zorblat"), (1, 1, 0)),
            "missing": (self.one("the sore bat", "Zorblat"), (1, 0, 0)),
            "wrong place": (self.one("the zorblat", "Zorblat", 50, 55), (0, 0, 1)),
            "just outside the phrase": (self.one("zorblat", "Zorblat", 10.5, 12), (0, 0, 0)),
            "twice where said once": (self.one("zorblat zorblat", "Zorblat"), (1, 1, 1)),
            "other case": (self.one("ZORBLAT's", "Zorblat"), (1, 1, 0)),
            "part of a longer word": (self.one("zorblats and prezorblat", "Zorblat"), (1, 0, 0)),
            "spelled letters": (self.one("an L C D screen", "LCD", 29, 31), (1, 1, 0)),
            "spelled with dots": (self.one("an L.C.D. screen", "LCD", 29, 31), (1, 1, 0)),
            "th right": (self.one("เรากินข้าวมันไก่กัน", "ข้าวมันไก่", language="th"), (1, 1, 0)),
            "th missing": (self.one("เรากินข้าวกัน", "ข้าวมันไก่", language="th"), (1, 0, 0)),
            "th wrong place": (self.one("ข้าวมันไก่", "ข้าวมันไก่", 50, 55, language="th"), (0, 0, 1)),
            # Thai has no spaces: a term inside a longer run of characters counts.
            "th inside a longer word": (self.one("ข้าวมันไก่ทอด", "ข้าวมันไก่", language="th"), (1, 1, 0)),
            "th latin, other case": (self.one("ไป check อิน", "CHECK", reference=[{"start": 10, "end": 11, "text": "CHECK อิน"}], language="th"), (1, 1, 0)),
        }
        for name, (got, want) in cases.items():
            with self.subTest(name):
                self.assertEqual(got, want)

    def test_a_term_is_placed_by_where_it_sits_in_its_entry(self):
        reference = [{"start": 0.0, "end": 10.0, "text": "one two three four Zorblat"}]
        self.assertAlmostEqual(v.occurrences(reference, "Zorblat", "en")[0], 9.0)


class ListRulesTest(unittest.TestCase):
    """The rules on made-up references."""

    def setUp(self):
        words = lambda text: [{"start": i, "end": i + 0.5, "text": w} for i, w in enumerate(text.split())]
        names = lambda prefix: " ".join(f"{prefix}{c}ble" for c in "abcdefghijkl")
        self.references = {r: words(f"the common table {names(r[-1] * 3)} Zed{r[-1]} um okay") for r in ("x-a", "x-b", "x-c")}
        self.references["x-a"] += words("shared said")
        self.references["x-b"] += words("shared")
        self.lists = v.build_lists(self.references, {r: "en" for r in self.references}, None)

    def test_only_words_rare_in_the_other_recordings_are_listed(self):
        right = self.lists["x-a"]["right"]
        self.assertIn("Zeda", right)
        self.assertEqual(right[0], "Zeda")  # a name comes first
        for word in ("common", "table", "shared", "um", "okay", "the"):
            self.assertNotIn(word, right)
        for term in right:
            self.assertTrue(v.occurrences(self.references["x-a"], term, "en"), term)

    def test_wrong_list_is_wrong(self):
        words = lambda text: [{"start": i, "end": i + 0.5, "text": w} for i, w in enumerate(text.split())]
        names = lambda prefix, n: [f"{prefix}{c}ble" for c in "abcdefghijklmnopqrst"[:n]]
        shared = names("Sss", 10)  # names two recordings say: both may list them, so each is in the other's pool
        references = {"x-a": words(" ".join(names("Aaa", 5) + shared)), "x-b": words(" ".join(names("Bbb", 5) + shared)),
                      "x-c": words(" ".join(names("Ccc", 15)))}
        lists = v.build_lists(references, {r: "en" for r in references}, None)
        self.assertLessEqual(set(shared), set(lists["x-b"]["right"]))  # there is something to filter out
        for rec, one in lists.items():
            self.assertEqual(len(one["wrong"]), len(one["right"]))
            self.assertEqual([t for t in one["wrong"] if v.occurrences(references[rec], t, "en")], [])

    def test_a_token_limit_skips_terms(self):
        ranks = {bytes([b]): b for b in range(256)}  # one token a byte
        self.assertEqual(v.whisper_token_count("ab, cd", ranks), 6)
        languages = {r: "en" for r in self.references}
        with unittest.mock.patch.object(v, "PROMPT_TOKENS", 90):
            short = v.build_lists(self.references, languages, ranks)
        for rec, one in short.items():
            self.assertLess(len(one["right"]), len(self.lists[rec]["right"]))
            self.assertLessEqual(v.whisper_token_count(v.prompt_of(one["right"]), ranks), 90)
            self.assertLessEqual(v.whisper_token_count(v.prompt_of(one["wrong"]), ranks), 90)


class SavedListsOnHost(unittest.TestCase):
    """The committed lists and plan against the public references."""

    @classmethod
    def setUpClass(cls):
        cls.rows, cls.lists, cls.plan = v.recording_rows(), v.load_lists(), v.load_plan()
        cls.refs = {r: json.loads(Path(row["reference"]).read_text()) for r, row in cls.rows.items()}

    def test_wrong_list_is_wrong(self):
        self.assertEqual(len(self.lists), 13)
        for rec, one in self.lists.items():
            language = one["language"]
            with self.subTest(rec):
                self.assertTrue(10 <= len(one["right"]) <= 40)
                self.assertEqual(len(one["wrong"]), len(one["right"]))
                self.assertEqual([t for t in one["right"] if not v.occurrences(self.refs[rec], t, language)], [])  # the finder finds
                self.assertEqual([t for t in one["wrong"] if v.occurrences(self.refs[rec], t, language)], [])
                joined = " ".join(e["text"] for e in self.refs[rec])
                self.assertEqual([t for t in one["wrong"] if v.count(joined, t, language)], [])

    def test_the_plan_holds_every_phrase_with_a_term_and_only_public_audio(self):
        phrases = self.plan["phrases"]
        for rec in self.rows:
            times = [t for term in self.lists[rec]["right"] for t in v.occurrences(self.refs[rec], term, self.lists[rec]["language"])]
            mine = [p for p in phrases if p["meeting"] == rec]
            for p in mine:
                inside = any(p["start_ms"] / 1000 <= t < p["end_ms"] / 1000 for t in times)
                self.assertEqual(inside, p["has_term"], p["id"])
                self.assertLessEqual(p["end_ms"] - p["start_ms"], v.CAP_MS)
        self.assertFalse(set(p["meeting"] for p in phrases) - set(self.rows))
        self.assertFalse(v.INTERNAL & ({p["meeting"] for p in phrases} | {c["meeting"] for c in self.plan["clips"]}))
        self.assertEqual(len(self.plan["clips"]), 60)
        self.assertFalse(v.MAYBE_TALK & {c["id"] for c in self.plan["clips"]})


class PickTest(unittest.TestCase):
    def rows(self):
        out = [{"id": f"m-{i}", "source": "ami", "kind": "short", "from_set": "quiet-only", "stretch": f"s{i // 2}", "judged": True,
                "voice_seconds": 2.0 if i < 100 else 0.0} for i in range(200)]
        kinds = ("white-noise-30db", "white-noise-45db", "white-noise-60db", "hum-50hz-30db", "hum-50hz-45db", "hum-50hz-60db", "silence")
        out += [{"id": f"{k}-{i}", "source": "made", "kind": k, "from_set": None, "judged": True, "voice_seconds": 0.0} for k in kinds for i in range(7)]
        return out

    def test_sixty_judged_clips_one_per_stretch_without_silence_or_possible_talk(self):
        rows = self.rows()
        rows[0]["id"] = sorted(v.MAYBE_TALK)[0]
        rows[2]["judged"] = False
        got = v.pick_clips(rows, lambda r: r["kind"] != "silence")
        self.assertEqual(len(got), 60)
        self.assertEqual(sum(r["source"] == "made" for r in got), 12)
        self.assertEqual(sum(r["source"] == "ami" and r["voice_seconds"] >= 1 for r in got), 30)
        self.assertEqual(len({r.get("stretch", r["id"]) for r in got}), 60)
        self.assertFalse({rows[0]["id"], rows[2]["id"]} & {r["id"] for r in got})
        self.assertNotIn("silence", {r["kind"] for r in got})
        self.assertEqual(got, v.pick_clips(rows, lambda r: r["kind"] != "silence"))

    def test_as_many_phrases_without_a_term_made_up_from_other_recordings_when_one_runs_short(self):
        cuts = [(i * 10000, i * 10000 + 5000) for i in range(10)]
        said = {"one": {"t": [1.0, 11.0, 21.0, 31.0, 41.0, 51.0, 61.0, 71.0]}, "two": {"t": [1.0]}}
        got = v.pick_phrases({"one": cuts, "two": cuts}, said, {"one": "en", "two": "en"})
        self.assertEqual(sum(p["has_term"] for p in got), 9)
        self.assertEqual(sum(not p["has_term"] for p in got), 9)
        self.assertEqual(sum(not p["has_term"] and p["meeting"] == "one" for p in got), 2)


class RunTest(Case):
    """run_plan and summarise against the fake server, on a made-up recording under a public id."""

    def setUp(self):
        super().setUp()
        reference = self.tmp / "ref.json"
        reference.write_text(json.dumps([{"start": 1.0, "end": 1.4, "text": "Zorblat", "speaker": "s"}]))
        self.rows = {ID: {"id": ID, "set": "tune-en", "language": "en", "reference": str(reference), "duration_s": 10}}
        self.lists = {ID: {"language": "en", "right": ["Zorblat"], "wrong": ["Quux"]}}
        self.plan = {"models": {"keyterms": MODELS["keyterms"]}, "phrases": [{"id": "p", "meeting": ID, "start_ms": 0, "end_ms": 2000}],
                     "clips": [{"id": "c", "list": ID}]}
        self.todo = [("p", ID, ID, lambda: SECOND, "en"), ("c", ID, ID, lambda: SECOND, "en")]

        def reply(request):
            listed = [p[3].decode() for p in request["parts"] if p[0] == "keyterms[]"]
            return 200, {"text": " ".join(listed) or "nothing", "usage": {"cost": 0.0001}}

        self.fake.default = reply

    def run_it(self):
        return v.run_plan(self.sender(), self.plan, self.lists, self.tmp / "replies", self.todo, lambda x: x, workers=1)

    def test_a_saved_reply_is_not_sent_again(self):
        self.assertEqual(self.run_it(), {"sent": 6, "kept": 0, "failed": 0})
        self.assertEqual(self.run_it(), {"sent": 0, "kept": 6, "failed": 0})
        self.assertEqual(len(self.fake.requests), 6)

    def test_a_failed_reply_is_sent_again_and_left_out_of_the_counts(self):
        self.fake.script = [404]
        self.assertEqual(self.run_it()["failed"], 1)
        got = v.summarise(self.plan, self.lists, self.tmp / "replies", self.rows, self.tmp)["keyterms"]
        self.assertEqual(got["left_out"], ["p"])
        self.assertEqual(self.run_it(), {"sent": 1, "kept": 5, "failed": 0})

    def test_counts_per_arm_from_the_replies(self):
        self.run_it()
        got = v.summarise(self.plan, self.lists, self.tmp / "replies", self.rows, self.tmp)["keyterms"]["arms"]
        pick = lambda arm: (got[arm]["right_list"]["all"], got[arm]["wrong_list"]["all"], got[arm]["clips_repeating"], got[arm]["words"][ID]["error"])
        self.assertEqual(pick("none"), ({"said": 1, "right": 0, "invented": 0}, {"said": 0, "right": 0, "invented": 0}, 0, 1.0))
        self.assertEqual(pick("right"), ({"said": 1, "right": 1, "invented": 0}, {"said": 0, "right": 0, "invented": 0}, 1, 0.0))
        self.assertEqual(pick("wrong"), ({"said": 1, "right": 0, "invented": 0}, {"said": 0, "right": 0, "invented": 1}, 1, 1.0))
        self.assertEqual(got["none"]["clips"], 1)

    def test_the_limit_stops_the_run(self):
        with self.assertRaises(v.LimitReached):
            v.run_plan(self.sender(limit=0.0025), self.plan, self.lists, self.tmp / "replies", self.todo, lambda x: x, workers=1)
        self.assertEqual(len(self.fake.requests), 2)


class CostTest(unittest.TestCase):
    def test_estimate_counts_requests_minutes_and_dollars(self):
        plan = {"models": {"prompt": MODELS["prompt"], "keyterms": {**MODELS["keyterms"], "list_surcharge": 0.5}},
                "phrases": [{"start_ms": 0, "end_ms": 4000}], "clips": [{"seconds": 20.0}]}
        got = v.estimate(plan)
        self.assertEqual(got["total"]["requests"], 12)
        self.assertAlmostEqual(got["prompt"]["audio_min"], 1.2)
        self.assertAlmostEqual(got["prompt"]["list_usd"], 0.072)
        self.assertAlmostEqual(got["prompt"]["worst_usd"], 3 * (10 + 20) * 0.001)
        self.assertAlmostEqual(got["keyterms"]["worst_usd"], 24 * 0.001 * 4)


if __name__ == "__main__":
    unittest.main()
