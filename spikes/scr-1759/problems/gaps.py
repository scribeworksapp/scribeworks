"""K9 for SCR-1753. A case is a word of the recording's own reference that today's app misses inside a voiced gap.

    problem(meeting, base_run, run) -> {"cases", "fixed", "harmed"}

The voiced gaps are found by the app-side rule itself (rules/gap-fill.ts `voicedGaps`, run in Node), on today's pieces, with the gap
length of the run's own arm. A reference word's time is spread evenly over its reference entry, which is coarse for the internal
references (one entry is a line). fixed: cases the run's text has. harmed: reference words today's app had right and the run has not.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "scr-1355"))

import common  # noqa: E402
import paired  # noqa: E402

import scoring  # noqa: E402

RULE = "rules/gap-fill.ts"
FIND = """
import {{ pathToFileURL }} from 'node:url';
import {{ readFileSync }} from 'node:fs';
await import(pathToFileURL({loader}).href);
const gap = await import(pathToFileURL({rule}).href);
const {{ pieces, file, gapS }} = JSON.parse(readFileSync(0, 'utf8'));
const bytes = readFileSync(file);
const x = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
const out = pieces.map((p) => gap
  .voicedGaps(gap.timedWords(p.tokens, p.times, p.durations), x.subarray(p.a, p.b), gapS)
  .map((g) => [p.a / 16000 + g.start, p.a / 16000 + g.end]));
process.stdout.write(JSON.stringify(out.flat()));
"""


def gap_length(arm: str) -> float:
    data = json.loads((HERE / "arms" / f"{arm}.json").read_text())
    for module in data["piece"]:
        if module["module"] == RULE:
            return module["options"]["gapS"]
    raise ValueError(f"the arm {arm} has no {RULE}, so it has no gaps to count")


def voiced_gaps(audio, base_run: dict, gap_s: float) -> list[list[float]]:
    pieces = [{"a": round(p["start"] * 16000), "b": round(p["end"] * 16000), "tokens": p["tokens"], "times": p["times"],
               "durations": p["durations"]} for p in base_run["pieces"] if p["text"].strip()]
    with tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp) / "audio.f32"
        common.load_audio(audio).astype("<f4").tofile(file)
        script = FIND.format(loader=json.dumps(str(HERE / "loader.mjs")), rule=json.dumps(str(HERE / RULE)))
        done = subprocess.run(["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--input-type=module", "-e", script],
                              input=json.dumps({"pieces": pieces, "file": str(file), "gapS": gap_s}), capture_output=True, text=True, check=True)
    return json.loads(done.stdout)


def reference_words(meeting) -> tuple[list[str], list[float]]:
    words, times = [], []
    for entry in scoring._reference(meeting["reference"]):
        here = paired.tokens(entry["text"])
        span = (entry["end"] - entry["start"]) / max(1, len(here))
        words += here
        times += [entry["start"] + (k + 0.5) * span for k in range(len(here))]
    return words, times


def problem(meeting, base_run, run) -> dict:
    gaps = voiced_gaps(meeting["audio"], base_run, gap_length(run["arm"]))
    words, times = reference_words(meeting)
    before, _ = paired.matched(words, [t for line in base_run["lines"] for t in paired.tokens(line["text"])])
    after, _ = paired.matched(words, [t for line in run["lines"] for t in paired.tokens(line["text"])])
    cases = [i for i, t in enumerate(times) if not before[i] and any(a <= t <= b for a, b in gaps)]
    return {"cases": len(cases), "fixed": sum(after[i] for i in cases), "harmed": sum(b and not a for b, a in zip(before, after))}
