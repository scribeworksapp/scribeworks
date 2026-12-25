"""SCR-1784: the clean-up replies. All text here is made up; the OnHost class reads the real run and prints counts only."""
import json
import os
import sys
import tempfile
import threading
import unittest
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))

import cleanup_replies as c  # noqa: E402

K12 = {"id", "meeting", "set", "language", "mode", "model", "raw", "clean"}
NO_INTERNAL = ([], [], [])


def line(at, text):
    return {"start": float(at), "end": float(at) + 1.0, "text": text, "speaker": 0}


def fake_load(count=6, absent=()):
    """Saved runs with `count` lines of each model's own, one line without a word, and one that both models heard the same."""
    def load(meeting, model):
        if (meeting, model) in absent:
            return None
        lines = [line(2 * i, f"made up {meeting} {model} words {i}") for i in range(count)]
        lines.append(line(100, " ... "))
        lines.append(line(200, "Same here." if model == "whisper-small" else "same, here"))
        return {"lines": lines}
    return load


def fake_prompt(parts):
    return [{"id": p["id"], "messages": [{"role": "system", "content": p["mode"]},
                                         {"role": "user", "content": "\n".join(f"[{x['index']}] {x['text']}" for x in p["lines"])}]}
            for p in parts]


def echo(url, messages, meetings, max_tokens):
    return messages[1]["content"], "stop"


def no_server(url, messages, meetings):
    return 512


def run(folder, ask=echo, load=None, **kwargs):
    kwargs.setdefault("say", lambda _: None)
    kwargs.setdefault("more_coming", lambda: False)
    kwargs.setdefault("cap", no_server)
    c.run_jobs(folder, NO_INTERNAL, ask=ask, url="http://127.0.0.1:1/x", load=load or fake_load(), prompt=fake_prompt, **kwargs)


def pairs_in(folder):
    return [json.loads(x) for x in (folder / "pairs.jsonl").read_text().splitlines()]


def counts_in(folder):
    return json.loads((folder / "counts.json").read_text())


class Temp(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)


class Pairs(Temp):
    def test_pairs_are_complete(self):
        asked = []

        def skips_the_first_line(url, messages, meetings, max_tokens):
            lines = messages[1]["content"].split("\n")
            asked.extend(lines)
            return "\n".join(x + " clean" for x in (lines[1:] if len(lines) > 1 else lines)), "stop"

        with mock.patch.object(c, "PART_TOKENS", 60):
            run(self.folder, ask=skips_the_first_line)
        pairs, jobs = pairs_in(self.folder), counts_in(self.folder)["jobs"]
        self.assertTrue(pairs)
        for p in pairs:
            self.assertEqual(set(p), K12)
            self.assertEqual(p["clean"], p["raw"] + " clean")
        missing = sum(j["missing"] for j in jobs.values())
        self.assertGreater(missing, 0)
        self.assertEqual(len(pairs) + missing, len(asked))
        self.assertEqual(len({p["id"] for p in pairs}), len(pairs))

    def test_nothing_was_checked(self):
        loop = "and so and so and so " * 40

        def loops(url, messages, meetings, max_tokens):
            return "\n".join(f"{x.split(' ')[0]} {loop}" for x in messages[1]["content"].split("\n")), "stop"

        run(self.folder, ask=loops)
        pairs = pairs_in(self.folder)
        self.assertTrue(pairs)
        self.assertEqual({p["clean"] for p in pairs}, {loop.strip()})

    def test_an_unreadable_reply_is_tried_three_times_then_counted_as_failed(self):
        calls = Counter()

        def nonsense_for_one_meeting(url, messages, meetings, max_tokens):
            calls[messages[0]["content"], messages[1]["content"]] += 1
            return ("I cannot help with that." if meetings == ["ES2011a"] else messages[1]["content"]), "stop"

        run(self.folder, ask=nonsense_for_one_meeting)
        counts = counts_in(self.folder)
        bad = [r for r in counts["rows"] if r["meeting"] == "ES2011a"]
        self.assertEqual({n for (_, text), n in calls.items() if "ES2011a" in text}, {3})
        self.assertEqual({n for (_, text), n in calls.items() if "ES2011b" in text}, {1})
        for r in bad:
            self.assertEqual((r["failed"], r["paired"], r["missing"]), (r["picked"], 0, 0))
            self.assertEqual(r["unreadable"], 3 * r["failed_parts"])
            self.assertGreater(r["failed_parts"], 0)
        self.assertFalse([p for p in pairs_in(self.folder) if p["meeting"] == "ES2011a"])


class CutOff(Temp):
    def test_a_cut_off_reply_is_kept_and_not_tried_again(self):
        calls = Counter()

        def loops_for_two_meetings(url, messages, meetings, max_tokens):
            calls[messages[0]["content"], messages[1]["content"]] += 1
            lines = messages[1]["content"].split("\n")
            if meetings == ["ES2011a"]:  # one line read, then a loop up to the cap
                return f"{lines[0]} {'again ' * 50}", "length"
            if meetings == ["ES2011b"]:  # nothing readable at all
                return "again " * 50, "length"
            return messages[1]["content"], "stop"

        run(self.folder, ask=loops_for_two_meetings)
        run(self.folder, ask=loops_for_two_meetings)  # a restart does not ask again either
        self.assertEqual(set(calls.values()), {1})
        rows = c.read_rows(self.folder / "replies.jsonl")
        self.assertEqual({r["finish"] for r in rows if r["meeting"] == "ES2011b"}, {"length"})
        self.assertEqual({r["reply"] for r in rows if r["meeting"] == "ES2011b"}, {"again " * 50})
        counts = counts_in(self.folder)
        for r in counts["rows"]:
            if r["meeting"] in ("ES2011a", "ES2011b"):
                paired = r["cut_off_replies"] if r["meeting"] == "ES2011a" else 0
                self.assertEqual((r["paired"], r["cut_off"]), (paired, r["picked"] - paired))
                self.assertEqual((r["unreadable"], r["failed"], r["missing"]), (0, 0, 0))
                self.assertEqual(r["cut_off_replies"], r["replies"])
            else:
                self.assertEqual((r["cut_off"], r["cut_off_replies"]), (0, 0))
        cut = json.loads((self.folder / "cut-off.json").read_text())
        pairs = pairs_in(self.folder)
        self.assertTrue(cut)
        self.assertEqual(sorted(cut), sorted(p["id"] for p in pairs if p["meeting"] == "ES2011a"))
        self.assertTrue(all(p["clean"].endswith("again") and set(p) == K12 for p in pairs if p["id"] in cut))


class Continues(Temp):
    def test_continues(self):
        class Killed(Exception):
            pass

        first, second = [], []

        def dies_at_the_fourth(url, messages, meetings, max_tokens):
            if len(first) == 3:
                raise Killed
            first.append(json.dumps(messages))
            return messages[1]["content"], "stop"

        def records(url, messages, meetings, max_tokens):
            second.append(json.dumps(messages))
            return messages[1]["content"], "stop"

        with self.assertRaises(Killed):
            run(self.folder, ask=dies_at_the_fourth)
        self.assertEqual(len(c.read_rows(self.folder / "replies.jsonl")), 3)
        with (self.folder / "replies.jsonl").open("a") as f:
            f.write('{"key": "cut off')  # a kill in the middle of a write
        run(self.folder, ask=records)
        self.assertTrue(second)
        self.assertFalse(set(first) & set(second))
        whole = self.folder / "whole"
        run(whole)
        self.assertEqual(len(first) + len(second), len(c.read_rows(whole / "replies.jsonl")))
        self.assertEqual(sorted(p["id"] for p in pairs_in(self.folder)), sorted(p["id"] for p in pairs_in(whole)))


class Pick(Temp):
    JOB = next(j for j in c.JOBS if j["name"] == "new-en-light")

    def test_a_job_is_not_picked_while_one_run_is_missing(self):
        run(self.folder, load=fake_load(absent={("ES2011c", "whisper-small")}))
        counts = counts_in(self.folder)
        self.assertEqual(counts["jobs"]["new-en-light"]["picked"], 0)
        self.assertEqual(counts["jobs"]["new-en-light"]["runs_missing"], ["ES2011c:whisper-small"])
        self.assertGreater(counts["jobs"]["new-th-light"]["picked"], 0)

    def test_a_group_whose_runs_arrive_goes_first(self):
        absent = {("ES2011c", "whisper-small"), ("Hijack_S001_T057", "thai")}
        present, order = fake_load(), []

        def load(meeting, model):
            return None if (meeting, model) in absent else present(meeting, model)

        def ask(url, messages, meetings, max_tokens):
            order.append((meetings[0], messages[0]["content"]))
            absent.clear()  # the missing runs arrive during the first reply
            return messages[1]["content"], "stop"

        run(self.folder, ask=ask, load=load)
        rows = c.read_rows(self.folder / "replies.jsonl")
        self.assertEqual(rows[0]["job"], "choose-en-light")  # nothing of the first group was ready
        self.assertEqual([r["job"] for r in rows[1:5]], ["new-en-light", "new-th-light"] * 2)

    def test_lines_without_a_word_are_skipped_and_a_line_both_heard_is_counted_once(self):
        lines = [x for group in c.candidates(self.JOB, fake_load()).values() for x in group]
        self.assertFalse([x for x in lines if x["text"].strip() == "..."])
        same = Counter(x["meeting"] for x in lines if "ame" in x["text"] and "ere" in x["text"])
        self.assertEqual(set(same.values()), {1})
        self.assertEqual(len(same), len(c.sets.ids("new-en")))
        self.assertEqual(len(lines), len(same) * (2 * 6 + 1))

    def test_every_recording_and_model_gets_a_share_and_a_smaller_job_takes_the_first_lines(self):
        small = c.pick({**self.JOB, "target": 30}, fake_load(40))
        large = c.pick({**self.JOB, "target": 100}, fake_load(40))
        self.assertEqual(small, large[:30])
        share = Counter(x["meeting"] for x in large)
        self.assertEqual(set(share), set(c.sets.ids("new-en")))
        self.assertLessEqual(max(share.values()) - min(share.values()), 1)
        models = Counter((x["meeting"], x["model"]) for x in large)
        for meeting in share:
            self.assertLessEqual(abs(models[meeting, "parakeet"] - models[meeting, "whisper-small"]), 1)


class Memory(unittest.TestCase):
    def test_a_grown_container_is_stopped_between_parts_and_a_small_one_is_left(self):
        container = mock.Mock()
        c.keep_small(container, c.RECYCLE_GB, lambda _: None)
        container.stop.assert_not_called()
        c.keep_small(container, c.RECYCLE_GB + 0.01, lambda _: None)
        container.stop.assert_called_once_with()
        self.assertLess(c.RECYCLE_GB, c.MAX_CONTAINER_GB)


class Cut(Temp):
    def test_a_cut_job_is_never_asked_and_shows_its_whole_shortfall(self):
        run(self.folder)
        jobs = counts_in(self.folder)["jobs"]
        for name in ("new-th-verbatim", "new-th-polished"):
            self.assertEqual((jobs[name]["picked"], jobs[name]["shortfall"], jobs[name]["cut"]), (0, 200, True), name)
        self.assertFalse({r["job"] for r in c.read_rows(self.folder / "replies.jsonl")} & set(c.CUT))
        for name in ("new-en-light", "new-th-light", "new-en-verbatim"):  # and the others are asked
            self.assertGreater(jobs[name]["paired"], 0, name)
            self.assertFalse(jobs[name]["cut"], name)


class Server(BaseHTTPRequestHandler):
    hits: list = []
    bodies: list = []

    def do_POST(self):
        body_in = json.loads(self.rfile.read(int(self.headers["content-length"])))
        type(self).hits.append(self.path)
        type(self).bodies.append(body_in)
        if self.path == "/redirect":
            self.send_response(307)
            self.send_header("location", "/elsewhere")
            self.end_headers()
            return
        if self.path == "/tokenize":
            body = json.dumps({"tokens": list(range(len(body_in["content"])))}).encode()  # one token a letter, as Thai nearly is
        else:
            body = json.dumps({"choices": [{"message": {"content": "[1] ok"}, "finish_reason": "length"}]}).encode()
        self.send_response(200)
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


class Internal(Temp):
    MESSAGES = [{"role": "user", "content": "[1] made up"}]

    def server(self):
        Server.hits, Server.bodies = [], []
        server = ThreadingHTTPServer(("127.0.0.1", 0), Server)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return f"http://127.0.0.1:{server.server_address[1]}"

    def test_internal_lines_never_leave(self):
        with mock.patch.object(c.urllib.request, "build_opener") as opener:
            opener.return_value.open.side_effect = OSError("reached the network")
            for url in ("https://openrouter.ai/api/v1/chat/completions", "http://10.0.0.1:18091/v1", "http://127.0.0.1.example.com/v1"):
                for meetings in (["A"], ["H1701"], ["ES2011a", "B"], []):
                    with self.assertRaises(c.Refused):
                        c.send(url, self.MESSAGES, meetings, 512)
                    with self.assertRaises(c.Refused):
                        c.cap_for(url, self.MESSAGES, meetings)
            opener.assert_not_called()
            with self.assertRaisesRegex(OSError, "reached"):  # a public meeting does get to the network
                c.send("https://openrouter.ai/api/v1/chat/completions", self.MESSAGES, ["ES2011a"], 512)
        url = self.server()
        with mock.patch.dict(os.environ, {"http_proxy": "http://10.255.255.1:9", "no_proxy": ""}):
            self.assertEqual(c.send(url + "/v1", self.MESSAGES, ["A"], 512), ("[1] ok", "length"))
            with self.assertRaises(c.urllib.request.HTTPError):
                c.send(url + "/redirect", self.MESSAGES, ["A"], 512)
        self.assertEqual(Server.hits, ["/v1", "/redirect"])

    def test_the_cap_is_four_times_the_lines_tokens_with_a_floor_and_goes_with_the_request(self):
        url = self.server()
        for letters, cap in ((10, 512), (128, 512), (129, 516), (1000, 4000)):
            messages = [{"role": "system", "content": "s" * 5000}, {"role": "user", "content": "x" * letters}]
            self.assertEqual(c.cap_for(url + "/v1/chat/completions", messages, ["ES2011a"]), cap, letters)
        self.assertEqual(Server.hits[-1], "/tokenize")
        c.send(url + "/v1/chat/completions", self.MESSAGES, ["ES2011a"], 4000)
        self.assertEqual(Server.bodies[-1]["max_tokens"], 4000)

    def source(self, cached):
        source = self.folder / "old"
        (source / "pieces").mkdir(parents=True)
        for meeting in c.INTERNAL_MEETINGS:
            for model in c.INTERNAL_SPEECH_MODELS:
                pieces = [{"text": f"made up {meeting} {model}"}, {"text": ""}, {"text": "second made up"}]
                (source / "pieces" / f"{meeting}__{model}.json").write_text(json.dumps({"pieces": pieces}))
        # Fill the cache through llm.complete itself, answered by the server above, so the keys are its own.
        url = self.server()
        with mock.patch.object(c.llm, "CACHE", source / "llm-cache.sqlite"), \
                mock.patch.dict(c.llm.BACKENDS[c.BACKEND], {"url": url + "/v1"}), \
                mock.patch.object(c.llm.json, "load", return_value={"choices": [{"message": {"content": "[0] Cached."}}]}):
            for meeting, model in cached:
                c.llm.complete(c.BACKEND, c.llm.VERBATIM_SYSTEM, f"[0] made up {meeting} {model}\n[2] second made up")
        Server.hits.clear()
        # A request that leaks past the cache must land on this server, where it is seen.
        here = mock.patch.dict(c.llm.BACKENDS[c.BACKEND], {"url": url + "/leak"})
        here.start()
        self.addCleanup(here.stop)
        return source

    def test_internal_replies_come_from_a_copy_of_the_cache(self):
        everything = [(m, s) for m in c.INTERNAL_MEETINGS for s in c.INTERNAL_SPEECH_MODELS]
        source = self.source(everything)
        before = (source / "llm-cache.sqlite").read_bytes()
        pairs, lines, _ = c.internal_replies(source, self.folder / "out")
        self.assertEqual(len(pairs), len(everything))
        self.assertEqual({p["clean"] for p in pairs}, {"Cached."})
        self.assertEqual({p["set"] for p in pairs}, {"tune-internal", "check-internal"})
        self.assertEqual(Counter(x["state"] for x in lines), {"paired": len(everything), "missing": len(everything)})
        self.assertEqual((source / "llm-cache.sqlite").read_bytes(), before)
        self.assertEqual(Server.hits, [])

    def test_an_internal_request_that_is_not_cached_stops_without_being_sent(self):
        source = self.source([("A", "parakeet")])
        with self.assertRaisesRegex(c.NotCached, r"A whisper-small part 0 \(2 lines\)"):
            c.internal_replies(source, self.folder / "out")
        self.assertEqual(Server.hits, [])


class CountsOnHost(unittest.TestCase):
    """test_counts: the table of the brief, or the shortfall by language and mode, from the real run."""

    def test_counts(self):
        folder = c.out_dir()
        counts, pairs = counts_in(folder), pairs_in(folder)
        made = Counter((p["set"], p["mode"]) for p in pairs)
        for job in c.JOBS:
            got = counts["jobs"][job["name"]]
            if job["name"] in c.CUT:
                self.assertEqual((got["picked"], got["shortfall"]), (0, job["target"]), job["name"])
                continue
            self.assertEqual(c.missing_runs(job), [], job["name"])
            expected = min(job["target"], sum(map(len, c.candidates(job).values())))
            self.assertEqual(got["picked"], expected, job["name"])
            self.assertEqual(got["pending"], 0, job["name"])
            self.assertEqual(sum(made[s, job["mode"]] for s in job["sets"]), got["paired"], job["name"])
            self.assertEqual(sum(got[s] for s in ("paired", "missing", "failed", "cut_off", "shortfall")), job["target"], job["name"])
        internal = counts["jobs"]["internal"]
        self.assertEqual(sum(made[s, "Verbatim"] for s in ("tune-internal", "check-internal")), internal["paired"])
        self.assertGreater(internal["paired"], 0)
        self.assertEqual(internal["pending"], 0)
        for p in pairs:
            self.assertTrue(set(p) == K12 and p["raw"].strip() and p["clean"].strip(), p["id"])


if __name__ == "__main__":
    unittest.main()
