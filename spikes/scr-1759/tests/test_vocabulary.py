"""SCR-1786. Classes ending in OnHost need the public recordings and their references; the rest need no recording and no model."""
import base64
import contextlib
import fcntl
import hashlib
import http.client
import io
import json
import re
import subprocess
import sys
import tempfile
import threading
import time
import traceback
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


    def test_a_key_an_http_library_would_quote_is_refused_without_quoting_it(self):
        for key in (KEY + "\n", KEY + "\r\n", "sk-test 0123456789", "sk-test\t0123456789", "sk-test-\x7f0123456789",
                    "sk-test-é0123456789", " " + KEY, ""):
            with self.subTest(repr(key)), self.assertRaises(ValueError) as raised:
                self.sender(key=key)
            shown = "".join(traceback.format_exception(raised.exception))
            self.assertNotIn("0123456789", shown)
        self.assertEqual(self.fake.connections, 0)

    def test_an_error_from_the_http_library_never_carries_the_key(self):
        def refuse(connection, method, url, body=None, headers={}):
            raise ValueError(f"Invalid header value {headers['Authorization']!r}")

        sender = self.sender()
        with unittest.mock.patch.object(http.client.HTTPConnection, "request", refuse), self.assertRaises(v.RequestFailed) as raised:
            sender.send(ID, SECOND, ["en"], "keyterms")
        error = raised.exception
        self.assertIn("ValueError", str(error))  # the refusal above did happen
        self.assertEqual((error.__context__, error.__cause__), (None, None))
        self.assertNotIn(KEY, "".join(traceback.format_exception(error)) + repr(error))

    def test_a_reply_that_holds_the_key_is_not_kept(self):
        self.fake.script = [(200, {"text": f"you sent {KEY}"})]
        got = self.sender().send(ID, SECOND, ["en"], "keyterms")
        self.assertEqual((got["status"], got["kind"], got["text"]), ("failed", "BadResponse", None))


CHILD = """
import json, sys
import numpy as np
sys.path.insert(0, sys.argv[1])
import vocabulary as v
sender = v.Sender("sk-test", limit_usd=float(sys.argv[2]), ledger=sys.argv[3], models=json.loads(sys.argv[4]), base_url=sys.argv[5])
print("ready", flush=True)
sys.stdin.readline()
sent = 0
try:
    while True:
        sender.send("ES2004a", np.zeros(16000, np.float32), ["en"], "keyterms")
        sent += 1
except v.LimitReached:
    print(sent)
"""


class LimitTest(Case):
    def child(self, limit):
        process = subprocess.Popen([sys.executable, "-B", "-c", CHILD, str(HERE), str(limit), str(self.tmp / "ledger.jsonl"),
                                    json.dumps(MODELS), self.fake.url], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.addCleanup(process.communicate)
        self.addCleanup(process.kill)
        self.assertEqual(process.stdout.readline(), "ready\n")
        return process

    def booked(self):
        return sum(json.loads(x)["usd"] for x in (self.tmp / "ledger.jsonl").read_text().splitlines())

    def test_two_processes_on_one_ledger_never_pass_the_limit_together(self):
        def slowly(request):
            time.sleep(0.01)
            return 200, {"text": "a", "usage": {"cost": 0.0}}

        self.fake.default = slowly
        both = [self.child(0.0405), self.child(0.0405)]  # room for 40 requests of 0.001; both are ready before either sends
        for process in both:
            process.stdin.write("go\n")
            process.stdin.flush()
        sent = [int(process.communicate(timeout=60)[0]) for process in both]
        self.assertEqual((sum(sent), len(self.fake.requests)), (40, 40), sent)
        self.assertLessEqual(self.booked(), 0.0405)

    def test_the_ledger_is_locked_while_it_is_added_up_and_booked(self):
        sender = self.sender()
        done = threading.Thread(target=sender.send, args=(ID, SECOND, ["en"], "keyterms"), daemon=True)
        with open(self.tmp / "ledger.jsonl", "a") as held:
            fcntl.flock(held, fcntl.LOCK_EX)
            done.start()
            done.join(0.5)
            self.assertEqual((done.is_alive(), len(self.fake.requests)), (True, 0))
        done.join(10)
        self.assertEqual((done.is_alive(), len(self.fake.requests)), (False, 1))

    def test_a_run_killed_before_the_reply_leaves_the_reservation_booked(self):
        self.fake.script = ["hang"]
        process = self.child(1.0)
        process.stdin.write("go\n")
        process.stdin.flush()
        for _ in range(200):
            if self.fake.requests:
                break
            time.sleep(0.05)
        process.kill()
        process.wait(10)
        self.assertEqual(len(self.fake.requests), 1)
        self.assertAlmostEqual(self.booked(), 0.001)
        with self.assertRaises(v.LimitReached):
            self.sender(limit=0.0015).send(ID, SECOND, ["en"], "keyterms")

    def test_a_cheaper_reported_cost_leaves_the_reservation(self):
        self.fake.script = [(200, {"text": "a", "usage": {"cost": 0.0001}})]
        self.sender().send(ID, SECOND, ["en"], "keyterms")
        self.assertAlmostEqual(self.booked(), 0.001)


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


    def test_a_plan_that_names_another_recording_is_refused_before_a_connection(self):
        good = {"phrases": [{"meeting": ID}], "clips": [{"meeting": "EN2001a", "list": ID}]}
        v.check_plan(good)
        with unittest.mock.patch.object(v, "load_plan", lambda: {"clip_meetings": ["ES2011a", "IB4001"]}):  # a saved plan widens nothing
            for meeting in ("ES2011a", "TS3004b", "Hijack_S001_T057", "IB4001", "Hijack_S004_T029", "H1602", "A"):
                bad = [{**good, "phrases": [{"meeting": meeting}]}, {**good, "clips": [{"meeting": meeting, "list": ID}]},
                       {**good, "clips": [{"meeting": "EN2001a", "list": meeting}]}]
                for plan in bad:
                    with self.subTest(meeting), self.assertRaises(v.NotPublic):
                        v.run_plan(self.sender(), {**plan, "models": {"keyterms": {}}}, {}, self.tmp / "r", [], lambda x: x)
                with self.subTest(meeting), self.assertRaises(v.NotPublic):
                    self.sender().send(meeting, SECOND, ["en"], "keyterms")
                todo = [("p", meeting, ID, lambda: SECOND, "en")]
                with self.subTest(meeting), self.assertRaises(v.NotPublic):
                    v.run_plan(self.sender(), {**good, "models": {"keyterms": {}}}, {}, self.tmp / "r", todo, lambda x: x)
        self.assertEqual(self.fake.connections, 0)

    def test_the_fixed_list_is_the_13_recordings_and_nothing_new_or_locked(self):
        self.assertEqual(sorted(v.RECORDINGS), sorted(i for s in v.PUBLIC_SETS for i in v.sets.SETS[s]))
        self.assertEqual(len(v.RECORDINGS), 13)
        other = {i for s, ids in v.sets.SETS.items() if s.startswith(("new-", "reserve-")) for i in ids} | v.INTERNAL
        self.assertFalse(other & v.public_meetings())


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
            # A Latin term is a whole word, in Thai text too.
            "th latin inside a longer word": (self.one("ข้าว riceberry", "RICE", reference=[{"start": 10, "end": 11, "text": "RICE"}], language="th"), (1, 0, 0)),
            "th latin against thai letters": (self.one("กินriceกัน", "RICE", reference=[{"start": 10, "end": 11, "text": "กินRICE กัน"}], language="th"), (1, 1, 0)),
            "th latin said only as a longer word": (self.one("rice", "RICE", reference=[{"start": 10, "end": 11, "text": "RICEBERRY"}], language="th"), (0, 0, 1)),
        }
        for name, (got, want) in cases.items():
            with self.subTest(name):
                self.assertEqual(got, want)

    def test_a_term_is_placed_by_where_it_sits_in_its_entry(self):
        reference = [{"start": 0.0, "end": 10.0, "text": "one two three four Zorblat"}]
        self.assertAlmostEqual(v.occurrences(reference, "Zorblat", "en")[0], 9.0)


def entries(text):
    return [{"start": i, "end": i + 0.5, "text": w} for i, w in enumerate(text.split())]


class ListRulesTest(unittest.TestCase):
    """The rules on made-up references and a made-up corpus."""

    def setUp(self):
        names = lambda prefix: " ".join(f"{prefix}{c}ble" for c in "abcdefghijkl")
        self.references = {r: entries(f"the common table {names(r[-1] * 3)} Zed{r[-1]} um okay") for r in ("x-a", "x-b", "x-c")}
        self.references["x-a"] += entries("Burnt However twice thrice L_C_D_")
        # "twice" is in two meetings outside x, "thrice" in three; x's own series does not count. "Burnt" only ever starts a
        # sentence. "However" is written in lower case somewhere. "Zeda" is a name in many meetings, L_C_D_ letters in many.
        self.corpus = {
            "x-a": "We met Zeda . Burnt out", "x-b": "so twice thrice", "x-c": "so twice thrice",
            "ma": "the common table , however , twice thrice with Zeda and L_C_D_", "mb": "common table twice thrice Zeda L_C_D_",
            "nc": "common table thrice Zeda L_C_D_", "nd": "Burnt Zeda L_C_D_",
        }
        self.lists = v.build_lists(self.references, {r: "en" for r in self.references}, None, self.corpus, {})

    def test_only_words_rare_in_the_other_recordings_are_listed(self):
        one = self.lists["x-a"]
        right, classes = one["right"], one["classes"]
        for word in ("common", "table", "thrice", "um", "okay", "the"):
            self.assertNotIn(word, right)
        self.assertEqual((classes["Zeda"], classes["LCD"], classes["twice"], classes["Burnt"], classes["However"]),
                         ("name", "spelled", "other", "other", "other"))
        self.assertEqual(set(right[:2]), {"Zeda", "LCD"})  # names and spelled letters first
        for term in right:
            self.assertTrue(v.occurrences(self.references["x-a"], term, "en"), term)

    def test_a_word_only_ever_seen_starting_a_sentence_is_no_name(self):
        for text, kind in (("out . Burnt out", "other"), ("a Burnt end", "name"), ("a Burnt end . burnt", "other")):
            got = v.english_candidates({"x-a": entries("Burnt")}, {}, {"x-a": text})["x-a"]
            self.assertEqual(got, [("Burnt", kind)], text)

    def test_wrong_list_is_wrong(self):
        names = lambda prefix, n: [f"{prefix}{c}ble" for c in "abcdefghijklmnopqrst"[:n]]
        shared = names("Sss", 10)  # names two recordings say: both may list them, so each is in the other's pool
        references = {"x-a": entries(" ".join(names("Aaa", 5) + shared)), "x-b": entries(" ".join(names("Bbb", 5) + shared)),
                      "x-c": entries(" ".join(names("Ccc", 15)))}
        lists = v.build_lists(references, {r: "en" for r in references}, None, {}, {})
        self.assertLessEqual(set(shared), set(lists["x-b"]["right"]))  # there is something to filter out
        for rec, one in lists.items():
            self.assertEqual(len(one["wrong"]), len(one["right"]))
            self.assertEqual([t for t in one["wrong"] if v.occurrences(references[rec], t, "en")], [])
            self.assertLessEqual(set(one["wrong"]), set(one["classes"]))

    def test_a_token_limit_skips_terms(self):
        ranks = {bytes([b]): b for b in range(256)}  # one token a byte
        self.assertEqual(v.whisper_token_count("ab, cd", ranks), 6)
        references = {r: ref[:16] for r, ref in self.references.items()}  # the same shape in each: 12 names and Zed
        languages = {r: "en" for r in references}
        full = v.build_lists(references, languages, None, self.corpus, {})
        with unittest.mock.patch.object(v, "PROMPT_TOKENS", 90):
            short = v.build_lists(references, languages, ranks, self.corpus, {})
        for rec, one in short.items():
            self.assertLess(len(one["right"]), len(full[rec]["right"]))
            self.assertLessEqual(v.whisper_token_count(v.prompt_of(one["right"]), ranks), 90)
            self.assertLessEqual(v.whisper_token_count(v.prompt_of(one["wrong"]), ranks), 90)

    def test_a_long_term_that_leaves_no_room_for_the_rest_is_passed_over(self):
        ranks = {bytes([b]): b for b in range(256)}
        pool = ["L" * 40] + [f"a{c}" for c in "abcdefghij"]
        with unittest.mock.patch.object(v, "PROMPT_TOKENS", 60):
            self.assertEqual(v.draw(pool, 10, ranks), pool[1:])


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

    def test_the_english_lists_follow_the_rule_on_the_annotations(self):
        corpus = v.ami_corpus()
        self.assertGreater(len(corpus), 100)
        self.assertFalse({"ES2011a", "IB4001", "TS3004b"} & set(corpus))
        english = {r: one for r, one in self.lists.items() if one["language"] == "en"}
        lower, meetings = set(), {}
        for meeting, text in corpus.items():
            for w, _ in v._in_sentences(text):
                meetings.setdefault(w.casefold(), set()).add(meeting)
                if w[0].islower():
                    lower.add(w.casefold())
        for word in ("however", "therefore", "whereas", "excuse", "left", "water"):
            self.assertIn(word, lower)
        for rec, one in english.items():
            for term in one["right"]:
                key, kind = term.casefold(), one["classes"][term]
                with self.subTest(rec=rec, term=term):
                    if kind == "name":
                        self.assertNotIn(key, lower)
                    elif kind == "other":
                        self.assertLessEqual(sum(v.series(m) != v.series(rec) for m in meetings.get(key, ())), 2)

    def test_the_classes_fit_the_script(self):
        for rec, one in self.lists.items():
            for term in one["right"] + one["wrong"]:
                allowed = ("name", "spelled", "other") if one["language"] == "en" else ("latin",) if term.isascii() else ("thai",)
                self.assertIn(one["classes"][term], allowed, (rec, term))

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
        v.check_plan(self.plan)
        self.assertEqual(len(self.plan["clips"]), 75)
        self.assertFalse(v.MAYBE_TALK & {c["id"] for c in self.plan["clips"]})
        self.assertEqual(self.plan["models"], v.MODELS)

    def test_every_quiet_clip_comes_from_a_meeting_on_the_fixed_list(self):
        found = {r["from_meeting"] for r in v.quiet_rows() if r["source"] == "ami"}
        self.assertEqual(found, v.CLIP_MEETINGS)


class PickTest(unittest.TestCase):
    def rows(self):
        out = [{"id": f"m-{i}", "source": "ami", "kind": "short", "from_set": "quiet-only", "stretch": f"s{i // 2}", "judged": True,
                "voice_seconds": 2.0 if i < 100 else 0.0} for i in range(200)]
        kinds = ("white-noise-30db", "white-noise-45db", "white-noise-60db", "hum-50hz-30db", "hum-50hz-45db", "hum-50hz-60db", "silence")
        out += [{"id": f"{k}-{i}", "source": "made", "kind": k, "from_set": None, "judged": True, "voice_seconds": 0.0} for k in kinds for i in range(7)]
        return out

    def test_judged_clips_one_per_stretch_without_silence_or_possible_talk(self):
        rows = self.rows()
        rows[0]["id"] = sorted(v.MAYBE_TALK)[0]
        rows[2]["judged"] = False
        got = v.pick_clips(rows, lambda r: r["kind"] != "silence")
        self.assertEqual(len(got), 75)
        self.assertEqual(sum(r["source"] == "made" for r in got), 15)
        self.assertEqual(sum(r["source"] == "ami" and r["voice_seconds"] >= 1 for r in got), 38)
        self.assertEqual(len({r.get("stretch", r["id"]) for r in got}), 75)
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
        self.lists = {ID: {"language": "en", "right": ["Zorblat"], "wrong": ["Quux"], "classes": {"Zorblat": "name", "Quux": "other"}}}
        self.plan = {"models": {"keyterms": MODELS["keyterms"]}, "phrases": [{"id": "p", "meeting": ID, "start_ms": 0, "end_ms": 2000}],
                     "clips": [{"id": "c", "meeting": ID, "list": ID}]}
        self.todo = [("p", ID, ID, lambda: SECOND, "en"), ("c", ID, ID, lambda: SECOND, "en")]

        def reply(request):
            listed = [p[3].decode() for p in request["parts"] if p[0] == "keyterms[]"]
            return 200, {"text": " ".join(listed) or "nothing", "usage": {"cost": 0.0001}}

        self.fake.default = reply

    def run_it(self):
        return v.run_plan(self.sender(), self.plan, self.lists, self.tmp / "replies", self.todo, lambda x: x, workers=1)

    def test_a_saved_reply_is_not_sent_again(self):
        self.assertEqual(self.run_it(), {"sent": 6, "kept": 0, "failed": 0, "stopped": []})
        self.assertEqual(self.run_it(), {"sent": 0, "kept": 6, "failed": 0, "stopped": []})
        self.assertEqual(len(self.fake.requests), 6)

    def test_a_failed_reply_is_sent_again_and_left_out_of_the_counts(self):
        self.fake.script = [404]
        self.assertEqual(self.run_it()["failed"], 1)
        got = v.summarise(self.plan, self.lists, self.tmp / "replies", self.rows, self.tmp)["keyterms"]
        self.assertEqual(len(got["left_out"]), 1)
        self.assertEqual(self.run_it(), {"sent": 1, "kept": 5, "failed": 0, "stopped": []})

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


class StopAndOrderTest(Case):
    def plan_of(self, n, models):
        plan = {"models": {m: MODELS[m] for m in models}, "phrases": [{"meeting": ID}] * n, "clips": []}
        self.loaded = []
        load = lambda i: lambda: (self.loaded.append(i), SECOND)[1]
        todo = [(f"p{i:02}", ID, ID, load(f"p{i:02}"), "en") for i in range(n)]
        lists = {ID: {"right": ["Zorblat"], "wrong": ["Quux"]}}
        return lambda workers=1: v.run_plan(self.sender(), plan, lists, self.tmp / "replies", todo, lambda x: x, workers=workers)

    def test_repeated_429_or_404_answers_stop_that_model_and_it_goes_on_later(self):
        for status in (429, 404):
            with self.subTest(status):
                self.fake.requests.clear()
                self.fake.default = lambda request: (status, {})
                run = self.plan_of(20, ["keyterms"])
                got = run()
                self.assertEqual(got["stopped"], ["keyterms"])
                # One arm's fifth refusal comes with the fifth item: four items of three lists, and at most three of the fifth.
                self.assertTrue(13 <= len(self.fake.requests) <= 15, len(self.fake.requests))
        self.fake.default = lambda request: (200, {"text": "a"})
        self.assertEqual(run(), {"sent": 60, "kept": 0, "failed": 0, "stopped": []})

    def test_lists_refused_between_good_replies_still_stop_the_model_and_the_other_goes_on(self):
        def reply(request):
            fields = {p[0]: p[3] for p in request["parts"]}
            return (404, {}) if fields["model"] == b"v/keyterms" and "keyterms[]" in fields else (200, {"text": "a"})

        self.fake.default = reply
        got = self.plan_of(20, ["keyterms", "neither"])()
        self.assertEqual(got["stopped"], ["keyterms"])
        models = [next(p[3] for p in r["parts"] if p[0] == "model") for r in self.fake.requests]
        self.assertEqual(models.count(b"v/neither"), 60)
        self.assertLess(models.count(b"v/keyterms"), 25)

    def test_a_refusal_now_and_then_does_not_stop_the_model(self):
        self.fake.default = lambda request: (429 if len(self.fake.requests) % 4 == 0 else 200, {"text": "a"})
        got = self.plan_of(40, ["keyterms"])()  # 30 refusals, ten or so for each arm, far more than the number that stops one
        self.assertEqual((got["stopped"], got["sent"], got["failed"]), ([], 120, 30))

    def test_the_order_is_mixed_and_the_three_lists_of_one_phrase_stay_together(self):
        todo = [(f"r{r}-p{i}", ID) for r in range(3) for i in range(10)] + [(f"clip{i}", ID) for i in range(10)]
        jobs = v.jobs_of(todo, ["keyterms", "prompt"])
        self.assertEqual(len(jobs), 40 * 2 * 3)
        self.assertEqual(jobs, v.jobs_of(todo, ["keyterms", "prompt"]))
        triples = [jobs[i:i + 3] for i in range(0, len(jobs), 3)]
        for triple in triples:
            self.assertEqual((len({(j[0], j[1]) for j in triple}), sorted(j[2] for j in triple)), (1, sorted(v.ARMS)))
        self.assertGreater(len({tuple(j[2] for j in t) for t in triples}), 3)  # the lists come in mixed order
        self.assertEqual({t[0][1] for t in triples[::2]}, {"keyterms", "prompt"})  # and so do the models
        for first in (triples[:20], triples[-20:]):  # any stretch holds several recordings and clips
            kinds = {j[0][0].split("-")[0].rstrip("0123456789") + j[0][0].split("-")[0][-1:] * ("-" in j[0][0]) for t in first for j in t}
            self.assertTrue({"r0", "r1", "r2", "clip"} <= kinds, kinds)

    def test_the_run_sends_in_that_order(self):
        run = self.plan_of(10, ["keyterms"])
        run()
        want = [job[0][0] for job in v.jobs_of([(f"p{i:02}",) for i in range(10)], ["keyterms"])]
        self.assertEqual(self.loaded, want)
        self.assertNotEqual(self.loaded, sorted(self.loaded))


class ResultTest(Case):
    """summarise on a made-up Thai recording under a public id, with a Thai term and a Latin one."""

    def setUp(self):
        super().setUp()
        rec = self.rec = "Hijack_S011_T051"
        reference = self.tmp / "ref.json"
        reference.write_text(json.dumps([{"start": 1.0, "end": 1.6, "text": "ข้าวมันไก่ CHECK", "speaker": "s"}]))
        self.rows = {rec: {"id": rec, "set": "tune-th", "language": "th", "reference": str(reference), "duration_s": 10}}
        self.lists = {rec: {"language": "th", "right": ["ข้าวมันไก่", "CHECK"], "wrong": ["สวัสดี", "MENU"],
                            "classes": {"ข้าวมันไก่": "thai", "CHECK": "latin", "สวัสดี": "thai", "MENU": "latin"}}}
        self.plan = {"models": {m: MODELS[m] for m in ("keyterms", "prompt", "neither")},
                     "phrases": [{"id": "p", "meeting": rec, "start_ms": 0, "end_ms": 2000}], "clips": []}
        self.todo = [("p", rec, rec, lambda: SECOND, "th")]

    def results(self, reply):
        self.fake.default = reply
        v.run_plan(self.sender(), self.plan, self.lists, self.tmp / "replies", self.todo, lambda x: x, workers=1)
        return v.summarise(self.plan, self.lists, self.tmp / "replies", self.rows, self.tmp)

    def test_the_judged_figure_leaves_latin_terms_out_and_shows_each_class_and_the_control(self):
        def reply(request):
            fields = {p[0]: p[3].decode() for p in request["parts"] if p[0] != "file"}
            listed = "keyterms[]" in fields or "prompt" in fields
            if fields["model"] == "v/keyterms":
                return 200, {"text": "ข้าวมันไก่ check" if listed else ""}
            return 200, {"text": "check" if fields["model"] == "v/prompt" and listed else ""}

        got = self.results(reply)
        self.assertEqual([got[m]["role"] for m in got], ["verdict", "second", "control"])
        key, prompt = got["keyterms"], got["prompt"]
        self.assertEqual((key["judged"]["said"], key["judged"]["gain_points"]), (1, 100.0))
        self.assertEqual({c: (f["said"], f["gain_points"]) for c, f in key["classes"].items()},
                         {"names": (0, None), "other-english": (0, None), "thai": (1, 100.0), "latin": (1, 100.0)})
        self.assertEqual((prompt["judged"]["gain_points"], prompt["classes"]["latin"]["gain_points"]), (0.0, 100.0))
        self.assertEqual(key["control"], {"model": "neither", "judged": got["neither"]["judged"]})
        self.assertEqual(key["invented_listed_more"], 0)

    def test_a_model_that_refuses_every_list_is_not_tested(self):
        def reply(request):
            fields = {p[0]: p[3].decode() for p in request["parts"] if p[0] != "file"}
            refuses = fields["model"] in ("v/keyterms", "v/neither") and ("keyterms[]" in fields or "prompt" in fields)
            return (400, {}) if refuses else (200, {"text": "a"})

        got = self.results(reply)
        self.assertEqual((got["keyterms"]["result"], got["keyterms"]["refused"]), ("not tested", 2))
        self.assertFalse({"judged", "classes", "arms", "invented_listed_more"} & set(got["keyterms"]))
        self.assertEqual((got["prompt"]["result"], got["prompt"]["judged"]["gain_points"]), ("tested", 0.0))
        self.assertEqual(got["neither"]["result"], "tested")  # the control takes no list, so a refusal costs it nothing

    def test_a_model_with_nothing_to_compare_is_not_tested(self):
        got = self.results(lambda request: (500, {}))
        self.assertEqual({one["result"] for one in got.values()}, {"not tested"})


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
