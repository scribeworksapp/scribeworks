"""SCR-1779: does listening to Parakeet's gaps again bring skipped words back without losing others (SCR-1753)?

    python gaps_test.py tune      the four settings on tune-internal and tune-en, and the one `choose` picks
    python gaps_test.py repeat    step 1: SCR-1555's settings on the five internal meetings, next to its figures
    python gaps_test.py voice     the same with voice measured over the whole recording, by SCR-1555's own code
    python gaps_test.py lost      step 2: where lost words went, on the internal meetings (counts only)
    python gaps_test.py prove     the frozen arm on new-en (once), then check, and the verdict
    python gaps_test.py funnel    where the gaps of new-en go (saved runs and cached decodes only)
    python gaps_test.py voice-variants  the frozen setting with other voice tests, on tune-en and check-en only

Everything printed and saved holds counts, shares and ids, never a word of an internal meeting.

How the setting is chosen, written before any figure was looked at (`choose` below does it):
  1. Look only at the pooled figures of tune-internal (A, B, C, against their first reference) and of tune-en, Parakeet.
  2. A setting is eligible when, on both sets, it loses at most 1 word for every 10 it recovers and word error does not go up.
  3. Of the eligible ones, take the highest mean of the two sets' rises in agreement with the reference.
  4. Settings within 0.05 points of the best count as equal: take the one with the least extra decoding.
  5. If none is eligible, take the one that loses the fewest words for each it recovers (both sets added up), and say so.
"""
import difflib
import hashlib
import importlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "scr-1355"))
sys.path.insert(0, str(HERE.parent / "scr-1555"))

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


# ---------------------------------------------------------------- what the voice test leaves out (tune and check only)

VOICE_TEST = "voiceBetween(samples, g.start, g.end) >= VOICE_SHARE * (g.end - g.start)"
# What stands in its place in a throwaway copy of the frozen rule. The frozen file is not touched.
VOICE_VARIANTS = {
    "inside-the-piece": VOICE_TEST,
    "whole-recording": "(options as any).voiced[createHash('sha256').update(Buffer.from(samples.buffer, samples.byteOffset, "
                       "samples.byteLength)).digest('hex')].includes(g.after)",
    "no-voice-test": "true",
}


def variant_module(folder: Path, name: str) -> Path:
    """A copy of rules/gap-fill.ts in `folder` with only the voice test swapped."""
    text = (HERE / "rules" / "gap-fill.ts").read_text()
    if text.count(VOICE_TEST) != 1:
        raise ValueError("the rule's voice test is not where it was")
    text = text.replace(VOICE_TEST, VOICE_VARIANTS[name])
    text = text.replace("'./voice'", f"'{HERE / 'rules' / 'voice.ts'}'")
    text = text.replace("'../../../src/ScribeWorks.Mobile/src/speech/noiseLines'", f"'{HERE.parents[1] / 'src/ScribeWorks.Mobile/src/speech/noiseLines.ts'}'")
    head = "import { createHash } from 'node:crypto';\n"
    head += "const configureVoiced = (given: any) => Object.assign(options, { voiced: given.voiced });\n"
    text = head + text.replace("export function configure(given: { gapS?: number; padS?: number }): void {",
                               "export function configure(given: { gapS?: number; padS?: number }): void {\n  configureVoiced(given);")
    path = folder / f"{name}.ts"
    path.write_text(text)
    return path


def whole_recording_voiced(meeting: dict, base: dict, gap_s: float) -> dict:
    """For each piece with text (by the hash of its samples): the gaps that SCR-1555's voice measure over the whole recording
    calls voiced, by the word before them."""
    import common
    x = common.load_audio(meeting["audio"])
    voice = importlib.import_module("again").Voice(x)
    core, detectors = importlib.import_module("core"), importlib.import_module("detectors")
    out = {}
    for p in base["pieces"]:
        if p["text"].strip():
            a, b = round(p["start"] * 16000), round(p["end"] * 16000)
            found = detectors.gaps_of(p, core.parakeet_words(p))
            out[hashlib.sha256(x[a:b].tobytes()).hexdigest()] = [
                after for after, t0, t1 in found if t1 - t0 >= gap_s and voice.between(t0, t1) >= 0.5 * (t1 - t0)]
    return out


def voice_variants() -> None:
    """The frozen rule with voice measured inside the piece (as frozen), over the whole recording, and with no voice test.
    Only the voice test differs. Never on the new or reserve sets: these are not the frozen rule."""
    import common
    import engine_pool
    import slots
    options = json.loads((HERE / "arms" / f"{FROZEN}.json").read_text())["piece"][0]["options"]
    out = {}
    pool = engine_pool.EnginePool(runner.run_dir())
    try:
        with tempfile.TemporaryDirectory() as tmp:
            for name in ("tune-en", "check-en"):
                assert name.startswith(("tune-", "check-"))
                out[name] = {}
                for variant in VOICE_VARIANTS:
                    module = variant_module(Path(tmp), variant)
                    rows, base_rows, total = [], [], {"gaps": 0, "filled": 0}
                    for meeting in sets.recordings(name):
                        base = run_of(meeting, "app")
                        given = dict(options)
                        if variant == "whole-recording":
                            given["voiced"] = whole_recording_voiced(meeting, base, options["gapS"])
                        x = common.load_audio(meeting["audio"])
                        texts = {}
                        host = runner.Host()
                        try:
                            host.call("load", join=None, piece=[{"path": str(module), "options": given}], lines=None)
                            with slots.slot():
                                for p in base["pieces"]:
                                    if not p["text"].strip():
                                        continue
                                    a, b = round(p["start"] * 16000), round(p["end"] * 16000)
                                    got = host.call("piece", serve=lambda samples: pool.decode(base["engine"], MODEL, "en", samples),
                                                    raw=runner._pack(x[a:b]), modelId=runner.MODEL_IDS[MODEL], codes=["en"])["piece"]
                                    texts[p["i"]] = got["text"]
                                    total["gaps"] += got["notes"].get("gaps", 0)
                                    total["filled"] += got["notes"].get("filled", 0)
                        finally:
                            host.close()
                        base_rows.append(scoring.score(meeting, base))
                        rows.append(scoring.score(meeting, {**base, "lines": relines(base, texts)}, base))
                    vs = scoring.pooled(rows)["vs_base"]
                    out[name][variant] = {**total, "agree_gain": scoring.compare(base_rows, rows, "agree_ref")["diff"],
                                          "recovered": vs["recovered"], "lost": vs["lost"]}
    finally:
        pool.close()
    save("voice-variants", out)


# ---------------------------------------------------------------- where the gaps go, from the saved runs and decodes

GAPS_OF = """
import {{ pathToFileURL }} from 'node:url';
import {{ readFileSync }} from 'node:fs';
await import(pathToFileURL({loader}).href);
const gap = await import(pathToFileURL({rule}).href);
const {{ pieces, file, gapS }} = JSON.parse(readFileSync(0, 'utf8'));
const bytes = readFileSync(file);
const x = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
process.stdout.write(JSON.stringify(pieces.map((p) => {{
  const words = gap.timedWords(p.tokens, p.times, p.durations);
  const edges = [0, ...words.flatMap((w) => [w.start, w.end]), (p.b - p.a) / 16000];
  let long = 0;
  for (let i = 0; words.length && i < edges.length; i += 2) if (edges[i + 1] - edges[i] >= gapS) long++;
  return {{ words, long, voiced: gap.voicedGaps(words, x.subarray(p.a, p.b), gapS) }};
}})));
"""


def replay(meeting: dict, run: dict, pool) -> tuple[list[dict], dict]:
    """The frozen rule once more on a saved run's pieces, answering every decode from the cache and failing on a miss, so
    nothing is decoded. Gives each decoded gap (with what the second decode heard) and the counts of all gaps."""
    import common
    arm = json.loads((HERE / "arms" / f"{FROZEN}.json").read_text())
    options = arm["piece"][0]["options"]
    x = common.load_audio(meeting["audio"])
    spans = [(round(p["start"] * 16000), round(p["end"] * 16000)) for p in run["pieces"]]
    base = run_of(meeting, "app")
    with tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp) / "audio.f32"
        x.astype("<f4").tofile(file)
        given = [{"a": a, "b": b, "tokens": p["tokens"], "times": p["times"], "durations": p["durations"]} if p["text"].strip() else
                 {"a": a, "b": b, "tokens": [], "times": [], "durations": []} for (a, b), p in zip(spans, base["pieces"])]
        script = GAPS_OF.format(loader=json.dumps(str(HERE / "loader.mjs")), rule=json.dumps(str(HERE / "rules" / "gap-fill.ts")))
        done = subprocess.run(["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--input-type=module", "-e", script],
                              input=json.dumps({"pieces": given, "file": str(file), "gapS": options["gapS"]}), capture_output=True, text=True, check=True)
    found = json.loads(done.stdout)
    host = runner.Host()
    decoded, counts = [], {"pieces": len(spans), "empty_pieces": 0, "gaps_long_enough": 0, "failed_voice": 0}
    try:
        host.call("load", join=None, piece=[{"path": str(HERE / "rules" / "gap-fill.ts"), "options": options}], lines=None)
        for (a, b), piece, before, info in zip(spans, run["pieces"], base["pieces"], found):
            if not before["text"].strip():
                counts["empty_pieces"] += 1
                continue
            counts["gaps_long_enough"] += info["long"]
            counts["failed_voice"] += info["long"] - len(info["voiced"])
            if not info["voiced"]:
                continue
            answers = []

            def serve(samples):
                answers.append((samples, pool.decode(run["engine"], MODEL, "en", samples)))
                return answers[-1][1]

            again = host.call("piece", serve=serve, raw=runner._pack(x[a:b]), modelId=runner.MODEL_IDS[MODEL], codes=["en"])["piece"]
            if again["text"] != piece["text"] or len(answers) != 1 + len(info["voiced"]):
                raise ValueError(f"{meeting['id']} piece {piece['i']}: the replay is not the saved run")
            inside = []
            for gap, (samples, heard) in zip(info["voiced"], answers[1:]):
                pad_from = int(max(0.0, gap["start"] - options["padS"]) * 16000)
                if len(samples) != min(b - a, int((gap["end"] + options["padS"]) * 16000)) - pad_from:
                    raise ValueError(f"{meeting['id']} piece {piece['i']}: the windows are out of step")
                inside.append(judge_gap(info["words"], gap, pad_from / 16000, options["padS"], heard))
            if sum(g["filled"] for g in inside) != piece["notes"].get("filled", 0) or sum(g["added"] for g in inside) != piece["notes"].get("addedWords", 0):
                raise ValueError(f"{meeting['id']} piece {piece['i']}: the gaps filled here are not the saved run's")
            decoded += inside
    finally:
        host.close()
    return decoded, counts


def judge_gap(words: list[dict], gap: dict, start_s: float, pad_s: float, heard: dict) -> dict:
    """Whether the rule filled this gap, and if not, how many words the second decode heard that its own times put inside the
    gap and that pair with no old word. The alignment is the rule's (its `opcodes` is difflib's, a test holds them together)."""
    core = importlib.import_module("core")
    theirs = core.parakeet_words({"start": start_s, "tokens": heard["tokens"], "times": heard["times"], "durations": heard["durations"]})
    said = [w[0] for w in theirs]
    at = gap["after"] + 1
    window_end = gap["end"] + pad_s
    near = [i for i, w in enumerate(words) if start_s <= (w["start"] + w["end"]) / 2 <= window_end]
    lo = min(near[0], at) if near else at
    hi = max(near[-1] + 1, at) if near else at
    text = paired.tokens(heard["text"])
    codes = difflib.SequenceMatcher(None, [w["word"] for w in words[lo:hi]], text, autojunk=False).get_opcodes()
    fresh = [text[j1:j2] for tag, i1, _, j1, j2 in codes if tag == "insert" and lo + i1 == at]
    fresh = [f for f in fresh if len(f) <= 4 * (gap["end"] - gap["start"]) + 1]
    paired_old = {j for tag, _, _, j1, j2 in codes if tag == "equal" for j in range(j1, j2)}
    if said != text:
        raise ValueError("the timed words of a second decode are not its text's words")
    dropped = 0 if fresh else sum(1 for j, w in enumerate(theirs) if j not in paired_old and gap["start"] <= (w[1] + w[2]) / 2 <= gap["end"])
    return {"filled": len(fresh), "added": sum(map(len, fresh)), "dropped": dropped}


def funnel_of(set_name: str) -> dict:
    import engine_pool

    def refuse(*_):
        raise RuntimeError("a decode that is not in the cache: the funnel decodes nothing")

    total = {"pieces": 0, "empty_pieces": 0, "gaps_long_enough": 0, "failed_voice": 0, "decoded": 0, "filled": 0, "words_added": 0,
             "gaps_with_dropped_words": 0, "dropped_words": 0, "nothing_new": 0}
    changed_turns = changed_words = aligned = wrong = base_aligned = base_wrong = matched = ref = base_matched = 0
    pool = engine_pool.EnginePool(runner.run_dir(), factory=refuse)
    try:
        for meeting in sets.recordings(set_name):
            run, base = run_of(meeting, FROZEN), run_of(meeting, "app")
            decoded, counts = replay(meeting, run, pool)
            for k, v in counts.items():
                total[k] += v
            total["decoded"] += len(decoded)
            total["filled"] += sum(1 for g in decoded if g["filled"])
            total["words_added"] += sum(g["added"] for g in decoded)
            total["gaps_with_dropped_words"] += sum(1 for g in decoded if g["dropped"])
            total["dropped_words"] += sum(g["dropped"] for g in decoded)
            total["nothing_new"] += sum(1 for g in decoded if not g["filled"] and not g["dropped"])
            changed_turns += run["turns"] != base["turns"]
            old, new = tokens_of(meeting, base["lines"]), tokens_of(meeting, run["lines"])
            changed_words += len(old) - sum(m.size for m in difflib.SequenceMatcher(None, old, new, autojunk=False).get_matching_blocks())
            a, b = scoring.score(meeting, base), scoring.score(meeting, run, base)
            base_aligned, aligned = base_aligned + a["aligned"], aligned + b["aligned"]
            base_wrong, wrong = base_wrong + a["wrong_speaker"] * a["aligned"], wrong + b["wrong_speaker"] * b["aligned"]
            own = [sum(block[k] for block in r["blocks"].values()) for r, k in ((a, "ref_matched"), (b, "ref_matched"), (a, "ref_agree_tokens"))]
            base_matched, matched, ref = base_matched + own[0], matched + own[1], ref + own[2]
    finally:
        pool.close()
    total.update(recordings_with_changed_turns=changed_turns, old_words_missing=changed_words,
                 newly_lined_up=aligned - base_aligned, newly_lined_up_wrong_speaker=round(wrong - base_wrong),
                 wrong_speaker_before=100 * base_wrong / base_aligned, ref_words=ref, matched_before=base_matched, matched_after=matched,
                 gain_if_every_dropped_word_matched=100 * (matched + total["dropped_words"] - base_matched) / ref)
    return total


def funnel() -> None:
    save("funnel", {name: funnel_of(name) for name in ("new-en",)})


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
    s, f = summary(m), funnel_of("new-en")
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
        "this verdict is about this version of the rule only: voice is measured inside the piece",
        f"in {f['gaps_with_dropped_words']} more gaps the second decode heard new words ({f['dropped_words']}) inside the gap and the rule "
        "dropped them, because a neighbouring word was heard differently; if every one of them matched the reference the gain would be "
        f"about {f['gain_if_every_dropped_word_matched']:.2f} points, still under 0.5",
        "one idea, not proven and not tested on new-en: a wider voice test. On tune-en and check-en more gaps were filled and more "
        "words recovered with voice measured over the whole recording or with no voice test. On check-en both also lost 4 words, against none",
    ]
    path = verdict.write(CHANGE, FROZEN, {"new-en:parakeet": m["rows"]}, bars, NOT_TESTED, notes, frozen_commit=freeze_commit(),
                         base_rows_by_set={"new-en:parakeet": m["base_rows"]}, affects=["new-en"])
    print(path.read_text())


if __name__ == "__main__":
    {"tune": tune, "repeat": repeat, "voice": voice, "lost": lost, "prove": prove, "verdict": judge,
     "funnel": funnel, "voice-variants": voice_variants}[sys.argv[1]]()
