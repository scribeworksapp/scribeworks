"""SCR-1755: does the clean-up check catch loops and lost negations without refusing good lines?

    python cleanup_test.py cases              today's check and the guard on the made-up bad lines and the real loop
    python cleanup_test.py choose             every candidate on the replies of tune and check, and on the bad lines
    python cleanup_test.py judge              once, after the freeze: the replies of the new recordings
    python cleanup_test.py verdict            the bars and verdicts/SCR-1755.json, from judge.json and the hand labels

The guard is cs/LoopAndNegationGuard.cs and its frozen options are cleanup_cases/frozen.json. How values are chosen and how a
refused line is judged is in cleanup_cases/CHOOSING.md. Everything made here is in <run>/results/cleanup/.

Lines of the new recordings are dropped, uncounted and unprinted, by every command but `judge` and `verdict` (`read_pairs`).
Nothing from an internal meeting is printed: ids, counts and reasons only.
"""
import argparse
import hashlib
import json
import re
import sqlite3
import subprocess
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "cleanup_cases"))
sys.path.insert(0, str(HERE.parent / "scr-1555"))

import csharp  # noqa: E402
import listen  # noqa: E402
import llm  # noqa: E402
import make_cases  # noqa: E402
import sets  # noqa: E402
import verdict  # noqa: E402

GUARD = "loop-and-negation"
CHANGE = "SCR-1755"
FROZEN = HERE / "cleanup_cases" / "frozen.json"
CASES = HERE / "cleanup_cases" / "cases.json"
GUARD_FILES = [HERE / "cs" / "LoopAndNegationGuard.cs", FROZEN]
MODES = ("Light", "Verbatim", "Polished")
BRIEF = {"factor": 2, "extra": 40, "negations": "none", "polishedNegations": False}
CANDIDATES = [{"factor": f, "extra": e, "negations": n, "polishedNegations": False}
              for n in ("none", "number", "set") for f in (1.5, 2, 3) for e in (20, 40, 80)]
REPEAT = re.compile(r"(.{1,200}?)\1{5,}", re.S)
MIN_REPEATED = 30
CUT_JOBS = ("new-en-light", "new-th-light")


class NotFrozen(Exception):
    pass


class AlreadyJudged(Exception):
    pass


def cleanup_dir() -> Path:
    return sets.RUN / "cleanup"


def results_dir() -> Path:
    return sets.RUN / "results" / "cleanup"


def _save(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


# ---------------------------------------------------------------- the replies

def read_pairs(families: tuple[str, ...], folder: Path | None = None) -> tuple[list[dict], set[str]]:
    """(the pairs of the sets of these families, the ids of those that come from a reply that was cut off). A row of another
    family is dropped as soon as it is read: it is not kept, counted or shown."""
    folder = folder or cleanup_dir()
    pairs = []
    with (folder / "pairs.jsonl").open(encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            if row["set"].split("-")[0] in families:
                pairs.append(row)
    cut = set(json.loads((folder / "cut-off.json").read_text()))
    return pairs, cut & {p["id"] for p in pairs}


def _repeated(text: str) -> int:
    """The characters of the longest stretch that says one unit six times or more in a row, 0 under MIN_REPEATED."""
    return max((len(m.group(0)) for m in REPEAT.finditer(text) if len(m.group(0)) >= MIN_REPEATED), default=0)


def has_repeat(pair: dict) -> bool:
    """The clean line repeats on for MIN_REPEATED characters more than the raw line does."""
    return _repeated(pair["clean"]) >= _repeated(pair["raw"]) + MIN_REPEATED


def is_natural_loop(pair: dict, cut: set[str]) -> bool:
    return pair["id"] in cut and has_repeat(pair)


# ---------------------------------------------------------------- the bad lines

def load_cases() -> dict:
    made = json.loads(CASES.read_text(encoding="utf-8"))
    for group, cases in made.items():
        if isinstance(cases, list):
            for case in cases:
                case["clean"] = make_cases.clean_of(case)
    return made


def real_loops(source: Path | None = None) -> list[dict]:
    """The saved replies in which one line ran on (SCR-1555), read at run time and never written anywhere in git: the raw line
    from the saved pieces, the clean line from the saved reply. There are two, of the same 802 character line: about 15,000
    characters (the one SCR-1555 reports) and about 41,000 (the line asked for again). Internal: print lengths only."""
    source = source or llm.RUN
    pieces = json.loads((source / "pieces" / "C__whisper-small.json").read_text())["pieces"]
    db = sqlite3.connect(f"file:{source / 'llm-cache.sqlite'}?mode=ro", uri=True)
    try:
        found = {}
        for (reply,) in db.execute("select reply from calls where backend='qwen3b' and length(reply) > 14000"):
            for text in reply.split("\n"):
                m = llm.LINE.match(text)
                if m and len(m["text"]) > 14000 and int(m["n"]) < len(pieces):
                    raw = llm.one_line(pieces[int(m["n"])]["text"])
                    if 790 <= len(raw) <= 815:
                        found[len(m["text"])] = {"language": "en", "mode": "Verbatim", "kind": "real", "raw": raw,
                                                 "clean": m["text"].strip()}
    finally:
        db.close()
    if len(found) != 2:
        raise RuntimeError(f"want the two replies with the real loop, found {len(found)}")
    return [found[n] | {"id": f"real-loop-{i}"} for i, n in enumerate(sorted(found))]


def judge_lines(name: str, cases: list[dict], options: dict | None = None) -> dict[str, tuple[bool, str]]:
    asked = [{"id": c["id"], "raw": c["raw"], "clean": c["clean"], "mode": c["mode"]} for c in cases]
    out = {}
    for start in range(0, len(asked), 1000):
        for r in csharp.guard(name, asked[start : start + 1000], options):
            out[r["id"]] = (r["keep"], r["reason"])
    if len(out) != len(cases):
        raise RuntimeError(f"{len(cases)} lines asked, {len(out)} distinct answers: ids are not unique")
    return out


def score_cases(options: dict, cases: dict, real: list[dict]) -> dict:
    """{group:language: {n, today, guard}}: how many today's check and the guard refuse."""
    out = {}
    for group, lines in cases.items():
        if not isinstance(lines, list) or group in ("good", "short_forms"):
            continue
        lines = lines + (real if group == "loops" else [])
        today, mine = judge_lines("app", lines), judge_lines(GUARD, lines, options)
        for c in lines:
            for key in (f"{group}:{c['language']}", f"{group}:{c['language']}:{c['kind']}" if "loop" in group or "brief" in group else None):
                if key:
                    row = out.setdefault(key, {"n": 0, "today": 0, "guard": 0})
                    row["n"] += 1
                    row["today"] += not today[c["id"]][0]
                    row["guard"] += not mine[c["id"]][0]
    return out


# ---------------------------------------------------------------- the funnel

def funnel(pairs: list[dict], cut: set[str], options: dict) -> dict:
    """Every reply line through today's check and the guard. Natural loops are counted apart from the rest."""
    today, mine = judge_lines("app", pairs), judge_lines(GUARD, pairs, options)
    counts, per_recording, refused, loops = {}, {}, [], []
    for p in pairs:
        key = f"{p['set'].split('-')[0]}:{p['language']}:{p['mode']}" + (":internal" if p["set"].endswith("-internal") else "")
        for row in (counts.setdefault(key, Counter()), per_recording.setdefault(f"{key}:{p['meeting']}", Counter())):
            row["lines"] += 1
            if is_natural_loop(p, cut):
                row["natural_loops"] += 1
                row["natural_loops_refused_today"] += not today[p["id"]][0]
                row["natural_loops_refused"] += not mine[p["id"]][0]
                continue
            if not today[p["id"]][0]:
                row["refused_today"] += 1
                continue
            row["kept_today"] += 1
            if not mine[p["id"]][0]:
                row["newly_refused"] += 1
                row[f"newly_{mine[p['id']][1]}"] += 1
        if is_natural_loop(p, cut):
            loops.append({"id": p["id"], "raw_chars": len(p["raw"]), "clean_chars": len(p["clean"]),
                          "today": today[p["id"]][1], "guard": mine[p["id"]][1]})
        elif today[p["id"]][0] and not mine[p["id"]][0]:
            entry = {"id": p["id"], "reason": mine[p["id"]][1], "raw_chars": len(p["raw"]), "clean_chars": len(p["clean"])}
            if not p["set"].endswith("-internal"):
                entry |= {"raw": p["raw"], "clean": p["clean"]}
            refused.append(entry)
    return {"counts": {k: dict(v) for k, v in sorted(counts.items())},
            "per_recording": {k: dict(v) for k, v in sorted(per_recording.items())},
            "newly_refused": refused, "natural_loops": loops}


def negation_counts(pairs: list[dict], cut: set[str]) -> dict:
    """What the model did to negations on its own, per language and mode, natural loops left out. Every other line counts,
    those today's check refuses too. Per kind: the lines, how many today's check refuses and how many the guard refuses.
    all_gone: the line had one or more and has none. some_gone: fewer, not none. gained_first: it had none and has one."""
    lines = [p for p in pairs if not is_natural_loop(p, cut)]
    today, guard = judge_lines("app", lines), judge_lines(GUARD, lines, json.loads(FROZEN.read_text()))
    found = judge_lines("negation-finder", lines)
    out = {}
    for p in lines:
        row = out.setdefault(f"{p['language']}:{p['mode']}", Counter())
        row["lines"] += 1
        before, after = (int(x) for x in found[p["id"]][1].split("/"))
        kind = ("gained_first" if after and not before else "all_gone" if before and not after
                else "some_gone" if after < before else None)
        if kind:
            row[kind] += 1
            row[f"{kind}_refused_today"] += not today[p["id"]][0]
            row[f"{kind}_refused_guard"] += not guard[p["id"]][0]
    return {k: dict(v) for k, v in sorted(out.items())}


# ---------------------------------------------------------------- choosing

def choose() -> None:
    pairs, cut = read_pairs(("tune", "check"))
    cases, real = load_cases(), real_loops()
    bad = [c for g, v in cases.items() if isinstance(v, list) and g not in ("good", "short_forms") for c in v] + real
    rows = []
    for options in CANDIDATES:
        good = judge_lines(GUARD, cases["good"], options)
        got = judge_lines(GUARD, bad, options)
        f = funnel(pairs, cut, options)
        lost = [c for c in cases["lost"] if got[c["id"]][0]]
        runaway = [c for c in cases["loops"] + real if got[c["id"]][0]]
        rows.append({"options": options,
                     "good_refused": sorted(k for k, (keep, _) in good.items() if not keep),
                     "lost_kept": len(lost), "loops_kept": len(runaway),
                     "two_refused": sum(not got[c["id"]][0] for c in cases["two"]),
                     "brief_refused": sum(not got[c["id"]][0] for c in cases["brief_repeats"]),
                     "natural_refused": sum(not x["guard"] == "kept" for x in f["natural_loops"]),
                     "natural": len(f["natural_loops"]),
                     "newly_light_public": [x["id"] for x in f["newly_refused"] if ":Light:" in x["id"]],
                     "counts": f["counts"]})
    every = funnel(pairs, cut, BRIEF)
    _save(results_dir() / "choose.json", {"candidates": rows, "brief": every, "negations": negation_counts(pairs, cut)})
    union = sorted({i for r in rows for i in r["newly_light_public"]})
    _save(results_dir() / "choose-to-label.json",
          [{k: p[k] for k in ("id", "raw", "clean")} for p in pairs if p["id"] in set(union)])
    for r in rows:
        o = r["options"]
        print(o["negations"], o["factor"], o["extra"], "good refused", r["good_refused"], "lost kept", r["lost_kept"],
              "loops kept", r["loops_kept"], "two", r["two_refused"], "brief", r["brief_refused"],
              "natural", f"{r['natural_refused']}/{r['natural']}", "newly Light public", len(r["newly_light_public"]))
    print(f"{len(union)} public Light lines to label in choose-to-label.json")


# ---------------------------------------------------------------- the freeze and the one judging run

def check_committed(files: list[Path]) -> str:
    """The commit id, when every file is committed and equals HEAD; NotFrozen otherwise."""
    repo = HERE.parents[1]

    def git(*args):
        return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True)

    for path in files:
        rel = str(path.relative_to(repo))
        if git("cat-file", "-e", f"HEAD:{rel}").returncode or git("diff", "--quiet", "HEAD", "--", rel).returncode:
            raise NotFrozen(f"{rel} is not the committed one: commit it before judging")
    if git("status", "--porcelain", "--", "src", "spikes/scr-1759/cs").stdout.strip():
        raise NotFrozen("src/ or cs/ has changes that are not committed")
    return git("rev-parse", "HEAD").stdout.strip()


def guard_hash(files: list[Path]) -> str:
    return hashlib.sha256(b"\0".join(p.read_bytes() for p in files)).hexdigest()[:20]


def record_judging(folder: Path, mine: str, commit: str) -> dict:
    """Adds the run to judge-log.jsonl; AlreadyJudged when the new recordings were judged with another guard."""
    log = folder / "judge-log.jsonl"
    before = [json.loads(x) for x in log.read_text().splitlines()] if log.is_file() else []
    if other := [x for x in before if x["guard"] != mine]:
        raise AlreadyJudged(f"judged before at {other[0]['at']} with guard {other[0]['guard']} (commit {other[0]['commit'][:10]}); "
                            f"this one is {mine}")
    row = {"guard": mine, "commit": commit, "at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    folder.mkdir(parents=True, exist_ok=True)
    with log.open("a") as f:
        f.write(json.dumps(row) + "\n")
    return row


def replies_ready(folder: Path, service_active) -> bool:
    jobs = json.loads((folder / "counts.json").read_text())["jobs"]
    done = all(jobs[j]["picked"] and not jobs[j]["pending"] and not jobs[j]["runs_missing"] for j in CUT_JOBS)
    return done or not service_active()


def _service_active() -> bool:
    return subprocess.run(["systemctl", "--user", "is-active", "--quiet", "scr1759-SCR-1784-replies"], timeout=60).returncode == 0


def judge(*, folder: Path | None = None, out: Path | None = None, files: list[Path] | None = None, committed=check_committed,
          service_active=_service_active) -> dict:
    folder, out, files = folder or cleanup_dir(), out or results_dir(), files or GUARD_FILES
    commit = committed(files + [Path(__file__).resolve(), CASES])
    if not replies_ready(folder, service_active):
        raise RuntimeError("the Light lines of the new recordings are not all there yet")
    options = json.loads(files[-1].read_text())
    record = record_judging(out, guard_hash(files), commit)
    pairs, cut = read_pairs(("new",), folder)
    result = funnel(pairs, cut, options) | {
        "run": record, "options": options, "negations": negation_counts(pairs, cut),
        "jobs": json.loads((folder / "counts.json").read_text())["jobs"],
        # What the rule would refuse in Polished, for the recommendation. Not part of the guard under test.
        "polished_with_negations": funnel([p for p in pairs if p["mode"] == "Polished"], cut, options | {"polishedNegations": True}),
        # The variants not chosen, on the same lines. Shown only; nothing is picked from them.
        "other_variants": {n: funnel(pairs, cut, options | {"negations": n})["counts"] for n in ("none", "number", "set")},
        "repeats_in_whole_replies": sum(has_repeat(p) and p["id"] not in cut for p in pairs),
    }
    _save(out / "judge.json", result)
    return result


# ---------------------------------------------------------------- the verdict

def from_cut_replies(pairs: list[dict], cut: set[str]) -> set[str]:
    """The ids of the lines of cut-off replies that are not natural loops and that today's check keeps: whole lines, half lines
    and whatever the loop finder missed. They are not counted as good lines (the share with them is shown beside it)."""
    mine = [p for p in pairs if p["id"] in cut and not is_natural_loop(p, cut)]
    today = judge_lines("app", mine)
    return {p["id"] for p in mine if today[p["id"]][0]}


def shares(result: dict, labels: dict[str, list[str]], left_out: set[str] = frozenset()) -> dict:
    """Per language: the Light lines of new, what was judged, and the share wrongly refused. Every newly refused public Light
    line needs a label: "bad" (really bad), "wrong" or "unclear" (counted as wrong)."""
    out = {}
    for language in ("en", "th"):
        counts = result["counts"][f"new:{language}:Light"]
        ids = [x["id"] for x in result["newly_refused"] if x["id"].startswith(f"new-{language}:") and ":Light:" in x["id"]]
        if len(ids) != counts.get("newly_refused", 0):
            raise RuntimeError(f"{language}: {len(ids)} refused lines listed, {counts.get('newly_refused', 0)} counted")
        if missing := [i for i in ids if labels.get(i, [None])[0] not in ("bad", "wrong", "unclear")]:
            raise RuntimeError(f"{language}: no label for {missing[:5]} ({len(missing)} lines)")
        got = Counter(labels[i][0] for i in ids if i not in left_out)
        out_here = [i for i in left_out if i.startswith(f"new-{language}:") and ":Light:" in i]
        out[language] = {"bad": got["bad"], "wrong": got["wrong"], "unclear": got["unclear"],
                         "errors": got["wrong"] + got["unclear"], "judged": counts["kept_today"] - len(out_here) - got["bad"],
                         "left_out": len(out_here)}
    return out


def loop_mark(scored: dict, natural: list[dict], missed: int) -> dict:
    """{kind: {n, today, guard}} and the total, for the loop mark: every looping line, the short repeats too (protocol.md,
    "every loop"). `natural` holds the funnel's natural loops; `missed` counts the loops of cut-off replies the finder missed,
    which today's check keeps and the guard refuses."""
    def add(*keys):
        return {f: sum(scored[k][f] for k in keys) for f in ("n", "today", "guard")}

    real = add("loops:en:real")
    made = {f: v - real[f] for f, v in add("loops:en", "loops:th").items()}
    out = {"made": made, "made_short_repeats": add("brief_repeats:en", "brief_repeats:th"), "real_internal": real,
           "natural": {"n": len(natural) + missed, "today": sum(x["today"] != "kept" for x in natural),
                       "guard": sum(x["guard"] != "kept" for x in natural) + missed}}
    out["total"] = {f: sum(v[f] for v in out.values()) for f in ("n", "today", "guard")}
    return out


def write_verdict() -> Path:
    result = json.loads((results_dir() / "judge.json").read_text())
    labels = json.loads((results_dir() / "labels.json").read_text())
    options = result["options"]
    cases, real = load_cases(), real_loops()
    scored = score_cases(options, cases, real)
    _save(results_dir() / "cases.json", scored)
    natural = result["natural_loops"] + json.loads((results_dir() / "choose.json").read_text())["brief"]["natural_loops"]
    pairs, cut = read_pairs(("new",))
    left_out = from_cut_replies(pairs, cut)
    # A refused line of a cut-off reply that was judged really bad is a loop the finder missed (its unit is too long for it).
    missed = [x for x in result["newly_refused"] if x["id"] in cut and labels[x["id"]][0] == "bad"]
    loops = loop_mark(scored, natural, len(missed))
    without, with_them = shares(result, labels, left_out), shares(result, labels)
    _save(results_dir() / "shares.json", {"without_cut_off_lines": without, "with_cut_off_lines": with_them, "loops": loops})
    negations = {"new": negation_counts(pairs, cut), "tune_check": negation_counts(*read_pairs(("tune", "check")))}
    _save(results_dir() / "negations.json", negations)
    bars = [_bar("loops-refused", loops["total"]["guard"], loops["total"]["n"])]
    bars += [_bar(f"lost-negation-refused-{lang}", scored[f"lost:{lang}"]["guard"], scored[f"lost:{lang}"]["n"]) for lang in ("en", "th")]
    for language, s in without.items():
        bars.append(_bar(f"good-lines-refused-{language}", s["errors"], s["judged"]))
    notes = [
        "The replies come from a small local model (3B) on public recordings. The server's model is larger and makes fewer "
        "mistakes: it may trip the rules less, and it may also rephrase differently. The share here is not the server's.",
        "The made bad lines use the same negation words as the rule, so catching them shows the rule is wired up, not how often a "
        "model's own mistake is caught.",
        "The loop bar counts every looping line, short repeats too: " + "; ".join(
            f"{kind.replace('_', ' ')} {x['guard']} of {x['n']} refused (today {x['today']})" for kind, x in loops.items()) + ".",
        "The made loops add about 1,000 characters or more to short lines, so the length rule could hardly miss them.",
        "The word list has no 'dunno', 'nah' or 'nope'.",
        "An empty vocabulary was used; the server's vocabulary check (KeepsTerms) was not run.",
        "Lines that are not refused are counted as good without being read.",
        "The chosen rule only sees a line lose all its negations or gain its first. A line that drops one of several gets "
        "through: two such Thai lines of new lost a real 'not' (new-th:Hijack_S042_T075:thai:Light:3 and "
        "new-th:Hijack_S009_T070:whisper-small:Light:46), found by reading the Light and Polished lines that lost some.",
        "One Thai line of a cut-off reply repeats a unit longer than the 200 characters the loop finder reads. It was judged "
        "by hand, counts as a refused loop, and is in no good line. judge.json still lists it as an ordinary line.",
        "The good-line shares leave out every line of a cut-off reply. With those that today's check keeps: " + "; ".join(
            f"{lang} {s['errors']} of {s['judged']}" for lang, s in with_them.items()) + ".",
        "Today's check already refuses the brief's short good pairs ('No, no, we don't' to 'We don't', 'can not' to 'cannot').",
    ]
    return verdict.write(CHANGE, None, {}, bars, not_tested=[
        "The server's clean-up model", "Languages other than English and Thai", "Lines with a vocabulary",
        "Thai Verbatim and Polished replies on the new recordings: not made (SCR-1813)",
        "77 Thai lines that got no reply because it was cut off at its length cap (56 of them on the new recordings)",
        "Several languages switched on, and vocabulary words",
        "The server's way of asking: it sends no temperature and no token limit, and asks up to 6,000 tokens of consecutive lines "
        "at once. These replies are probably better than real ones"], notes=notes,
        frozen_commit=result["run"]["commit"], base_rows_by_set={})


def _bar(name: str, k: int, n: int) -> dict:
    return {"name": name, "value": 100 * k / n if n else None, "n": n, "interval": verdict.rate_interval(k, n) if n else None}


def queue_internal(refused: list[dict]) -> int:
    """Puts the newly refused internal lines that a script cannot settle on the private listening page, with text and clean.
    A line that repeats on (has_repeat) is a loop and is settled. Returns how many were queued."""
    ids = {x["id"]: x["reason"] for x in refused if "-internal:" in x["id"]}
    pairs = [p for p in read_pairs(("tune", "check"))[0] if not has_repeat(p)]
    items = []
    for p in pairs:
        if p["id"] not in ids:
            continue
        _, meeting, model, _, index = p["id"].split(":")
        piece = json.loads((llm.RUN / "pieces" / f"{meeting}__{model}.json").read_text())["pieces"][int(index)]
        items.append({"id": p["id"].replace(":", "-"), "meeting": meeting, "start": piece["start"], "end": piece["end"],
                      "question": "Does the clean line say the same as what you hear?", "kind": ids[p["id"]],
                      "text": p["raw"], "clean": p["clean"]})
    if items:
        listen.add(CHANGE, items)
    return len(items)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("command", choices=("cases", "choose", "judge", "verdict", "queue"))
    command = parser.parse_args().command
    if command == "cases":
        options = json.loads(FROZEN.read_text()) if FROZEN.is_file() else BRIEF
        scored = score_cases(options, load_cases(), real_loops())
        _save(results_dir() / "cases.json", scored)
        for key, row in scored.items():
            print(key, row)
    elif command == "choose":
        choose()
    elif command == "judge":
        r = judge()
        print(r["run"])
        for key, row in r["counts"].items():
            print(key, row)
    elif command == "queue":
        every = json.loads((results_dir() / "choose.json").read_text())
        options = json.loads(FROZEN.read_text())
        pairs, cut = read_pairs(("tune", "check"))
        print(queue_internal(funnel(pairs, cut, options)["newly_refused"]), "internal lines queued")
    else:
        path = write_verdict()
        print(path, json.loads(path.read_text())["verdict"])
