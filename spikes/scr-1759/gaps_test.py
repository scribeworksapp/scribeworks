"""SCR-1779: does listening to Parakeet's gaps again bring skipped words back without losing others (SCR-1753)?

    python gaps_test.py tune      the four settings on tune-internal and tune-en, and the one `choose` picks
    python gaps_test.py repeat    step 1: SCR-1555's settings on the five internal meetings, next to its figures
    python gaps_test.py voice     the same with voice measured over the whole recording, by SCR-1555's own code
    python gaps_test.py lost      step 2: where lost words went, on the internal meetings (counts only)
    python gaps_test.py prove     the frozen arm on new-en (once), then check, and the verdict

Everything printed and saved holds counts, shares and ids, never a word of an internal meeting.

How the setting is chosen, written before any figure was looked at (`choose` below does it):
  1. Look only at the pooled figures of tune-internal (A, B, C, against their first reference) and of tune-en, Parakeet.
  2. A setting is eligible when, on both sets, it loses at most 1 word for every 10 it recovers and word error does not go up.
  3. Of the eligible ones, take the highest mean of the two sets' rises in agreement with the reference.
  4. Settings within 0.05 points of the best count as equal: take the one with the least extra decoding.
  5. If none is eligible, take the one that loses the fewest words for each it recovers (both sets added up), and say so.
"""
import difflib
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "scr-1355"))

import paired  # noqa: E402

import freeze  # noqa: E402
import listen  # noqa: E402
import private_check  # noqa: E402
import runner  # noqa: E402
import scoring  # noqa: E402
import sets  # noqa: E402
import verdict  # noqa: E402

CHANGE = "SCR-1753"
MODEL = "parakeet"
ARMS = [f"gap-g{g}-p{p}" for g in (500, 800) for p in (500, 1500)]
EARLIER_ARM = "gap-g500-p1500"  # SCR-1555's settings
FROZEN = "gap-g800-p1500"  # the arm `choose` picked on the tune sets (all four were eligible; a tie, the cheaper one)
CHOOSE_ON = ("tune-internal", "tune-en")
TIE_POINTS = 0.05
# SCR-1555's figures for F-same-p1.5@D-gap: rise in agreement in points per reference, words recovered and lost (first reference).
EARLIER = {
    "tune-internal": {"gain": {"benchmark": 0.41}, "recovered": 67, "lost": 3},
    "check-internal": {"gain": {"benchmark": 0.80, "second": 0.74, "agreed": 0.76}, "recovered": 32, "lost": 2},
}
WITHIN_POINTS = 0.2
FILLERS = {"um", "uh", "uhm", "erm", "er", "ah", "eh", "hm", "hmm", "mm", "mhm", "mmhmm", "uhhuh", "huh"}
SMALL = set("""a an the and or but so if then as of to in on at for from with by about into over up out off is am are was were be been being
do does did done have has had can could will would shall should may might must not no yes yeah yep okay ok right well just also too very
i me my we us our you your he him his she her they them their it its this that these those there here what which who whom when where why
how all some any one because i'm it's that's we're you're they're i've we've don't doesn't didn't can't won't isn't aren't there's let's""".split())


def kind_of(word: str) -> str:
    return "filler" if word in FILLERS else "small" if word in SMALL else "content"


def kinds(words) -> dict:
    out = {"small": 0, "filler": 0, "content": 0}
    for w in words:
        out[kind_of(w)] += 1
    return out


def run_of(meeting: dict, arm: str) -> dict:
    return runner.run(meeting, MODEL, arm, log=lambda *_: None)


def tokens_of(meeting: dict, lines) -> list[str]:
    return [t for t, _ in scoring._tokens(meeting["language"], [line["text"] for line in lines])]


def references(meeting: dict) -> list[list[str]]:
    """Every reference's tokens, the row's own first."""
    named = scoring.references_of(meeting)
    others = [r for name, r in named.items() if name != "benchmark"]
    return [[t for t, _ in scoring._tokens(meeting["language"], [e["text"] for e in ref])]
            for ref in [scoring._reference(meeting["reference"]), *others]]


def unmatched_in(refs, hyp) -> list[bool]:
    known = [False] * len(hyp)
    for ref in refs:
        _, found = paired.matched(ref, hyp)
        known = [a or b for a, b in zip(known, found)]
    return [not k for k in known]


def recovered_words(meeting, base_run, run) -> list[str]:
    """The words of the row's own reference matched now and not before."""
    ref = references(meeting)[0]
    before, _ = paired.matched(ref, tokens_of(meeting, base_run["lines"]))
    after, _ = paired.matched(ref, tokens_of(meeting, run["lines"]))
    return [w for w, b, a in zip(ref, before, after) if a and not b]


def added_words(run) -> list[str]:
    """The words the rule put in, from the pieces' own `added` notes."""
    out = []
    for piece in run["pieces"]:
        for span in filter(None, str(piece["notes"].get("added", "")).split(",")):
            at, length = map(int, span.split("+"))
            out += paired.tokens(piece["text"][at:at + length])
    return out


def count(run, key: str) -> int:
    return sum(p["notes"].get(key, 0) for p in run["pieces"])


def measure(set_name: str, arm: str) -> dict:
    """One arm on one set: the rows, the app's rows, and the counts of the runs."""
    out = {"rows": [], "base_rows": [], "filled": 0, "gaps": 0, "decodes": 0, "added_by_rule": 0, "dropped_noise": 0, "dropped_rate": 0,
           "differ": 0, "extra_samples": 0, "base_samples": 0, "recovered_words": [], "added_words": [], "base_tokens": 0, "base_unmatched": 0}
    for meeting in sets.recordings(set_name):
        base, run = run_of(meeting, "app"), run_of(meeting, arm)
        out["base_rows"].append(scoring.score(meeting, base))
        out["rows"].append(scoring.score(meeting, run, base))
        for key, note in (("filled", "filled"), ("gaps", "gaps"), ("decodes", "gapDecodes"), ("added_by_rule", "addedWords"),
                          ("dropped_noise", "droppedNoise"), ("dropped_rate", "droppedRate"), ("differ", "gapWordsDiffer")):
            out[key] += count(run, note)
        out["extra_samples"] += run["decoded_samples"] - base["decoded_samples"]
        out["base_samples"] += base["decoded_samples"]
        out["recovered_words"] += recovered_words(meeting, base, run)
        out["added_words"] += added_words(run)
        hyp = tokens_of(meeting, base["lines"])
        out["base_tokens"] += len(hyp)
        out["base_unmatched"] += sum(unmatched_in(references(meeting), hyp))
    return out


def summary(m: dict) -> dict:
    mine, base = scoring.pooled(m["rows"]), scoring.pooled(m["base_rows"])
    words = scoring.compare(m["base_rows"], m["rows"], "words")
    agree = scoring.compare(m["base_rows"], m["rows"], "agree_ref")
    vs = mine["vs_base"]
    named = {name: 100 * (mine["references"][name]["agree_ref"] - base["references"][name]["agree_ref"]) for name in mine["references"]}
    return {"agree_before": 100 * base["agree_ref"], "agree_gain": agree["diff"], "agree_interval": [agree["low"], agree["high"]],
            "gain_by_reference": named, "error_before": 100 * base["error"], "error_change": words["diff"],
            "error_interval": [words["low"], words["high"]], "recovered": vs["recovered"], "lost": vs["lost"], "added": vs["added"],
            "unmatched": vs["unmatched"], "base_tokens": m["base_tokens"], "base_unmatched": m["base_unmatched"],
            "gaps": m["gaps"], "filled": m["filled"], "added_by_rule": m["added_by_rule"], "extra_share": m["extra_samples"] / m["base_samples"],
            "extra_of_all": m["extra_samples"] / (m["base_samples"] + m["extra_samples"]), "dropped_noise": m["dropped_noise"],
            "dropped_rate": m["dropped_rate"], "pieces_left_differ": m["differ"],
            "recovered_kinds": kinds(m["recovered_words"]), "added_kinds": kinds(m["added_words"])}


def choose(table: dict) -> tuple[str, bool]:
    """`table` is {arm: {set: summary}}. Gives the arm and whether it was eligible (the rule at the top of this file)."""
    def eligible(arm):
        return all(s["recovered"] > 0 and s["lost"] <= 0.1 * s["recovered"] and s["error_change"] <= 0 for s in (table[arm][n] for n in CHOOSE_ON))

    def gain(arm):
        return sum(table[arm][n]["agree_gain"] for n in CHOOSE_ON) / len(CHOOSE_ON)

    def cost(arm):
        return sum(table[arm][n]["extra_share"] for n in CHOOSE_ON)

    good = [a for a in table if eligible(a)]
    if good:
        best = max(map(gain, good))
        return min((a for a in good if gain(a) >= best - TIE_POINTS), key=cost), True

    def lost_per_recovered(arm):
        return sum(table[arm][n]["lost"] for n in CHOOSE_ON) / max(1, sum(table[arm][n]["recovered"] for n in CHOOSE_ON))

    return min(table, key=lambda a: (lost_per_recovered(a), cost(a))), False


def save(name: str, value) -> Path:
    path = runner.run_dir() / "results" / "gaps" / f"{name}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(value, indent=1)
    path.write_text(text + "\n")
    print(text, flush=True)
    return path


def tune() -> None:
    table = {arm: {name: summary(measure(name, arm)) for name in CHOOSE_ON} for arm in ARMS}
    arm, eligible = choose(table)
    save("tune", {"table": table, "chosen": arm, "eligible": eligible})


def repeat() -> None:
    out = {}
    for name, earlier in EARLIER.items():
        s = summary(measure(name, EARLIER_ARM))
        out[name] = {**s, "earlier": earlier, "off_by_points": {r: s["gain_by_reference"][r] - g for r, g in earlier["gain"].items()}}
        out[name]["matches"] = all(abs(d) <= WITHIN_POINTS for d in out[name]["off_by_points"].values())
    save("repeat", out)


# ---------------------------------------------------------------- SCR-1555's own code, on today's pieces

def relines(run: dict, texts: dict) -> list[dict]:
    """The run with new piece texts, through the app's own lines module."""
    raw = {r["i"]: dict(r) for r in run["raw_lines"]}
    for piece in run["pieces"]:
        i = piece["i"]
        text = texts.get(i, piece["text"])
        if not text:
            continue
        if i not in raw:  # a piece that had no text before has no times of its own in raw_lines: its samples' ends
            raw[i] = {"start": piece["start"], "end": piece["end"], "speaker": piece["speaker"], "levelDb": piece["levelDb"], "language": "en"}
        raw[i]["text"] = text
    pushes = []
    for i in sorted(raw):
        r = raw[i]
        segment = {"startMs": round(r["start"] * 1000), "endMs": round(r["end"] * 1000), "text": r["text"]}
        if r.get("language"):
            segment["language"] = r["language"]
        if r.get("speaker") is not None:
            segment["speaker"] = r["speaker"]
        pushes.append({"segment": segment, "levelDb": r["levelDb"]})
    host = runner.Host()
    try:
        host.call("load", join=None, piece=[], lines=None)
        segments = host.call("lines", pushes=pushes)["segments"]
    finally:
        host.close()
    return [{"start": s["startMs"] / 1000, "end": s["endMs"] / 1000, "text": s["text"], "speaker": s.get("speaker")} for s in segments]


def whole_voice(meeting: dict, base: dict, pool) -> tuple[dict, dict]:
    """SCR-1555's `_redecode` with its whole-recording voice, on today's pieces. Gives its new piece texts for the pieces that had
    text, and for every piece (the pieces with no text included, as SCR-1555 did)."""
    import importlib

    import common
    import cutter
    sys.path.insert(0, str(HERE.parent / "scr-1555"))
    fillers, detectors, core = (importlib.import_module(n) for n in ("fillers", "detectors", "core"))
    x = common.load_audio(meeting["audio"])
    voice = fillers.again.Voice(x)
    pieces = []
    for p in base["pieces"]:
        a, b = round(p["start"] * 16000), round(p["end"] * 16000)
        gain = cutter.phrase_gain(x[a:b], 0.06)
        pieces.append({**p, "gain": None if gain == 1 else gain})
    words = [core.parakeet_words(p) for p in pieces]

    class Today:
        id, row = meeting["id"], meeting

        def __init__(self):
            self.x, self.pieces, self.words = x, {MODEL: pieces}, {MODEL: words}

        def decode(self, model, a, b, gain):
            samples = x[a:b] if gain is None else cutter.apply_gain(x[a:b], gain)
            return pool.decode(base["engine"], model, "en", samples)

    def sites(with_empty: bool):
        out = []
        for k, (p, ws) in enumerate(zip(pieces, words)):
            if not ws and not with_empty:
                continue
            for after, t0, t1 in detectors.gaps_of(p, ws):
                if t1 - t0 >= 0.5 and voice.between(t0, t1) >= 0.5 * (t1 - t0):
                    out.append({"piece": k, "t0": t0, "t1": t1, "kind": "gap", "after": after, "word": None})
        return out

    fillers.CTX = lambda _id: ctx
    fillers.cost = lambda ctx_, model, stats, base_model: stats
    ctx = Today()
    with_text, _ = fillers._redecode(meeting["id"], MODEL, sites(False), MODEL, pad=1.5)
    everything, _ = fillers._redecode(meeting["id"], MODEL, sites(True), MODEL, pad=1.5)
    return {pieces[k]["i"]: t for k, t in with_text.items()}, {pieces[k]["i"]: t for k, t in everything.items()}


def voice() -> None:
    import engine_pool
    import slots
    out = {}
    pool = engine_pool.EnginePool(runner.run_dir())
    try:
        for name in EARLIER:
            rows = {"app": [], "rule": [], "whole-voice": [], "whole-voice-with-empty-pieces": []}
            pieces = {"same": 0, "differ": 0}
            for meeting in sets.recordings(name):
                base, mine = run_of(meeting, "app"), run_of(meeting, EARLIER_ARM)
                with slots.slot():
                    with_text, everything = whole_voice(meeting, base, pool)
                for piece, before in zip(mine["pieces"], base["pieces"]):
                    theirs = with_text.get(before["i"], before["text"])
                    pieces["same" if paired.tokens(piece["text"]) == paired.tokens(theirs) else "differ"] += 1
                rows["app"].append(scoring.score(meeting, base))
                rows["rule"].append(scoring.score(meeting, mine, base))
                for key, texts in (("whole-voice", with_text), ("whole-voice-with-empty-pieces", everything)):
                    rows[key].append(scoring.score(meeting, {**base, "lines": relines(base, texts)}, base))
            app = scoring.pooled(rows["app"])
            out[name] = {"pieces": pieces}
            for key in ("rule", "whole-voice", "whole-voice-with-empty-pieces"):
                p = scoring.pooled(rows[key])
                out[name][key] = {"gain_by_reference": {n: 100 * (p["references"][n]["agree_ref"] - app["references"][n]["agree_ref"]) for n in p["references"]},
                                  "recovered": p["vs_base"]["recovered"], "lost": p["vs_base"]["lost"]}
    finally:
        pool.close()
    save("voice", out)


# ---------------------------------------------------------------- step 2: where the lost words went

def sort_lost(ref: list[str], base: list[str], run: list[str], run_times: list[float], base_times: list[float]) -> list[tuple[str, int]]:
    """For each reference word matched in `base` and not in `run`: ("still-there" | "unclear" | "gone", the base token's index).
    still-there: the base word it was matched to is in the run's text, in the same order among the base's words (the scorer lined
    it up differently). Otherwise unclear when the same word is in the run within 2 s of it, and gone when it is not."""
    pair = {}
    for m in difflib.SequenceMatcher(None, ref, base, autojunk=False).get_matching_blocks():
        for k in range(m.size):
            pair[m.a + k] = m.b + k
    kept = set()
    for m in difflib.SequenceMatcher(None, base, run, autojunk=False).get_matching_blocks():
        kept.update(range(m.a, m.a + m.size))
    _, still = paired.matched(run, ref)
    in_run, _ = paired.matched(ref, run)
    out = []
    for i, b in sorted(pair.items()):
        if in_run[i]:
            continue
        if b in kept:
            out.append(("still-there", b))
        elif any(w == base[b] and abs(t - base_times[b]) <= 2.0 for w, t in zip(run, run_times)):
            out.append(("unclear", b))
        else:
            out.append(("gone", b))
    return out


def timed_tokens(meeting, lines):
    pairs = scoring._tokens(meeting["language"], [line["text"] for line in lines])
    return [t for t, _ in pairs], [lines[k] for _, k in pairs]


def lost() -> None:
    """Both versions: the arm (voice inside the piece) and SCR-1555's whole-recording voice, whose lost words are its 5."""
    import engine_pool
    import slots
    out, queue = {}, {}
    pool = engine_pool.EnginePool(runner.run_dir())
    try:
        for version in ("rule", "whole-voice"):
            out[version] = {}
            for name in EARLIER:
                counts = {"still-there": 0, "unclear": 0, "gone": 0, "base_words_missing_from_the_run": 0}
                for meeting in sets.recordings(name):
                    base = run_of(meeting, "app")
                    if version == "rule":
                        lines = run_of(meeting, EARLIER_ARM)["lines"]
                    else:
                        with slots.slot():
                            lines = relines(base, whole_voice(meeting, base, pool)[1])
                    ref = references(meeting)[0]
                    b, b_lines = timed_tokens(meeting, base["lines"])
                    r, r_lines = timed_tokens(meeting, lines)
                    kept = sum(m.size for m in difflib.SequenceMatcher(None, b, r, autojunk=False).get_matching_blocks())
                    counts["base_words_missing_from_the_run"] += len(b) - kept
                    for what, at in sort_lost(ref, b, r, [line["start"] for line in r_lines], [line["start"] for line in b_lines]):
                        counts[what] += 1
                        if what == "unclear":
                            line = b_lines[at]
                            item = f"{meeting['id']}-lost-{at}"
                            queue[item] = {"id": item, "meeting": meeting["id"], "start": line["start"], "end": line["end"],
                                           "question": "A word of this line was matched before and is not now. Was it said?",
                                           "kind": "lost-word", "text": line["text"]}
                out[version][name] = counts
    finally:
        pool.close()
    if queue:
        listen.add(CHANGE, list(queue.values()))
    out["waiting_in_the_listening_queue"] = len(queue)
    save("lost", out)


# ---------------------------------------------------------------- the proof and the verdict

NOT_TESTED = [
    "speed and battery on a phone",
    "whether the phone's speech binding really hands over token times and durations (its types have them; nobody ran it on a phone)",
    "languages other than English with Parakeet, and several languages switched on",
    "vocabulary words, and transcribing while recording (off by default)",
    "Whisper and the Thai model: the rule passes them through, so nothing is claimed for them",
    "the added words' capitals and punctuation: they go in lower case with none, and nobody judged how that reads",
    "word times of the added words: the piece's tokens and times stay those of the first decode",
    "pieces with no text (SCR-1752)",
    "noisy or far-field microphones beyond these recordings, and recordings with more than the meetings' few speakers",
]


def git(*args: str) -> str:
    return subprocess.run(["git", "-C", str(HERE), *args], capture_output=True, text=True, check=True).stdout.strip()


def freeze_commit() -> str:
    return git("log", "-1", "--format=%H", "--", f"arms/{FROZEN}.json", "rules/gap-fill.ts")


def ratio_with_interval(lost_n: int, recovered: int) -> tuple[float | None, list | None]:
    """Lost per recovered, with the exact 95% interval of lost out of lost and recovered turned into a ratio."""
    if recovered == 0:
        return None, None
    low, high = (p / 100 for p in verdict.rate_interval(lost_n, lost_n + recovered))
    return lost_n / recovered, [low / (1 - low), high / (1 - high) if high < 1 else 1e9]


def per_recording(m: dict) -> list[dict]:
    out = []
    for base, row in zip(m["base_rows"], m["rows"]):
        out.append({"meeting": row["meeting"], "group": row["group"], "agree_gain": 100 * (row["agree_ref"] - base["agree_ref"]),
                    "error_change": 100 * (row["error"] - base["error"]), "speaker_change": 100 * (row["speaker"]["error"] - base["speaker"]["error"]),
                    **{k: row["vs_base"][k] for k in ("recovered", "lost", "added", "unmatched")}})
    return out


def prove() -> None:
    if FROZEN is None:
        raise SystemExit("choose and freeze first")
    measured, out = {}, {}
    for name in ("new-en", "check-en", "check-internal", "tune-en", "tune-internal"):
        measured[name] = measure(name, FROZEN)
        out[name] = {**summary(measured[name]), "recordings": per_recording(measured[name]),
                     "groups": scoring.compare(measured[name]["base_rows"], measured[name]["rows"], "agree_ref")["groups"]}
    save("prove", {"arm": FROZEN, "frozen_commit": freeze_commit(), "sets": out})
    write_verdict(measured["new-en"])


def judge() -> None:
    """The verdict again, from the saved runs."""
    write_verdict(measure("new-en", FROZEN))


def write_verdict(m: dict) -> None:
    s = summary(m)
    value, interval = ratio_with_interval(s["lost"], s["recovered"])
    bars = [{"name": n, "n": s["filled"]} for n in ("agreement-gain", "agreement-gain-interval-low", "word-error-not-up")]
    bars.append({"name": "words-lost-per-recovered", "value": value, "n": s["recovered"], "interval": interval})
    notes = [
        f"n of the first three bars is the gaps filled on new-en, counted from the saved runs: {s['filled']}",
        "the interval of words lost per recovered is the exact 95% interval of lost out of lost plus recovered, turned into a ratio",
        "new-en is 7 recordings of 2 groups of people, so its intervals are narrower than the truth",
        f"extra decoding on new-en: {100 * s['extra_share']:.0f}% more audio than today's app",
        f"agreement rose {s['agree_gain']:.2f} points (95% interval {s['agree_interval'][0]:.2f} to {s['agree_interval'][1]:.2f}); the bar asks for 0.5",
        "the setting was chosen on tune-internal and tune-en by a rule written before the figures (gaps_test.py)",
    ]
    path = verdict.write(CHANGE, FROZEN, {"new-en:parakeet": m["rows"]}, bars, NOT_TESTED, notes, frozen_commit=freeze_commit(),
                         base_rows_by_set={"new-en:parakeet": m["base_rows"]}, affects=["new-en"])
    print(path.read_text())


if __name__ == "__main__":
    {"tune": tune, "repeat": repeat, "voice": voice, "lost": lost, "prove": prove, "verdict": judge}[sys.argv[1]]()
