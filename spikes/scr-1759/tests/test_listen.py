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
                      mock.patch.object(sets, "recordings", lambda name: [row()])):
            patch.start()
            self.addCleanup(patch.stop)


class LabelsRoundTrip(Base):
    def test_labels_round_trip(self):
        listen.add("t1", [item("a"), item("b", 17, 24)])
        self.assertEqual(listen.labels("t1"), {})  # before any import it is empty
        f = self.tmp / "labels.json"
        f.write_text(json.dumps({"t1": {"a": "real", "b": "made-up"}}))
        self.assertEqual(listen.import_labels(f), {"t1": 2})
        self.assertEqual(listen.labels("t1"), {"a": "real", "b": "made-up"})

    def test_unknown_ids_are_refused_and_nothing_is_imported(self):
        listen.add("t1", [item("a")])
        for bad in ({"t1": {"a": "real", "zzz": "real"}}, {"other": {"a": "real"}}, {"t1": {"a": "maybe"}}):
            f = self.tmp / "bad.json"
            f.write_text(json.dumps(bad))
            with self.assertRaises(listen.UnknownIds) as e:
                listen.import_labels(f)
            self.assertIn("nothing imported", str(e.exception))
            self.assertEqual(listen.labels("t1"), {})  # the good id in the same file was not taken either

    def test_the_page_carries_imported_answers(self):
        listen.add("t1", [item("a")])
        f = self.tmp / "l.json"
        f.write_text(json.dumps({"t1": {"a": "cant-tell"}}))
        listen.import_labels(f)
        self.assertIn('"cant-tell"', (listen.folder() / "index.html").read_text())


class AddingAgain(Base):
    def test_adding_again_keeps_answers(self):
        listen.add("t1", [item("a"), item("b", 17, 24)])
        f = self.tmp / "l.json"
        f.write_text(json.dumps({"t1": {"a": "real"}}))
        listen.import_labels(f)
        listen.add("t1", [item("a", text="changed"), item("c", 25, 31)])
        self.assertEqual(listen.labels("t1"), {"a": "real"})
        ids = [i["id"] for i in json.loads((listen.folder() / "t1.json").read_text())]
        self.assertEqual(sorted(ids), ["a", "b", "c"])  # earlier items stay, a repeated id is replaced
        self.assertIn('"real"', (listen.folder() / "index.html").read_text())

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
        self.base = f"http://127.0.0.1:{self.srv.server_address[1]}"

    def get(self, path, method="GET"):
        import urllib.error
        try:
            r = urllib.request.urlopen(urllib.request.Request(self.base + path, method=method))
            return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, b""

    def test_serve_binds_127_0_0_1_only(self):
        self.assertEqual(self.srv.server_address[0], "127.0.0.1")

    def test_serve_gives_the_page_and_the_clips(self):
        self.assertEqual(self.get("/")[0], 200)
        status, body = self.get("/index.html")
        self.assertEqual(status, 200)
        self.assertIn(b"Listening queue", body)
        status, body = self.get("/clips/t1/a.wav")
        self.assertEqual((status, body[:4]), (200, b"RIFF"))

    def test_serve_gives_nothing_else(self):
        for path in ("/t1.json", "/t1.labels.json", "/clips/", "/clips", "/clips/t1/", "/clips/t1/a.json", "/clips/../t1.json", "/clips/t1/../../t1.json",
                     "/clips/t1/%2e%2e/t1.json", "/index.html/../t1.json", "/page.html", "/nope"):
            self.assertEqual(self.get(path)[0], 404, path)
        self.assertEqual(self.get("/index.html", "POST")[0], 405)


@unittest.skipUnless(shutil.which("docker"), "needs docker")
class PageWorksOfflineOnHost(Base):
    def test_page_works_offline(self):
        listen.add("t1", [item("a", 9.5, 15.0, text="alpha bravo", clean="alpha"), item("b", 25, 31), item("c", 33, 41)])
        out = self.tmp / "out"
        out.mkdir()
        shot = os.environ.get("SCR1767_SHOT")
        cmd = ["docker", "run", "--rm", "--init", "--network", "none", "--shm-size=1g", "--user", f"{os.getuid()}:{os.getgid()}", "-e", "HOME=/tmp",
               "-v", f"{listen.folder()}:/site:ro", "-v", f"{out}:/out", "-v", f"{HERE / 'listen_browser.py'}:/t/listen_browser.py:ro",
               "--entrypoint", "demo-python", IMAGE, "/t/listen_browser.py", "/site/index.html", "/out"] + (["/out/shot.png"] if shot else [])
        done = subprocess.run(cmd, capture_output=True, text=True, timeout=240)
        self.assertEqual(done.returncode, 0, done.stderr[-1500:])
        r = json.loads((out / "result.json").read_text())
        self.assertEqual(r["left_at_start"], "3 left of 3")
        self.assertEqual((r["shows_line"], r["shows_clean"]), ("LINE\nalpha bravo", "CLEANED\nalpha"))
        self.assertEqual(r["clips_requested"], ["a.wav"])  # the clip was fetched from beside the page
        self.assertEqual((r["play_label"], r["play_error"], r["label_after_stop"]), ("Stop", "", "Play"))  # and is playing, then stops
        self.assertEqual(r["left_after_two"], "1 left of 3")
        self.assertEqual(r["left_after_reload"], "1 left of 3")  # answers survive a reload
        self.assertEqual(r["download_name"], "labels.json")
        self.assertEqual(json.loads((out / "labels.json").read_text()), {"t1": {"a": "real", "b": "cant-tell"}})
        self.assertEqual((r["requests"], r["page_errors"]), ([], []))  # nothing but file:// was asked for
        if shot:
            shutil.copy(out / "shot.png", shot)
        # the downloaded file imports
        self.assertEqual(listen.import_labels(out / "labels.json"), {"t1": 2})
        self.assertEqual(listen.labels("t1"), {"a": "real", "b": "cant-tell"})


if __name__ == "__main__":
    unittest.main()
