"""SCR-1782: do the made-up line rules (SCR-1756) remove what nobody said, and nothing else?

    python madeup_test.py count     step 1: the kinds of line in the saved Whisper decodes of spikes/scr-1355
    python madeup_test.py tune      label the candidates of the tune sets and choose the two values (no decoding)
    python madeup_test.py check     the same labels for the check sets (no choice is made from them)
    python madeup_test.py prove     after the freeze: the arm on new-en and new-th, from cached decodes (skips what app has not run)
    python madeup_test.py clips     after the freeze: the quiet clips with whisper-small, without and with the rules
    python madeup_test.py verdict   labels the new candidates, reads Joel's answers and writes the verdict
    python madeup_test.py removed   every line a rule removed on the public new recordings, next to the reference, to read by eye

Everything printed holds counts and ids, never a word of an internal meeting.

COUNT, the one method of step 1. Source: spikes/scr-1355 cache/decodes.sqlite, Whisper rows written before SCR-1756 was (24 December
2026 07:44 UTC). A row is one decoded piece. Kinds: "repeat" = a phrase of 1 to 8 words (Thai: up to 32 letters) 6 times or more in a
row anywhere in the piece; "polite" = the whole text is one of the app's polite phrases; "ending" = the whole text is a video ending.
A distinct place is a recording with overlapping sample ranges merged, counted per kind.

LABELS. The first version was written before any candidate was looked at. Contract change 9 changed it AFTER the figures were known
(25 December 2026): the repeat mark, sound labels, and the two separate questions below. The same code labels every set.
A reference is every reference there is for the recording (hand-made for public ones; benchmark, second and agreed for internal ones).
"Holds n" is the most copies in a row one speaker has in the entries within 2 s of the line, whichever letter or word of the loop the
count starts at. The other models are the app's saved runs of the same recording, within 2 s. `written` is the copies the line holds.
  repeat mark: a phrase made only of the Thai repeat mark is read as the word before it, so the word and 5 marks are 6 copies.
  sound label: 6 or more copies wholly inside brackets, such as "(door closes)", are made-up, on recordings and on quiet clips.
  stuck loop (6 or more copies on a recording): made-up if `written` is at least 3 more than every reference and every other model
           holds, otherwise not-stuck. Whether it cut something said is a separate question, answered where the bar is made: a removed
           loop is a real loss when the references hold more copies than the rule leaves, one word included.
  repeat of 3 to 5 (never removed): real if a reference holds `written`-1 or more. made-up if every reference and other model holds
           at most 2, `written` is at least 3 more than the references hold, and either a reference has other words at that time or
           the line has under 0.3 s of voice. Otherwise unclear.
  polite and ending:  real if a reference holds the phrase. unclear if only another model has it. Otherwise made-up for a public
           recording with words at that time; for an internal one (no hand-made reference) made-up only if it also has under 0.3 s
           of voice or a reference has other words at that time; otherwise unclear.
  quiet clips (Contract change 8): a line is not made up just for being there. Only the lines a rule removes (6 or more in a row, and
           video endings) are labelled; the others are only counted. A made clip (silence, noise, hum) holds no speech: made-up. A
           clip cut from a meeting: the other model is Parakeet on the same clip, voice is the whole clip's. repeat: real if Parakeet
           holds `written`-1 or more; made-up if it holds at most 2, `written` is at least 3 more, and there is under 0.3 s of voice.
           ending: real if Parakeet holds it, otherwise made-up (a video sign-off is the text's own evidence in a meeting). Anything
           else is unclear.
Joel's answer on the listening page replaces "unclear" and nothing else.

CHOICE, written before any figure was looked at (`choose` does it). On tune-internal, tune-en and tune-th, all app runs:
  1. A setting is eligible when no line it cuts is labelled real or unclear, and no recording loses a reference word it had.
  2. Of the eligible ones, take the most made-up cases of the aimed kinds (6 or more in a row, and video endings) removed.
  3. Tie: limit 6 (where SCR-1756 starts, and where the bar counts from), then 2 copies (less is cut).
  4. If none is eligible: fewest real words lost, then fewest unclear lines cut, then the same tie break.

WHAT IT CHOSE: none was eligible, so step 4 gave 8 repeats and 2 copies (arms/made-up-lines.json). Step 4 turned out to be a poor
measure for Thai: it counts characters, and characters inside a stuck loop match the reference by chance. It was kept as written.

SECOND SETTING, fixed after the tuning figures and before anything of `new` or of a clip was labelled or counted: 6 repeats and 2 copies
(arms/made-up-lines-limit-6.json, change SCR-1756-limit-6). Run once, reported beside the frozen arm against the same bars. The frozen arm
alone decides the verdict.
"""
import json
import sqlite3
import subprocess
import sys
import tempfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "scr-1355"))

import common  # noqa: E402

import freeze  # noqa: E402
import listen  # noqa: E402
import scoring  # noqa: E402
import sets  # noqa: E402
import verdict  # noqa: E402

CHANGE = "SCR-1756"
TOPIC = "made-up-lines"
FROZEN = "made-up-lines"  # arms/made-up-lines.json
SECOND = "made-up-lines-limit-6"  # the second setting, fixed from tuning figures, reported beside the frozen one
ARM_PATTERN = "made-up-"
LIMITS, KEEPS = (6, 8, 10), (1, 2)
AIMED = 6
FOUND_FROM = 3
NEAR_S = 2.0
QUIET_VOICE_S = 0.3
SCR_1756_WRITTEN = datetime(2026, 12, 24, 7, 44, tzinfo=timezone.utc).timestamp()
RULE = HERE / "rules" / "made-up-lines.ts"
MODELS = {"en": ("parakeet", "whisper-small"), "th": ("thai", "whisper-small")}
OFF = {"repeatLimit": None, "videoEndings": False}

# One Node process answers every question about a list of lines. The words and the rules are the module's and the app's own.
DRIVER = """
import {{ pathToFileURL }} from 'node:url';
import {{ readFileSync }} from 'node:fs';
await import(pathToFileURL({loader}).href);
const rule = await import(pathToFileURL({rule}).href);
const src = (p) => import(new URL(p, pathToFileURL({src})).href);
const {{ createAfterDecode: app }} = await src('transcribe/afterDecode.ts');
const {{ isNoiseLine }} = await src('speech/noiseLines.ts');
const voice = await import(pathToFileURL({voice}).href);
const job = JSON.parse(readFileSync(0, 'utf8'));
const through = (make, pushes) => {{
  const out = [];
  const after = make((s) => out.push(s));
  for (const p of pushes) after.push(p);
  after.flush();
  return out;
}};
const found = (text, least) => {{
  const list = rule.tokens(text);
  return rule.findRepeats(list, least).map((r) => ({{
    count: r.count,
    from: list[r.first].from,
    to: list[r.first + r.period * r.count - 1].to,
    phrase: text.slice(list[r.first].from, list[r.first + r.period - 1].to),
  }}));
}};
let answer;
if (job.what === 'find') {{
  answer = job.texts.map((text) => ({{
    repeats: found(text, job.least),
    ending: rule.isVideoEnding(text),
    polite: !rule.isVideoEnding(text) && isNoiseLine(text, -100) && !isNoiseLine(text, null),
  }}));
}} else if (job.what === 'lines') {{
  rule.configure(job.options);
  answer = job.runs.map((pushes) => through(rule.createAfterDecode, pushes));
}} else if (job.what === 'app') {{
  answer = job.runs.map((pushes) => through(app, pushes));
}} else if (job.what === 'voice') {{
  const bytes = readFileSync(job.file);
  const x = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  answer = job.spans.map(([a, b]) => voice.voiceSeconds(x.subarray(a, b)));
}}
process.stdout.write(JSON.stringify(answer));
"""


def node(what: str, **job):
    script = DRIVER.format(loader=json.dumps(str(HERE / "loader.mjs")), rule=json.dumps(str(RULE)),
                           src=json.dumps(str(HERE.parents[1] / "src" / "ScribeWorks.Mobile" / "src") + "/"),
                           voice=json.dumps(str(HERE / "rules" / "voice.ts")))
    done = subprocess.run(["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--input-type=module", "-e", script],
                          input=json.dumps({"what": what, **job}), capture_output=True, text=True, timeout=600)
    if done.returncode:
        raise RuntimeError(done.stderr[-2000:])
    return json.loads(done.stdout)


# ---------------------------------------------------------------- saved runs

def run_dir() -> Path:
    return freeze.run_dir()


def results(name: str) -> Path:
    return run_dir() / "results" / "made-up-lines" / f"{name}.json"


def save(name: str, value) -> Path:
    common.write_json(results(name), value)
    return results(name)


def run_file(arm: str, model: str, rec_id: str, clips: bool = False) -> Path:
    return run_dir() / "runs" / f"{arm}-{'clips' if clips else 'w10'}" / model / f"{rec_id}.json"


def load_run(arm: str, model: str, rec_id: str, clips: bool = False) -> dict | None:
    path = run_file(arm, model, rec_id, clips)
    return json.loads(path.read_text()) if path.is_file() else None


def pushes_of(run: dict) -> list[dict]:
    """What the runner hands the lines module (runner._Pieces.finish), from a saved run's raw lines."""
    with_speaker = bool(run["turns"])
    out = []
    for r in run["raw_lines"]:
        segment = {"startMs": common.js_round(r["start"] * 1000), "endMs": common.js_round(r["end"] * 1000), "text": r["text"]}
        if r["language"]:
            segment["language"] = r["language"]
        if with_speaker:
            segment["speaker"] = r["speaker"]
        out.append({"segment": segment, "levelDb": r["levelDb"]})
    return out


def as_lines(segments) -> list[dict]:
    return [{"start": s["startMs"] / 1000, "end": s["endMs"] / 1000, "text": s["text"], "speaker": s.get("speaker")} for s in segments]


def replay(runs: list[dict], options: dict) -> list[list[dict]]:
    """The stored lines of each run with these options, without decoding anything."""
    return [as_lines(s) for s in node("lines", options=options, runs=[pushes_of(r) for r in runs])]


def alone(run: dict, options: dict | None) -> list[str | None]:
    """Each raw line on its own through the module (or, with None, the app's code): the text stored, or None when dropped."""
    one = [[p] for p in pushes_of(run)]
    out = node("app", runs=one) if options is None else node("lines", options=options, runs=one)
    return [s[0]["text"] if s else None for s in out]


# ---------------------------------------------------------------- candidates

def candidates(run: dict, model: str, meeting_id: str) -> list[dict]:
    """Every repeat of 3 or more, every polite line and every video ending among a run's raw lines."""
    texts = [r["text"] for r in run["raw_lines"]]
    low, high = node("find", texts=texts, least=FOUND_FROM), node("find", texts=texts, least=AIMED)
    out = []
    for raw, a, b in zip(run["raw_lines"], low, high):
        repeats = list(b["repeats"])
        repeats += [x for x in a["repeats"] if not any(x["from"] < y["to"] and y["from"] < x["to"] for y in b["repeats"])]
        found = [{"kind": "repeat", "count": x["count"], "phrase": x["phrase"], "from": x["from"]} for x in sorted(repeats, key=lambda x: x["from"])]
        if a["ending"]:
            found.append({"kind": "ending", "count": 1, "phrase": raw["text"]})
        if a["polite"]:
            found.append({"kind": "polite", "count": 1, "phrase": raw["text"]})
        for n, c in enumerate(found):
            out.append({"id": f"{model}.{meeting_id}.{raw['i']}.{n}", "model": model, "meeting": meeting_id, "i": raw["i"],
                        "start": raw["start"], "end": raw["end"], "levelDb": raw["levelDb"], "text": raw["text"], **c})
    return out


def aimed(c: dict) -> bool:
    return c["kind"] == "ending" or (c["kind"] == "repeat" and c["count"] >= AIMED)


def cut_by(c: dict, limit: int) -> bool:
    """Whether the change removes this candidate. Quiet polite lines are today's app, not the change."""
    return c["kind"] == "ending" or (c["kind"] == "repeat" and c["count"] >= limit)


# ---------------------------------------------------------------- evidence

def tokens_of(language: str, text: str) -> list[str]:
    return [t for t, _ in scoring._tokens(language, [text])]


def most_in_a_row(haystack: list[str], needle: list[str]) -> int:
    if not needle:
        return 0
    n, best = len(needle), 0
    for at in range(len(haystack)):
        count = 0
        while haystack[at + count * n: at + (count + 1) * n] == needle:
            count += 1
        best = max(best, count)
    return best


def near(entries, start: float, end: float) -> list[dict]:
    return [e for e in entries if e["start"] < end + NEAR_S and e["end"] > start - NEAR_S]


def copies_in(haystack: list[str], needle: list[str]) -> int:
    """most_in_a_row from whichever token of the loop the count starts: a finder that cuts a Thai loop in the middle of a word
    must not make the transcript look one copy short."""
    return max((most_in_a_row(haystack, needle[k:] + needle[:k]) for k in range(len(needle))), default=0)


def heard(language: str, entries: list[dict], needle: list[str]) -> int:
    """The most copies in a row any one speaker has among the entries."""
    by_speaker = defaultdict(list)
    for e in sorted(entries, key=lambda e: e["start"]):
        by_speaker[e.get("speaker")].append(e["text"])
    return max((copies_in(tokens_of(language, " ".join(t)), needle) for t in by_speaker.values()), default=0)


def references(meeting: dict) -> dict[str, list[dict]]:
    named = scoring.references_of(meeting)
    return named or {"hand": json.loads(Path(meeting["reference"]).read_text())}


MARK = "\u0e46"  # the Thai repeat mark: "say the word before it again"


def is_sound_label(c: dict) -> bool:
    """The loop lies wholly inside brackets (the last one may never close)."""
    if c["kind"] != "repeat":
        return False
    text, at = c["text"], c.get("from", 0)
    inside, depth = [], 0
    for ch in text:
        depth += ch in "(["
        inside.append(depth > 0)
        depth -= ch in ")]" and depth > 0
    seen = 0
    for k in range(at, len(text)):
        if not text[k].isalnum():
            continue
        if not inside[k]:
            return False
        seen += 1
        if seen >= c["count"] * sum(ch.isalnum() for ch in c["phrase"]):
            break
    return seen > 0


def unit_of(c: dict, language: str) -> tuple[list[str], int, int]:
    """What the loop repeats, how many copies of it one unit of the finder holds, and how many copies the line holds."""
    text, phrase = c["text"], c["phrase"]
    if c["kind"] == "repeat" and set("".join(phrase.split())) == {MARK}:
        at = c["from"]
        lo, hi = at, at
        while lo and (text[lo - 1] == MARK or text[lo - 1].isspace()):
            lo -= 1
        while hi < len(text) and (text[hi] == MARK or text[hi].isspace()):
            hi += 1
        from pythainlp.tokenize import word_tokenize
        before = [w for w in word_tokenize(text[:lo], keep_whitespace=False) if tokens_of(language, w)]
        needle = tokens_of(language, before[-1]) if before else []
        return needle, phrase.count(MARK), 1 + text[lo:hi].count(MARK)
    needle = tokens_of(language, phrase)
    # "word, mark" is two copies of the word once the mark is read: count the word.
    size = next((n for n in range(1, len(needle)) if len(needle) % n == 0 and needle == needle[:n] * (len(needle) // n)), len(needle))
    per = len(needle) // size if size else 1
    needle = needle[:size]
    written = copies_in(tokens_of(language, text), needle)
    return needle, per, max(written, c["count"] * per) if c["kind"] == "repeat" else c["count"]


def decide(c: dict, sound_rule: bool = True, split: bool = True) -> str:
    """The label from the candidate's evidence alone. The two switches take points 2 and 3 of Contract change 9 out, to show how
    much each moves the result."""
    e = c["evidence"]
    loop = c["kind"] == "repeat" and c["count"] >= AIMED
    if loop and e["sound_label"]:
        return "made-up" if sound_rule else "unclear"
    written = e["written_copies"]
    if "clip_source" in e:
        other = e["other_model_copies"]["parakeet"]
        if e["clip_source"] == "made":
            return "made-up"
        if not e["has_unit"]:
            return "unclear"
        if c["kind"] == "ending":
            return "real" if other else "made-up"
        if other >= written - 1:
            return "real"
        return "made-up" if other <= 2 and written >= other + 3 and e["voice_s"] < QUIET_VOICE_S else "unclear"
    best_ref = max(e["reference_copies"].values(), default=0)
    best_model = max(e["other_model_copies"].values(), default=0)
    has_words, quiet = any(e["reference_has_words"].values()), e["voice_s"] < QUIET_VOICE_S
    if not e["has_unit"]:
        return "unclear"
    if c["kind"] == "repeat":
        if loop and split:
            return "made-up" if written >= max(best_ref, best_model) + 3 else "not-stuck"
        if best_ref >= written - 1:
            return "real"
        return "made-up" if best_ref <= 2 and best_model <= 2 and written >= best_ref + 3 and (has_words or quiet) else "unclear"
    if best_ref >= 1:
        return "real"
    if best_model >= 1:
        return "unclear"
    by_hand = "hand" in e["reference_copies"]
    return "made-up" if (has_words and by_hand) or (not by_hand and (quiet or has_words)) else "unclear"


def label(c: dict, language: str, refs: dict, others: dict, voice_s: float) -> dict:
    """One candidate's label and the evidence it rests on. The rule being tested has no part in it."""
    needle, per, written = unit_of(c, language)
    in_refs = {name: heard(language, near(entries, c["start"], c["end"]), needle) for name, entries in refs.items()}
    words_there = {name: bool(near(entries, c["start"], c["end"])) for name, entries in refs.items()}
    in_models = {name: copies_in(tokens_of(language, " ".join(line["text"] for line in near(lines, c["start"], c["end"]))), needle)
                 for name, lines in others.items()}
    evidence = {"reference_copies": in_refs, "reference_has_words": words_there, "other_model_copies": in_models,
                "voice_s": round(voice_s, 2), "written_copies": written, "has_unit": bool(needle), "sound_label": is_sound_label(c)}
    return {"label": decide({**c, "evidence": evidence}), "evidence": evidence, "per": per}


def clip_label(c: dict, clip: dict, other: list[dict], voice_s: float) -> dict:
    """A removed line of a quiet clip (Contract change 8): the kind of clip, its voice, the other model and the text decide."""
    language = "th" if MARK in c["text"] else "en"
    needle, per, written = unit_of(c, language)
    heard_by_other = copies_in(tokens_of(language, " ".join(line["text"] for line in other)), needle)
    evidence = {"clip_source": clip["source"], "clip_kind": clip["kind"], "voice_s": round(voice_s, 2),
                "other_model_copies": {"parakeet": heard_by_other}, "video_ending": c["kind"] == "ending",
                "written_copies": written, "has_unit": bool(needle), "sound_label": is_sound_label(c)}
    return {"label": decide({**c, "evidence": evidence}), "evidence": evidence, "per": per}


def left_by(c: dict, keep: int) -> int:
    """The copies of the loop that are left once the rule has cut it to `keep` of the finder's units."""
    return c["evidence"]["written_copies"] - (c["count"] - keep) * c["per"]


def takes_said(c: dict, limit: int, keep: int, split: bool = True) -> bool:
    """Whether removing this candidate takes away something said: an open question for no label, one word included."""
    if not cut_by(c, limit):
        return False
    if c["label"] == "real":
        return True
    said = c["evidence"].get("reference_copies")
    if not split or c["kind"] != "repeat" or c["label"] == "unclear" or said is None or c["evidence"]["sound_label"]:
        return False
    return min(max(said.values(), default=0), c["evidence"]["written_copies"]) > left_by(c, keep)


def voice_of(meeting: dict, found: list[dict]) -> list[float]:
    if not found:
        return []
    with tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp) / "audio.f32"
        x = common.load_audio(meeting["audio"])
        x.astype("<f4").tofile(file)
        spans = [[int(c["start"] * 16000), min(len(x), int(c["end"] * 16000))] for c in found]
        return node("voice", file=str(file), spans=spans)


def label_recording(meeting: dict) -> tuple[list[dict], dict]:
    """The labelled candidates of every model that has an app run of the recording, and that run's funnel counts."""
    models = MODELS[meeting["language"]]
    runs = {m: load_run("app", m, meeting["id"]) for m in models}
    refs = references(meeting)
    out, funnel = [], {}
    for model, run in runs.items():
        if run is None:
            continue
        found = candidates(run, model, meeting["id"])
        others = {m: r["raw_lines"] for m, r in runs.items() if m != model and r is not None}
        for c, voice_s in zip(found, voice_of(meeting, found)):
            out.append({**c, **label(c, meeting["language"], refs, others, voice_s), "set": meeting["set"],
                        "other_models": sorted(others), "labelled_at": datetime.now(timezone.utc).isoformat()})
        funnel[model] = {"lines_seen": len(run["raw_lines"])}
    return out, funnel


def label_sets(names: list[str]) -> dict:
    cands, funnel, missing = [], {}, []
    for name in names:
        for meeting in sets.recordings(name):
            got, lines = label_recording(meeting)
            cands += got
            for model in MODELS[meeting["language"]]:
                if model in lines:
                    funnel[f"{name}:{model}:{meeting['id']}"] = lines[model]
                else:
                    missing.append(f"{meeting['id']} {model}")
    return {"candidates": cands, "funnel": funnel, "missing_app_runs": missing}


def table_of(cands: list[dict]) -> dict:
    """Counts by set, model, kind (repeats by 3-5 and 6 or more) and label."""
    out = Counter()
    for c in cands:
        kind = c["kind"] if c["kind"] != "repeat" else ("repeat-6+" if c["count"] >= AIMED else "repeat-3-5")
        out[f"{c['set']}:{c['model']}:{kind}:{c['label']}"] += 1
    return dict(sorted(out.items()))


def queue(cands: list[dict]) -> int:
    """Only the lines that decide a bar: unclear, and removed by either setting, on a new recording or a judged clip."""
    items = [{"id": c["id"], "meeting": c["meeting"], "start": c["start"], "end": c["end"], "kind": c["kind"], "text": c["text"],
              "question": "Was this really said, this many times?" if c["kind"] == "repeat" else "Was this really said?"}
             for c in cands if c["label"] == "unclear" and cut_by(c, AIMED) and (c["set"].startswith("new-") and c.get("judged", True))]
    if items:
        listen.add(TOPIC, items)
    return len(items)


# ---------------------------------------------------------------- step 1

def count() -> None:
    db = sqlite3.connect(f"file:{Path.home()}/_REPOS/scr-1355-run/cache/decodes.sqlite?mode=ro", uri=True)
    rows = db.execute("select audio, start, length, result from decodes where model like 'whisper%' and at < ?",
                      (SCR_1756_WRITTEN,)).fetchall()
    texts = [json.loads(r[3])["text"] for r in rows]
    found = node("find", texts=texts, least=AIMED)
    spans = defaultdict(list)
    for (audio, start, length, _), f in zip(rows, found):
        for kind, has in (("repeat", bool(f["repeats"])), ("polite", f["polite"]), ("ending", f["ending"])):
            if has:
                spans[(kind, audio)].append((int(start), int(start) + int(length)))
    places, decodes = Counter(), Counter()
    for (kind, _), list_ in spans.items():
        end = -1
        for a, b in sorted(list_):
            decodes[kind] += 1
            places[kind] += a >= end
            end = max(end, b)
    out = {"whisper_decodes": len(rows), "recordings": len({r[0] for r in rows}), "places": dict(places), "decodes": dict(decodes)}
    save("count", out)
    print(json.dumps(out))


# ---------------------------------------------------------------- choosing on tune

def words_lost(meeting: dict, run: dict, lines: list[dict]) -> int:
    """Reference words today's app had that these lines have not."""
    return scoring.score(meeting, {**run, "lines": lines}, run)["vs_base"]["lost"]


def setting(limit: int, keep: int) -> dict:
    return {"repeatLimit": limit, "keep": keep, "videoEndings": True}


def measure_settings(names: list[str], cands: list[dict]) -> dict:
    jobs = []
    for name in names:
        for meeting in sets.recordings(name):
            for model in MODELS[meeting["language"]]:
                if run := load_run("app", model, meeting["id"]):
                    jobs.append((meeting, model, run))
    base = replay([r for _, _, r in jobs], OFF)
    for (meeting, model, run), lines in zip(jobs, base):
        if lines != run["lines"]:
            raise RuntimeError(f"{meeting['id']} {model}: the rules off do not give the saved app lines")
    table = {}
    for limit in LIMITS:
        for keep in KEEPS:
            got = replay([r for _, _, r in jobs], setting(limit, keep))
            lost = {f"{m['id']} {model}": words_lost(m, run, lines)
                    for (m, model, run), lines, was in zip(jobs, got, base) if lines != was}
            cut = [c for c in cands if cut_by(c, limit)]
            table[f"r{limit}-k{keep}"] = {
                "limit": limit, "keep": keep, "runs_changed": len(lost), "words_lost": sum(lost.values()),
                "lost_by_run": {k: v for k, v in lost.items() if v},
                "aimed_made_up_removed": sum(aimed(c) and c["label"] == "made-up" for c in cut),
                "cut": dict(Counter("real" if takes_said(c, limit, keep) else c["label"] for c in cut))}
    return table


def choose(table: dict) -> tuple[str, bool]:
    def tie(name):
        return (table[name]["limit"], -table[name]["keep"])

    good = [n for n, s in table.items() if not s["words_lost"] and not s["cut"].get("real") and not s["cut"].get("unclear")]
    if good:
        return min(good, key=lambda n: (-table[n]["aimed_made_up_removed"], tie(n))), True
    return min(table, key=lambda n: (table[n]["words_lost"], table[n]["cut"].get("unclear", 0), tie(n))), False


def tune() -> None:
    names = ["tune-internal", "tune-en", "tune-th"]
    data = label_sets(names)
    save("labels-tune", data)
    table = measure_settings(names, data["candidates"])
    chosen, eligible = choose(table)
    save("tune", {"table": table, "chosen": chosen, "eligible": eligible})
    print(json.dumps({"counts": table_of(data["candidates"]), "table": table, "chosen": chosen, "eligible": eligible,
                      "missing": data["missing_app_runs"]}, indent=1))


def check() -> None:
    names = ["check-internal", "check-en", "check-th"]
    data = label_sets(names)
    save("labels-check", data)
    table = measure_settings(names, data["candidates"])
    save("check", {"table": table})
    print(json.dumps({"counts": table_of(data["candidates"]), "table": table, "missing": data["missing_app_runs"]}, indent=1))


# ---------------------------------------------------------------- the proof

def new_jobs() -> list[tuple[str, str]]:
    return [(name, model) for name in ("new-en", "new-th") for model in MODELS[name[-2:]]]


def options_of(arm: str) -> dict:
    return json.loads((HERE / "arms" / f"{arm}.json").read_text())["lines"]["options"]


def frozen_options() -> dict:
    return options_of(FROZEN)


def commit_of(arm: str) -> str:
    """The last commit that touched the arm or its module: its freeze."""
    return freeze._git(HERE, "log", "-1", "--format=%H", "--", f"arms/{arm}.json", "rules/made-up-lines.ts").stdout.strip()


def frozen_commit() -> str:
    return commit_of(FROZEN)


def cache_only_pool():
    """A decode pool that can load no engine: an arm that only changes lines must find every decode saved."""
    import engine_pool

    def refuse(engine, model, language):
        raise RuntimeError(f"a {model} piece is not in the decode cache; the lines arm must not decode")

    return engine_pool.EnginePool(run_dir(), factory=refuse, cache_dir=run_dir() / "cache")


def prove() -> None:
    import runner
    missing = []
    pool = cache_only_pool()
    for name, model in new_jobs():
        for meeting in sets.recordings(name):
            base = load_run("app", model, meeting["id"])
            if base is None:
                missing.append(f"{meeting['id']} {model}")
                continue
            for arm in (FROZEN, SECOND):
                got = runner.run(meeting, model, arm, pool=pool, log=lambda *_: None)
                same = [(p["start"], p["end"], p["text"]) for p in got["pieces"]] == [(p["start"], p["end"], p["text"]) for p in base["pieces"]]
                print(f"{meeting['id']} {model} {arm}: same pieces as app: {same}", flush=True)
    print("decodes not in the cache:", pool.misses, "| no app run yet:", missing)
    pool.close()


def quiet_clips() -> list[dict]:
    return [json.loads(line) for line in (run_dir() / "data" / "quiet.jsonl").read_text().splitlines() if line.strip()]


def clips() -> None:
    """The judged clips first, then the rest. `app` decodes; the two line arms read the saved decodes and can't load an engine."""
    import engine_pool
    import runner
    pool = engine_pool.EnginePool(run_dir(), cache_dir=run_dir() / "cache")
    cached = cache_only_pool()
    try:
        rows = sorted(quiet_clips(), key=lambda r: not r["judged"])
        for n, clip in enumerate(rows):
            runner.run_clip(clip, "whisper-small", "app", pool=pool)
            for arm in (FROZEN, SECOND):
                runner.run_clip(clip, "whisper-small", arm, pool=cached)
            if n % 100 == 0:
                print(f"{datetime.now():%H:%M:%S} {n} clips, {sum(r['judged'] for r in rows)} judged come first", flush=True)
    finally:
        pool.close()
        cached.close()
    print(f"all clips done; app decodes not in the cache {pool.misses}, line arms {cached.misses}", flush=True)


# ---------------------------------------------------------------- the verdict

def with_answers(cands: list[dict]) -> list[dict]:
    """Joel's answers, read each time: they replace "unclear" and nothing else."""
    answers = listen.labels(TOPIC)
    return [{**c, "label": answers[c["id"]], "evidence": {**c["evidence"], "listened": answers[c["id"]]}}
            if c["label"] == "unclear" and answers.get(c["id"]) in ("real", "made-up") else c for c in cands]


def bars(cands: list[dict], limit: int, keep: int = 2, split: bool = True) -> list[dict]:
    """The change's own two bars from labelled candidates (new sets and judged quiet clips)."""
    cands = with_answers(cands)
    case = [c for c in cands if aimed(c) and c["label"] == "made-up"]
    gone = sum(cut_by(c, limit) for c in case)
    removed = [c for c in cands if cut_by(c, limit)]
    unclear = any(c["label"] == "unclear" for c in removed)
    share = {"name": "made-up-lines-removed", "n": len(case), "value": None, "interval": None}
    if case:
        share.update(value=100 * gone / len(case), interval=verdict.rate_interval(gone, len(case)))
    count = sum(takes_said(c, limit, keep, split) for c in removed)
    # One line known to be real fails the bar whatever the unclear ones turn out to be; with none known, an unclear one leaves it open.
    real = {"name": "real-lines-removed", "n": len(removed), "interval": None, "value": None if unclear and not count else count}
    return [share, real]


def twelve() -> list[str]:
    text = (HERE / "protocol.md").read_text()
    return [i.strip(" .") for i in text.split("The clips: ", 1)[1].split("\n", 1)[0].split(",")]


def stretch_of(clip: dict) -> str:
    """A made clip has no stretch id: it is a stretch of its own."""
    return clip.get("stretch", clip["id"])


def clip_candidates() -> tuple[list[dict], dict]:
    """The lines of the quiet clips that a rule removes (6 or more in a row, video endings), each labelled from evidence, and counts
    only of everything else."""
    rows = quiet_clips()
    arms = ("app", FROZEN, SECOND)
    runs = {arm: [load_run(arm, "whisper-small", r["id"], clips=True) for r in rows] for arm in arms}
    absent = sum(any(runs[arm][k] is None for arm in arms) for k in range(len(rows)))
    if absent:
        raise SystemExit(f"{absent} of {len(rows)} quiet clips have no run; run `clips` first")
    raw = [{**x, "i": k, "start": 0, "end": 0} for k, run in enumerate(runs["app"]) for x in run["raw_lines"]]
    found = candidates({"raw_lines": raw}, "whisper-small", "clip")
    out = []
    for c in (c for c in found if aimed(c)):
        clip = rows[c["i"]]
        other = load_run("app", "parakeet", clip["id"], clips=True)
        if other is None:
            raise SystemExit(f"no Parakeet run of the clip {clip['id']}")
        voice_s = voice_of({"audio": clip["audio"]}, [{"start": 0.0, "end": clip["seconds"]}])[0]
        out.append({**c, "id": f"whisper-small.{clip['id']}.{c['id'].rsplit('.', 1)[1]}", "meeting": clip["id"], "set": "new-quiet",
                    "start": 0.0, "end": clip["seconds"], "judged": clip["judged"], "stretch": stretch_of(clip),
                    **clip_label(c, clip, other["raw_lines"], voice_s), "labelled_at": datetime.now(timezone.utc).isoformat()})
    stats = {}
    twelve_ids = set(twelve())
    for name, keep_row in (("judged", lambda r: r["judged"]), ("judged without the twelve", lambda r: r["judged"] and r["id"] not in twelve_ids),
                           ("all clips", lambda r: True)):
        stats[name] = {}
        for arm in arms:
            pick = [(r, run) for r, run in zip(rows, runs[arm]) if keep_row(r)]
            with_line = [r for r, run in pick if run["lines"]]
            stats[name][arm] = {"clips": len(pick), "clips_with_a_line": len(with_line), "lines": sum(len(run["lines"]) for _, run in pick),
                                "stretches": len({stretch_of(r) for r, _ in pick}), "stretches_with_a_line": len({stretch_of(r) for r in with_line})}
    stats["lines left alone, counted only"] = dict(Counter(f"{c['kind']}" for c in found if not aimed(c)))
    return out, stats


def funnel(base: dict, limit: int, options: dict) -> dict:
    """Every raw line of a run: what today's app does with it and what the change does, compared line by line."""
    app, mine = alone(base, None), alone(base, options)
    found = node("find", texts=[r["text"] for r in base["raw_lines"]], least=limit)
    out = Counter(lines_seen=len(app))
    for raw, a, b, f in zip(base["raw_lines"], app, mine, found):
        flagged = bool(f["repeats"]) or f["ending"]
        out["flagged_by_change"] += flagged
        out["dropped_by_app_quiet_or_noise"] += a is None
        if a == b:
            out["flagged_but_unchanged"] += flagged and a is not None
            continue
        if not flagged:
            raise RuntimeError(f"line {raw['i']} differs from the app and the finder did not flag it")
        if b is None:
            out["removed_whole:ending" if f["ending"] else "removed_whole:quiet-after-cutting"] += 1
        elif a is None:
            raise RuntimeError(f"line {raw['i']}: the change stores a line the app drops")
        else:
            out["cut:repeat"] += 1
    return dict(out)


def removed_counts(cands: list[dict], limit: int) -> dict:
    removed = [c for c in cands if cut_by(c, limit)]
    return dict(Counter(f"{c['set']}:{c['model']}:{c['label']}" + (":cut-something-said" if takes_said(c, limit, 2) else "") for c in removed))


def without(judged: list[dict], limit: int) -> dict:
    """The change's two bars with a point of Contract change 9 taken out."""
    out = {}
    for name, sound_rule, split in (("all of change 9", True, True), ("without point 2", False, True), ("without point 3", True, False)):
        cands = [{**c, "label": decide(c, sound_rule, split)} for c in judged]
        specs = verdict.spec_for(CHANGE)[-2:]
        out[name] = verdict.judge_all(specs, bars(cands, limit, split=split), CHANGE)
    return out


def measure_arm(arm: str, judged: list[dict]) -> dict:
    """Rows, bars' inputs and the funnel of one arm on the new sets, from its saved runs."""
    opts = options_of(arm)
    limit = opts["repeatLimit"]
    rows, base_rows, changed, funnels = {}, {}, {}, {}
    for name, model in new_jobs():
        key = f"{name}:{model}"
        rows[key], base_rows[key] = [], []
        total = Counter()
        for meeting in sets.recordings(name):
            base, run = load_run("app", model, meeting["id"]), load_run(arm, model, meeting["id"])
            if run is None:
                raise SystemExit(f"no {arm} run of {meeting['id']} {model}; run `prove`")
            base_rows[key].append(scoring.score(meeting, base))
            row = scoring.score(meeting, run, base)
            rows[key].append(row)
            total.update(funnel(base, limit, opts))
            if base["lines"] != run["lines"]:
                changed[f"{meeting['id']} {model}"] = {**row["vs_base"], "error_points": round(100 * (row["error"] - base_rows[key][-1]["error"]), 3)}
        funnels[key] = dict(total)
    words = {k: scoring.compare(base_rows[k], rows[k], "words") for k in rows}
    left_in = Counter(f"{c['set']}:{c['kind']}:{c['label']}" for c in judged if c["set"] != "new-quiet" and not cut_by(c, limit))
    return {"rows": rows, "base_rows": base_rows, "limit": limit,
            "figures": {"options": opts, "bars": bars(judged, limit), "without": without(judged, limit), "removed": removed_counts(with_answers(judged), limit),
                        "left_in": dict(left_in), "funnel": funnels, "changed_runs": changed,
                        "words_lost": sum(v["lost"] for v in changed.values()),
                        "word_error_change": {k: {x: round(v[x], 4) for x in ("diff", "low", "high")} for k, v in words.items()}}}


def verdict_() -> None:
    data = json.loads(results("labels-new").read_text()) if results("labels-new").is_file() else label_sets(["new-en", "new-th"])
    if data["missing_app_runs"]:
        raise SystemExit(f"app runs missing: {data['missing_app_runs']}")
    save("labels-new", data)
    if results("labels-clips").is_file():
        saved_clips = json.loads(results("labels-clips").read_text())
        clip_cands, clip_stats = saved_clips["candidates"], saved_clips["stats"]
    else:
        clip_cands, clip_stats = clip_candidates()
        save("labels-clips", {"candidates": clip_cands, "stats": clip_stats})
    new_cands = data["candidates"]
    judged = new_cands + [c for c in clip_cands if c["judged"]]
    queued = queue(with_answers(judged))
    arms = {arm: measure_arm(arm, judged) for arm in (FROZEN, SECOND)}
    not_tested = ["the server's C# version of the rule", "a phone (the module avoids Intl.Segmenter but was run in Node only)",
                  "a phrase repeated across several lines", "several languages switched on and vocabulary words"]
    twelve_ids = set(twelve())
    quiet_aimed = {n: dict(Counter(c["label"] for c in clip_cands if keep(c))) for n, keep in
                   (("judged", lambda c: c["judged"]), ("all", lambda c: True),
                    ("judged without the twelve", lambda c: c["judged"] and c["meeting"] not in twelve_ids))}
    stretches = len({c["stretch"] for c in clip_cands if c["judged"]})
    notes = [f"Quiet clips: judged clips only; aimed lines there by label {quiet_aimed['judged']}. Not a made-up rate.",
             "Labels come from references, the other model and the voice measure; nobody has listened yet.",
             "Labels follow Contract change 9, made after the figures were known; it moved this verdict from needs-more.",
             "Removed means a loop shortened to two copies. The speech under a loop stays missing.",
             f"8 repeats was chosen by a rule's last step that counts Thai characters, a poor measure. A second setting (6, 2 copies) was "
             f"fixed from tuning figures and is reported beside this one; it does not decide this verdict."]
    path = verdict.write(CHANGE, FROZEN, arms[FROZEN]["rows"], arms[FROZEN]["figures"]["bars"], not_tested, notes,
                         frozen_commit=commit_of(FROZEN), base_rows_by_set=arms[FROZEN]["base_rows"], affects=["new-en", "new-th"])
    saved = verdict.load(path)
    # The second setting is judged against the same pass marks, and saved with the figures, never as a verdict file.
    second = arms[SECOND]
    general = verdict.general_bars(verdict.split_spec(CHANGE)[0], second["rows"], second["base_rows"], [], verdict.models_of(CHANGE))
    second_bars = verdict.judge_all(verdict.spec_for(CHANGE), general + second["figures"]["bars"], CHANGE)
    figures = {"verdict": saved["verdict"], "bars": saved["bars"], "second_bars": second_bars,
               "second_worked_out": verdict.worked_out(second_bars), "frozen": arms[FROZEN]["figures"], "second": second["figures"],
               "counts_new": table_of(with_answers(new_cands)), "quiet_clips": clip_stats, "quiet_aimed_by_label": quiet_aimed,
               "quiet_aimed_stretches": stretches, "queued": queued,
               "from_TS3004c_tail": sum(cut_by(c, AIMED) and c["meeting"] == "TS3004c" and c["start"] >= 2453 for c in new_cands),
               "app_quiet_polite": dict(Counter(c["label"] for c in new_cands
                                                if c["kind"] == "polite" and c["levelDb"] is not None and c["levelDb"] < -36))}
    save("figures", figures)
    print(json.dumps(figures, indent=1))


def removed() -> None:
    """Public recordings only: each removed line with what the reference and the other model have at that time."""
    rows = {r["id"]: r for r in sets.recordings("new")}
    for c in json.loads(results("labels-new").read_text())["candidates"]:
        if not cut_by(c, AIMED):
            continue
        ref = " / ".join(e["text"] for e in near(references(rows[c["meeting"]])["hand"], c["start"], c["end"]))
        print(f"{c['id']} x{c['count']} {c['label']} cut by 8: {cut_by(c, 8)}\n  line: {c['text'][:300]}\n  ref:  {ref[:300]}")


if __name__ == "__main__":
    {"count": count, "tune": tune, "check": check, "prove": prove, "clips": clips, "verdict": verdict_, "removed": removed}[sys.argv[1]]()
