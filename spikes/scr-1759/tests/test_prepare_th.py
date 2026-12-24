"""Tests of prepare_th.py: the 20 Thai sessions of `new-th` and `reserve-th`.
Run: cd spikes/scr-1759 && timeout 600 <python> -m unittest tests.test_prepare_th
Classes ending in OnHost need the saved Thai data of this host and, for the sets, the prepared run folder. They print counts, never words.
The timing test reads the loudness of all 20 sessions, the reserve ones too, and the start times of their rttms. It decodes and scores nothing.
SCR1759_RESERVE=1 is set in the tests that open the reserve manifest, and only there; no test reads reserve audio or scores anything."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
import soundfile as sf
from scipy.ndimage import uniform_filter1d
from scipy.signal import butter, sosfiltfilt

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
import prepare_th  # noqa: E402
import sets  # noqa: E402

OLD_RUN = Path.home() / "_REPOS/scr-1355-run/data"
S011 = "Hijack_S011_T051"
RAW_S011 = OLD_RUN / "lotus-wav-raw" / f"{S011}_JBL.wav"


H = 100  # steps per second (10 ms)
FAR_S = 1.5  # shifts further than this from the dip make up the background
REACH = 10.0  # shifts looked at, in seconds either way


def loudness(wav: Path):
    """Loudness in 250 to 3800 Hz in 10 ms steps (log, lightly smoothed), minus its own 3 s mean. Returns (array, seconds)."""
    x, rate = sf.read(str(wav), dtype="float32")
    assert rate == 16000 and x.ndim == 1, f"{wav.name}: want 16 kHz mono"
    x = sosfiltfilt(butter(4, [250, 3800], "band", fs=rate, output="sos"), x)
    n = len(x) // 160
    level = uniform_filter1d(np.log10((x[: n * 160].reshape(n, 160) ** 2).mean(1) + 1e-9), 5)
    return level - uniform_filter1d(level, 3 * H), len(x) / rate


def starts_of(rttm: Path) -> list[float]:
    """When a person starts in the rttm. Times only."""
    return sorted({float(line.split()[3]) for line in open(rttm)})


def pause_dip(level, begins):
    """Average the loudness around every start and find the shift where it dips most. Returns (shift in s, deviations it stands clear of the
    background, starts used). A start whose window leaves the recording is skipped."""
    reach = int(REACH * H)
    total, used = np.zeros(2 * reach + 1), 0
    for b in begins:
        i = int(round(b * H))
        if i - reach >= 0 and i + reach < len(level):
            total += level[i - reach: i + reach + 1]
            used += 1
    dip = -total / max(used, 1)
    lags = np.arange(-reach, reach + 1) / H
    far = np.abs(lags) > FAR_S
    z = (dip - dip[far].mean()) / dip[far].std()
    k = int(z.argmax())
    return float(lags[k]), float(z[k]), used


def dip_in_fifths(level, seconds, begins):
    """The dip of each fifth of the session: [(shift, deviations)]."""
    out = []
    for q in range(5):
        shift, z, _ = pause_dip(level, [b for b in begins if seconds * q / 5 <= b < seconds * (q + 1) / 5])
        out.append((shift, z))
    return out


class Temp(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="scr1759-th-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)


class SameAsTheOldPreparationOnHost(Temp):
    def test_same_as_the_old_preparation(self):
        made = prepare_th.prepare_session(S011, "tune-th", RAW_S011, self.tmp)
        old = OLD_RUN / "th"
        a, _ = sf.read(str(self.tmp / "audio" / f"{S011}.wav"), dtype="int16")
        b, _ = sf.read(str(old / "audio" / f"{S011}.wav"), dtype="int16")
        self.assertEqual(a.shape, b.shape)
        self.assertTrue(np.array_equal(a, b), "the samples differ from the saved ones")
        self.assertEqual(sf.info(str(self.tmp / "audio" / f"{S011}.wav")).samplerate, 16000)
        for kind, ext in (("ref", "json"), ("rttm", "rttm")):
            mine, saved = (self.tmp / kind / f"{S011}.{ext}").read_bytes(), (old / kind / f"{S011}.{ext}").read_bytes()
            self.assertTrue(mine == saved, f"{kind} differs from the saved one: {len(mine)} bytes against {len(saved)}")
        saved_row = next(json.loads(l) for l in (OLD_RUN / "testset.th.jsonl").read_text().splitlines() if json.loads(l)["id"] == S011)
        self.assertEqual((made["row"]["duration_s"], made["row"]["speakers"]), (saved_row["duration_s"], saved_row["speakers"]))

    def test_it_writes_nothing_outside_the_folder_it_is_given(self):
        before = (OLD_RUN / "th" / "audio" / f"{S011}.wav").stat().st_mtime_ns
        prepare_th.prepare_session(S011, "tune-th", RAW_S011, self.tmp)
        self.assertEqual((OLD_RUN / "th" / "audio" / f"{S011}.wav").stat().st_mtime_ns, before)
        self.assertEqual(sorted(p.name for p in self.tmp.iterdir()), ["audio", "ref", "rttm"])


class SpeakerRuleOnHost(unittest.TestCase):
    def speakers(self, sid):
        _, _, intervals = prepare_th.L.read_textgrid(f"{prepare_th.TEXTGRIDS}/{sid}_Con123.TextGrid")
        return sorted(prepare_th.session_speakers(intervals))

    def test_a_person_who_mostly_speaks_over_others_is_still_a_person(self):
        for sid in ("Hijack_S043_T018", "Hijack_S057_T059", "Hijack_S076_T062"):
            self.assertEqual(self.speakers(sid), sorted(sets.PEOPLE[sid].split()), sid)

    def test_the_older_sessions_get_the_same_people_as_before(self):
        saved = {t["id"]: t["speaker_ids"] for t in json.loads((OLD_RUN / "th-table.json").read_text())}
        self.assertEqual(len(saved), 6)
        for sid, people in saved.items():
            self.assertEqual(self.speakers(sid), people, sid)


class TheSetsOnHost(unittest.TestCase):
    """The prepared sets, through sets.recordings. The reserve is opened for its manifest and file headers only."""

    def test_all_20_are_there(self):
        new = sets.recordings("new-th")
        with mock.patch.dict(os.environ, {"SCR1759_RESERVE": "1"}):
            reserve = sets.recordings("reserve-th")
        self.assertEqual([r["id"] for r in new], sets.SETS["new-th"])
        self.assertEqual([r["id"] for r in reserve], sets.SETS["reserve-th"])
        self.assertEqual((len(new), len(reserve)), (10, 10))
        for row in new + reserve:
            self.assertEqual(row["speakers"], 3, row["id"])
            self.assertEqual(row["speakers"], len(sets.PEOPLE[row["id"]].split()), row["id"])
            self.assertEqual(row["language"], "th")
            self.assertIn("CC BY-SA 4.0", row["licence"])
            self.assertIn("CC BY-SA 4.0", row["source"])
            self.assertGreater(row["duration_s"], 14 * 60, row["id"])
        for row in reserve:
            self.assertIn(str(sets.RUN / "reserve"), row["audio"], f"{row['id']}: the reserve audio is not under reserve/")

    def test_the_people_in_the_tables_are_the_people_in_the_references(self):
        for set_name in ("new-th", "reserve-th"):
            with mock.patch.dict(os.environ, {"SCR1759_RESERVE": "1"}):
                folder = prepare_th.out_folder(set_name)
            table = json.loads((folder / f"table-{set_name}.json").read_text())
            self.assertEqual([t["id"] for t in table], sets.SETS[set_name])
            for t in table:
                self.assertEqual(t["speaker_ids"], sorted(sets.PEOPLE[t["id"]].split()), t["id"])

    @classmethod
    def sessions(cls):
        """Loudness, length, start times of all 20 sessions, worked out once. The reserve is read for loudness and times only: nothing is decoded or scored."""
        if not hasattr(cls, "_sessions"):
            with mock.patch.dict(os.environ, {"SCR1759_RESERVE": "1"}):
                rows = sets.recordings("new-th") + sets.recordings("reserve-th")
            cls._sessions = {}
            for row in rows:
                level, seconds = loudness(Path(row["audio"]))
                cls._sessions[row["id"]] = (level, seconds, starts_of(Path(row["rttm"])))
        return cls._sessions

    def test_words_line_up_with_the_audio(self):
        """On all 20 sessions the loudness dips where a person starts: the dip is within 0.15 s of 0, at least 10 deviations clear of the
        background, and each fifth of the session has its dip within 0.25 s of 0 (so there is no drift either)."""
        seen = {}
        for sid, (level, seconds, begins) in self.sessions().items():
            shift, z, used = pause_dip(level, begins)
            fifths = dip_in_fifths(level, seconds, begins)
            seen[sid] = (round(shift, 2), round(z), [round(f[0], 2) for f in fifths])
            self.assertLessEqual(abs(shift), 0.15, f"{sid}: the dip is {shift:+.2f} s from 0")
            self.assertGreaterEqual(z, 10, f"{sid}: the dip stands only {z:.1f} deviations clear")
            for q, (fs, fz) in enumerate(fifths):
                self.assertLessEqual(abs(fs), 0.25, f"{sid}: fifth {q + 1} has its dip {fs:+.2f} s from 0")
        print("dip shift, deviations, fifths:", seen)

    def test_the_pause_test_fails_when_the_timing_is_wrong(self):
        """The collector works: a 0.5 s offset, a 0.1 percent drift and another session's transcript are each found, on new and reserve sessions."""
        sessions = self.sessions()
        ids = list(sessions)
        for sid in ("Hijack_S001_T057", "Hijack_S008_T016", "Hijack_S043_T018", "Hijack_S057_T059", "Hijack_S076_T062"):
            level, seconds, begins = sessions[sid]
            shift, z, _ = pause_dip(level, [t + 0.5 for t in begins])
            self.assertGreater(abs(shift), 0.15, f"{sid}: a 0.5 s offset passed ({shift:+.2f} s)")
            self.assertAlmostEqual(abs(shift), 0.5, delta=0.1)
            drift = [t * 1.001 for t in begins]
            last = dip_in_fifths(level, seconds, drift)[-1][0]
            self.assertGreater(abs(last), 0.25, f"{sid}: a 0.1 percent drift passed in the last fifth ({last:+.2f} s)")
            other = sessions[ids[(ids.index(sid) + 1) % len(ids)]][2]
            _, wrong_z, _ = pause_dip(level, other)
            self.assertLess(wrong_z, 10, f"{sid}: another session's transcript stands {wrong_z:.1f} deviations clear")


class TheGroups(unittest.TestCase):
    OLDER = ["S011", "S012", "S013", "S014", "S016", "S019"]

    def people(self, ids):
        return {p for i in ids for p in sets.PEOPLE[i].split()}

    def test_groups(self):
        for name in ("new-th", "reserve-th"):
            members = sets.SETS[name]
            for i in members:
                together = {j for j in sets.GROUPS[sets.group_of(i)]}
                for j in members + [x for s in sets.SETS.values() for x in s]:
                    shares = bool(self.people([i]) & self.people([j]))
                    if shares:
                        self.assertEqual(sets.group_of(i), sets.group_of(j), f"{i} and {j} share a person but not a group")
                for j in together:
                    self.assertTrue(self.people([i]) & self.people(list(together - {i})) or len(together) == 1, f"{i}: group does not hang together")
        self.assertEqual(sets.table_problems(), [])

    def test_nobody_is_in_both_sets_or_in_the_older_ones(self):
        new, reserve = sets.SETS["new-th"], sets.SETS["reserve-th"]
        self.assertEqual(self.people(new) & self.people(reserve), set())
        self.assertEqual({sets.group_of(i) for i in new} & {sets.group_of(i) for i in reserve}, set())
        older = [i for s in ("tune-th", "check-th") for i in sets.SETS[s]]
        self.assertEqual([i.removeprefix("Hijack_").split("_")[0] for i in older], self.OLDER)
        for ids in (new, reserve):
            self.assertEqual(self.people(ids) & self.people(older), set())
            self.assertFalse({sets.group_of(i) for i in ids} & {sets.group_of(i) for i in older})
        self.assertEqual(sets.overlap("new-th", "reserve-th"), set())
        self.assertFalse(any(sets.heard_before_of(i) for i in new + reserve))

    def test_the_check_catches_a_shared_person(self):
        """The collector works: when a person is moved into both sets the same check finds them."""
        with mock.patch.dict(sets.PEOPLE, {"Hijack_S004_T029": sets.PEOPLE["Hijack_S001_T057"]}):
            self.assertNotEqual(self.people(sets.SETS["new-th"]) & self.people(sets.SETS["reserve-th"]), set())
            self.assertTrue(sets.table_problems())


class ErrorState(Temp):
    def wav(self, seconds):
        path = self.tmp / "raw.wav"
        sf.write(str(path), np.zeros((int(24000 * seconds), 2), dtype="float32") + 0.01, 24000, subtype="PCM_16")
        return path

    def test_a_truncated_wav_stops_with_its_name(self):
        with self.assertRaises(prepare_th.Truncated) as ctx:
            prepare_th.prepare_session(S011, "tune-th", self.wav(60), self.tmp / "out")
        self.assertTrue(str(ctx.exception).startswith(S011), str(ctx.exception))
        self.assertFalse((self.tmp / "out" / "audio").exists(), "an audio file was written for a truncated wav")

    def test_no_manifest_is_written_and_the_raw_folder_is_removed(self):
        raw_dir = self.tmp / "run" / "data" / "th-raw-tmp" / "new-th"

        def fake_fetch(sid, into):
            into.mkdir(parents=True, exist_ok=True)
            path = into / f"{sid}_JBL.wav"
            sf.write(str(path), np.zeros((24000 * 30, 2), dtype="float32") + 0.01, 24000, subtype="PCM_16")
            return path

        with mock.patch.object(sets, "RUN", self.tmp / "run"), mock.patch.object(prepare_th, "TEXTGRIDS", prepare_th.TEXTGRIDS):
            with self.assertRaises(prepare_th.Truncated) as ctx:
                prepare_th.prepare_set("new-th", fetch_fn=fake_fetch)
        self.assertTrue(str(ctx.exception).startswith(sets.SETS["new-th"][0]), str(ctx.exception))
        self.assertEqual(list((self.tmp / "run").rglob("manifest-*")), [])
        self.assertFalse(raw_dir.exists(), "the raw download was left behind")

    def test_the_reserve_needs_its_lock_open(self):
        with mock.patch.object(sets, "RUN", self.tmp / "run"), mock.patch.dict(os.environ, {"SCR1759_RESERVE": "0"}):
            with self.assertRaises(sets.ReserveLocked):
                prepare_th.prepare_set("reserve-th", fetch_fn=lambda *a: self.fail("fetched with the reserve locked"))

    def test_a_failed_download_is_tried_five_times_and_names_the_member(self):
        failed = subprocess.CompletedProcess([], 1, "", "boom")
        with mock.patch.object(prepare_th.subprocess, "run", return_value=failed) as run, mock.patch.object(prepare_th.time, "sleep") as sleep:
            with self.assertRaises(prepare_th.FetchFailed) as ctx:
                prepare_th.fetch("Hijack_S001_T057", self.tmp)
        self.assertEqual(run.call_count, 5)
        self.assertEqual([c.args[0] for c in sleep.call_args_list], [5, 15, 45, 120])
        self.assertIn("wav/Hijack_S001_T057/Hijack_S001_T057_JBL.wav", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
