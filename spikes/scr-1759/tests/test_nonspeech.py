"""Tests of nonspeech.py: the clips with no speech (K11).
Run: cd spikes/scr-1759 && timeout 120 <python> -m unittest tests.test_nonspeech
Classes ending in OnHost read the clips saved in the run folder (`python -B nonspeech.py build` makes them) and print ids, times and counts only.
One test fetches a single public meeting again (network, the data venv) and skips with a message when pyarrow is not installed."""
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


def synthetic(tmp: str, noise: float = 0.01):
    """A 60 s recording whose samples differ everywhere, with TURNS in an rttm."""
    x = (np.random.default_rng(1).standard_normal(int(DUR * N.RATE)) * noise).astype(np.float32)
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
            rows, n = N.meeting_rows(src, Path(tmp) / "clips", x, N.common.load_rttm(src["rttm"]), WORDS, [])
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
            rows, _ = N.meeting_rows(src, Path(tmp) / "clips", x, N.common.load_rttm(src["rttm"]), WORDS, [])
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
            all_rows, _ = N.meeting_rows(src, Path(tmp) / "a", x, tc, WORDS, [])
            with_gap, _ = N.meeting_rows(src, Path(tmp) / "b", x, tc, WORDS, [16.0])
            dropped = {r["id"] for r in all_rows} - {r["id"] for r in with_gap}
            self.assertTrue(dropped)
            self.assertTrue(all(r["start"] <= 16.0 <= r["end"] for r in all_rows if r["id"] in dropped))
            self.assertTrue(all(not (r["start"] <= 16.0 <= r["end"]) for r in with_gap))
            self.assertTrue({r["stretch"] for r in all_rows} == {r["stretch"] for r in with_gap} or len(with_gap) < len(all_rows))
            self.assertGreater(len(with_gap), len(dropped))

    def test_rows_carry_stretch_licence_and_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            x, src = synthetic(tmp)
            rows, n = N.meeting_rows(src, Path(tmp) / "c", x, N.common.load_rttm(src["rttm"]), WORDS, [])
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
            self.assertFalse([r["id"] for r in rows if r["from_meeting"] == m and any(r["start"] <= g <= r["end"] for g in gaps)], m)  # no clip holds a gap mark
        self.assertEqual(violations(rows, ref), [])
        self.assertGreater(sum(r["source"] == "ami" for r in rows), 1000)  # the check had clips to look at
        self.assertTrue(all(r["seconds"] <= N.MAX_S + 1e-9 for r in rows))

    def test_saved_clips_hold_the_samples_of_the_meetings_on_disk(self):
        rows, _ = _saved()
        n = 0
        for src in N.sources():
            mine = [r for r in rows if r["from_meeting"] == src["id"]]
            self.assertEqual(wrong_samples(mine, N.common.load_audio(src["audio"])), [], src["id"])
            n += len(mine)
        self.assertGreater(n, 500)

    def test_a_fetched_meeting_holds_the_samples_of_its_recording(self):
        rows, summary = _saved()
        if not summary["fetched"]:
            raise unittest.SkipTest("no meeting was fetched")
        try:
            import nonspeech_fetch as F
        except ImportError as e:
            raise unittest.SkipTest(f"needs the data venv: {e}")
        m = summary["fetched"][0]
        x, turns, _ = F.meeting(m, F.index(N.src_dir() / "index.json")[m])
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
        self.assertEqual(summary["voiced_clips"]["all"], sum(r["voice_seconds"] >= N.VOICE_MIN_S for r in rows))
        self.assertEqual(summary["voiced_stretches"], len({r["stretch"] for r in ami if r["voice_seconds"] >= N.VOICE_MIN_S}))
        self.assertEqual(summary["stretch_ids"], len({r["stretch"] for r in ami}))
        for m, v in summary["meetings"].items():  # the per-meeting figures add up to the totals
            mine = [r for r in ami if r["from_meeting"] == m]
            self.assertEqual((v["clips"], v["voiced_clips"]), (len(mine), sum(r["voice_seconds"] >= N.VOICE_MIN_S for r in mine)), m)
            self.assertEqual(v["voiced_stretches"], len({r["stretch"] for r in mine if r["voice_seconds"] >= N.VOICE_MIN_S}), m)
        self.assertEqual(sum(v["voiced_clips"] for v in summary["meetings"].values()), summary["voiced_clips"]["short"] + summary["voiced_clips"]["long"])
        if summary["voiced_clips"]["all"] < N.WANT["voiced"]:
            self.assertTrue(any(s.startswith("voiced") for s in summary["shortfall"]))
        self.assertEqual(len({r["id"] for r in rows}), len(rows))
        for r in rows:
            self.assertEqual(r["language"], "en")
            self.assertTrue(r["licence"] and r["origin"] and r["stretch"] if r["source"] == "ami" else r["licence"] and r["origin"])
            info = sf.info(r["audio"])
            self.assertEqual((info.samplerate, info.channels), (16000, 1), r["id"])
            self.assertAlmostEqual(info.frames / 16000, r["seconds"], delta=0.001, msg=r["id"])
        self.assertEqual(sum(m["clips"] for m in summary["meetings"].values()), len(by["short"]) + len(by["long"]))
        self.assertEqual(len(summary["meetings"]), 16 + len(summary["fetched"]))

    def test_the_meetings_added_follow_the_rule_and_stop_at_150_voiced_clips(self):
        rows, summary = _saved()
        fetched = summary["fetched"]
        if not fetched:
            raise unittest.SkipTest("no meeting was fetched")
        idx = json.loads((N.src_dir() / "index.json").read_text())
        used = set(summary["meetings"]) - set(fetched) | {i for s in ("new-en", "reserve-en") for i in sets.SETS[s]}
        chosen, skipped = N.choose(list(idx), N.speakers_of_meetings(), used, N.LATER_PEOPLE)
        self.assertEqual(fetched, chosen[:len(fetched)])
        self.assertEqual(summary["left_out"], skipped)
        voiced = sum(v["voiced_clips"] for m, v in summary["meetings"].items() if m not in fetched)
        for i, m in enumerate(fetched):
            self.assertLess(voiced, N.FETCH_UNTIL, f"{m} was added after {voiced} voiced clips")
            voiced += summary["meetings"][m]["voiced_clips"]
        self.assertTrue(voiced >= N.FETCH_UNTIL or len(fetched) == len(chosen), f"{voiced} voiced clips and meetings left")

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
        self.assertEqual(extra, set(N.EXTRA) | set(summary["fetched"]))
        self.assertFalse(extra & {i for ids in sets.SETS.values() for i in ids})  # these are used for nothing else
        # the speakers by the corpus's own meeting list (not the rttm) are not in a new or reserve recording either
        who = N.speakers_of_meetings()
        self.assertFalse([m for m in extra if who[m] & N.LATER_PEOPLE])
        self.assertTrue(all(m not in N.NEVER for m in extra))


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
