"""SCR-1769: the English meetings. Classes whose name ends in OnHost need the audio shards and the AMI words on the home host."""
import filecmp
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
import soundfile as sf
from scipy.ndimage import uniform_filter1d
from scipy.signal import butter, fftconvolve, sosfiltfilt

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
RESERVE_BEFORE = os.environ.get("SCR1759_RESERVE")  # what the process had when this file was imported; the lock is opened only around the calls that need it
import prepare_en as P  # noqa: E402
import sets  # noqa: E402

OLD = Path(P.E.EN)
NEW_IDS, RESERVE_IDS = sets.SETS["new-en"], sets.SETS["reserve-en"]


def english(*names):
    """The rows of the named sets, with the reserve lock open for this call only. The reserve is read for times and loudness, never decoded or scored."""
    with mock.patch.dict(os.environ, {"SCR1759_RESERVE": "1"}):
        return [row for name in names for row in sets.recordings(name)]


H = 100  # steps per second (10 ms)
REACH = 10.0  # shifts looked at, in seconds either way
FAR_S = 1.5  # a match this far from the best one is background
WHOLE_S, FIFTH_S, CLEAR = 0.10, 0.15, 1.5  # limits, set from the seven older meetings (their worst: 0.03 s, 0.04 s, ratio 2.2)


def loudness(wav: Path):
    """Loudness in 250 to 3800 Hz in 10 ms steps (log, lightly smoothed). Returns (array, seconds)."""
    x, rate = sf.read(str(wav), dtype="float32")
    assert rate == 16000 and x.ndim == 1, f"{wav.name}: want 16 kHz mono"
    x = sosfiltfilt(butter(4, [250, 3800], "band", fs=rate, output="sos"), x)
    n = len(x) // 160
    return uniform_filter1d(np.log10((x[: n * 160].reshape(n, 160) ** 2).mean(1) + 1e-9), 5), len(x) / rate


def turns_of(rttm: Path) -> list[tuple[float, float]]:
    """(start, end) of every turn in the rttm. Times only."""
    out = []
    for line in open(rttm):
        p = line.split()
        out.append((float(p[3]), float(p[3]) + float(p[4])))
    return out


def speech_activity(turns, n):
    """1 where any turn is open, else 0, in 10 ms steps."""
    a = np.zeros(n)
    for s, e in turns:
        a[max(0, int(round(s * H))): int(round(e * H))] = 1
    return a


def match(level, activity, lo=0, hi=None):
    """Line up 'somebody is speaking' with the loudness, both minus their 30 s running mean, over steps lo to hi of the annotation, at every
    shift from -10 to +10 s. Returns (best shift in s, its correlation, the best correlation more than 1.5 s away). Raises ValueError when
    that stretch holds no speech or all speech, so an empty fifth fails instead of giving an empty number."""
    reach = int(REACH * H)
    hi = min(hi if hi is not None else len(level), len(level))
    lo2, hi2 = max(lo, reach), min(hi, len(level) - reach)

    def flat(v):
        return v - uniform_filter1d(v, 30 * H)
    a = flat(activity)[lo2:hi2]
    if hi2 <= lo2 or activity[lo2:hi2].min() == activity[lo2:hi2].max():
        raise ValueError("no speech (or only speech) in the stretch")
    a = a - a.mean()
    seg = flat(level)[lo2 - reach: hi2 + reach]
    n = len(a)
    c = fftconvolve(seg, a[::-1], mode="valid")
    cs, c2 = np.cumsum(np.r_[0, seg]), np.cumsum(np.r_[0, seg ** 2])
    mu = (cs[n:] - cs[:-n]) / n
    sd = np.sqrt(np.maximum((c2[n:] - c2[:-n]) / n - mu ** 2, 1e-12))
    r = c / (n * sd * a.std())
    lags = np.arange(-reach, reach + 1) / H
    k = int(r.argmax())
    return float(lags[k]), float(r[k]), float(r[np.abs(lags) > FAR_S].max())


def judge(name, level, turns):
    """The problems of one meeting's timing, as text starting with its name; empty when it lines up: the whole meeting within 0.10 s, each fifth
    within 0.15 s, and the best match at least 1.5 times the best one more than 1.5 s away."""
    n, a, bad = len(level), speech_activity(turns, len(level)), []
    try:
        shift, best, other = match(level, a)
        if abs(shift) > WHOLE_S:
            bad.append(f"{name}: the best match is {shift:+.2f} s from 0")
        if best < CLEAR * other:
            bad.append(f"{name}: the best match {best:.2f} is not {CLEAR} times the best one far away {other:.2f}")
    except ValueError as e:
        bad.append(f"{name}: {e}")
    for q in range(5):
        try:
            shift, _, _ = match(level, a, int(n * q / 5), int(n * (q + 1) / 5))
        except ValueError as e:
            bad.append(f"{name}: fifth {q + 1}: {e}")
            continue
        if abs(shift) > FIFTH_S:
            bad.append(f"{name}: fifth {q + 1} has its best match {shift:+.2f} s from 0")
    return bad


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
        rows = english("new-en", "reserve-en")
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
        for r in english("new-en", "reserve-en"):
            self.assertEqual(r["heard_before"], want[r["id"]], r["id"])

    @classmethod
    def meetings(cls):
        """Loudness and turns of the 7 older meetings and all 13 new ones, worked out once. The reserve is read for loudness and times only."""
        if not hasattr(cls, "_meetings"):
            cls._meetings = {}
            for row in english("tune-en", "check-en", "new-en", "reserve-en"):
                cls._meetings[row["id"]] = (loudness(Path(row["audio"]))[0], turns_of(Path(row["rttm"])))
        return cls._meetings

    def test_words_line_up_with_the_audio(self):
        """On the 7 older and the 13 new meetings, speech activity matches the loudness at no shift: the whole meeting within 0.10 s, each fifth
        within 0.15 s, the best match at least 1.5 times the best one more than 1.5 s away."""
        failed = []
        for mid, (level, turns) in self.meetings().items():
            failed += judge(mid, level, turns)
        self.assertEqual(failed, [], "\n".join(failed))

    def test_the_match_fails_when_the_timing_is_wrong(self):
        """The collector works, on older, new and reserve meetings: 0.5 s offset either way, 0.1 percent drift either way, and another meeting's times."""
        meetings = self.meetings()
        ids = list(meetings)
        for mid in ("ES2004a", "TS3004a", "ES2011a", "ES2011c", "TS3004c", "IB4001", "IB4002", "IB4010"):
            level, turns = meetings[mid]
            for label, moved in (("+0.5 s", [(s + .5, e + .5) for s, e in turns]), ("-0.5 s", [(s - .5, e - .5) for s, e in turns]),
                                 ("+0.1%", [(s * 1.001, e * 1.001) for s, e in turns]), ("-0.1%", [(s * .999, e * .999) for s, e in turns]),
                                 ("another meeting", meetings[ids[(ids.index(mid) + 1) % len(ids)]][1])):
                self.assertTrue(judge(mid, level, moved), f"{mid}: {label} passed")

    def test_a_fifth_without_speech_fails_with_the_meetings_name(self):
        level, turns = self.meetings()["ES2011b"]
        n = len(level)
        quiet = [(s, e) for s, e in turns if not (n * 0.4 / H <= s < n * 0.6 / H)]  # no turn starts in the third fifth
        quiet = [(s, e) for s, e in quiet if not (e > n * 0.4 / H and s < n * 0.6 / H)]
        bad = judge("ES2011b", level, quiet)
        self.assertTrue(any(b.startswith("ES2011b: fifth 3") and "no speech" in b for b in bad), bad)

    def test_the_reserve_is_locked_again_after_the_calls_that_open_it(self):
        self.meetings()
        self.assertEqual(os.environ.get("SCR1759_RESERVE"), RESERVE_BEFORE)
        with mock.patch.dict(os.environ):
            os.environ.pop("SCR1759_RESERVE", None)
            with self.assertRaises(sets.ReserveLocked):
                sets.recordings("reserve-en")
            self.assertEqual(len(english("reserve-en")), 6)
            self.assertNotIn("SCR1759_RESERVE", os.environ)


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
        with mock.patch.dict(os.environ, {"SCR1759_RESERVE": "0"}):
            with self.assertRaises(sets.ReserveLocked):
                P.prepare("reserve-en", run=Path(tempfile.gettempdir()) / "nope-scr1769")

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
