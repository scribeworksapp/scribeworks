"""Tests of nonspeech.py: the clips with no speech (K11).
Run: cd spikes/scr-1759 && timeout 120 <python> -m unittest tests.test_nonspeech
Classes ending in OnHost read the clips saved in the run folder (`python -B nonspeech.py build` makes them) and print ids, times and counts only.
One test fetches a single public meeting again (network, the data venv) and skips with a message when pyarrow is not installed."""
import hashlib
import io
import json
import subprocess
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
import nonspeech as N  # noqa: E402
import nonspeech_fetch as F  # noqa: E402
import sets  # noqa: E402

MARGIN = N.MARGIN_S


def speech_near(clip: dict, turns, words, margin: float = MARGIN - 1e-6) -> list[str]:
    """What touches [start - margin, end + margin] of a clip: the turns and words (as counts of each) that overlap it."""
    lo, hi = clip["start"] - margin, clip["end"] + margin
    hit_t = sum(1 for s, e, *_ in turns if s < hi and e > lo)
    hit_w = sum(1 for w in words or [] if w["start"] < hi and w["end"] > lo)
    return ([f"{hit_t} turns"] if hit_t else []) + ([f"{hit_w} words"] if hit_w else [])


def violations(rows: list[dict], reference: dict) -> list[str]:
    """Clips from meetings that sit within MARGIN of a turn or word, or outside the meeting's first and last turn or word.
    `reference` maps a meeting to (turns, words)."""
    out = []
    for r in rows:
        if r["source"] != "ami":
            continue
        turns, words = reference[r["from_meeting"]]
        if h := speech_near(r, turns, words):
            out.append(f"{r['id']}: {', '.join(h)}")
        busy = [t[:2] for t in turns] + [(w["start"], w["end"]) for w in words]
        if r["start"] < min(s for s, _ in busy) or r["end"] > max(e for _, e in busy):
            out.append(f"{r['id']}: outside the first and last turn or word")
    return out


def wrong_samples(rows: list[dict], x: np.ndarray) -> list[str]:
    """Clips whose saved samples are not the recording's samples at [start, end]."""
    out = []
    for r in rows:
        a, b = round(r["start"] * N.RATE), round(r["end"] * N.RATE)
        got = N.common.load_audio(r["audio"])
        if len(got) != b - a or not np.array_equal(got, x[a:b]):
            out.append(r["id"])
    return out


TURNS = [(10.0, 12.0, "a"), (20.0, 21.0, "b"), (40.0, 41.0, "a")]
WORDS = [{"start": 10.2, "end": 11.0}, {"start": 30.0, "end": 30.5}]
DUR = 60.0


def buzz(seconds: tuple[float, float], level: float = 0.08, f0: float = 140.0) -> np.ndarray:
    """A voiced-like sound: a steady pitch with harmonics, over the given seconds of a DUR s recording."""
    t = np.arange(int(DUR * N.RATE)) / N.RATE
    y = sum(np.sin(2 * np.pi * f0 * k * t) / k for k in range(1, 8)) * level
    return np.where((t >= seconds[0]) & (t < seconds[1]), y, 0.0).astype(np.float32)


def synthetic(tmp: str, noise: float = 0.01, extra=None):
    """A 60 s recording whose samples differ everywhere, with TURNS in an rttm. `extra` is added to the samples (a buzz, say)."""
    x = (np.random.default_rng(1).standard_normal(int(DUR * N.RATE)) * noise).astype(np.float32)
    if extra is not None:
        x = np.clip(x + extra, -1, 1).astype(np.float32)
    wav, rttm = Path(tmp) / "m.wav", Path(tmp) / "m.rttm"
    sf.write(wav, x, N.RATE, subtype="PCM_16")
    rttm.write_text("".join(f"SPEAKER m 1 {s} {e - s} <NA> <NA> {sp} <NA> <NA>\n" for s, e, sp in TURNS))
    x = N.common.load_audio(wav)  # as saved: 16-bit
    return x, {"id": "m", "from_set": "tune-en", "audio": str(wav), "rttm": str(rttm)}


class StretchTests(unittest.TestCase):
    def test_stretches_keep_the_distance_and_show_the_finder_finds_something(self):
        got = N.stretches(TURNS, WORDS)
        # gaps between first and last speech: 12-20, 21-30 (word at 30), 30.5-40; each pulled in by 1 s on both sides
        want = [(13.0, 19.0), (22.0, 29.0), (31.5, 39.0)]
        self.assertEqual(len(got), len(want))
        for g, w in zip(got, want):
            self.assertAlmostEqual(g[0], w[0], delta=0.002)
            self.assertAlmostEqual(g[1], w[1], delta=0.002)

    def test_time_before_the_first_and_after_the_last_speech_is_not_quiet(self):
        got = N.stretches(TURNS, WORDS)
        self.assertGreater(min(s for s, _ in got), 12.0 - 1e-9)  # the 0-10 s before the first turn and the 41-60 s after the last are not there
        self.assertLess(max(e for _, e in got), 40.0)
        self.assertEqual(N.stretches([(5.0, 6.0, "a")], []), [])  # one turn: no time between turns at all
        self.assertEqual(len(N.stretches([(0.0, 1.0, "a"), (20.0, 21.0, "a")], [])), 1)

    def test_a_word_outside_every_turn_still_blocks_its_neighbourhood(self):
        without = N.stretches(TURNS, [])
        with_word = N.stretches(TURNS, WORDS)
        self.assertEqual(len(with_word), len(without) + 1)  # the word at 30 s splits one stretch in two

    def test_short_gaps_are_left_out(self):
        self.assertEqual(N.stretches([(0.0, 5.0, "a"), (7.5, 9.0, "a")], [], min_len=1.0), [])  # 2.5 s gap, 0.5 s left

    def test_cut_pieces_cover_the_stretch_and_long_ones_stay_whole_up_to_15_s(self):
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
        self.assertEqual([p[:2] for p in N.cut((0.0, 15.0)) if p[2] == "long"], [(0.0, 15.0)])  # 15 s is still one piece

    def test_a_stretch_over_15_s_is_cut_into_equal_pieces_of_at_most_15_s(self):
        long = [p for p in N.cut((100.0, 289.0)) if p[2] == "long"]
        self.assertEqual(len(long), 13)  # 189 s: ceil(189 / 15)
        self.assertTrue(all(e - s <= N.MAX_S + 1e-9 for s, e, _ in long))
        self.assertAlmostEqual(long[0][0], 100.0)
        self.assertAlmostEqual(long[-1][1], 289.0)
        for a, b in zip(long, long[1:]):
            self.assertAlmostEqual(a[1], b[0])
        self.assertEqual({round(e - s, 2) for s, e, _ in long}, {round(189 / 13, 2)})
        self.assertEqual(len(N.cut((0.0, 15.2))[-2:]), 2)  # 15.2 s: two pieces of 7.6 s
        self.assertEqual([round(e - s, 1) for s, e, k in N.cut((0.0, 15.2)) if k == "long"], [7.6, 7.6])


class ChooseTests(unittest.TestCase):
    def test_meetings_are_chosen_alphabetically_by_rule_and_nothing_else(self):
        speakers = {"EN2001a": {"p1"}, "EN2001b": {"p2"}, "ES2004b": {"p3"}, "ES2004c": {"p3"}, "ES2004e": {"p4"}, "IS1009a": {"p5"}, "IB4005": {"later"},
                    "TS3003e": {"p6"}}
        chosen, skipped = N.choose(list(speakers)[::-1], speakers, used={"EN2001a", "IS1009a"}, later_people={"later"})
        self.assertEqual(chosen, ["EN2001b", "ES2004e", "TS3003e"])
        self.assertEqual(skipped["IB4005"], "shares later")
        self.assertEqual(skipped["ES2004b"], "never used")
        self.assertNotIn("EN2001a", skipped)  # already used: not a choice and not a skip

    def test_a_meeting_sharing_one_person_is_skipped(self):
        chosen, skipped = N.choose(["A1", "A2"], {"A1": {"x", "later"}, "A2": {"y"}}, set(), {"later"})
        self.assertEqual((chosen, list(skipped)), (["A2"], ["A1"]))


class NoReferenceWordsInsideTests(unittest.TestCase):
    def test_no_reference_words_inside(self):
        with tempfile.TemporaryDirectory() as tmp:
            x, src = synthetic(tmp)
            rows, n, _ = N.meeting_rows(src, Path(tmp) / "clips", x, N.common.load_rttm(src["rttm"]), WORDS, [])
            self.assertEqual(n, 3)
            self.assertGreater(len(rows), 3)
            self.assertEqual(violations(rows, {"m": (TURNS, WORDS)}), [])
            # a planted clip that covers a turn, one 0.5 s from a word, one over a word outside every turn, and ones before the first and after the last speech are caught
            planted = [{"id": f"p{i}", "source": "ami", "from_meeting": "m", "start": s, "end": e} for i, (s, e) in
                       enumerate([(9.0, 13.0), (12.5, 15.0), (28.0, 31.0), (2.0, 5.0), (50.0, 55.0)], 1)]
            self.assertEqual({v.split(":")[0] for v in violations(planted, {"m": (TURNS, WORDS)})}, {"p1", "p2", "p3", "p4", "p5"})
            self.assertEqual(violations([{**planted[0], "source": "made"}], {"m": (TURNS, WORDS)}), [])  # made clips have no meeting to check

    def test_the_clips_hold_the_samples_of_the_recording_at_start_to_end(self):
        with tempfile.TemporaryDirectory() as tmp:
            x, src = synthetic(tmp)
            rows, _, _ = N.meeting_rows(src, Path(tmp) / "clips", x, N.common.load_rttm(src["rttm"]), WORDS, [])
            self.assertEqual(wrong_samples(rows, x), [])
            # every clip cut from the start of the recording instead: same lengths, wrong samples
            wrong_dir = Path(tmp) / "wrong"
            for r in rows:
                n = round((r["end"] - r["start"]) * N.RATE)
                N._wav(wrong_dir / Path(r["audio"]).name, x[:n])
            moved = [{**r, "audio": str(wrong_dir / Path(r["audio"]).name)} for r in rows]
            self.assertEqual(wrong_samples(moved, x), [r["id"] for r in rows])
            # one clip shifted by one sample is caught too
            shifted = {**rows[0], "audio": str(wrong_dir / "shift.wav")}
            a = round(rows[0]["start"] * N.RATE)
            N._wav(Path(shifted["audio"]), x[a + 1:a + 1 + round((rows[0]["end"] - rows[0]["start"]) * N.RATE)])
            self.assertEqual(wrong_samples([shifted], x), [rows[0]["id"]])

    def test_a_gap_mark_inside_a_clip_drops_the_clip_and_the_stretch_keeps_the_others(self):
        with tempfile.TemporaryDirectory() as tmp:
            x, src = synthetic(tmp)
            tc = N.common.load_rttm(src["rttm"])
            all_rows, _, _ = N.meeting_rows(src, Path(tmp) / "a", x, tc, WORDS, [])
            with_gap, _, _ = N.meeting_rows(src, Path(tmp) / "b", x, tc, WORDS, [(16.0, 16.0)])
            dropped = {r["id"] for r in all_rows} - {r["id"] for r in with_gap}
            self.assertTrue(dropped)
            self.assertTrue(all(r["start"] <= 16.0 <= r["end"] for r in all_rows if r["id"] in dropped))
            self.assertTrue(all(not (r["start"] <= 16.0 <= r["end"]) for r in with_gap))
            self.assertGreater(len(with_gap), len(dropped))

    def test_a_gap_mark_is_compared_by_its_whole_span(self):
        stretch = [(10.0, 19.0)]
        pieces = lambda gaps: {(c["start"], c["end"], c["kind"]) for c in N.plan_clips(stretch, gaps)}  # noqa: E731
        every = pieces([])
        self.assertEqual(len(every), 4)
        self.assertEqual(pieces([(9.0, 10.5)]), {p for p in every if p[0] > 10.5})  # starts before the stretch, runs into its first piece: not only the start counts
        self.assertEqual(pieces([(8.0, 9.9)]), every)  # ends before the stretch: nothing touched
        self.assertEqual(pieces([(19.0, 19.0)]), {p for p in every if p[1] < 19.0})  # a mark at the end touches the last piece (the point is inside)
        self.assertEqual(pieces([(19.2, 20.0)]), every)

    def test_judged_clips_never_overlap_and_a_short_clip_whose_long_piece_went_is_judged(self):
        plan = N.plan_clips([(10.0, 19.0), (30.0, 33.0), (40.0, 41.5)], [])
        by_stretch = {}
        for c in plan:
            by_stretch.setdefault(c["stretch_start"], []).append(c)
        self.assertEqual([c["judged"] for c in by_stretch[10.0] if c["kind"] == "short"], [False] * 3)  # the whole stretch is one long piece
        self.assertTrue([c["judged"] for c in by_stretch[10.0] if c["kind"] == "long"] == [True])
        self.assertEqual([c["judged"] for c in by_stretch[30.0]], [True])  # 3 s: one short clip, no long piece
        self.assertEqual([c["judged"] for c in by_stretch[40.0]], [True])
        judged = sorted((c["start"], c["end"]) for c in plan if c["judged"])
        self.assertTrue(all(a[1] <= b[0] for a, b in zip(judged, judged[1:])))
        # the long piece meets a gap mark and goes: the short clips that do not meet it stay and are now judged
        plan = N.plan_clips([(10.0, 19.0)], [(10.0, 10.0)])
        self.assertEqual([c["kind"] for c in plan], ["short", "short"])
        self.assertEqual([c["judged"] for c in plan], [True, True])
        # a long stretch in pieces of at most 15 s: shorts overlapping a kept piece are not judged, the others are
        plan = N.plan_clips([(0.0, 40.0)], [(30.0, 31.0)])
        longs = [(c["start"], c["end"]) for c in plan if c["kind"] == "long"]
        self.assertEqual(len(longs), 2)  # three pieces of 13.3 s, the middle... the one with the gap goes
        for c in plan:
            if c["kind"] == "short":
                self.assertEqual(c["judged"], not any(c["start"] < e and s < c["end"] for s, e in longs))
        judged = sorted((c["start"], c["end"]) for c in plan if c["judged"])
        self.assertTrue(all(a[1] <= b[0] + 1e-9 for a, b in zip(judged, judged[1:])))
        self.assertTrue(any(c["judged"] for c in plan if c["kind"] == "short"))

    def test_a_meeting_with_a_talking_pitch_in_its_quiet_clips_is_left_out_and_one_with_a_little_stays(self):
        with tempfile.TemporaryDirectory() as tmp:
            x, src = synthetic(tmp, extra=buzz((13.0, 19.0)) + buzz((22.0, 29.0)))  # most of the quiet time
            rows, n, share = N.meeting_rows(src, Path(tmp) / "left", x, N.common.load_rttm(src["rttm"]), WORDS, [])
            self.assertGreater(share, 0.5)
            self.assertEqual((rows, n), ([], 3))
            self.assertFalse((Path(tmp) / "left").exists())  # nothing written for it
            x, src = synthetic(tmp, extra=buzz((14.0, 15.0)))  # a laugh-like second of pitch in 20 s of noise
            rows, n, share = N.meeting_rows(src, Path(tmp) / "kept", x, N.common.load_rttm(src["rttm"]), WORDS, [])
            self.assertTrue(0.01 < share < N.PITCH_MAX_SHARE, share)
            self.assertTrue(rows)
            x, src = synthetic(tmp)  # noise only
            self.assertLess(N.meeting_rows(src, Path(tmp) / "noise", x, N.common.load_rttm(src["rttm"]), WORDS, [])[2], 0.01)

    def test_the_share_is_over_the_short_clips_and_the_gate_ignores_quiet_pitch(self):
        with tempfile.TemporaryDirectory() as tmp:
            x, _ = synthetic(tmp, extra=buzz((13.0, 19.0), level=0.08))
            share, frames = N.pitch_share(x, [(13.0, 19.0)])
            self.assertGreater(share, 0.8)
            self.assertEqual(frames, int(6 * N.RATE) // N.PITCH_FRAME)
            self.assertLess(N.pitch_share(x, [(23.0, 29.0)])[0], 0.01)  # the same recording elsewhere: noise
            x, _ = synthetic(tmp, extra=buzz((13.0, 19.0), level=0.001))  # a pitch far under the recording's floor does not count
            self.assertLess(N.pitch_share(x, [(13.0, 19.0)])[0], 0.05)

    def test_manual_marks_keeps_every_word_of_every_file_and_the_span_of_each_gap(self):
        with tempfile.TemporaryDirectory() as tmp:
            words = Path(tmp) / "words"
            words.mkdir()
            ns = 'xmlns:nite="http://nite.sourceforge.net/"'
            (words / "XX1000a.A.words.xml").write_text(f"""<?xml version="1.0"?><nite:root {ns}>
<w nite:id="a" starttime="1.0" endtime="1.5">one</w><w nite:id="b" starttime="2.0" endtime="2.5" punc="true">.</w>
<gap nite:id="c" starttime="3.0" endtime="4.5"/><w nite:id="d" starttime="5.0" endtime="5.2" trunc="true">tw</w><w nite:id="e">no times</w>
<vocalsound nite:id="f" starttime="6.0" endtime="6.5" type="laugh"/></nite:root>""")
            (words / "XX1000a.B.words.xml").write_text(f"""<?xml version="1.0"?><nite:root {ns}>
<w nite:id="g" starttime="7.0" endtime="7.4">two</w><gap nite:id="h" starttime="8.0" endtime="8.0"/></nite:root>""")
            (words / "XX1000b.A.words.xml").write_text(f"""<?xml version="1.0"?><nite:root {ns}><w nite:id="i" starttime="0.1" endtime="0.2">other</w></nite:root>""")
            w, g = N.manual_marks("XX1000a", tmp)
            self.assertEqual([(x["start"], x["end"]) for x in w], [(1.0, 1.5), (2.0, 2.5), (5.0, 5.2), (7.0, 7.4)])  # every word with times, both files, none of the other meeting
            self.assertEqual(g, [(3.0, 4.5), (8.0, 8.0)])  # the whole span of a gap
            with self.assertRaises(N.EmptyReference) as c:
                N.manual_marks("XX9999", tmp)
            self.assertTrue(str(c.exception).startswith("XX9999"))

    def test_rows_carry_stretch_licence_and_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            x, src = synthetic(tmp)
            rows, n, _ = N.meeting_rows(src, Path(tmp) / "c", x, N.common.load_rttm(src["rttm"]), WORDS, [])
            self.assertEqual(len({r["stretch"] for r in rows}), n)
            for r in rows:
                self.assertTrue(r["stretch"].startswith("m-s") and r["licence"] == "CC BY 4.0" and "AMI" in r["origin"] and r["language"] == "en")
                self.assertLessEqual(r["seconds"], N.MAX_S + 1e-9)

    def test_saved_clips_on_the_host(self):
        rows, summary = _saved()
        ref = {}
        for m in summary["meetings"]:
            turns = N.common.load_rttm(N.src_dir() / f"{m}.rttm") if (N.src_dir() / f"{m}.rttm").is_file() else None
            if turns is None:
                turns = N.common.load_rttm(next(s["rttm"] for s in N.sources() if s["id"] == m))
            words, gaps = N.manual_marks(m)
            ref[m] = (turns, words)
            self.assertFalse([r["id"] for r in rows if r["from_meeting"] == m and any(gs <= r["end"] and ge >= r["start"] for gs, ge in gaps)], m)  # no clip meets a gap mark
        self.assertEqual(violations(rows, ref), [])
        self.assertGreater(sum(r["source"] == "ami" for r in rows), 1000)  # the check had clips to look at
        self.assertTrue(all(r["seconds"] <= N.MAX_S + 1e-9 for r in rows))

    def test_no_two_judged_clips_of_a_meeting_overlap_on_the_host(self):
        rows, _ = _saved()
        judged = [r for r in rows if r["judged"] and r["source"] == "ami"]
        self.assertGreater(len(judged), 500)
        by = {}
        for r in judged:
            by.setdefault(r["from_meeting"], []).append((r["start"], r["end"], r["id"]))
        for m, spans in by.items():
            spans.sort()
            self.assertEqual([b[2] for a, b in zip(spans, spans[1:]) if b[0] < a[1] - 1e-9], [], m)
        self.assertTrue(all(r["judged"] for r in rows if r["source"] == "made"))
        self.assertTrue(all(r["judged"] for r in rows if r["kind"] == "long"))
        short_not_judged = [r for r in rows if r["kind"] == "short" and not r["judged"]]
        self.assertTrue(short_not_judged)  # the overlap exists, and each of these meets a long piece of its stretch
        longs = {}
        for r in rows:
            if r["kind"] == "long":
                longs.setdefault(r["stretch"], []).append((r["start"], r["end"]))
        for r in short_not_judged:
            self.assertTrue(any(r["start"] < e and s < r["end"] for s, e in longs.get(r["stretch"], [])), r["id"])
        for r in rows:
            if r["kind"] == "short" and r["judged"]:
                self.assertFalse(any(r["start"] < e and s < r["end"] for s, e in longs.get(r["stretch"], [])), r["id"])

    def test_saved_clips_hold_the_samples_of_the_meetings_on_disk(self):
        rows, _ = _saved()
        n = 0
        for src in N.sources():
            mine = [r for r in rows if r["from_meeting"] == src["id"]]
            if not mine:
                continue  # left out for its pitch
            self.assertEqual(wrong_samples(mine, N.common.load_audio(src["audio"])), [], src["id"])
            n += len(mine)
        self.assertGreater(n, 500)

    def test_a_fetched_meeting_holds_the_samples_of_its_recording(self):
        rows, summary = _saved()
        if not summary["fetched"]:
            raise unittest.SkipTest("no meeting was fetched")
        try:
            import pyarrow  # noqa: F401
        except ImportError as e:
            raise unittest.SkipTest(f"needs the data venv: {e}")
        m = summary["fetched"][0]
        with tempfile.TemporaryDirectory() as tmp:
            x, turns, _ = F.Cache([m], F.index(N.src_dir() / "index.json"), Path(tmp)).meeting(m)
        self.assertEqual(wrong_samples([r for r in rows if r["from_meeting"] == m], x), [])
        self.assertTrue([r for r in rows if r["from_meeting"] == m])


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
        ami = [r for r in rows if r["source"] == "ami"]
        voiced = lambda rs: sum(r["voice_seconds"] >= N.VOICE_MIN_S for r in rs)  # noqa: E731
        self.assertEqual(summary["voiced_clips"]["all"], voiced(rows))
        self.assertEqual(summary["judged_voiced_clips"]["all"], voiced([r for r in rows if r["judged"]]))
        self.assertEqual(summary["judged_voiced_clips"]["made"], 0)
        self.assertEqual(summary["voiced_stretches"], len({r["stretch"] for r in ami if r["voice_seconds"] >= N.VOICE_MIN_S}))
        self.assertEqual(summary["stretch_ids"], len({r["stretch"] for r in ami}))
        for m, v in summary["meetings"].items():  # the per-meeting figures add up to the totals
            mine = [r for r in ami if r["from_meeting"] == m]
            self.assertEqual((v["clips"], v["voiced_clips"], v["judged_voiced_clips"], v["judged_clips"]),
                             (len(mine), voiced(mine), voiced([r for r in mine if r["judged"]]), sum(r["judged"] for r in mine)), m)
            self.assertEqual(v["voiced_stretches"], len({r["stretch"] for r in mine if r["voice_seconds"] >= N.VOICE_MIN_S}), m)
            self.assertEqual(v["pitch_share"], summary["pitch_share"][m])
            self.assertLessEqual(v["pitch_share"], N.PITCH_MAX_SHARE, m)
        self.assertEqual(sum(v["judged_voiced_clips"] for v in summary["meetings"].values()), summary["judged_voiced_clips"]["short"] + summary["judged_voiced_clips"]["long"])
        self.assertEqual(sum(v["voiced_clips"] for v in summary["meetings"].values()), summary["voiced_clips"]["short"] + summary["voiced_clips"]["long"])
        if summary["judged_voiced_clips"]["all"] < N.WANT["voiced"]:
            self.assertTrue(any(s.startswith("voiced") for s in summary["shortfall"]))
        self.assertEqual(len({r["id"] for r in rows}), len(rows))
        for r in rows:
            self.assertEqual(r["language"], "en")
            self.assertIn(r["judged"], (True, False))
            self.assertTrue(r["licence"] and r["origin"] and (r["stretch"] if r["source"] == "ami" else True))
            info = sf.info(r["audio"])
            self.assertEqual((info.samplerate, info.channels), (16000, 1), r["id"])
            self.assertAlmostEqual(info.frames / 16000, r["seconds"], delta=0.001, msg=r["id"])
        self.assertEqual(sum(m["clips"] for m in summary["meetings"].values()), len(by["short"]) + len(by["long"]))
        pitched = {m for m, why in summary["left_out"].items() if "talking pitch" in why}
        unusable = {m for m, why in summary["left_out"].items() if "not 16 kHz mono" in why}
        self.assertFalse(unusable & set(summary["meetings"]))
        self.assertEqual(pitched, {m for m, sh in summary["pitch_share"].items() if sh > N.PITCH_MAX_SHARE})
        self.assertEqual(len(summary["meetings"]), 16 + len(summary["evaluated"]) - len(pitched) - len(unusable))
        self.assertEqual(set(summary["meetings"]), set(N.sources_ids()) - pitched | set(summary["fetched"]))
        for m in pitched:
            self.assertNotIn(m, summary["meetings"])
            self.assertFalse([r for r in rows if r["from_meeting"] == m])
            self.assertFalse(list((N.RUN / "data" / "quiet").glob(f"{m}-*")))
        self.assertLessEqual(summary["fetched_bytes"], 20 * 10 ** 9)

    def test_the_meetings_added_follow_the_rule_and_stop_at_150_judged_voiced_clips(self):
        rows, summary = _saved()
        evaluated = summary["evaluated"]
        if not evaluated:
            raise unittest.SkipTest("no meeting was fetched")
        idx = json.loads((N.src_dir() / "index.json").read_text())
        used = {m for m in N.sources_ids()} | {i for s in ("new-en", "reserve-en") for i in sets.SETS[s]}
        chosen, never = N.choose(list(idx), N.speakers_of_meetings(), used, N.LATER_PEOPLE)
        self.assertEqual(evaluated, chosen[:len(evaluated)])  # alphabetical, nothing skipped, nothing out of order
        for m, why in never.items():
            self.assertEqual(summary["left_out"][m], why)
        voiced = sum(v["judged_voiced_clips"] for m, v in summary["meetings"].items() if m not in evaluated)
        for m in evaluated:
            self.assertLess(voiced, N.FETCH_UNTIL, f"{m} was looked at after {voiced} judged voiced clips")
            voiced += summary["meetings"][m]["judged_voiced_clips"] if m in summary["meetings"] else 0
        self.assertTrue(voiced >= N.FETCH_UNTIL or len(evaluated) == len(chosen), f"{voiced} judged voiced clips and meetings left")
        self.assertEqual(voiced, summary["judged_voiced_clips"]["short"] + summary["judged_voiced_clips"]["long"])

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

    def test_the_build_from_the_meetings_on_disk_is_the_same_twice(self):
        if not (N.src_dir() / "TS3003b.wav").is_file():
            raise unittest.SkipTest("the nine extra meetings are not extracted")
        out = []
        for _ in range(2):
            with tempfile.TemporaryDirectory() as tmp:
                run = Path(tmp)
                (run / "data").mkdir()
                (run / "data" / "quiet-src").symlink_to(N.src_dir())
                N.build(run, fetch=False)
                files = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (run / "data" / "quiet").iterdir()}
                rows = [{k: v for k, v in json.loads(line).items() if k != "audio"} for line in (run / "data" / "quiet.jsonl").read_text().splitlines()]
                out.append((files, rows, json.loads((run / "data" / "quiet-summary.json").read_text())))
        self.assertEqual(out[0], out[1])
        self.assertGreater(len(out[0][0]), 800)


def check_sets(rows: list[dict], summary: dict) -> list[str]:
    """Every from_set is allowed, no clip comes from a recording of a `new` or `reserve` set, and no speaker of the `quiet-only` meetings is in one.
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
        self.assertEqual(extra, (set(N.EXTRA) - set(summary["left_out"])) | set(summary["fetched"]))
        self.assertFalse(extra & {i for ids in sets.SETS.values() for i in ids})  # these are used for nothing else
        # the speakers by the corpus's own meeting list (not the rttm) are not in a new or reserve recording either
        who = N.speakers_of_meetings()
        self.assertFalse([m for m in extra if who[m] & N.LATER_PEOPLE])
        self.assertTrue(all(m not in N.NEVER for m in extra))


class MemoryTests(unittest.TestCase):
    def test_fast_len_is_the_next_length_with_no_prime_factor_over_5(self):
        def smooth(n):
            for p in (2, 3, 5):
                while n % p == 0:
                    n //= p
            return n == 1
        for n in (1, 2, 7, 11, 640, 641, 4000037, 84_000_001):
            got = N.fast_len(n)
            self.assertTrue(got >= n and smooth(got), (n, got))
            self.assertFalse([k for k in range(n, min(got, n + 2000)) if smooth(k)], n)

    def test_the_pitch_filter_of_a_prime_length_recording_stays_small_in_memory(self):
        """4000037 samples is prime: without padding the two FFTs need about six times the memory of a padded length."""
        code = ("import sys, resource, numpy as np\n"
                f"sys.path.insert(0, {str(HERE)!r})\n"
                "import nonspeech as N\n"
                "x = np.random.default_rng(0).standard_normal(4000037).astype(np.float32)\n"
                "peak = lambda: resource.getrusage(resource.RUSAGE_SELF).ru_maxrss\n"
                "before = peak()\n"
                "y, gate = N.pitch_prepare(x)\n"
                "print((peak() - before) // 1024, len(y))\n")
        extra_mb, n = map(int, subprocess.run([sys.executable, "-B", "-c", code], capture_output=True, text=True, check=True, timeout=60).stdout.split())
        self.assertEqual(n, 4000037)  # the padding is cut off again
        self.assertLess(extra_mb, 250)


class _Batch:
    """The part of a pyarrow record batch of one row that the cache uses."""

    def __init__(self, name: str, samples):
        self.name, self.samples = name, samples

    def column(self, column):
        return types.SimpleNamespace(field=lambda f: types.SimpleNamespace(to_pylist=lambda: [f"{self.name}.Array1-01.wav"]))

    def to_pylist(self):
        buf = io.BytesIO()
        sf.write(buf, self.samples, 16000, subtype="PCM_16", format="WAV")  # two columns make a stereo file
        return [{"audio": {"bytes": buf.getvalue()}, "timestamps_start": [2.0, 1.0], "timestamps_end": [2.5, 1.5], "speakers": [self.name + "b", self.name + "a"]}]


class CacheTests(unittest.TestCase):
    def test_a_row_group_is_read_once_and_a_meeting_is_gone_once_used(self):
        rng = np.random.default_rng(3)
        audio = {m: rng.integers(-32768, 32767, 1000, dtype=np.int16) for m in ("a", "b", "c", "d")}
        audio["s"] = np.zeros((1000, 2), np.int16)  # a stereo copy
        groups = {0: ["s", "a", "b", "c"], 1: ["d"]}  # c is not wanted
        reads, events = [], []

        def fake_file(path):
            def batches(batch_size, row_groups):  # no read_row_group: the whole group is never loaded at once
                self.assertEqual(batch_size, 1)
                reads.extend(row_groups)

                def each():
                    for rg in row_groups:
                        for m in groups[rg]:
                            yield _Batch(m, audio[m])
                    events.append("read to the end")
                return each()
            return types.SimpleNamespace(metadata=types.SimpleNamespace(row_group=lambda rg: types.SimpleNamespace(total_byte_size=1)), iter_batches=batches)

        where = {m: ("shard", rg) for rg, ms in groups.items() for m in ms}
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(F, "_file", fake_file), mock.patch.object(F, "check_space", lambda *a: None), \
                mock.patch.object(F, "_release", lambda: events.append("release")):
            spill = Path(tmp) / "spill"
            x, turns, speakers = F.Cache(["a", "b", "d", "s"], where, spill).meeting("a")  # s is in the way and does not stop it
            np.testing.assert_array_equal(x, audio["a"].astype(np.float32) / 32768)  # the very samples
            self.assertEqual(events[-2:], ["read to the end", "release"])  # memory is given back after the reader is gone too
            self.assertEqual((turns, speakers), ([(1.0, 1.5, "aa"), (2.0, 2.5, "ab")], ["aa", "ab"]))
            self.assertEqual(sorted(p.name for p in spill.iterdir()), ["a.flac", "a.json", "b.flac", "b.json", "s.json"])
            with self.assertRaises(F.Unusable) as c:
                F.Cache(["s"], where, spill).meeting("s")
            self.assertIn("2 channels", str(c.exception))
            restarted = F.Cache(["a", "b", "d", "s"], where, spill)  # a restart reads nothing again
            restarted.done("s")
            restarted.done("a")
            np.testing.assert_array_equal(restarted.meeting("b")[0], audio["b"].astype(np.float32) / 32768)
            self.assertEqual(reads, [0])
            self.assertEqual(sorted(p.name for p in spill.iterdir()), ["b.flac", "b.json"])  # a is gone
            restarted.done("b")
            restarted.meeting("d")
            self.assertEqual(reads, [0, 1])
            restarted.clear()
            self.assertFalse(spill.exists())


class BuildTests(unittest.TestCase):
    def test_build_leaves_out_the_pitched_meeting_and_stops_on_the_judged_voiced_count(self):
        """build() itself, over made-up meetings: every clip is called voiced, so the judged count is smaller than the count of all voiced clips."""
        plan = N.plan_clips(N.stretches(TURNS, WORDS), [])
        judged, every = sum(c["judged"] for c in plan), len(plan)
        self.assertLess(judged + 1, every)
        with tempfile.TemporaryDirectory() as tmp:
            quiet, src = synthetic(tmp)
            pitched, _ = synthetic(tmp, extra=buzz((13.0, 19.0)) + buzz((22.0, 29.0)))
            turns = N.common.load_rttm(src["rttm"])
            taken, done = [], []

            class Fake:
                def __init__(self, wanted, where, spill):
                    pass

                def meeting(self, name):
                    taken.append(name)
                    if name == "m0":
                        raise F.Unusable("2 channels")
                    return (pitched if name == "m1" else quiet), turns, ["p"]

                def done(self, name):
                    done.append(name)

                def clear(self):
                    pass

            (Path(tmp) / "run" / "data" / "quiet-src").mkdir(parents=True)  # F.index makes it in a real build
            names = ["m0", "m1", "m2", "m3", "m4"]
            with mock.patch.object(N, "sources", lambda run=None: []), mock.patch.object(N, "speakers_of_meetings", lambda: {}), \
                    mock.patch.object(N, "choose", lambda *a: (names, {})), mock.patch.object(N, "manual_marks", lambda m: (WORDS, [])), \
                    mock.patch.object(N, "voice_seconds", lambda paths: [2.0] * len(paths)), mock.patch.object(N, "FETCH_UNTIL", judged + 1), \
                    mock.patch.object(F, "index", lambda cache=None: {n: ("shard", 0) for n in names}), mock.patch.object(F, "Cache", Fake), \
                    mock.patch.object(F, "use_ledger", lambda path: None):
                summary = N.build(Path(tmp) / "run")
                self.assertEqual(taken, ["m0", "m1", "m2", "m3"])  # m2 alone holds more than judged + 1 voiced clips, but not judged ones
                self.assertEqual(done, taken)
                self.assertEqual((summary["evaluated"], summary["fetched"], list(summary["meetings"])), (names[:4], ["m2", "m3"], ["m2", "m3"]))
                self.assertEqual(summary["left_out"]["m0"], "2 channels")
                self.assertIn("talking pitch", summary["left_out"]["m1"])
                self.assertGreater(summary["pitch_share"]["m1"], 0.5)
                self.assertLess(summary["pitch_share"]["m2"], N.PITCH_MAX_SHARE)
                m2 = summary["meetings"]["m2"]
                self.assertEqual((m2["judged_voiced_clips"], m2["voiced_clips"]), (judged, every))
                taken.clear()
                again = N.build(Path(tmp) / "run", resume=True)  # from the saved parts: nothing is fetched and nothing changes
                self.assertEqual(taken, [])
                self.assertEqual(again["meetings"], summary["meetings"])


class EmptyReferenceTests(unittest.TestCase):
    def test_a_meeting_with_an_empty_reference_stops_with_its_name(self):
        with self.assertRaises(N.EmptyReference) as c:
            N.meeting_stretches("TS3003x", [], [])
        self.assertTrue(str(c.exception).startswith("TS3003x"))
        with self.assertRaises(N.EmptyReference) as c:
            N.meeting_stretches("ES2004x", [(1.0, 2.0, "a")], [])  # turns came and there is no word
        self.assertTrue(str(c.exception).startswith("ES2004x"))
        with self.assertRaises(N.EmptyReference) as c:
            N.meeting_stretches("EN2002x", [], [{"start": 1.0, "end": 2.0}])
        self.assertTrue(str(c.exception).startswith("EN2002x"))
        self.assertEqual(N.meeting_stretches("ok", [(1.0, 2.0, "a"), (9.0, 10.0, "a")], [{"start": 1.0, "end": 2.0}])[0][0], 3.0)

    def test_an_empty_rttm_file_stops_the_cutting(self):
        with tempfile.TemporaryDirectory() as tmp:
            wav, rttm = Path(tmp) / "m.wav", Path(tmp) / "m.rttm"
            sf.write(wav, np.zeros(16000 * 20, np.float32), N.RATE, subtype="PCM_16")
            rttm.write_text("")
            with self.assertRaises(N.EmptyReference) as c:
                N.meeting_rows({"id": "IS1009x", "from_set": "quiet-only", "audio": str(wav), "rttm": str(rttm)}, Path(tmp) / "clips", words=[{"start": 1.0, "end": 2.0}], gaps=[])
            self.assertTrue(str(c.exception).startswith("IS1009x"))
            self.assertFalse((Path(tmp) / "clips").exists())  # nothing was written for it


if __name__ == "__main__":
    unittest.main()
