"""SCR-1769: the English meetings. Classes whose name ends in OnHost need the audio shards and the AMI words on the home host."""
import filecmp
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.ndimage import uniform_filter1d
from scipy.signal import butter, sosfiltfilt

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
os.environ["SCR1759_RESERVE"] = "1"  # these tests prepare and load the reserve's manifest; they never score or read its words
import prepare_en as P  # noqa: E402
import sets  # noqa: E402

OLD = Path(P.E.EN)
NEW_IDS, RESERVE_IDS = sets.SETS["new-en"], sets.SETS["reserve-en"]


H = 100  # steps per second (10 ms)
FAR_S = 1.5  # shifts further than this from the dip make up the background
REACH = 10.0  # shifts looked at, in seconds either way


# loudness, starts_of, pause_dip and dip_in_fifths are copied from tests/test_prepare_th.py (the pause test of the Thai task), unchanged.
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
    """The dip of each fifth of the recording: [(shift, deviations)]."""
    out = []
    for q in range(5):
        shift, z, _ = pause_dip(level, [b for b in begins if seconds * q / 5 <= b < seconds * (q + 1) / 5])
        out.append((shift, z))
    return out


class SameAsTheOldPreparationOnHost(unittest.TestCase):
    def test_same_as_the_old_preparation(self):
        with tempfile.TemporaryDirectory() as tmp:
            got = P.read_shards(["TS3004a"])
            made = P.make("TS3004a", got["TS3004a"], Path(tmp), "check-en")
            for sub, ext in (("audio", "wav"), ("ref", "json"), ("rttm", "rttm")):
                self.assertTrue(filecmp.cmp(Path(tmp) / sub / f"TS3004a.{ext}", OLD / sub / f"TS3004a.{ext}", shallow=False), f"{sub} differs from the old preparation")
            import soundfile as sf
            a, b = sf.read(Path(tmp) / "audio/TS3004a.wav", dtype="int16")[0], sf.read(OLD / "audio/TS3004a.wav", dtype="int16")[0]
            self.assertTrue((a == b).all(), "the samples differ")
            old = [json.loads(l) for l in (Path(P.E.RUN) / "data/testset.jsonl").read_text().splitlines() if '"TS3004a"' in l][0]
            self.assertEqual((made["manifest"]["duration_s"], made["manifest"]["speakers"]), (old["duration_s"], old["speakers"]))

    def test_the_comparison_notices_a_different_recording(self):
        with tempfile.TemporaryDirectory() as tmp:
            got = P.read_shards(["TS3004b"])
            P.make("TS3004b", got["TS3004b"], Path(tmp), "new-en")
            self.assertFalse(filecmp.cmp(Path(tmp) / "ref/TS3004b.json", OLD / "ref/TS3004a.json", shallow=False))


class TheSetsOnHost(unittest.TestCase):
    def test_all_13_are_there(self):
        rows = sets.recordings("new-en") + sets.recordings("reserve-en")
        self.assertEqual([r["id"] for r in rows], NEW_IDS + RESERVE_IDS)
        for r in rows:
            self.assertEqual(r["speakers"], 4, r["id"])
            self.assertEqual(r["licence"], "CC BY 4.0")
            self.assertIn("CC BY 4.0", r["source"])
        self.assertTrue(all("/reserve/" in r["audio"] for r in rows if r["set"] == "reserve-en"))
        self.assertTrue(all("/reserve/" not in r["audio"] for r in rows if r["set"] == "new-en"))

    def test_the_people_in_the_table_are_the_people_in_the_metadata(self):
        for m in NEW_IDS + RESERVE_IDS:
            self.assertEqual(P.people_of(m), set(sets.PEOPLE[m].split()), m)

    def test_heard_before_is_what_the_task_says(self):
        want = {m: m.startswith(("TS3004", "IB4001", "IB4002", "IB4010", "IB4011")) for m in NEW_IDS + RESERVE_IDS}
        want["ES2011a"] = want["ES2011b"] = want["ES2011c"] = want["ES2011d"] = False
        for r in sets.recordings("new-en") + sets.recordings("reserve-en"):
            self.assertEqual(r["heard_before"], want[r["id"]], r["id"])

    @classmethod
    def meetings(cls):
        """Loudness, length and start times of all 13 meetings, worked out once. The reserve is read for loudness and times only: nothing is decoded or scored."""
        if not hasattr(cls, "_meetings"):
            cls._meetings = {}
            for row in sets.recordings("new-en") + sets.recordings("reserve-en"):
                level, seconds = loudness(Path(row["audio"]))
                cls._meetings[row["id"]] = (level, seconds, starts_of(Path(row["rttm"])))
        return cls._meetings

    def test_words_line_up_with_the_audio(self):
        """On all 13 meetings the loudness dips where a person starts: the dip is within 0.15 s of 0, at least 10 deviations clear of the
        background, and each fifth of the meeting has its dip within 0.25 s of 0 (so there is no drift either). Limits as the Thai test."""
        seen = {}
        failed = []
        for mid, (level, seconds, begins) in self.meetings().items():
            shift, z, used = pause_dip(level, begins)
            fifths = dip_in_fifths(level, seconds, begins)
            seen[mid] = (round(shift, 2), round(z), [round(f[0], 2) for f in fifths])
            if abs(shift) > 0.15:
                failed.append(f"{mid}: the dip is {shift:+.2f} s from 0")
            if z < 10:
                failed.append(f"{mid}: the dip stands only {z:.1f} deviations clear")
            failed += [f"{mid}: fifth {q + 1} has its dip {fs:+.2f} s from 0" for q, (fs, _) in enumerate(fifths) if abs(fs) > 0.25]
        print("dip shift, deviations, fifths:", seen)
        self.assertEqual(failed, [], "\n".join(failed))

    def test_the_pause_test_fails_when_the_timing_is_wrong(self):
        """The collector works: a 0.5 s offset, a 0.1 percent drift and another meeting's times are each found, on new and reserve meetings."""
        meetings = self.meetings()
        ids = list(meetings)
        for mid in ("ES2011a", "ES2011c", "TS3004c", "IB4001", "IB4010"):
            level, seconds, begins = meetings[mid]
            shift, z, _ = pause_dip(level, [t + 0.5 for t in begins])
            self.assertGreater(abs(shift), 0.15, f"{mid}: a 0.5 s offset passed ({shift:+.2f} s)")
            drift = [t * 1.001 for t in begins]
            last = dip_in_fifths(level, seconds, drift)[-1][0]
            self.assertGreater(abs(last), 0.25, f"{mid}: a 0.1 percent drift passed in the last fifth ({last:+.2f} s)")
            other = meetings[ids[(ids.index(mid) + 1) % len(ids)]][2]
            _, wrong_z, _ = pause_dip(level, other)
            self.assertLess(wrong_z, 10, f"{mid}: another meeting's times stand {wrong_z:.1f} deviations clear")


class TheGroups(unittest.TestCase):
    def test_groups(self):
        ids = NEW_IDS + RESERVE_IDS
        # people who share a recording are one group, also through a third recording: connected components of "shares a person"
        comp = {m: m for m in ids}

        def find(m):
            while comp[m] != m:
                m = comp[m]
            return m
        for a in ids:
            for b in ids:
                if set(sets.PEOPLE[a].split()) & set(sets.PEOPLE[b].split()):
                    comp[find(a)] = find(b)
        for a in ids:
            for b in ids:
                self.assertEqual(find(a) == find(b), sets.group_of(a) == sets.group_of(b), f"{a} {b}")
        self.assertEqual(sets.group_of("ES2011a"), sets.group_of("ES2011d"))
        self.assertNotEqual(sets.group_of("ES2011a"), sets.group_of("TS3004b"))

    def test_nobody_is_in_both_sets(self):
        self.assertEqual(sets.overlap("new-en", "reserve-en"), set())

    def test_the_check_catches_a_shared_person(self):
        old = dict(sets.SETS)
        try:
            sets.SETS["reserve-en"] = sets.SETS["reserve-en"] + ["ES2011a"]
            self.assertTrue(sets.overlap("new-en", "reserve-en"))
        finally:
            sets.SETS.clear()
            sets.SETS.update(old)


class ErrorState(unittest.TestCase):
    def test_a_meeting_missing_from_the_shards_stops_with_its_name_and_no_manifest_is_written(self):
        with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as shards:
            # a folder that holds no shard at all: every meeting is missing
            with self.assertRaises(P.MeetingMissing) as ctx:
                P.prepare("new-en", run=Path(tmp), shards=Path(shards))
            self.assertIn("ES2011a", str(ctx.exception))
            self.assertFalse(list(Path(tmp).rglob("*")), "something was written")

    def test_the_reserve_needs_its_lock_open(self):
        os.environ["SCR1759_RESERVE"] = "0"
        try:
            with self.assertRaises(sets.ReserveLocked):
                P.prepare("reserve-en", run=Path(tempfile.gettempdir()) / "nope-scr1769")
        finally:
            os.environ["SCR1759_RESERVE"] = "1"

    def test_people_that_differ_from_the_table_stop_the_run(self):
        saved = sets.PEOPLE["TS3004a"]
        sets.PEOPLE["TS3004a"] = "X1 X2 X3 X4"
        try:
            with tempfile.TemporaryDirectory() as tmp:
                got = P.read_shards(["TS3004a"])
                with self.assertRaises(P.PeopleDisagree) as ctx:
                    P.make("TS3004a", got["TS3004a"], Path(tmp), "check-en")
                self.assertIn("TS3004a", str(ctx.exception))
        finally:
            sets.PEOPLE["TS3004a"] = saved


if __name__ == "__main__":
    unittest.main()
