"""Tests for listen.py (K10). They use the made-up recording in fixtures/ and a temporary run folder; no model and no internal recording."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import urllib.request
from pathlib import Path
from unittest import mock

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT.parent / "scr-1355"))
import common  # noqa: E402
import listen  # noqa: E402
import sets  # noqa: E402

FIXTURE = ROOT / "fixtures" / "meeting"
IMAGE = "34965e19dd71"


def row():
    return {"id": "fixture", "set": "tune-en", "language": "en", "audio": str(FIXTURE / "audio.wav"), "reference": str(FIXTURE / "reference.json"),
            "rttm": str(FIXTURE / "reference.rttm"), "duration_s": 60.0, "speakers": 2, "group": "g", "heard_before": False}


def item(id_="i1", start=9.5, end=15.0, **extra):
    return {"id": id_, "meeting": "fixture", "start": start, "end": end, "question": "Is this line real?", "kind": "test", **extra}


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="scr1767-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        for patch in (mock.patch.object(sets, "RUN", self.tmp / "run"),
                      mock.patch.dict(sets.SETS, {"tune-en": ["fixture"]}, clear=True),
                      mock.patch.object(sets, "recordings", lambda name: [row(), dict(row(), id="fixture2")])):
            patch.start()
            self.addCleanup(patch.stop)


def preset(page_text):
    """The answers the built page starts with: {topic: {id: label}}."""
    import re
    return json.loads(re.search(r"const PRESET = (.*?);\n", page_text, re.S).group(1))


def given(*pairs):
    """An answers file as the page downloads it: {topic: {id: {label, fp}}} from (topic, item, label)."""
    out = {}
    for topic, it, label in pairs:
        out.setdefault(topic, {})[it["id"]] = {"label": label, "fp": listen.fingerprint(it)}
    return out


class LabelsRoundTrip(Base):
    def imp(self, data):
        f = self.tmp / "labels.json"
        f.write_text(json.dumps(data))
        return listen.import_labels(f)

    def test_labels_round_trip(self):
        a, b = item("a"), item("b", 17, 24)
        listen.add("t1", [a, b])
        self.assertEqual(listen.labels("t1"), {})  # before any import it is empty
        self.assertEqual(self.imp(given(("t1", a, "real"), ("t1", b, "made-up"))), {"imported": {"t1": 2}, "stale": []})
        self.assertEqual(listen.labels("t1"), {"a": "real", "b": "made-up"})  # K10 shape: plain labels

    def test_unknown_ids_are_refused_and_nothing_is_imported(self):
        a = item("a")
        listen.add("t1", [a])
        good = given(("t1", a, "real"))["t1"]["a"]
        for bad in ({"t1": {"a": good, "zzz": good}}, {"other": {"a": good}}, {"t1": {"a": {"label": "maybe", "fp": good["fp"]}}}, {"t1": {"a": {"label": "real"}}}):
            with self.assertRaises(listen.UnknownIds) as e:
                self.imp(bad)
            self.assertIn("nothing imported", str(e.exception))
            self.assertEqual(listen.labels("t1"), {})  # the good id in the same file was not taken either

    def test_the_page_carries_imported_answers(self):
        a = item("a")
        listen.add("t1", [a])
        self.imp(given(("t1", a, "cant-tell")))
        self.assertEqual(preset((listen.folder() / "index.html").read_text()), {"t1": {"a": "cant-tell"}})

    def test_an_old_file_does_not_bring_an_answer_back(self):
        a, b = item("a", text="first"), item("b", 17, 24)
        listen.add("t1", [a, b])
        old = given(("t1", a, "real"), ("t1", b, "made-up"))
        listen.add("t1", [item("a", text="second"), b])  # a changed
        r = self.imp(old)
        self.assertEqual(r, {"imported": {"t1": 1}, "stale": [["t1", "a"]]})  # named by topic and id, and b was still taken
        self.assertEqual(listen.labels("t1"), {"b": "made-up"})

    def test_an_answer_in_the_old_shape_has_no_fingerprint_and_is_skipped(self):
        listen.add("t1", [item("a")])
        self.assertEqual(self.imp({"t1": {"a": "real"}}), {"imported": {}, "stale": [["t1", "a"]]})
        self.assertEqual(listen.labels("t1"), {})

    def test_the_command_line_names_the_skipped_answers(self):
        a = item("a")
        listen.add("t1", [a])
        f = self.tmp / "l.json"
        f.write_text(json.dumps({"t1": {"a": {"label": "real", "fp": "0" * 16}}}))
        import io
        from contextlib import redirect_stdout
        out = io.StringIO()
        with redirect_stdout(out):
            listen.main(["import", str(f)])
        self.assertIn("skipped t1/a", out.getvalue())


class AddingAgain(Base):
    def test_adding_again_keeps_answers(self):
        a, b = item("a"), item("b", 17, 24)
        listen.add("t1", [a, b])
        listen.import_labels(self.write(given(("t1", a, "real"))))
        listen.add("t1", [dict(a), item("c", 25, 31)])  # a again, the same
        self.assertEqual(listen.labels("t1"), {"a": "real"})
        ids = [i["id"] for i in json.loads((listen.folder() / "t1.json").read_text())]
        self.assertEqual(sorted(ids), ["a", "b", "c"])  # earlier items stay
        self.assertEqual(preset((listen.folder() / "index.html").read_text()), {"t1": {"a": "real"}})

    def write(self, data):
        f = self.tmp / "l.json"
        f.write_text(json.dumps(data))
        return f

    def test_a_changed_item_loses_its_answer(self):
        a = item("a", text="first")
        for name, changed in (("text", dict(a, text="second")), ("clean", dict(a, clean="x")), ("start", dict(a, start=10.0)), ("end", dict(a, end=16.0)),
                              ("question", dict(a, question="Another question?")), ("meeting", dict(a, meeting="fixture2"))):
            with self.subTest(name):
                listen.add("t1", [a])
                listen.import_labels(self.write(given(("t1", a, "real"))))
                self.assertEqual(listen.labels("t1"), {"a": "real"})
                with mock.patch.dict(sets.SETS, {"tune-en": ["fixture", "fixture2"]}):
                    listen.add("t1", [changed])
                self.assertEqual(listen.labels("t1"), {}, name)
                self.assertEqual(preset((listen.folder() / "index.html").read_text()), {"t1": {}}, name)  # the page asks again
                listen.add("t1", [a])  # put it back: the old answer is the item's again
                self.assertEqual(listen.labels("t1"), {"a": "real"})
                shutil.rmtree(listen.folder())

    def test_one_page_holds_every_topic(self):
        listen.add("t1", [item("a")])
        page = listen.add("t2", [item("a")])
        text = page.read_text()
        self.assertIn('"topic": "t1"', text)
        self.assertIn('"topic": "t2"', text)

    def test_the_template_in_git_holds_no_data(self):
        t = listen.TEMPLATE.read_text()
        self.assertIn("/*QUEUE*/[]/*END*/", t)
        self.assertNotIn("http", t.replace("http://localhost", ""))  # no outside script, font or link


class Writing(Base):
    def test_a_topic_named_like_an_answers_file_is_refused(self):
        with self.assertRaises(listen.BadItem) as e:
            listen.add("x.labels", [item("a")])
        self.assertIn("x.labels", str(e.exception))
        with self.assertRaises(listen.BadItem):
            listen.labels("x.labels")

    def test_pages_and_topic_files_are_written_by_rename(self):
        renamed = []
        real = Path.replace
        with mock.patch.object(Path, "replace", lambda self, target: (renamed.append(Path(target).name), real(self, target))[1]):
            listen.add("t1", [item("a")])
        self.assertIn("index.html", renamed)
        self.assertIn("t1.json", renamed)

    def test_two_writers_wait_for_each_other(self):
        import threading
        done = threading.Event()
        with listen._lock(False):
            t = threading.Thread(target=lambda: (listen.add("t1", [item("a")]), done.set()))
            t.start()
            self.assertFalse(done.wait(0.5))  # blocked while the lock is held
        self.assertTrue(done.wait(10))
        t.join()

    def test_adding_at_the_same_time_leaves_every_topic_on_the_page(self):
        import threading
        errors = []

        def go(n):
            try:
                listen.add(f"t{n}", [item("a")])
            except Exception as e:  # noqa: BLE001
                errors.append(e)
        threads = [threading.Thread(target=go, args=(n,)) for n in range(6)]
        [t.start() for t in threads]
        [t.join() for t in threads]
        self.assertEqual(errors, [])
        page = (listen.folder() / "index.html").read_text()
        for n in range(6):
            self.assertIn(f'"topic": "t{n}"', page)


class ReserveKeepsToItself(Base):
    def setUp(self):
        super().setUp()
        for patch in (mock.patch.dict(sets.SETS, {"reserve-en": ["rfix"]}), mock.patch.dict(os.environ, {"SCR1759_RESERVE": "1"}),
                      mock.patch.object(sets, "recordings", lambda name: [dict(row(), id="rfix" if name == "reserve-en" else "fixture", set=name)])):
            patch.start()
            self.addCleanup(patch.stop)

    def test_reserve_items_keep_everything_under_the_reserve_folder(self):
        r = dict(item("a"), meeting="rfix")
        page = listen.add("t1", [r])
        self.assertEqual(page, self.tmp / "run" / "reserve" / "listen" / "index.html")
        self.assertEqual(sorted(p.name for p in (self.tmp / "run").iterdir()), ["reserve"])  # nothing under <run>/listen, nothing else
        self.assertTrue((self.tmp / "run/reserve/listen/clips/t1/a.wav").exists())
        f = self.tmp / "l.json"
        f.write_text(json.dumps(given(("t1", r, "real"))))
        listen.import_labels(f)
        self.assertEqual(listen.labels("t1"), {"a": "real"})
        self.assertTrue((self.tmp / "run/reserve/listen/t1.labels.json").exists())
        self.assertFalse((self.tmp / "run" / "listen").exists())

    def test_reserve_and_other_items_do_not_share_a_topic(self):
        with self.assertRaises(listen.BadItem):
            listen.add("t1", [item("a"), dict(item("b"), meeting="rfix")])
        listen.add("t2", [item("a")])
        with self.assertRaises(listen.BadItem):
            listen.add("t2", [dict(item("b"), meeting="rfix")])


class ClipIsTheRightMoment(Base):
    def test_clip_is_the_right_moment(self):
        listen.add("t1", [item("a", 9.5, 15.0)])
        whole = common.load_audio(FIXTURE / "audio.wav")
        clip = common.load_audio(listen.folder() / "clips" / "t1" / "a.wav")
        a, b = int(7.5 * 16000), int(17.0 * 16000)
        self.assertEqual(clip.size, b - a)
        np.testing.assert_array_equal(clip, whole[a:b])

    def test_the_clip_stops_at_the_recording_edges(self):
        listen.add("t1", [item("a", 0.5, 59.0)])
        clip = common.load_audio(listen.folder() / "clips" / "t1" / "a.wav")
        np.testing.assert_array_equal(clip, common.load_audio(FIXTURE / "audio.wav"))

    def test_a_different_moment_is_a_different_clip(self):  # the test above would also pass if every clip were the whole file's start
        listen.add("t1", [item("a", 9.5, 15.0), item("b", 25, 31)])
        a = common.load_audio(listen.folder() / "clips" / "t1" / "a.wav")
        b = common.load_audio(listen.folder() / "clips" / "t1" / "b.wav")
        self.assertFalse(np.array_equal(a[: b.size], b[: a.size]))


class ErrorStates(Base):
    def test_an_item_outside_its_recording_is_refused_by_name(self):
        for start, end in ((50.0, 61.0), (-1.0, 3.0), (10.0, 10.0), (12.0, 11.0)):
            with self.assertRaises(listen.BadItem) as e:
                listen.add("t1", [item("late", start, end)])
            self.assertIn("t1/late", str(e.exception))
            self.assertIn("outside fixture", str(e.exception))
        self.assertFalse((listen.folder() / "t1.json").exists())

    def test_a_meeting_that_does_not_exist_is_refused_by_name(self):
        with self.assertRaises(listen.BadItem) as e:
            listen.add("t1", [dict(item("a"), meeting="NoSuchMeeting")])
        self.assertIn("NoSuchMeeting: no such meeting", str(e.exception))

    def test_one_bad_item_writes_nothing_for_the_good_ones(self):
        with self.assertRaises(listen.BadItem):
            listen.add("t1", [item("good"), item("bad", 50, 70)])
        self.assertFalse((listen.folder() / "clips" / "t1" / "good.wav").exists())

    def test_missing_and_odd_fields_are_refused(self):
        for bad in ({k: v for k, v in item().items() if k != "question"}, dict(item(), id="../x"), dict(item(), start="1"), dict(item(), words="x")):
            with self.assertRaises(listen.BadItem):
                listen.add("t1", [bad])


def quiet_row(id_="q1", seconds=4.0, from_set="tune-en", start=30.0):
    """A clip of the made-up recording, written where K11 puts clips."""
    import soundfile as sf
    audio = common.load_audio(FIXTURE / "audio.wav")[int(start * 16000):int((start + seconds) * 16000)]
    path = sets.RUN / "data" / "quiet" / f"{id_}.wav"
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(path, audio, 16000, subtype="PCM_16")
    return {"id": id_, "source": "ami", "kind": "short", "from_meeting": "fixture", "from_set": from_set, "start": start, "end": start + seconds,
            "seconds": seconds, "audio": str(path), "language": "en"}, audio


def write_quiet(*rows):
    p = sets.RUN / "data" / "quiet.jsonl"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text("".join(json.dumps(r) + "\n" for r in rows))


class QuietClips(Base):
    def test_a_quiet_clip_is_played_whole_and_says_where_it_came_from(self):
        r, audio = quiet_row("q1", 4.0, start=30.0)
        write_quiet(r)
        page = listen.add("t1", [dict(item("a"), meeting="q1", start=0.5, end=2.0, text="some words")])
        clip = common.load_audio(listen.folder() / "clips" / "t1" / "a.wav")
        np.testing.assert_allclose(clip, audio, atol=1 / 32768)
        self.assertEqual(clip.size, audio.size)  # no 2 s of context added
        self.assertIn("clip from fixture at 0:30-0:34", page.read_text())

    def test_a_made_clip_says_so(self):
        r, _ = quiet_row("q1", 4.0)
        r.update(source="made", from_meeting=None, from_set="made", start=None, end=None)
        write_quiet(r)
        page = listen.add("t1", [dict(item("a"), meeting="q1", start=0.5, end=2.0)])
        self.assertIn("made clip", page.read_text())
        self.assertNotIn("None", page.read_text())

    def test_unknown_clip_and_times_outside_the_clip_are_refused_by_name(self):
        r, _ = quiet_row("q1", 4.0)
        write_quiet(r)
        with self.assertRaises(listen.BadItem) as e:
            listen.add("t1", [dict(item("a"), meeting="nope")])
        self.assertIn("nope: no such meeting", str(e.exception))
        for start, end in ((0.0, 5.0), (-1.0, 2.0), (3.0, 3.0)):
            with self.assertRaises(listen.BadItem) as e:
                listen.add("t1", [dict(item("a"), meeting="q1", start=start, end=end)])
            self.assertIn("outside clip q1", str(e.exception))
        self.assertFalse((listen.folder() / "t1.json").exists())

    def test_a_clip_from_a_locked_set_is_refused(self):
        r, _ = quiet_row("q1", 4.0, from_set="reserve-en")
        write_quiet(r)
        with self.assertRaises(listen.BadItem) as e:
            listen.add("t1", [dict(item("a"), meeting="q1", start=0, end=2)])
        self.assertIn("locked", str(e.exception))

    def test_a_clip_id_that_is_also_a_meeting_means_the_meeting(self):
        r, _ = quiet_row("fixture", 4.0)
        write_quiet(r)
        listen.add("t1", [item("a", 9.5, 15.0)])
        self.assertEqual(common.load_audio(listen.folder() / "clips" / "t1" / "a.wav").size, int(9.5 * 16000))


class ServeBindsToLocalhostOnly(Base):
    def setUp(self):
        super().setUp()
        import threading
        listen.add("t1", [item("a", text="made-up words")])
        (listen.folder() / "t1.labels.json").write_text("{}")
        self.srv = listen.make_server(0)
        self.addCleanup(self.srv.server_close)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.shutdown)
        self.port = self.srv.server_address[1]

    def get(self, path, method="GET", host="default"):
        import http.client
        c = http.client.HTTPConnection("127.0.0.1", self.port)
        c.putrequest(method, path, skip_host=True)
        if host is not None:
            c.putheader("Host", f"localhost:{self.port}" if host == "default" else host)
        c.endheaders()
        r = c.getresponse()
        body = r.read()
        headers = {k.lower(): v for k, v in r.getheaders()}
        c.close()
        return r.status, body, headers

    def test_serve_binds_127_0_0_1_only(self):
        self.assertEqual(self.srv.server_address[0], "127.0.0.1")

    def test_serve_gives_the_page_and_the_clips(self):
        self.assertEqual(self.get("/")[0], 200)
        status, body, _ = self.get("/index.html")
        self.assertEqual(status, 200)
        self.assertIn(b"Listening queue", body)
        status, body, _ = self.get("/clips/t1/a.wav")
        self.assertEqual((status, body[:4]), (200, b"RIFF"))
        for host in (f"127.0.0.1:{self.port}", f"localhost:{self.port}"):
            self.assertEqual(self.get("/index.html", host=host)[0], 200)

    def test_serve_gives_nothing_else(self):
        for path in ("/t1.json", "/t1.labels.json", "/clips/", "/clips", "/clips/t1/", "/clips/t1/a.json", "/clips/../t1.json", "/clips/t1/../../t1.json",
                     "/clips/t1/%2e%2e/t1.json", "/index.html/../t1.json", "/page.html", "/nope"):
            self.assertEqual(self.get(path)[0], 404, path)
        self.assertEqual(self.get("/index.html", "POST")[0], 405)

    def test_a_foreign_or_missing_host_gets_nothing(self):  # DNS rebinding: a page that points its own name at 127.0.0.1
        for method in ("GET", "HEAD"):
            for path in ("/index.html", "/", "/clips/t1/a.wav"):
                for host in ("evil.example", f"evil.example:{self.port}", "localhost", "localhost:1", f"127.0.0.1.evil.example:{self.port}", f"localhost:{self.port}.evil", "", None):
                    status, body, _ = self.get(path, method, host)
                    self.assertEqual(status, 403, (method, path, host))
                    self.assertNotIn(b"made-up words", body)

    def test_every_response_says_do_not_cache_or_share_or_sniff(self):
        want = {"cross-origin-resource-policy": "same-origin", "x-content-type-options": "nosniff", "cache-control": "no-store"}
        for path, host in (("/index.html", "default"), ("/clips/t1/a.wav", "default"), ("/nope", "default"), ("/index.html", "evil.example")):
            for method in ("GET", "HEAD"):
                _, _, headers = self.get(path, method, host)
                for k, v in want.items():
                    self.assertEqual(headers.get(k), v, (method, path, host, k))


BROWSER_ITEMS = lambda: [item("a", 9.5, 15.0, text='<img src=x onerror="window.__x=1"> </script><b>bold</b> & more', clean="alpha"), item("b", 25, 31), item("c", 33, 41)]  # noqa: E731


@unittest.skipUnless(shutil.which("docker"), "needs docker")
class PageWorksOfflineOnHost(Base):
    def browser(self, mode, shot=None):
        out = self.tmp / "out"
        out.mkdir(exist_ok=True)
        cmd = ["docker", "run", "--rm", "--init", "--network", "none", "--shm-size=1g", "--user", f"{os.getuid()}:{os.getgid()}", "-e", "HOME=/tmp",
               "-v", f"{listen.folder()}:/site:ro", "-v", f"{out}:/out", "-v", f"{HERE / 'listen_browser.py'}:/t/listen_browser.py:ro",
               "--entrypoint", "demo-python", IMAGE, "/t/listen_browser.py", mode, "/site/index.html", "/out"] + (["/out/shot.png"] if shot else [])
        done = subprocess.run(cmd, capture_output=True, text=True, timeout=240)
        self.assertEqual(done.returncode, 0, done.stderr[-1500:])
        if shot:
            shutil.copy(out / "shot.png", shot)
        return json.loads((out / f"{mode}-result.json").read_text()), out

    def test_page_works_offline(self):
        a, b, c = BROWSER_ITEMS()
        listen.add("t1", [a, b, c])
        r, out = self.browser("main", os.environ.get("SCR1767_SHOT"))
        self.assertEqual(r["left_at_start"], "3 left of 3")
        self.assertEqual(r["shows_line"], "LINE\n" + a["text"])  # markup shows as text ...
        self.assertEqual((r["markup_elements_in_line"], r["markup_ran"]), (0, False))  # ... and does not run
        self.assertEqual(r["shows_clean"], "CLEANED\nalpha")
        self.assertEqual(r["clips_requested"], ["a.wav"])  # the clip was fetched from beside the page
        self.assertEqual((r["play_label"], r["play_error"], r["label_after_stop"]), ("Stop", "", "Play"))  # and is playing, then stops
        self.assertEqual(r["left_after_held_key"], "2 left of 3")  # a held key answered one item, not four
        self.assertEqual(r["left_when_done"], "0 left of 3")
        self.assertEqual(r["done_line"], "All done. Save answers.")
        self.assertIn("3 of 3", r["position_when_done"])  # it stays on the last item
        self.assertIn("3 of 3", r["position_after_extra_press"])
        self.assertEqual(r["left_after_reload"], "0 left of 3")  # answers survive a reload
        self.assertIn("3 of 3", r["position_after_reload"])
        self.assertEqual(r["download_name"], "labels.json")
        fp = listen.fingerprint
        self.assertEqual(json.loads((out / "labels.json").read_text()), {"t1": {
            "a": {"label": "real", "fp": fp(a)}, "b": {"label": "cant-tell", "fp": fp(b)},
            "c": {"label": "real", "fp": fp(c)}}})  # the extra press changed only the item it was on, c, from made-up to real
        self.assertEqual((r["requests"], r["page_errors"]), ([], []))  # nothing but file:// was asked for
        self.assertIn("opened from a file", r["where"])
        # the downloaded file imports
        self.assertEqual(listen.import_labels(out / "labels.json"), {"imported": {"t1": 3}, "stale": []})
        self.assertEqual(listen.labels("t1"), {"a": "real", "b": "cant-tell", "c": "real"})

    def test_a_changed_item_is_asked_again_in_the_browser(self):
        a, b, c = BROWSER_ITEMS()
        listen.add("t1", [a, b, c])
        self.browser("main")  # answers all three in the browser's own store
        listen.add("t1", [dict(b, text="now it has words")])  # b changes; a and c stay
        r, out = self.browser("after")
        self.assertEqual(r["left_at_start"], "1 left of 3")
        self.assertEqual(r["changed_note"], "This changed since you answered it")  # shown on the changed item's card
        self.assertEqual(r["a_marked"], ["real"])
        self.assertIn("1 of 3", r["position_after_held_space"])  # a held Space plays, and does not press Back
        self.assertTrue(r["repeat_space_prevented"])
        self.assertEqual(r["position_after_repeat_space"], r["position_after_held_space"])  # the item that did not change still shows its answer
        saved = json.loads((out / "labels-after.json").read_text())
        self.assertEqual(sorted(saved["t1"]), ["a", "c"])  # and b is not in what is saved

    def test_two_tabs_do_not_lose_each_others_answers(self):
        a, b, c = BROWSER_ITEMS()
        listen.add("t1", [a, b, c])
        _, out = self.browser("tabs")
        saved = json.loads((out / "labels-tabs.json").read_text())
        self.assertEqual({k: v["label"] for k, v in saved["t1"].items()}, {"a": "real", "b": "made-up"})


if __name__ == "__main__":
    unittest.main()
