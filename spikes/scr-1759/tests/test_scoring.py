"""cd spikes/scr-1759 && timeout 120 <python> -B -m unittest tests.test_scoring
Tests that need a model's saved output or an internal recording are in classes whose name ends in OnHost."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))

import scoring  # noqa: E402
from tests import made_up  # noqa: E402


def run_of(row, lines, turns=None):
    return {"meeting": row["id"], "lines": lines, "turns": turns if turns is not None else []}


class Folder(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)


class HandMade(Folder):
    def case(self, language, ref_text, base_text, run_text, name):
        entries = [{"start": 0.0, "end": 4.0, "speaker": "p0", "text": ref_text}]
        row = made_up.make_row(self.dir, name, entries, language=language)
        line = lambda t: [{"start": 0.0, "end": 4.0, "text": t, "speaker": "p0"}]
        turns = [[0, 4000, 1]]
        return scoring.score(row, run_of(row, line(run_text), turns), base=run_of(row, line(base_text), turns))

    def test_recovered_and_lost(self):
        # reference a..h; the base has a..e; the run has a..d, g, h and a word no reference has.
        english = self.case("en", "red blue green pink gold gray rose tan", "red blue green pink gold", "red blue green pink rose tan zzzz", "EN1")
        self.assertEqual(english["vs_base"], {"recovered": 2, "lost": 1, "added": 3, "unmatched": 1})
        thai = self.case("th", "กขคงจฉชซ", "กขคงจ", "กขคงชซฟ", "TH1")
        self.assertEqual(thai["unit"], "character")
        self.assertEqual(thai["vs_base"], {"recovered": 2, "lost": 1, "added": 3, "unmatched": 1})

    def test_nothing_changed_has_no_changes(self):
        same = self.case("en", "red blue green pink", "red blue green pink", "red blue green pink", "EN2")
        self.assertEqual(same["vs_base"], {"recovered": 0, "lost": 0, "added": 0, "unmatched": 0})

    def test_without_a_base_there_is_no_vs_base(self):
        row = made_up.make_row(self.dir, "EN3", [{"start": 0.0, "end": 4.0, "speaker": "p0", "text": "red blue"}])
        self.assertIsNone(scoring.score(row, run_of(row, [], [[0, 4000, 1]]))["vs_base"])

    def test_agreement_both_ways(self):
        entries = [{"start": 0.0, "end": 4.0, "speaker": "p0", "text": "red blue green pink"}]
        row = made_up.make_row(self.dir, "EN4", entries)
        got = scoring.score_words(row, [{"start": 0, "end": 4, "text": "red blue plum", "speaker": "p0"}])
        self.assertAlmostEqual(got["agree_ref"], 2 / 4)
        self.assertAlmostEqual(got["agree_run"], 2 / 3)


class Refusals(Folder):
    def test_score_raises_for_another_recording(self):
        a = made_up.make_row(self.dir, "R1", made_up.long_entries(1, minutes=2))
        b = made_up.make_row(self.dir, "R2", made_up.long_entries(2, minutes=2))
        with self.assertRaisesRegex(ValueError, "R2.*R1"):
            scoring.score(a, run_of(b, []))
        with self.assertRaisesRegex(ValueError, "R2.*R1"):
            scoring.score(a, run_of(a, [], [[0, 1000, 1]]), base=run_of(b, []))

    def test_compare_refuses_other_recordings_and_other_references(self):
        a = made_up.make_row(self.dir, "R1", made_up.long_entries(1, minutes=2))
        b = made_up.make_row(self.dir, "R2", made_up.long_entries(2, minutes=2))
        ra, rb = [scoring.score(r, run_of(r, [], [[0, 1000, 1]])) for r in (a, b)]
        with self.assertRaises(ValueError):
            scoring.compare([ra], [rb])

    def test_pooling_words_with_characters_is_refused(self):
        en = made_up.make_row(self.dir, "E1", made_up.long_entries(1, minutes=2))
        th = made_up.make_row(self.dir, "T1", [{"start": 0.0, "end": 4.0, "speaker": "p0", "text": "กขคง"}], language="th")
        rows = [scoring.score(r, run_of(r, [], [[0, 1000, 1]])) for r in (en, th)]
        with self.assertRaises(ValueError):
            scoring.pooled(rows)


class RowShape(Folder):
    def test_row_has_no_words(self):
        entries = made_up.long_entries(3, minutes=3)
        row = made_up.make_row(self.dir, "SHAPE1", entries, group="g9")
        lines = made_up.lines_with_errors(entries, 0.1, seed=1)
        got = scoring.score(row, run_of(row, lines, made_up.turns_of(entries)), base=run_of(row, lines, made_up.turns_of(entries)))
        allowed = {row["id"], row["set"], row["language"], row["group"], got["unit"]}
        found = set()

        def walk(value):
            if isinstance(value, str):
                found.add(value)
            elif isinstance(value, dict):
                for v in value.values():
                    walk(v)
            elif isinstance(value, list):
                for v in value:
                    walk(v)
        walk(got)
        self.assertEqual(found, allowed)
        # And no word of the reference or of the lines is anywhere in the Row, keys included.
        dump = json.dumps(got)
        words = {w for e in entries for w in e["text"].split()} | {w for l in lines for w in l["text"].split()}
        self.assertEqual([w for w in words if w in dump], [])
        self.assertGreater(len(words), 100)  # the words are really there to look for

    def test_references_of_a_held_out_meeting_get_their_names(self):
        for name, folders in (("H9", ["reference", "reference-whisper", "reference-consensus"]), ("A9", ["reference"]), ("P9", ["ref"])):
            entries = made_up.long_entries(4, minutes=2)
            row = made_up.make_row(self.dir / name, name, entries, folder_name=folders[0])
            for other in folders[1:]:
                (self.dir / name / other).mkdir()
                (self.dir / name / other / f"{name}.json").write_text(json.dumps(entries[:10]))
            got = scoring.score(row, run_of(row, made_up.lines_with_errors(entries, 0.1, 1), made_up.turns_of(entries)))
            want = {"H9": {"benchmark", "second", "agreed"}, "A9": {"benchmark"}, "P9": set()}[name]
            self.assertEqual(set(got["references"]), want, name)
            for ref in got["references"].values():
                self.assertEqual(set(ref) >= {"agree_ref", "agree_run", "error"}, True)

    def test_scores_a_recording_nobody_knows(self):
        import common
        self.assertNotIn("NOBODY1", common.testset())
        entries = made_up.long_entries(6, minutes=3)
        row = made_up.make_row(self.dir, "NOBODY1", entries, group="gx")
        got = scoring.score(row, run_of(row, made_up.lines_with_errors(entries, 0.2, 2), made_up.turns_of(entries)))
        self.assertAlmostEqual(got["error"], 0.2, places=2)
        self.assertEqual(got["speaker"]["people_found"], 2)
        self.assertEqual(got["speaker"]["people_real"], 2)
        self.assertAlmostEqual(got["speaker"]["error"], 0.0)
        self.assertGreater(got["speaker"]["total"], 100)
        self.assertEqual(got["wrong_speaker"], 0.0)

    def test_speaker_error_sees_a_wrong_person(self):
        entries = made_up.long_entries(6, minutes=3)
        row = made_up.make_row(self.dir, "SPK1", entries)
        turns = made_up.turns_of(entries)
        merged = [[s, e, "p0"] for s, e, _ in turns]  # one person found instead of two
        same = scoring.score(row, run_of(row, [], turns))["speaker"]
        one = scoring.score(row, run_of(row, [], merged))["speaker"]
        self.assertAlmostEqual(same["error"], 0.0)
        self.assertAlmostEqual(one["confusion"] / one["total"], 0.5, places=1)
        self.assertEqual(one["people_found"], 1)

    def test_pooled_sums_the_parts(self):
        rows = []
        for k in range(3):
            entries = made_up.long_entries(10 + k, minutes=3)
            row = made_up.make_row(self.dir, f"PL{k}", entries)
            rows.append(scoring.score(row, run_of(row, made_up.lines_with_errors(entries, 0.1 * (k + 1), k), made_up.turns_of(entries))))
        whole = scoring.pooled(rows)
        self.assertEqual(whole["ref_tokens"], sum(r["ref_tokens"] for r in rows))
        want = sum(r["error"] * r["ref_tokens"] for r in rows) / whole["ref_tokens"]
        self.assertAlmostEqual(whole["error"], want)
        self.assertAlmostEqual(whole["error"], 0.2, places=2)  # 10, 20 and 30 percent, same size
        # agreement is pooled over words, not averaged over recordings: the parts have different sizes here
        size = lambda r, f: sum(b[f] for b in r["blocks"].values())
        self.assertAlmostEqual(whole["agree_ref"] * sum(size(r, "ref_agree_tokens") for r in rows),
                               sum(r["agree_ref"] * size(r, "ref_agree_tokens") for r in rows))
        self.assertAlmostEqual(whole["agree_run"] * sum(r["found_tokens"] for r in rows) / sum(size(r, "run_tokens") for r in rows),
                               sum(r["agree_run"] * size(r, "run_tokens") for r in rows) / sum(size(r, "run_tokens") for r in rows))
        self.assertEqual(scoring.pooled(rows[:1])["agree_ref"], rows[0]["agree_ref"])


class Details(Folder):
    def held_out(self, name, own, second, agreed):
        """A held-out internal meeting made up: the row's reference sits in `reference`, the others beside it."""
        row = made_up.make_row(self.dir / name, name, own, folder_name="reference")
        for folder, entries in (("reference-whisper", second), ("reference-consensus", agreed)):
            (self.dir / name / folder).mkdir()
            (self.dir / name / folder / f"{name}.json").write_text(json.dumps(entries))
        return row

    @staticmethod
    def said(text, start=0.0, end=4.0, speaker="p0"):
        return [{"start": start, "end": end, "speaker": speaker, "text": text}]

    def test_second_and_agreed_are_not_swapped(self):
        row = self.held_out("HA", self.said("red blue green pink"), self.said("red blue green pink gold gray"),
                            self.said("red blue plum rose tan"))
        lines = [{"start": 0, "end": 4, "text": "red blue green pink gold gray", "speaker": "p0"}]
        refs = scoring.score(row, run_of(row, lines, [[0, 4000, 1]]))["references"]
        self.assertEqual(refs["second"]["agree_ref"], 1.0)
        self.assertEqual(refs["second"]["error"], 0.0)
        self.assertEqual(refs["second"]["ref_tokens"], 6)
        self.assertLess(refs["agreed"]["agree_ref"], 1.0)
        self.assertEqual(refs["agreed"]["ref_tokens"], 5)
        self.assertEqual(refs["benchmark"]["ref_tokens"], 4)
        self.assertGreater(refs["agreed"]["error"], 0.0)

    def test_unmatched_uses_every_reference(self):
        row = self.held_out("HB", self.said("red blue green"), self.said("red blue green plum"), self.said("red blue green navy"))
        line = lambda t: [{"start": 0, "end": 4, "text": t, "speaker": "p0"}]
        run = run_of(row, line("red blue green plum navy zzzz"), [[0, 4000, 1]])
        got = scoring.score(row, run, base=run_of(row, line("red blue green"), [[0, 4000, 1]]))["vs_base"]
        # plum is in the second reference and navy in the agreed one: only the made-up word is unmatched
        self.assertEqual(got, {"recovered": 0, "lost": 0, "added": 3, "unmatched": 1})

    def test_compare_refuses_rows_scored_against_another_reference(self):
        a = made_up.make_row(self.dir / "x", "SAME", self.said("red blue green pink"), duration_s=100)
        b = made_up.make_row(self.dir / "y", "SAME", self.said("red blue green"), duration_s=100)
        ra = scoring.score(a, run_of(a, [], [[0, 1000, 1]]))
        rb = scoring.score(b, run_of(b, [], [[0, 1000, 1]]))
        with self.assertRaisesRegex(ValueError, "references differ"):
            scoring.compare([ra], [rb])
        scoring.compare([ra], [ra])  # the same reference is accepted

    def test_error_shares_missing_wrong_added(self):
        row = made_up.make_row(self.dir, "SH", self.said("red blue green pink gold gray rose tan sky sun"))
        line = [{"start": 0, "end": 4, "text": "red blue plum pink gold gray rose tan zeta eta iota", "speaker": "p0"}]
        # reference 10: green, sky and sun are replaced (3 wrong), one word is added; none is missing
        got = scoring.score(row, run_of(row, line, [[0, 4000, 1]]))
        self.assertEqual(got["ref_tokens"], 10)
        self.assertAlmostEqual(got["wrong"] + got["missing"] + got["added"], got["error"])
        self.assertAlmostEqual(got["wrong"], 0.3)
        self.assertAlmostEqual(got["added"], 0.1)
        self.assertAlmostEqual(got["missing"], 0.0)
        self.assertAlmostEqual(got["error"], 0.4)
        short = [{"start": 0, "end": 4, "text": "red blue green pink gold gray rose tan", "speaker": "p0"}]
        got = scoring.score(row, run_of(row, short, [[0, 4000, 1]]))
        self.assertAlmostEqual(got["missing"], 0.2)
        self.assertAlmostEqual(got["wrong"], 0.0)
        self.assertAlmostEqual(got["added"], 0.0)

    def test_blocks_hold_aligned_and_wrong_speaker_per_minute(self):
        entries = self.said("red blue green pink", 10, 14) + self.said("gold gray rose tan", 70, 74)
        row = made_up.make_row(self.dir, "BL", entries, duration_s=120)
        lines = [{"start": 70, "end": 74, "text": "gold gray rose tan", "speaker": "p1"}]
        got = scoring.score(row, run_of(row, lines, []))
        b = got["blocks"]
        self.assertEqual((b["0"]["tokens"], b["0"]["aligned"], b["0"]["wrong_speaker"]), (4, 0, 0))
        self.assertEqual((b["1"]["tokens"], b["1"]["aligned"]), (4, 4))
        # the only found speaker is paired with the only real one, so nobody is wrong
        self.assertEqual(b["1"]["wrong_speaker"], 0)
        self.assertEqual((b["0"]["ref_matched"], b["1"]["ref_matched"]), (0, 4))
        self.assertEqual((b["0"]["run_tokens"], b["1"]["run_tokens"]), (0, 4))
        self.assertEqual(got["aligned"], sum(v["aligned"] for v in b.values()))
        # two real people, found as one: half the aligned words in the block are wrong
        entries = [{"start": 70, "end": 72, "speaker": "p0", "text": "gold gray"}, {"start": 72, "end": 74, "speaker": "p1", "text": "rose tan"}]
        row = made_up.make_row(self.dir, "BL2", entries, duration_s=120)
        lines = [{"start": 70, "end": 74, "text": "gold gray rose tan", "speaker": "p1"}]
        got = scoring.score(row, run_of(row, lines, []))
        self.assertEqual((got["blocks"]["1"]["aligned"], got["blocks"]["1"]["wrong_speaker"]), (4, 2))
        self.assertEqual(got["blocks"]["0"]["wrong_speaker"], 0)

    def test_a_zero_length_word_at_the_end_does_not_wipe_its_block(self):
        entries = self.said("red blue green pink", 100, 110) + self.said("tail", 120.0, 120.0)
        row = made_up.make_row(self.dir, "END", entries, duration_s=120)
        got = scoring.score(row, run_of(row, [], []))
        self.assertEqual(sorted(got["blocks"]), ["0", "1"])
        self.assertEqual(got["blocks"]["1"]["tokens"], 5)
        self.assertEqual(got["blocks"]["1"]["ref_agree_tokens"], 5)
        self.assertEqual(sum(v["tokens"] for v in got["blocks"].values()), got["ref_tokens"])


class Compare(Folder):
    def rows(self, shares, turns_wrong=()):
        """Three made-up recordings of 20 minutes scored for each share of replaced words."""
        out = {s: [] for s in shares}
        for k, group in enumerate(("g1", "g1", "g2")):
            entries = made_up.long_entries(20 + k, minutes=20)
            row = made_up.make_row(self.dir, f"CMP{k}", entries, group=group)
            for s in shares:
                out[s].append(scoring.score(row, run_of(row, made_up.lines_with_errors(entries, s, seed=k), made_up.turns_of(entries))))
        return out

    def test_compare_sees_a_real_difference(self):
        rows = self.rows([0.12, 0.07])
        gain = scoring.compare(rows[0.12], rows[0.07])
        self.assertAlmostEqual(gain["diff"], -5.0, places=1)
        self.assertLess(gain["high"], 0, gain)
        self.assertLess(gain["low"], gain["diff"] + 1e-9)
        self.assertEqual(set(gain["groups"]), {"g1", "g2"})
        for g in gain["groups"].values():
            self.assertAlmostEqual(g["diff"], -5.0, places=0)
        same = scoring.compare(rows[0.12], rows[0.12])
        self.assertEqual(same["diff"], 0.0)
        self.assertLessEqual(same["low"], 0.0)
        self.assertGreaterEqual(same["high"], 0.0)

    def test_groups_are_their_own_figures_not_the_pooled_one(self):
        out = {}
        for k, (group, after) in enumerate((("g1", 0.07), ("g1", 0.07), ("g2", 0.11))):
            entries = made_up.long_entries(50 + k, minutes=20)
            row = made_up.make_row(self.dir, f"GR{k}", entries, group=group)
            turns = made_up.turns_of(entries)
            out[k] = [scoring.score(row, run_of(row, made_up.lines_with_errors(entries, s, seed=k), turns)) for s in (0.12, after)]
        base, run = [out[k][0] for k in out], [out[k][1] for k in out]
        c = scoring.compare(base, run)
        self.assertAlmostEqual(c["groups"]["g1"]["diff"], -5.0, places=1)
        self.assertAlmostEqual(c["groups"]["g2"]["diff"], -1.0, places=1)
        self.assertNotAlmostEqual(c["diff"], c["groups"]["g2"]["diff"], places=0)
        own = scoring.compare(base[2:], run[2:])
        self.assertEqual(c["groups"]["g2"]["diff"], own["diff"])
        self.assertEqual(c["groups"]["g1"]["blocks"], 40)
        self.assertEqual(c["groups"]["g2"]["blocks"], 20)

    def test_compare_interval_has_width_when_the_blocks_differ(self):
        # A difference that is 5 points on average but not in every block must give an interval, not a point.
        rows = self.rows([0.10, 0.05])
        c = scoring.compare(rows[0.10], rows[0.05])
        self.assertGreater(c["high"] - c["low"], 0.0)
        self.assertLess(c["low"], c["diff"])
        self.assertGreater(c["high"], c["diff"])

    def test_compare_is_paired(self):
        # Odd minutes are all wrong and even minutes all right in both runs; the run fixes one word in twelve on the wrong
        # lines. Each block's difficulty is shared, so a paired interval is narrow and excludes 0; one that draws blocks for
        # the two runs separately would be about as wide as the whole 50 points of swing.
        entries = made_up.long_entries(40, minutes=20)
        row = made_up.make_row(self.dir, "PAIR", entries)
        wrong = lambda e, n: " ".join(f"zq{made_up._alpha(k)}" if k < n else w for k, w in enumerate(e["text"].split()))
        lines = lambda n: [{"start": e["start"], "end": e["end"], "speaker": e["speaker"],
                            "text": wrong(e, n if int(e["start"] // 60) % 2 else 0)} for e in entries]
        base = [scoring.score(row, run_of(row, lines(12), made_up.turns_of(entries)))]
        run = [scoring.score(row, run_of(row, lines(11), made_up.turns_of(entries)))]
        c = scoring.compare(base, run)
        self.assertAlmostEqual(c["diff"], -100 / 24, places=1)
        self.assertLess(c["high"], 0, c)

    def test_compare_has_every_metric(self):
        rows = self.rows([0.10, 0.05])
        for metric in scoring.METRICS:
            c = scoring.compare(rows[0.10], rows[0.05], metric=metric)
            self.assertLessEqual(c["low"], c["high"], metric)
        better = scoring.compare(rows[0.10], rows[0.05], metric="agree_ref")
        self.assertGreater(better["low"], 0, "agreement with the reference rises when fewer words are wrong")
        self.assertEqual(scoring.compare(rows[0.10], rows[0.05], metric="speaker")["diff"], 0.0)

    def test_compare_wrong_speaker_and_speaker_seconds_see_a_change(self):
        entries = made_up.long_entries(30, minutes=20)
        row = made_up.make_row(self.dir, "SPKC", entries)
        lines = made_up.lines_with_errors(entries, 0.0, seed=1)
        good = made_up.turns_of(entries)
        # Every third line is given to the other person, in both the turns and the lines.
        swap = lambda who: "p1" if who == "p0" else "p0"
        bad_turns = [[s, e, swap(w) if k % 3 == 0 else w] for k, (s, e, w) in enumerate(good)]
        bad_lines = [{**l, "speaker": swap(l["speaker"]) if k % 3 == 0 else l["speaker"]} for k, l in enumerate(lines)]
        base = [scoring.score(row, run_of(row, lines, good))]
        run = [scoring.score(row, run_of(row, bad_lines, bad_turns))]
        # with the two people swapped for a third of the time the best pairing keeps the larger share: still a clear change
        self.assertGreater(run[0]["speaker"]["error"], base[0]["speaker"]["error"] + 0.05)
        self.assertGreater(run[0]["wrong_speaker"], base[0]["wrong_speaker"] + 0.05)
        spk = scoring.compare(base, run, metric="speaker")
        self.assertGreater(spk["low"], 0, spk)
        wrong = scoring.compare(base, run, metric="wrong_speaker")
        self.assertGreater(wrong["low"], 0, wrong)


# ---------------------------------------------------------------- on the host: needs saved windows and the internal meetings

def _host():
    sys.path.insert(0, str(HERE.parent / "scr-1355"))
    sys.path.insert(0, str(HERE.parent / "scr-1555"))
    import spk_lib
    return spk_lib


def joined_turns(spk_lib, meeting_ids):
    """The app's own join (TypeScript, through rules/app-join.ts) of each meeting's saved 10 minute windows."""
    cases = [{"windows": spk_lib.windows(spk_lib.MEETINGS[m], 10),
              "options": {"threshold": 0.5, "numClusters": None, "minShare": 0.02, "minSeconds": 10}} for m in meeting_ids]
    assert all(c["windows"] is not None for c in cases), "saved windows are missing"
    with tempfile.TemporaryDirectory() as d:
        path = Path(d) / "cases.json"
        path.write_text(json.dumps(cases))
        done = subprocess.run(["node", "--disable-warning=ExperimentalWarning", str(HERE / "tests/join_driver.mjs"), str(path)],
                              capture_output=True, text=True, check=True, timeout=100)
    return {m: [[t["startMs"], t["endMs"], t["speaker"]] for t in r["turns"]] for m, r in zip(meeting_ids, json.loads(done.stdout))}


class SpeakerFiguresOnHost(unittest.TestCase):
    def pooled_error(self, set_name, only=None):
        lib = _host()
        ids = [m["id"] for m in lib.in_set(set_name) if only is None or m["id"] in only]
        turns = joined_turns(lib, ids)
        rows = [scoring.score(lib.MEETINGS[i], run_of(lib.MEETINGS[i], [], turns[i])) for i in ids]
        return ids, rows

    def test_repeats_the_saved_speaker_figures(self):
        for name, want, count in (("th-tune", 0.369, 4), ("en-tune", 0.186, 3)):
            ids, rows = self.pooled_error(name)
            self.assertEqual(len(ids), count)
            got = scoring.pooled(rows)["speaker"]["error"]
            self.assertAlmostEqual(got, want, places=3, msg=f"{name}: {got:.4f}")
        ids, rows = self.pooled_error("paired", only={"A", "B", "C"})
        self.assertEqual(sorted(ids), ["A", "B", "C"])
        got = scoring.pooled(rows)["speaker"]["error"]
        self.assertAlmostEqual(got, 0.228, places=3, msg=f"A, B and C: {got:.4f}")

    def test_the_copy_of_error_seconds_equals_spk_lib(self):
        lib = _host()
        ids = ["A", "B"]
        turns = joined_turns(lib, ids)
        for i in ids:
            mine, per_block = scoring.speaker_figures(lib.MEETINGS[i], turns[i])
            theirs = lib.error_seconds(i, turns[i])
            for k in theirs:
                self.assertAlmostEqual(mine[k], float(theirs[k]), places=6, msg=f"{i} {k}")
            self.assertAlmostEqual(sum(b["spk_total"] for b in per_block.values()), mine["total"], places=6)


class WordScoreOnHost(unittest.TestCase):
    def test_repeats_the_earlier_word_score(self):
        _host()
        import common
        import core
        row = common.testset()["A"]
        lines = core.baseline_lines("A", "parakeet")
        got = scoring.score_words(row, lines)
        self.assertEqual(round(got["agree_ref"], 4), 0.8656)
        self.assertEqual(round(got["references"]["benchmark"]["agree_ref"], 4), 0.8656)
        self.assertEqual(set(got["references"]), {"benchmark"})

    def test_held_out_meetings_have_three_references(self):
        _host()
        import common
        import core
        row = common.testset().get("H1602")
        if row is None:
            self.skipTest("H1602 is not on this host")
        got = scoring.score_words(row, core.baseline_lines("H1602", "parakeet"))
        self.assertEqual(set(got["references"]), {"benchmark", "second", "agreed"})
        for ref in got["references"].values():
            self.assertTrue(0 < ref["agree_ref"] < 1 and 0 < ref["agree_run"] < 1)


if __name__ == "__main__":
    unittest.main()
