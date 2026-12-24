"""SCR-1769: the English meetings. Classes whose name ends in OnHost need the audio shards and the AMI words on the home host."""
import filecmp
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
os.environ["SCR1759_RESERVE"] = "1"  # these tests prepare and load the reserve's manifest; they never score or read its words
import prepare_en as P  # noqa: E402
import sets  # noqa: E402

NODE = "node"
OLD = Path(P.E.EN)
NEW_IDS, RESERVE_IDS = sets.SETS["new-en"], sets.SETS["reserve-en"]


def voice_share(wav, ref, *shifts):
    done = subprocess.run(["nice", "-n", "10", NODE, "tests/voice_share_words.mjs", str(wav), str(ref), *map(str, shifts)], cwd=HERE,
                          capture_output=True, text=True, timeout=300)
    if done.returncode:
        raise AssertionError(f"voice_share_words failed for {Path(wav).name}: exit {done.returncode}")
    return json.loads(done.stdout)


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

    def test_words_line_up_with_the_audio(self):
        base = voice_share(OLD / "audio/TS3004a.wav", OLD / "ref/TS3004a.json", 0, 5)
        self.assertLess(base[1], base[0] - 0.05, f"measure does not drop when the words are moved 5 s: {base}")
        for r in sets.recordings("new-en") + sets.recordings("reserve-en"):
            here, shifted = voice_share(r["audio"], r["reference"], 0, 5)
            self.assertLess(abs(here - base[0]), 0.10, f"{r['id']}: {here:.3f} vs TS3004a {base[0]:.3f}")
            self.assertLess(shifted, here, f"{r['id']}: the shifted share did not drop ({here:.3f} -> {shifted:.3f})")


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
