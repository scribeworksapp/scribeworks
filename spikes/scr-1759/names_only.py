"""SCR-1827: does the phone get the similar-voices rule as tested, or today's cuts with the rule only naming the speakers?

    python names_only.py [--models thai,parakeet,whisper-small]     prints the tables and the choice (contract C4) as Markdown

Four versions of each recording, all from saved runs (nothing is decoded and no run is written):

    today   the saved `app` run                                     cuts and names of today
    rule    the saved `similar-voices` run                          cuts and names of the rule
    whole   the pieces of the `app` run                             each named with speakerOf from the rule's turns
    split   the pieces of the `app` run (Thai and Parakeet only)    each split by rules/split-lines.ts (contract C3)

Every version goes through the same steps: its pieces become lines before the after-decode step, those go through the app's own
after-decode step (`lines` in host.mjs, as in the runner), and scoring.score reads the result against the reference. Speaker
turns, for the speaker figures, are today's for `today` and the rule's for the other three.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import runner  # noqa: E402  (first: it puts spikes/scr-1355 on the path)
import score as words_score  # noqa: E402
import scoring  # noqa: E402
import sets  # noqa: E402
import speakers_test  # noqa: E402

VERSIONS = ("today", "rule", "whole", "split")
NAMES = {"today": "Today", "rule": "Rule as tested", "whole": "Names only, whole lines", "split": "Names only, split lines"}
# The sets of C4, and the models that decode them.
SETS = {"thai": ("new-th",), "parakeet": ("new-en",), "whisper-small": ("new-en", "new-th")}
ABOUT_EQUAL = 1.0  # points (contract C4)
WINDOW = "w10"

# Reads {pieces, turns, split} and answers {lines, unsplit, parts}. Lines carry the index of their piece. `unsplit` has the reason
# of C3 step 5 or null per piece; `parts` the speakers of the parts cutAtTurns gives each piece.
DRIVER = """
await import('./loader.mjs');
const { cutAtTurns, speakerOf } = await import('../../src/ScribeWorks.Mobile/src/core/speakers/turnCut.ts');
const { splitPiece } = await import('./rules/split-lines.ts');
let text = '';
for await (const chunk of process.stdin) text += chunk;
const { pieces, turns, split } = JSON.parse(text);
const lines = [], unsplit = [], parts = [];
pieces.forEach((piece, at) => {
  parts.push(cutAtTurns(piece, turns).map((c) => speakerOf(c.startMs, c.endMs, turns)));
  if (split) {
    const got = splitPiece(piece, turns);
    unsplit.push(got.unsplit);
    for (const line of got.lines) lines.push({ at, ...line });
  } else {
    const speaker = turns.length ? speakerOf(piece.startMs, piece.endMs, turns) : null;
    lines.push({ at, startMs: piece.startMs, endMs: piece.endMs, text: piece.text, speaker });
  }
});
process.stdout.write(JSON.stringify({ lines, unsplit, parts }));
"""


def saved(arm: str, model: str, meeting_id: str) -> dict:
    """A saved run, read as it is. runner.run is never called here: it would decode again, and overwrite, if a source changed."""
    return json.loads(runner.run_path(runner.run_dir(), arm, WINDOW, model, meeting_id).read_text())


def timed_pieces(run: dict) -> list[dict]:
    """The pieces of a saved run that have text, with the range (ms) and the level and language of their line."""
    by_index = {p["i"]: p for p in run["pieces"]}
    out = []
    for r in run["raw_lines"]:
        p = by_index[r["i"]]
        out.append({"i": r["i"], "startMs": runner.round_ms(r["start"] * 1000), "endMs": runner.round_ms(r["end"] * 1000),
                    "text": p["text"], "tokens": p["tokens"], "times": p["times"], "speaker": r["speaker"],
                    "levelDb": r["levelDb"], "language": r["language"]})
    return out


def node_lines(pieces: list[dict], turns: list, split: bool) -> dict:
    asked = {"split": split, "turns": [{"startMs": s, "endMs": e, "speaker": w} for s, e, w in turns],
             "pieces": [{k: p[k] for k in ("startMs", "endMs", "text", "tokens", "times")} for p in pieces]}
    done = subprocess.run([*runner.NODE_ARGS, "--input-type=module", "-e", DRIVER], input=json.dumps(asked), cwd=HERE,
                          capture_output=True, text=True, timeout=120)
    if done.returncode:
        raise RuntimeError(f"the Node driver failed: {done.stderr[-2000:]}")
    return json.loads(done.stdout)


def raw_version(version: str, app_run: dict, rule_run: dict | None) -> dict:
    """One version before the after-decode step: {pushes, turns, unsplit}. `unsplit`: (piece index, reason) of every piece the
    split kept whole (C3 step 5)."""
    base = rule_run if version == "rule" else app_run
    turns = app_run["turns"] if version == "today" else rule_run["turns"]
    pieces = timed_pieces(base)
    unsplit = []
    if version in ("today", "rule"):
        lines = [{"at": k, **{key: p[key] for key in ("startMs", "endMs", "text", "speaker")}} for k, p in enumerate(pieces)]
    else:
        got = node_lines(pieces, turns, version == "split")
        lines = got["lines"]
        unsplit = [(pieces[k]["i"], why) for k, why in enumerate(got["unsplit"]) if why]
    pushes = []
    for line in lines:
        piece = pieces[line["at"]]
        segment = {"startMs": runner.round_ms(line["startMs"]), "endMs": runner.round_ms(line["endMs"]), "text": line["text"]}
        if piece["language"]:
            segment["language"] = piece["language"]
        if turns:
            segment["speaker"] = line["speaker"]
        pushes.append({"segment": segment, "levelDb": piece["levelDb"]})
    return {"pushes": pushes, "turns": turns, "unsplit": unsplit}


class AfterDecode:
    """The app's own after-decode step, in host.mjs."""

    def __enter__(self):
        self.host = runner.Host()
        runner._load_arm_into(self.host, runner.load_arm("app"), HERE)
        return self

    def __exit__(self, *_):
        self.host.close()

    def lines(self, pushes: list[dict]) -> list[dict]:
        segments = self.host.call("lines", pushes=pushes)["segments"]
        return [{"start": s["startMs"] / 1000, "end": s["endMs"] / 1000, "text": s["text"], "speaker": s.get("speaker")} for s in segments]


def figures(meeting: dict, lines: list[dict], turns: list) -> dict:
    """The counts of one version of one recording. Counts, not shares, so that recordings add up."""
    row = scoring.score(meeting, {"meeting": meeting["id"], "lines": lines, "turns": turns})
    ref = row["ref_tokens"]
    wrong_who = round(row["wrong_speaker"] * row["aligned"])
    return {"meeting": meeting["id"], "unit": row["unit"], "ref": ref, "aligned": row["aligned"], "wrong_who": wrong_who,
            "right": row["aligned"] - wrong_who, "errors": round(row["error"] * ref), "missing": round(row["missing"] * ref),
            "people_found": row["speaker"]["people_found"], "people_on_lines": len({l["speaker"] for l in lines} - {None}),
            "people_real": row["speaker"]["people_real"]}


def total(rows: list[dict]) -> dict:
    """Counts added up over recordings first; the shares are worked out from the sums."""
    out = {k: sum(r[k] for r in rows) for k in ("ref", "aligned", "wrong_who", "right", "errors", "missing",
                                                 "people_found", "people_on_lines", "people_real")}
    out.update(meeting="pooled", unit=rows[0]["unit"])
    return out


def share(row: dict, name: str) -> float:
    top, bottom = {"c4": ("right", "ref"), "error": ("errors", "ref"), "missing": ("missing", "ref"),
                   "wrong_who": ("wrong_who", "aligned")}[name]
    return 100 * row[top] / row[bottom]


def interval(base: list[dict], mine: list[dict], name: str) -> tuple[float, float, float]:
    """(difference, low, high) in points of mine minus base, drawing whole recordings."""
    top, bottom = {"c4": ("right", "ref"), "error": ("errors", "ref"), "missing": ("missing", "ref"),
                   "wrong_who": ("wrong_who", "aligned")}[name]
    if [r["meeting"] for r in base] != [r["meeting"] for r in mine]:
        raise ValueError("the two versions are not the same recordings")
    low, high = speakers_test.by_recording([(r[bottom], r[top]) for r in base], [(r[bottom], r[top]) for r in mine])
    return share(total(mine), name) - share(total(base), name), low, high


def recordings(set_name: str) -> list[dict]:
    return sorted(sets.recordings(set_name), key=lambda m: m["id"])


def evaluate(model: str, set_name: str, step: AfterDecode, meetings: list[dict] | None = None, versions=None) -> dict:
    """{version: {rows, lines, pushes, unsplit}} of one model on one set."""
    meetings = recordings(set_name) if meetings is None else meetings
    versions = versions or [v for v in VERSIONS if not (v == "split" and model == "whisper-small")]
    out = {v: {"rows": [], "lines": [], "unsplit": []} for v in versions}
    for m in meetings:
        app_run = saved("app", model, m["id"])
        rule_run = None if versions == ["today"] else saved("similar-voices", model, m["id"])
        for v in versions:
            raw = raw_version(v, app_run, rule_run)
            lines = step.lines(raw["pushes"])
            out[v]["rows"].append(figures(m, lines, raw["turns"]))
            out[v]["lines"].append(lines)
            out[v]["unsplit"] += [(m["id"], i, why) for i, why in raw["unsplit"]]
    return out


# ---------------------------------------------------------------- contract C4

def choose_thai(scores: dict) -> str:
    """The highest score wins, but names only within 1.0 point of it wins instead, whole lines before split lines."""
    best = max(scores.values())
    for version in ("whole", "split"):
        if best - scores[version] <= ABOUT_EQUAL:
            return version
    return max(("rule", "today"), key=lambda v: scores[v])


def choose_parakeet(thai: str, scores: dict) -> str:
    """The Thai version when that costs at most 1.0 point against the best for Parakeet; otherwise the rule as tested."""
    return thai if max(scores.values()) - scores[thai] <= ABOUT_EQUAL else "rule"


def choose_whisper(english: dict, thai: dict) -> str:
    """The rule as tested, unless names only with whole lines is more than 1.0 point higher, on the average of the two sets."""
    mean = {v: (english[v] + thai[v]) / 2 for v in ("rule", "whole")}
    return "whole" if mean["whole"] - mean["rule"] > ABOUT_EQUAL else "rule"


# ---------------------------------------------------------------- lines that hold two people

def two_by_turns(pieces: list[dict], turns: list) -> tuple[int, int]:
    """(pieces the rule's turns cut into parts of two or more speakers, pieces C3 really splits into such lines)."""
    got = node_lines(pieces, turns, True)
    split = [{l["speaker"] for l in got["lines"] if l["at"] == k} for k in range(len(pieces))]
    return sum(len(set(p)) > 1 for p in got["parts"]), sum(len(who) > 1 for who in split)


def two_by_reference(meeting: dict, lines: list[dict]) -> int:
    """Lines whose matched characters no one person of the reference could all have said. Where the reference gives a stretch to
    several people, any of them counts."""
    reference = json.loads(Path(meeting["reference"]).read_text())
    refs = words_score.reference_tokens(reference, meeting["language"])
    hyps = words_score.TOKENS[meeting["language"]]([l["text"] for l in lines])
    could = {}
    for _, i, j in words_score.align([r[0] for r in refs], [h[0] for h in hyps]):
        if i is not None and j is not None:
            line = hyps[j][1]
            could[line] = could.get(line, set(refs[i][3])) & set(refs[i][3])
    return sum(1 for people in could.values() if not people)


# ---------------------------------------------------------------- report

def table(head, rows) -> str:
    return "\n".join(["| " + " | ".join(head) + " |", "|" + "---|" * len(head), *("| " + " | ".join(map(str, r)) + " |" for r in rows)])


def figure_cells(row: dict) -> list:
    return [f"{share(row, 'c4'):.1f} ({row['right']:,} of {row['ref']:,})",
            f"{share(row, 'error'):.1f} ({row['errors']:,})",
            f"{share(row, 'missing'):.1f} ({row['missing']:,})",
            f"{share(row, 'wrong_who'):.1f} ({row['wrong_who']:,} of {row['aligned']:,})",
            f"{row['people_found']} / {row['people_on_lines']} of {row['people_real']}"]


HEAD = ["Version", "C4 score %", "Text error %", "Missing %", "Wrong person %", "People: turns / with a line, of real"]


def diff_table(rows: dict) -> str:
    pairs = [(v, "today") for v in rows if v != "today"] + [(v, "rule") for v in ("whole", "split") if v in rows]
    if "split" in rows:
        pairs.append(("split", "whole"))
    out = []
    for mine, base in pairs:
        cells = [f"{NAMES[mine]} minus {NAMES[base].lower()}"]
        for name in ("c4", "error", "missing", "wrong_who"):
            diff, low, high = interval(rows[base], rows[mine], name)
            cells.append(f"{diff:+.1f} [{low:+.1f}, {high:+.1f}]")
        out.append(cells)
    return table(["Difference, points [95%]", "C4 score", "Text error", "Missing", "Wrong person"], out)


def report(models: list[str]) -> str:
    out, scores = [], {}
    with AfterDecode() as step:
        for model in models:
            for set_name in SETS[model]:
                meetings = recordings(set_name)
                got = evaluate(model, set_name, step, meetings)
                rows = {v: got[v]["rows"] for v in got}
                pooled = {v: total(rows[v]) for v in rows}
                scores[model, set_name] = {v: share(pooled[v], "c4") for v in rows}
                unit = "characters" if pooled["today"]["unit"] == "character" else "words"
                out.append(f"\n## {model}, {set_name} ({len(meetings)} recordings, {pooled['today']['ref']:,} reference {unit})\n")
                out.append(table(HEAD, [[NAMES[v], *figure_cells(pooled[v])] for v in rows]))
                out.append("\n" + diff_table(rows))
                out.append("\nEach recording:\n")
                out.append(table(["Recording", *HEAD], [[m["id"], NAMES[v], *figure_cells(rows[v][k])]
                                                        for k, m in enumerate(meetings) for v in rows]))
                if "split" in got:
                    pieces = sum(len(saved("app", model, m["id"])["raw_lines"]) for m in meetings)
                    out.append("\n" + unsplit_note(got["split"]["unsplit"], pieces))
                if model == "thai":
                    out.append(thai_extras(meetings, got, step))
    out.append("\n## The choice (contract C4)\n")
    out.append(choice(scores))
    return "\n".join(out)


def unsplit_note(why: list[tuple], pieces: int) -> str:
    """The pieces C3 step 5 kept whole, counted and named: (recording, piece index, reason)."""
    return (f"Pieces the split could not handle (C3 step 5), kept as whole lines: {len(why)} of {pieces}."
            + "".join(f"\n- {rec}, piece {i}: {reason}" for rec, i, reason in why))


def thai_extras(meetings: list[dict], got: dict, step: AfterDecode) -> str:
    out = []
    at = [m["id"] for m in meetings].index("Hijack_S044_T045")
    rows = {v: got[v]["rows"] for v in got}
    out.append("\n### S044_T045, and the other nine\n")
    rest = {v: total([r for k, r in enumerate(rows[v]) if k != at]) for v in rows}
    out.append(table(["Recordings", *HEAD], [[name, NAMES[v], *figure_cells(part[v])]
                                             for name, part in (("S044_T045", {v: rows[v][at] for v in rows}), ("The other nine", rest))
                                             for v in rows]))
    extra = {v: rows[v][at]["errors"] - rows["today"][at]["errors"] for v in rows}
    all_extra = {v: total(rows[v])["errors"] - total(rows["today"])["errors"] for v in rows}
    out.append(f"\nExtra Thai errors of the rule as tested: {all_extra['rule']:,} characters, {extra['rule']:,} of them in S044_T045.")
    pieces, cut, split, lines, by_ref = 0, 0, 0, 0, 0
    for k, m in enumerate(meetings):
        app_run, rule_run = saved("app", "thai", m["id"]), saved("similar-voices", "thai", m["id"])
        some = timed_pieces(app_run)
        c, s = two_by_turns(some, rule_run["turns"])
        pieces, cut, split = pieces + len(some), cut + c, split + s
        lines += len(got["whole"]["lines"][k])
        by_ref += two_by_reference(m, got["whole"]["lines"][k])
    out.append("\n### Thai lines that hold two or more people when they aren't split\n")
    out.append(f"- By the rule's turns: {cut} of {pieces} pieces with text are cut into parts of two or more speakers. "
               f"Splitting by the token times gives lines of two or more speakers for {split} of them.")
    out.append(f"- By the reference: {by_ref} of {lines} lines of names only, whole lines, hold matched characters that no one "
               "reference person could all have said.")
    return "\n".join(out)


def choice(scores: dict) -> str:
    out = []
    thai = english = None
    if ("thai", "new-th") in scores:
        s = scores["thai", "new-th"]
        thai = choose_thai(s)
        out.append(f"- Thai: {NAMES[thai]} ({', '.join(f'{NAMES[v].lower()} {x:.2f}' for v, x in s.items())}).")
    if thai and ("parakeet", "new-en") in scores:
        s = scores["parakeet", "new-en"]
        english = choose_parakeet(thai, s)
        out.append(f"- Parakeet: {NAMES[english]} ({', '.join(f'{NAMES[v].lower()} {x:.2f}' for v, x in s.items())}).")
    if ("whisper-small", "new-en") in scores and ("whisper-small", "new-th") in scores:
        en, th = scores["whisper-small", "new-en"], scores["whisper-small", "new-th"]
        picked = choose_whisper(en, th)
        out.append(f"- Whisper: {NAMES[picked]} (average of the two sets: rule as tested {(en['rule'] + th['rule']) / 2:.2f}, "
                   f"names only, whole lines {(en['whole'] + th['whole']) / 2:.2f}). SenseVoice follows Whisper.")
    return "\n".join(out)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--models", default="thai,parakeet,whisper-small")
    args = ap.parse_args(argv)
    print(report(args.models.split(",")))
    return 0


if __name__ == "__main__":
    sys.exit(main())
