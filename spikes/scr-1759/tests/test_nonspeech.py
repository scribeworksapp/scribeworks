"""Tests of nonspeech.py: the clips with no speech (K11).
Run: cd spikes/scr-1759 && timeout 120 <python> -m unittest tests.test_nonspeech
Classes ending in OnHost read the clips saved in the run folder (`python -B nonspeech.py build` makes them) and print ids, times and counts only."""
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
import nonspeech as N  # noqa: E402
import sets  # noqa: E402

MARGIN = N.MARGIN_S


def speech_near(clip: dict, turns, words, margin: float = MARGIN - 1e-6) -> list[str]:
    """What touches [start - margin, end + margin] of a clip: the turns and words (as counts of each) that overlap it."""
    lo, hi = clip["start"] - margin, clip["end"] + margin
    hit_t = sum(1 for s, e, *_ in turns if s < hi and e > lo)
    hit_w = sum(1 for w in words or [] if w["start"] < hi and w["end"] > lo)
    return ([f"{hit_t} turns"] if hit_t else []) + ([f"{hit_w} words"] if hit_w else [])


def violations(rows: list[dict], reference: dict) -> list[str]:
    """Clips from meetings that sit within MARGIN of a turn or word. `reference` maps a meeting to (turns, words)."""
    return [f"{r['id']}: {', '.join(h)}" for r in rows if r["source"] == "ami" and (h := speech_near(r, *reference[r["from_meeting"]]))]


TURNS = [(10.0, 12.0, "a"), (20.0, 21.0, "b"), (40.0, 41.0, "a")]
WORDS = [{"start": 10.2, "end": 11.0, "text": "x", "speaker": "a"}, {"start": 30.0, "end": 30.5, "text": "y", "speaker": "b"}]
DUR = 60.0


class StretchTests(unittest.TestCase):
    def test_stretches_keep_the_distance_and_show_the_finder_finds_something(self):
        got = N.stretches(TURNS, WORDS, DUR)
        # gaps: 0-10, 12-20, 21-30 (word at 30), 30.5-40, 41-60; each pulled in by 1 s where it meets speech
        want = [(0.0, 9.0), (13.0, 19.0), (22.0, 29.0), (31.5, 39.0), (42.0, 60.0)]
        self.assertEqual(len(got), len(want))
        for g, w in zip(got, want):
            self.assertAlmostEqual(g[0], w[0], delta=0.002)
            self.assertAlmostEqual(g[1], w[1], delta=0.002)

    def test_a_word_outside_every_turn_still_blocks_its_neighbourhood(self):
        without = N.stretches(TURNS, [], DUR)
        with_word = N.stretches(TURNS, WORDS, DUR)
        self.assertEqual(len(with_word), len(without) + 1)  # the word at 30 s splits one stretch in two

    def test_short_gaps_are_left_out(self):
        self.assertEqual(N.stretches([(0.0, 5.0, "a"), (7.5, 9.0, "a")], [], 10.0, min_len=1.0), [])  # 2.5 s gap, 0.5 s left

    def test_cut_pieces_cover_the_stretch_and_long_ones_stay_whole(self):
        pieces = N.cut((10.0, 19.0))
        short = [p for p in pieces if p[2] == "short"]
        self.assertEqual([p for p in pieces if p[2] == "long"], [(10.0, 19.0, "long")])
        self.assertEqual(len(short), 3)
        self.assertAlmostEqual(short[0][0], 10.0)
        self.assertAlmostEqual(short[-1][1], 19.0)
        for a, b in zip(short, short[1:]):
            self.assertAlmostEqual(a[1], b[0])
        self.assertEqual([p[2] for p in N.cut((0.0, 2.0))], ["short"])
        self.assertEqual([p[2] for p in N.cut((0.0, 4.9))], ["short", "short"])  # 4.9 s: not long


class NoReferenceWordsInsideTests(unittest.TestCase):
    def test_no_reference_words_inside(self):
        with tempfile.TemporaryDirectory() as tmp:
            x = np.random.default_rng(1).standard_normal(int(DUR * N.RATE)).astype(np.float32) * 0.01
            wav, rttm = Path(tmp) / "m.wav", Path(tmp) / "m.rttm"
            sf.write(wav, x, N.RATE, subtype="PCM_16")
            rttm.write_text("".join(f"SPEAKER m 1 {s} {e - s} <NA> <NA> {sp} <NA> <NA>\n" for s, e, sp in TURNS))
            rows, n = N.meeting_rows({"id": "m", "from_set": "tune-en", "audio": str(wav), "rttm": str(rttm), "words": WORDS}, Path(tmp) / "clips")
            self.assertEqual(n, 5)
            self.assertGreater(len(rows), 5)
            self.assertEqual(violations(rows, {"m": (TURNS, WORDS)}), [])
            for r in rows:  # the wav holds the stretch it says
                self.assertEqual(len(sf.read(r["audio"])[0]), round(r["end"] * N.RATE) - round(r["start"] * N.RATE))
            # a planted clip that covers a turn, one that sits 0.5 s from a word, and one over a word outside every turn are all caught
            planted = [{"id": "p1", "source": "ami", "from_meeting": "m", "start": 9.0, "end": 13.0},
                       {"id": "p2", "source": "ami", "from_meeting": "m", "start": 12.5, "end": 15.0},
                       {"id": "p3", "source": "ami", "from_meeting": "m", "start": 28.0, "end": 31.0}]
            self.assertEqual([v.split(":")[0] for v in violations(planted, {"m": (TURNS, WORDS)})], ["p1", "p2", "p3"])
            self.assertEqual(violations([{**planted[0], "source": "made"}], {"m": (TURNS, WORDS)}), [])  # made clips have no meeting to check

    def test_saved_clips_on_the_host(self):
        rows, _ = _saved()
        ref = {}
        for src in N.sources():
            ref[src["id"]] = (N.common.load_rttm(src["rttm"]), src["words"])
        self.assertEqual(violations(rows, ref), [])
        self.assertGreater(sum(r["source"] == "ami" for r in rows), 1000)  # the check had clips to look at


def _saved():
    path = N.RUN / "data" / "quiet.jsonl"
    if not path.is_file():
        raise unittest.SkipTest(f"{path} is not made yet: python -B nonspeech.py build")
    return [json.loads(line) for line in path.read_text().splitlines()], json.loads((N.RUN / "data" / "quiet-summary.json").read_text())


class CountsOnHost(unittest.TestCase):
    def test_counts(self):
        rows, summary = _saved()
        by = {g: [r for r in rows if N.kind_group(r) == g] for g in ("short", "long", "made")}
        self.assertEqual(len(by["made"]), 50)
        for g in ("short", "long"):
            if len(by[g]) < N.WANT[g]:
                self.assertTrue(any(g in s for s in summary["shortfall"]), f"{g}: {len(by[g])} clips and no shortfall noted")
        self.assertEqual(summary["clips"], {g: len(v) for g, v in by.items()})
        self.assertEqual(summary["voiced_clips"]["all"], sum(r["voice_seconds"] >= N.VOICE_MIN_S for r in rows))
        if summary["voiced_clips"]["all"] < N.WANT["voiced"]:
            self.assertTrue(any(s.startswith("voiced") for s in summary["shortfall"]))
        self.assertEqual(len({r["id"] for r in rows}), len(rows))
        for r in rows:
            self.assertEqual(r["language"], "en")
            info = sf.info(r["audio"])
            self.assertEqual((info.samplerate, info.channels), (16000, 1), r["id"])
            self.assertAlmostEqual(info.frames / 16000, r["seconds"], delta=0.001, msg=r["id"])
        self.assertEqual(sum(m["clips"] for m in summary["meetings"].values()), len(by["short"]) + len(by["long"]))
        self.assertEqual(len(summary["meetings"]), 16)

    def test_the_voice_measure_tells_clips_apart(self):
        rows, _ = _saved()
        v = [r["voice_seconds"] for r in rows if r["source"] == "ami"]
        self.assertGreater(max(v), N.VOICE_MIN_S)  # some clips do hold voice
        self.assertTrue(any(x < N.VOICE_MIN_S for x in v))  # and some do not
        self.assertEqual({r["voice_seconds"] for r in rows if r["kind"] == "silence"}, {0.0})


class SameSeedTests(unittest.TestCase):
    def _bytes(self, seed):
        with tempfile.TemporaryDirectory() as tmp:
            rows = N.make_made(Path(tmp), seed)
            return rows, {Path(r["audio"]).name: hashlib.sha256(Path(r["audio"]).read_bytes()).hexdigest() for r in rows}

    def test_same_seed_same_clips(self):
        (rows1, a), (rows2, b) = self._bytes(7), self._bytes(7)
        self.assertEqual(len(rows1), 50)
        self.assertEqual(a, b)
        self.assertEqual([{k: v for k, v in r.items() if k != "audio"} for r in rows1], [{k: v for k, v in r.items() if k != "audio"} for r in rows2])

    def test_another_seed_changes_the_noise_and_not_the_silence(self):
        _, a = self._bytes(7)
        _, c = self._bytes(8)
        changed = {n for n in a if a[n] != c[n]}
        self.assertTrue(changed)
        self.assertTrue(all(n.startswith(("made-white", "made-hum")) for n in changed))  # the hum's phase is seeded too
        self.assertTrue(any(n.startswith("made-white") for n in changed))
        self.assertTrue(all(a[n] == c[n] for n in a if n.startswith("made-silence")))

    def test_made_clips_have_the_levels_asked_for(self):
        with tempfile.TemporaryDirectory() as tmp:
            rows = N.make_made(Path(tmp))
            for r in rows:
                x = sf.read(r["audio"])[0]
                if r["kind"] == "silence":
                    self.assertEqual(float(np.abs(x).max()), 0.0)
                else:
                    db = -int(r["kind"].rsplit("-", 1)[1][:-2])
                    self.assertAlmostEqual(20 * np.log10(np.sqrt(np.mean(x ** 2))), db, delta=0.5, msg=r["id"])
            self.assertEqual({r["kind"] for r in rows}, {"silence"} | {f"{k}-{d}db" for k in ("white-noise", "hum-50hz") for d in (60, 45, 30)})

    def test_the_whole_build_is_the_same_twice_on_the_host(self):
        if not (N.src_dir() / "TS3003b.wav").is_file():
            raise unittest.SkipTest("the nine extra meetings are not extracted")
        out = []
        for _ in range(2):
            with tempfile.TemporaryDirectory() as tmp:
                run = Path(tmp)
                (run / "data").mkdir()
                (run / "data" / "quiet-src").symlink_to(N.src_dir())
                N.build(run)
                files = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (run / "data" / "quiet").iterdir()}
                rows = [{k: v for k, v in json.loads(line).items() if k != "audio"} for line in (run / "data" / "quiet.jsonl").read_text().splitlines()]
                out.append((files, rows, json.loads((run / "data" / "quiet-summary.json").read_text())))
        self.assertEqual(out[0], out[1])
        self.assertGreater(len(out[0][0]), 1000)


def check_sets(rows: list[dict], summary: dict) -> list[str]:
    """Every from_set is allowed, no clip comes from a recording of a `new` or `reserve` set, and no speaker of the nine `quiet-only` meetings is in one.
    The seven meetings of `tune-en` and `check-en` are not held to the last rule: IS1008a and TS3004a share people with `new` and `reserve` recordings
    by the tables in sets.py (heard_before), and the summary lists them in `shared_with_later`."""
    bad = [f"{r['id']}: from_set {r['from_set']!r}" for r in rows if r["from_set"] not in N.FROM_SETS]
    later = {i for s in ("new-en", "new-th", "reserve-en", "reserve-th") for i in sets.SETS[s]}
    bad += [f"{r['id']}: comes from {r['from_meeting']}, a new or reserve recording" for r in rows if r["from_meeting"] in later]
    other = {p for i in later for p in sets.PEOPLE[i].split()}
    for name, m in summary["meetings"].items():
        mine = set(sets.PEOPLE[name].split()) if name in sets.PEOPLE else set(m["speakers"])
        if name in sets.PEOPLE and mine != set(m["speakers"]):
            bad.append(f"{name}: sets.PEOPLE and the rttm disagree")
        if m["from_set"] == "quiet-only" and (shared := mine & other):
            bad.append(f"{name}: speakers {sorted(shared)} are in a new or reserve recording")
    return bad


class OnlyAllowedSetsTests(unittest.TestCase):
    def test_only_allowed_sets_catches_planted_rows(self):
        rows = [{"id": "a", "from_set": "new-en", "from_meeting": "ES2011a"}, {"id": "b", "from_set": "tune-en", "from_meeting": "TS3004b"},
                {"id": "c", "from_set": "quiet-only", "from_meeting": "ES2004d"}]
        summary = {"meetings": {"ES2011a": {"speakers": ["FEE041"], "from_set": "tune-en"}, "TS3003b": {"speakers": ["MTD013PM"], "from_set": "quiet-only"},
                                "ES2004d": {"speakers": ["FEE013"], "from_set": "quiet-only"}}}
        got = check_sets(rows, summary)
        self.assertEqual(len([g for g in got if g.startswith("a:")]), 2)
        self.assertEqual(len([g for g in got if g.startswith("b:")]), 1)
        self.assertTrue(any(g.startswith("TS3003b: speakers ['MTD013PM']") for g in got))
        self.assertFalse(any(g.startswith("c:") or g.startswith("ES2004d") for g in got))

    def test_only_allowed_sets(self):
        rows, summary = _saved()
        self.assertEqual(check_sets(rows, summary), [])
        self.assertEqual({r["from_set"] for r in rows}, set(N.FROM_SETS))
        extra = {m for m, v in summary["meetings"].items() if v["from_set"] == "quiet-only"}
        self.assertEqual(extra, set(N.EXTRA))
        self.assertFalse(extra & {i for ids in sets.SETS.values() for i in ids})  # the nine are used for nothing else


class EmptyReferenceTests(unittest.TestCase):
    def test_a_meeting_with_an_empty_reference_stops_with_its_name(self):
        with self.assertRaises(N.EmptyReference) as c:
            N.meeting_stretches("TS3003x", [], [], 100.0)
        self.assertTrue(str(c.exception).startswith("TS3003x"))
        with self.assertRaises(N.EmptyReference) as c:
            N.meeting_stretches("ES2004x", [(1.0, 2.0, "a")], [], 100.0)  # words came with the meeting and there are none
        self.assertTrue(str(c.exception).startswith("ES2004x"))
        self.assertEqual(N.meeting_stretches("ok", [(1.0, 2.0, "a")], None, 100.0)[0][0], 3.0)  # the nine have speaker times only

    def test_an_empty_rttm_file_stops_the_cutting(self):
        with tempfile.TemporaryDirectory() as tmp:
            wav, rttm = Path(tmp) / "m.wav", Path(tmp) / "m.rttm"
            sf.write(wav, np.zeros(16000 * 20, np.float32), N.RATE, subtype="PCM_16")
            rttm.write_text("")
            with self.assertRaises(N.EmptyReference) as c:
                N.meeting_rows({"id": "IS1009x", "from_set": "quiet-only", "audio": str(wav), "rttm": str(rttm), "words": None}, Path(tmp) / "clips")
            self.assertTrue(str(c.exception).startswith("IS1009x"))
            self.assertFalse((Path(tmp) / "clips").exists())  # nothing was written for it


if __name__ == "__main__":
    unittest.main()
