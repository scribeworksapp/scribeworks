"""SCR-1833: does the finished code of SCR-1817 do what was tested?

    python runner.py shipped-join <model> <sets> --speakers-only [--window 5] [--people N]     first: the runs check 2 reads
    python shipped_check.py [--checks 1,2,3,4,5] [--only id,id] [--jobs 4] [--out result.json]

Every recording of `tune`, `check` and `new`, never the reserve. Nothing is decoded: speaker windows, pieces, tokens and times
come from saved files. The join, the cuts, the phrase finder, decodePhrase, the split and the after-decode step are the app's
own TypeScript (the app's transcriber, run by the driver below), and the server's join is its own C# (csharp.py).

    1  the app's join and the server's give the same turns, count and speaker of every window voice, with 10 and 5 minute
       windows (and with a People count of 2 to 5, which the brief does not ask for)
    2  the app's turns equal the saved `similar-voices` runs, turn by turn, and so do the runs of the arm `shipped-join`
    3  Thai and Parakeet: the app's transcriber, answered by the saved pieces of the `app` run, gives the lines of names only,
       split lines (names_only.py). Whisper: answered by the saved pieces of the `similar-voices` run, it gives that run's lines.
       A recording without the saved pieces for this is a failure: split lines on every recording, Whisper on the `new` ones
    4  made-up mixes of one, two and six people, from the Thai sessions' saved windows: they test the join only
    5  the recordings with more people found than are real, today (the app's join with the rule off) and with the rule

A difference names the recording and the place, never words. Exit 0 all passed, 1 something differs or a pass rule is missed.
"""
import argparse
import itertools
import json
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import runner  # noqa: E402  (first: it puts spikes/scr-1355 on the path)
import common  # noqa: E402
import csharp  # noqa: E402
import names_only  # noqa: E402
import replay  # noqa: E402
import sets  # noqa: E402

SPLIT_MODELS = {"en": "parakeet", "th": "thai"}  # the models with split lines (contract C4), by the recording's language
THAI_SETS = ("tune-th", "check-th", "new-th")
WHISPER_SETS = ("new-en", "new-th")  # the sets with a saved `similar-voices` run of Whisper
NEW_EN_TOO_MANY = 4  # the brief: on the 7 new English meetings with 10 minute windows, before and after
PEOPLE_COUNTS = (2, 3, 4, 5)

# One JSON command per line on stdin, one answer per line on stdout.
#   {cmd: 'join', windows, numClusters, rule}        the app's joinWindows with its own numbers; rule false: without the rule
#   {cmd: 'audio', file}                             loads a float32 file for the runs that follow
#   {cmd: 'run', modelId, language, windows, numClusters, pieces}
#       the app's transcriber over the loaded audio, as the transcribe stage calls it. Its engine answers with `pieces`
#       in order and stops at the first one whose length is not the length of the audio it is given.
DRIVER = r"""
await import('./loader.mjs');
const { readFileSync } = await import('node:fs');
const { createInterface } = await import('node:readline');
const app = (path) => import(new URL(`../../src/ScribeWorks.Mobile/src/${path}`, `file://${process.cwd()}/`).href);
const { joinWindows } = await app('core/speakers/speakerJoin.ts');
const { cutTurnsFor } = await app('core/speakers/speakerVersion.ts');
const tuning = await app('core/speakers/speakerTuning.ts');
const { createSherpaTranscriber } = await app('transcribe/sherpaTranscriber.ts');

const fold = { minShare: tuning.FOLD_MIN_SHARE, minSeconds: tuning.FOLD_MIN_SECONDS };
function join(windows, numClusters, rule) {
  return joinWindows(windows, {
    ...fold,
    numClusters,
    threshold: tuning.JOIN_THRESHOLD,
    apartSeconds: tuning.APART_SECONDS,
    apartThreshold: rule ? tuning.APART_THRESHOLD : tuning.JOIN_THRESHOLD,
  });
}

let audio = null;
async function run({ modelId, language, windows, numClusters, pieces }) {
  const turns = join(windows, numClusters, true).turns;
  const cutTurns = cutTurnsFor(modelId, windows, { numClusters, ...fold });
  let next = 0;
  let last = null;
  let partAt = 0; // where the next part of a second decode of `last` begins
  let retries = 0;
  let mismatch = null;
  const engine = {
    modelId,
    hotwords: false,
    async decode(samples) {
      // Whisper's second decode of a thin piece is given the audio it just had in parts, one after the other. They answer
      // nothing, so the saved text (which is what came out of the retry) stays. Pieces of one phrase share its buffer and
      // can overlap, so only a part that starts where the last one ended counts.
      if (
        last &&
        modelId.startsWith('whisper-') &&
        samples.buffer === last.buffer &&
        samples.length < last.length &&
        samples.byteOffset === partAt &&
        samples.byteOffset + samples.byteLength <= last.byteOffset + last.byteLength
      ) {
        partAt += samples.byteLength;
        retries += 1;
        return { text: '', language: '', ms: 0 };
      }
      const piece = pieces[next];
      if (!piece || piece.samples !== samples.length) {
        mismatch ??= { piece: next, saved: piece?.samples ?? null, given: samples.length };
        throw new Error('pieces differ');
      }
      next += 1;
      last = samples;
      partAt = samples.byteOffset;
      return { text: piece.text, language: piece.language, ms: 0, tokenTexts: piece.tokens, tokenTimes: piece.times };
    },
    async release() {},
  };
  const decoder = {
    async *decode() {
      for (let at = 0; at < audio.length; at += 16000)
        yield { startMs: at / 16, samples: audio.subarray(at, at + 16000) };
    },
  };
  const lines = [];
  try {
    await createSherpaTranscriber({ createDecoder: async () => engine }).transcribe(
      { durationMs: audio.length / 16, audioUri: 'saved' },
      {
        decoder,
        model: { id: modelId },
        languages: [{ fromMs: 0, codes: [language] }],
        fromMs: 0,
        turns,
        ...(cutTurns ? { cutTurns } : {}),
        signal: new AbortController().signal,
        onSegment: (s) => lines.push([s.startMs, s.endMs, s.text, s.speaker ?? null]),
        onProgress: () => {},
      },
    );
  } catch (error) {
    if (!mismatch) throw error;
  }
  if (!mismatch && next !== pieces.length) mismatch = { piece: next, saved: pieces[next].samples, given: null };
  return {
    turns: turns.map((t) => [t.startMs, t.endMs, t.speaker]),
    splitLines: cutTurns !== undefined,
    lines,
    pieces: next,
    retries,
    mismatch,
  };
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const message = JSON.parse(line);
  let answer;
  try {
    if (message.cmd === 'join') {
      const joined = join(message.windows, message.numClusters, message.rule);
      answer = {
        turns: joined.turns.map((t) => [t.startMs, t.endMs, t.speaker]),
        count: joined.count,
        speakerOf: Object.fromEntries(joined.speakerOf),
      };
    } else if (message.cmd === 'audio') {
      const bytes = readFileSync(message.file);
      audio = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
      answer = {};
    } else answer = await run(message);
  } catch (error) {
    answer = { error: String(error?.stack ?? error) };
  }
  process.stdout.write(JSON.stringify(answer) + '\n');
}
"""


class App:
    """The driver as a child process."""

    def __enter__(self):
        self.process = subprocess.Popen([*runner.NODE_ARGS, "--input-type=module", "-e", DRIVER], cwd=HERE, text=True,
                                        encoding="utf-8", stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        return self

    def __exit__(self, *_):
        self.process.stdin.close()
        self.process.wait()
        self.process.stdout.close()

    def call(self, cmd: str, **args) -> dict:
        self.process.stdin.write(json.dumps({"cmd": cmd, **args}) + "\n")
        self.process.stdin.flush()
        line = self.process.stdout.readline()
        if not line:
            raise RuntimeError(f"the Node driver ended during {cmd}")
        answer = json.loads(line)
        if "error" in answer:
            raise RuntimeError(f"the Node driver failed: {answer['error'][-2000:]}")
        return answer

    def join(self, windows, people=None, rule=True) -> dict:
        return self.call("join", windows=windows, numClusters=people, rule=rule)


# ---------------------------------------------------------------- comparing

def first_turn_difference(a: list, b: list):
    """None when the two lists of [startMs, endMs, speaker] are the same; else the first differing turn. No words in it."""
    for k, (x, y) in enumerate(itertools.zip_longest(a, b)):
        if x is None or y is None or list(x) != list(y):
            return {"turn": k, "a": x, "b": y}
    return None


def line_key(line: dict) -> tuple:
    """A saved line with its times in whole milliseconds, as the app keeps them."""
    return (runner.round_ms(line["start"] * 1000), runner.round_ms(line["end"] * 1000), line["text"], line["speaker"])


def first_line_difference(app: list, want: list):
    """None when both lists of (startMs, endMs, text, speaker) are the same; else where and what differs, without the text."""
    for k, (x, y) in enumerate(itertools.zip_longest(app, want)):
        if x is None or y is None:
            return {"line": k, "what": "only one side has this line", "app": len(app), "tested": len(want)}
        if tuple(x) != tuple(y):
            what = [n for n, p, q in zip(("start", "end", "text", "speaker"), x, y) if p != q]
            return {"line": k, "what": ", ".join(what), "app": [x[0], x[1], x[3]], "tested": [y[0], y[1], y[3]]}
    return None


# ---------------------------------------------------------------- recordings and saved files

def all_rows(only=None) -> list[dict]:
    rows = [r for kind in ("tune", "check", "new") for r in sets.recordings(kind)]
    return [r for r in rows if not only or r["id"] in only]


def window_lengths(row) -> tuple:
    """A, B and C have no 5 minute windows."""
    return (10,) if row["id"] in ("A", "B", "C") else (10, 5)


def windows_of(row, minutes) -> list[dict]:
    return replay.load_windows(replay.window_file(row["id"], minutes))


def configs(row) -> list[tuple]:
    """(name, window minutes, People count) of every kind of saved run."""
    return [(f"w{m}", m, None) for m in window_lengths(row)] + [(f"w10-p{n}", 10, n) for n in PEOPLE_COUNTS]


def saved(arm: str, config: str, model: str, rec_id: str) -> dict | None:
    path = runner.run_path(runner.run_dir(), arm, config, model, rec_id)
    return json.loads(path.read_text()) if path.is_file() else None


# ---------------------------------------------------------------- checks 1 and 2

def check_server(row, app: App) -> list[dict]:
    """Check 1 of one recording."""
    cases = [(f"w{m}", windows_of(row, m), None) for m in window_lengths(row)]
    cases += [(f"w10-p{n}", cases[0][1], n) for n in PEOPLE_COUNTS]
    asked = [{"windows": w, "options": "default"} for _, w, n in cases if n is None]
    by_hand = [(w, n) for _, w, n in cases if n is not None]
    tuning = _server_numbers()
    asked += [{"windows": w, "options": {**tuning, "numClusters": n}} for w, n in by_hand]
    answers = csharp.join(asked)
    out = []
    for (name, windows, people), server in zip(cases, answers, strict=True):
        phone = app.join(windows, people)
        difference = first_turn_difference(phone["turns"], [[t["startMs"], t["endMs"], t["speaker"]] for t in server["turns"]])
        if not difference and (phone["count"] != server["count"] or phone["speakerOf"] != server["speakerOf"]):
            difference = {"what": "count or speakerOf"}
        out.append({"id": row["id"], "config": name, "turns": len(phone["turns"]), "voices": len(phone["speakerOf"]),
                    "difference": difference})
    return out


def _server_numbers() -> dict:
    """The server's numbers for a People count set by hand, read from its own SpeakerTuning.cs."""
    text = (HERE.parents[1] / "src/ScribeWorks.WebApi/Features/Speakers/Engine/SpeakerTuning.cs").read_text()
    def number(name):
        return float(re.search(rf"\b{name}\s*=\s*([0-9.]+)", text).group(1))

    return {"threshold": number("JOIN_THRESHOLD"), "minShare": number("FOLD_MIN_SHARE"), "minSeconds": number("FOLD_MIN_SECONDS"),
            "apartSeconds": number("APART_SECONDS"), "apartThreshold": number("APART_THRESHOLD")}


def check_turns(row, app: App) -> list[dict]:
    """Check 2 of one recording: every saved `similar-voices` run of any model."""
    out = []
    split_model = SPLIT_MODELS[row["language"]]
    for config, minutes, people in configs(row):
        phone = app.join(windows_of(row, minutes), people)["turns"]
        today = app.join(windows_of(row, minutes), people, rule=False)["turns"]
        for model in ("thai", "parakeet", "whisper-small"):
            tested = saved("similar-voices", config, model, row["id"])
            if tested is None:
                continue
            shipped = saved("shipped-join", config, split_model, row["id"])
            if shipped is None:
                raise replay.CannotCheck(f"{row['id']} {config}: no shipped-join run; run the arm first")
            out.append({"id": row["id"], "config": config, "model": model, "turns": len(phone),
                        "difference": first_turn_difference(phone, tested["turns"]),
                        "arm_difference": first_turn_difference(shipped["turns"], tested["turns"])})
        # Not asked by the brief: without the rule the app's join is today's, which is what split lines cut at (C4).
        before = saved("app", config, split_model, row["id"])
        if before is not None:
            out.append({"id": row["id"], "config": config, "model": "today", "turns": len(today),
                        "difference": first_turn_difference(today, before["turns"]), "arm_difference": None})
    return out


# ---------------------------------------------------------------- check 3

def saved_pieces(run: dict) -> list[dict]:
    """What the app's engine is answered with: every piece of a saved run, its audio length in samples."""
    language = {r["i"]: r["language"] for r in run["raw_lines"]}
    return [{"samples": round(p["end"] * runner.RATE) - round(p["start"] * runner.RATE), "text": p["text"], "tokens": p["tokens"],
             "times": p["times"], "language": language.get(p["i"], "")} for p in run["pieces"]]


def has_text(run: dict | None) -> bool:
    """A run that stopped after the speaker join has no pieces to compare."""
    return run is not None and not run.get("speakers_only")


def text_runs(row) -> list[tuple]:
    """(model, config, window minutes, People, run whose pieces are fed, rule run) of every text comparison of a recording."""
    out = []
    split_model = SPLIT_MODELS[row["language"]]
    for config, minutes, people in configs(row):
        today, rule = saved("app", config, split_model, row["id"]), saved("similar-voices", config, split_model, row["id"])
        if has_text(today) and rule:  # names only reads no more than the turns of the rule run
            out.append((split_model, config, minutes, people, today, rule))
        whisper = saved("similar-voices", config, "whisper-small", row["id"])
        if has_text(whisper):
            out.append(("whisper-small", config, minutes, people, whisper, whisper))
    return out


def missing_text(row, runs: list[tuple]) -> list[dict]:
    """A failure for each text comparison check 3 expects of a recording and `runs` (text_runs) does not hold."""
    expected = [SPLIT_MODELS[row["language"]], *(["whisper-small"] if row["set"] in WHISPER_SETS else [])]
    have = {(model, config) for model, config, *_ in runs}
    return [{"id": row["id"], "config": "w10", "model": model, "split": False, "pieces": 0, "lines": 0, "tested_lines": 0,
             "retries": 0, "unsplit": 0, "difference": {"what": "no saved run with pieces"}}
            for model in expected if (model, "w10") not in have]


def check_text(row) -> list[dict]:
    """Check 3 of one recording."""
    runs = text_runs(row)
    out = missing_text(row, runs)
    with tempfile.TemporaryDirectory() as folder, App() as app, names_only.AfterDecode() as step:
        samples = Path(folder) / "audio.f32"
        common.load_audio(row["audio"]).tofile(samples)
        app.call("audio", file=str(samples))
        for model, config, minutes, people, fed, rule in runs:
            got = app.call("run", modelId=runner.MODEL_IDS[model], language=row["language"], windows=windows_of(row, minutes),
                           numClusters=people, pieces=saved_pieces(fed))
            if model == "whisper-small":
                want = [line_key(line) for line in rule["lines"]]
                unsplit = []
            else:
                raw = names_only.raw_version("split", fed, rule)
                want = [line_key(line) for line in step.lines(raw["pushes"])]
                unsplit = raw["unsplit"]
            difference = got["mismatch"] or first_line_difference(got["lines"], want)
            out.append({"id": row["id"], "config": config, "model": model, "split": got["splitLines"], "pieces": got["pieces"],
                        "lines": len(got["lines"]), "tested_lines": len(want), "retries": got["retries"],
                        "unsplit": len(unsplit), "difference": difference})
    return out


# ---------------------------------------------------------------- check 4: made-up mixes

def voice_people(windows: list, reference: list) -> dict:
    """{(window index, local): the person of `reference` ([(start s, end s, name)]) its turns overlap most, or None}."""
    out = {}
    for w in windows:
        for local in {t["local"] for t in w["turns"]} | {s["local"] for s in w["speakers"]}:
            overlap = {}
            for t in (t for t in w["turns"] if t["local"] == local):
                for start, end, who in reference:
                    ms = min(t["endMs"], end * 1000) - max(t["startMs"], start * 1000)
                    if ms > 0:
                        overlap[who] = overlap.get(who, 0) + ms
            out[w["index"], local] = max(sorted(overlap), key=overlap.get) if overlap else None
    return out


def keep(windows: list, owner: dict, people) -> list:
    """The windows with only the voices, and their turns, of `people`. A voice that overlaps nobody is left out."""
    def mine(w, x):
        return owner[w["index"], x["local"]] in people

    return [{**w, "turns": [t for t in w["turns"] if mine(w, t)], "speakers": [s for s in w["speakers"] if mine(w, s)]}
            for w in windows]


def side_by_side(first: list, second: list) -> list:
    """Two recordings as one, window by window. The second one's voices get numbers of their own."""
    a, b = ({w["index"]: w for w in ws} for ws in (first, second))
    out = []
    for index in sorted(a.keys() | b.keys()):
        both = [w for w in (a.get(index), b.get(index)) if w]
        shift = 1 + max([x["local"] for x in [*a[index]["turns"], *a[index]["speakers"]]], default=0) if index in a else 0
        moved = b.get(index) and {k: [{**x, "local": x["local"] + shift} for x in b[index][k]] for k in ("turns", "speakers")}
        out.append({"index": index, "startMs": min(w["startMs"] for w in both), "endMs": max(w["endMs"] for w in both),
                    **{k: (a[index][k] if index in a else []) + (moved[k] if moved else []) for k in ("turns", "speakers")}})
    return out


def mixes(sessions: dict):
    """{id: (windows, reference)} -> (kind, name, real people, windows) of every made-up mix."""
    owners = {i: voice_people(w, ref) for i, (w, ref) in sessions.items()}
    people = {i: sorted({who for _, _, who in ref}) for i, (_, ref) in sessions.items()}
    for i, (windows, _) in sessions.items():
        for size, kind in ((1, "one person"), (2, "two people")):
            for some in itertools.combinations(people[i], size):
                yield kind, f"{i} {'+'.join(some)}", size, keep(windows, owners[i], some)
    for i, j in itertools.combinations(sessions, 2):
        if not set(people[i]) & set(people[j]):
            yield "six people", f"{i} + {j}", len(people[i]) + len(people[j]), side_by_side(sessions[i][0], sessions[j][0])


def check_mixes(app: App) -> list[dict]:
    rows = [r for name in THAI_SETS for r in sets.recordings(name)]
    out = []
    for minutes in (10, 5):
        sessions = {r["id"]: (windows_of(r, minutes), common.load_rttm(r["rttm"])) for r in rows}
        for i, (_, reference) in sessions.items():
            if len({who for _, _, who in reference}) != 3:
                raise replay.CannotCheck(f"{i}: the reference does not have three people")
        for kind, name, real, windows in mixes(sessions):
            out.append({"kind": kind, "name": name, "window": minutes, "real": real,
                        "today": app.join(windows, rule=False)["count"], "rule": app.join(windows)["count"]})
    return out


def mix_verdict(rows: list[dict]) -> dict:
    """The pass rule of check 4 over `rows`."""
    out = {k: {"too_many": sum(r[k] > r["real"] for r in rows), "right": sum(r[k] == r["real"] for r in rows),
               "too_few": sum(r[k] < r["real"] for r in rows)} for k in ("today", "rule")}
    out.update(n=len(rows), passed=out["rule"]["too_many"] <= out["today"]["too_many"] and out["rule"]["right"] >= out["today"]["right"])
    return out


# ---------------------------------------------------------------- check 5

def check_split_people(row, app: App) -> list[dict]:
    out = []
    for minutes in window_lengths(row):
        windows = windows_of(row, minutes)
        today, now = app.join(windows, rule=False), app.join(windows)
        out.append({"id": row["id"], "set": row["set"], "window": minutes, "real": row["speakers"],
                    "today": today["count"], "rule": now["count"]})
    return out


def split_verdict(rows: list[dict]) -> dict:
    listed = {k: [r for r in rows if r[k] > r["real"]] for k in ("today", "rule")}
    added = [r for r in listed["rule"] if r not in listed["today"]]
    new_en = {k: sum(r["set"] == "new-en" and r["window"] == 10 for r in v) for k, v in listed.items()}
    return {"listed": listed, "added": added, "new_en": new_en,
            "passed": not added and new_en["today"] == NEW_EN_TOO_MANY and new_en["rule"] == NEW_EN_TOO_MANY}


# ---------------------------------------------------------------- the run

def run(checks: list[int], only=None, jobs: int = 4) -> dict:
    rows = all_rows(only)
    out = {"recordings": [r["id"] for r in rows]}
    if {1, 2, 4, 5} & set(checks):
        with App() as app:
            if 1 in checks:
                out["1"] = [c for r in rows for c in check_server(r, app)]
            if 2 in checks:
                out["2"] = [c for r in rows for c in check_turns(r, app)]
            if 4 in checks:
                out["4"] = check_mixes(app)
            if 5 in checks:
                out["5"] = [c for r in rows for c in check_split_people(r, app)]
    if 3 in checks:
        with ProcessPoolExecutor(max_workers=min(jobs, 4)) as pool:
            out["3"] = [c for found in pool.map(check_text, rows) for c in found]
    return out


def failures(out: dict) -> list[str]:
    bad = [f"check {n}: {c['id']} {c['config']} {c.get('model', '')} {c.get('difference') or c.get('arm_difference')}"
           for n in ("1", "2", "3") for c in out.get(n, []) if c["difference"] or c.get("arm_difference")]
    if "4" in out:
        for window in (10, 5):
            verdict = mix_verdict([r for r in out["4"] if r["window"] == window])
            if not verdict["passed"]:
                bad.append(f"check 4, {window} minute windows: {verdict}")
    if "5" in out:
        verdict = split_verdict(out["5"])
        if not verdict["passed"]:
            bad.append(f"check 5: added {verdict['added']}, new-en {verdict['new_en']}")
    return bad


# ---------------------------------------------------------------- the report

table = names_only.table


def _per_recording(rows: list[dict], cells) -> str:
    ids = list(dict.fromkeys(r["id"] for r in rows))
    return "\n".join(cells(i, [r for r in rows if r["id"] == i]) for i in ids)


def _result(some: list[dict]) -> str:
    n = sum(bool(r["difference"] or r.get("arm_difference")) for r in some)
    return "same" if not n else f"{n} DIFFER"


def report(out: dict) -> str:
    text = []
    if "1" in out:
        rows = out["1"]
        text += ["## 1. Phone and server", "",
                 f"{len(rows)} comparisons, {sum(r['turns'] for r in rows):,} turns: {_result(rows)}.", "",
                 table(["Recording", "Compared", "Turns", "Result"],
                       [[i, " ".join(r["config"] for r in some), f"{sum(r['turns'] for r in some):,}", _result(some)]
                        for i in out["recordings"] if (some := [r for r in rows if r["id"] == i])])]
    if "2" in out:
        rows = out["2"]
        tested, today = [r for r in rows if r["model"] != "today"], [r for r in rows if r["model"] == "today"]
        text += ["", "## 2. The app's turns against the saved `similar-voices` runs", "",
                 f"{len(tested)} saved runs: {_result(tested)}. Without the rule against {len(today)} saved `app` runs: {_result(today)}.", "",
                 table(["Recording", "Saved runs", "Models", "Result", "Without the rule, against `app`"],
                       [[i, len(some), ", ".join(sorted({r["model"] for r in some})), _result(some),
                         _result([r for r in today if r["id"] == i])]
                        for i in out["recordings"] if (some := [r for r in tested if r["id"] == i])])]
    if "3" in out:
        rows = out["3"]
        split, rule = [r for r in rows if r["model"] != "whisper-small"], [r for r in rows if r["model"] == "whisper-small"]
        text += ["", "## 3. The text", "",
                 f"Saved runs with pieces: {', '.join(sorted({r['config'] for r in rows}))}.",
                 f"Split lines (Thai and Parakeet): {len(split)} runs, {sum(r['pieces'] for r in split):,} pieces, "
                 f"{sum(r['lines'] for r in split):,} lines: {_result(split)}. {sum(r['unsplit'] for r in split)} pieces stayed whole (C3 step 5).",
                 f"Rule as tested (Whisper): {len(rule)} runs, {sum(r['pieces'] for r in rule):,} pieces, {sum(r['lines'] for r in rule):,} lines: "
                 f"{_result(rule)}. {sum(r['retries'] for r in rule)} parts of a second decode were answered with nothing.", "",
                 table(["Recording", "Model", "Runs", "Pieces", "Lines, app", "Lines, tested", "Result"],
                       [[i, model, len(some), sum(r["pieces"] for r in some), sum(r["lines"] for r in some),
                         sum(r["tested_lines"] for r in some), _result(some)]
                        for i in out["recordings"] for model in ("thai", "parakeet", "whisper-small")
                        if (some := [r for r in rows if r["id"] == i and r["model"] == model])])]
    if "4" in out:
        cells = []
        for window in (10, 5):
            for kind in ("one person", "two people", "six people", "all"):
                some = [r for r in out["4"] if r["window"] == window and kind in ("all", r["kind"])]
                v = mix_verdict(some)
                cells.append([window, kind, v["n"], *(f"{v[k]['right']} / {v[k]['too_many']} / {v[k]['too_few']}" for k in ("today", "rule")),
                              "passed" if v["passed"] else "MISSED"])
        text += ["", "## 4. Made-up mixes (they test the join only)", "",
                 table(["Window min", "Mix", "Mixes", "Today: right / too many / too few", "Rule: right / too many / too few", "Pass rule"], cells),
                 "", "Mixes where the rule is not right, or finds another number than today:", "",
                 table(["Mix", "Window min", "Real", "Today", "Rule"],
                       [[r["name"], r["window"], r["real"], r["today"], r["rule"]] for r in out["4"] if r["rule"] != r["real"] or r["rule"] != r["today"]])]
    if "5" in out:
        v = split_verdict(out["5"])
        text += ["", "## 5. More people found than are real", "",
                 table(["Recording", "Set", "Window min", "Real", "Today", "Rule"],
                       [[r["id"], r["set"], r["window"], r["real"], r["today"], r["rule"]]
                        for r in out["5"] if r["today"] > r["real"] or r["rule"] > r["real"]]),
                 "", f"Added to the list by the rule: {len(v['added'])}. New English meetings, 10 minute windows: "
                 f"{v['new_en']['today']} today, {v['new_en']['rule']} with the rule.",
                 "", "Every recording (people: real, today, rule):", "",
                 table(["Recording", "Window min", "Real", "Today", "Rule"],
                       [[r["id"], r["window"], r["real"], r["today"], r["rule"]] for r in out["5"]])]
    return "\n".join(text)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--checks", default="1,2,3,4,5")
    ap.add_argument("--only", help="recording ids separated by commas")
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--out", type=Path, help="also write every comparison as JSON")
    args = ap.parse_args(argv)
    out = run([int(n) for n in args.checks.split(",")], args.only.split(",") if args.only else None, args.jobs)
    if args.out:
        args.out.write_text(json.dumps(out))
    print(report(out))
    bad = failures(out)
    print(f"\n{len(bad)} failures" + "".join(f"\n- {b}" for b in bad))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
