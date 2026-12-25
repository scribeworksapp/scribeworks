"""The combined run on the locked (reserve) recordings. It happens once.

    python together.py arms      writes arms/together-<change>.json from the verdict files (commit them)
    python together.py plan      writes the arms, the runs and the bars into <run>/together.json. Nothing is unlocked.
    SCR1759_RESERVE=1 python together.py run      decodes the arms. Today's app is read from its saved runs, never decoded here.
    SCR1759_RESERVE=1 python together.py score    scores the saved runs, once, into <run>/together.json
    python together.py report    <run>/together-<date>.md, from together.json alone

Which changes run is worked out from <run>/verdicts/. A change that failed (`dont-build`) or that changes no transcript is left
out. A `needs-more` change gets an arm of its own, next to today's app, never in it. The verdict files are only read:
`verdict.final` is tried on a copy, and what it gives is kept in together.json.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "scr-1355"))

import numpy as np  # noqa: E402

import baseline  # noqa: E402
import common  # noqa: E402
import freeze  # noqa: E402
import problems  # noqa: E402
import runner  # noqa: E402
import scoring  # noqa: E402
import sets  # noqa: E402
import verdict  # noqa: E402

LOCKED = ("reserve-en", "reserve-th")
NEW = {"reserve-en": "new-en", "reserve-th": "new-th"}
MODELS = {"reserve-en": ("parakeet", "whisper-small"), "reserve-th": ("thai", "whisper-small")}
CHANGES = ("SCR-1751", "SCR-1752", "SCR-1753", "SCR-1754", "SCR-1755", "SCR-1756", "SCR-1757")
# Out of these arms whatever its verdict: it works on text a cloud model writes (the task's brief).
NEVER = {"SCR-1755": "clean-up works on text after transcribing, so it is in no arm"}
PROBLEMS = {"SCR-1751": "similar_voices", "SCR-1752": "empty_phrases", "SCR-1753": "gaps", "SCR-1756": "made_up_lines"}
NEW_VOICES_ONLY = ("IB4003", "IB4004")  # only people nobody has heard before: shown on a line of their own as well


class Refused(Exception):
    """A step that would break a rule of the locked run."""


def state_path() -> Path:
    return freeze.run_dir() / "together.json"


def load_state() -> dict:
    return json.loads(state_path().read_text()) if state_path().is_file() else {}


# ---------------------------------------------------------------- which arms

def read_verdicts(folder: Path | None = None) -> dict:
    folder = folder or freeze.run_dir() / "verdicts"
    return {c: json.loads((folder / f"{c}.json").read_text()) for c in CHANGES if (folder / f"{c}.json").is_file()}


def pick_arms(verdicts: dict) -> tuple[list[dict], list[dict]]:
    """(the arms that run next to `app`, the changes left out and why). The verdict used is the one from the change's own test."""
    arms, left = [], []
    for change in CHANGES:
        if change in NEVER:
            left.append({"change": change, "why": NEVER[change]})
            continue
        if change not in verdicts:
            raise Refused(f"{change} has no verdict file, so it can't be left out or put in")
        v = verdicts[change]
        said = v.get("alone", v["verdict"])
        if said not in ("build", "needs-more", "dont-build"):
            raise Refused(f"{change}: unknown verdict {said!r}")
        if said == "dont-build":
            left.append({"change": change, "why": "verdict dont-build"})
        elif v["arm"] is None:
            left.append({"change": change, "why": f"verdict {said}; it changes no transcript, so there is nothing to run"})
        elif said == "build":
            raise Refused(f"{change} passed and changes transcripts: it needs a combined arm, and this script makes none")
        else:
            name = f"together-{change}"
            arms.append({"name": name, "change": name, "of": change, "source": v["arm"], "verdict_alone": said,
                         "frozen_commit": v["frozen_commit"]})
    return arms, left


def arm_of(arm: dict, base: Path = HERE) -> dict:
    """The arm file of a combined-run arm: the change's own frozen arm under a new name and change name, nothing else."""
    source = runner.load_arm(arm["source"], base)
    return {**source, "name": arm["name"], "change": arm["change"]}


def write_arms(arms: list[dict], base: Path = HERE) -> tuple[list[Path], list[str]]:
    """(the files written, why any arm could not be). An arm whose own file is not in this tree is not written; `plan` then
    refuses until it is."""
    out, absent = [], []
    for arm in arms:
        if not (base / "arms" / f"{arm['source']}.json").is_file():
            absent.append(f"{arm['name']}: arms/{arm['source']}.json is not in this tree (merge {arm['of']}'s task first)")
            continue
        path = base / "arms" / f"{arm['name']}.json"
        path.write_text(json.dumps(arm_of(arm, base)) + "\n")
        out.append(path)
    return out, absent


def _git_same(commit: str, files: list[Path], base: Path) -> bool:
    done = subprocess.run(["git", "-C", str(base), "diff", "--quiet", commit, "--", *map(str, files)], capture_output=True)
    if done.returncode not in (0, 1):
        raise Refused(f"git could not compare with {commit}")
    return done.returncode == 0


def check_frozen(arm: dict, v: dict, base: Path = HERE) -> None:
    """The arm holds the frozen values: its own file, the change's arm file, the verdict's options, and every module
    unchanged since the change's freeze commit."""
    mine, source = runner.load_arm(arm["name"], base), runner.load_arm(arm["source"], base)
    if mine != arm_of(arm, base):
        raise Refused(f"{arm['name']}: differs from arms/{arm['source']}.json in more than its name")
    if {k: source[k] for k in ("join", "piece", "lines")} != v["options"]:
        raise Refused(f"{arm['source']}: its options are not those in the verdict of {arm['of']}")
    if not _git_same(v["frozen_commit"], freeze._files_of(arm["source"], base), base):
        raise Refused(f"{arm['source']}: a file changed since its freeze commit {v['frozen_commit'][:8]}")


# ---------------------------------------------------------------- which runs can differ from the app's

PROOF = """
await import(%(loader)s);
const { modules, modelId } = JSON.parse(process.argv[1]);
const reads = [];
const watched = (name, value) => new Proxy(value, {
  get(target, key) { if (key !== 'then') reads.push(name + '.' + String(key)); return target[key]; },
});
let same = true;
for (const { path, options } of modules) {
  const mod = await import(path);
  if (mod.configure) mod.configure(options);
  const piece = watched('piece', { text: 'one two', language: 'en', ms: 1, tokens: [' one', ' two'], times: [0, 2], durations: [0.2, 0.2], decodedSamples: 64000 });
  const input = watched('input', { modelId, raw: new Float32Array(64000).fill(0.1), gained: new Float32Array(64000).fill(0.1),
                                   decode: async () => { reads.push('decoded'); return { text: '', language: '', ms: 0, tokens: [], times: [], durations: [], decodedSamples: 0 }; } });
  try {
    same = (await mod.createPiece(async () => piece)(input)) === piece && same;
  } catch (error) {
    same = false;
    reads.push('threw');
  }
}
process.stdout.write(JSON.stringify({ same, reads: [...new Set(reads)] }));
"""


def passes_through(data: dict, model: str, base: Path = HERE) -> bool:
    """True when code shows that a run of this arm with this model can't differ from the app's: the arm has no join or lines
    module, and each of its piece modules, for this model, reads nothing but `modelId` and hands back the very piece the app
    made. Reading neither the audio nor the piece, it does the same on every piece."""
    if data["join"] is not None or data["lines"] is not None:
        return False
    modules = [{"path": (base / m["module"]).resolve().as_uri(), "options": m.get("options") or {}} for m in data["piece"]]
    script = PROOF % {"loader": json.dumps((HERE / "loader.mjs").as_uri())}
    done = subprocess.run([*runner.NODE_ARGS, "--input-type=module", "-e", script, json.dumps({"modules": modules, "modelId": runner.MODEL_IDS[model]})],
                          capture_output=True, text=True, check=True, timeout=60)
    got = json.loads(done.stdout)
    return got["same"] and set(got["reads"]) <= {"input.modelId"}


def runs_of(arm: dict, base: Path = HERE) -> list[dict]:
    """Every (set, model) of the locked sets for one arm, with whether it has to run."""
    data = runner.load_arm(arm["name"], base)
    return [{"set": s, "model": m, "runs": not passes_through(data, m, base)} for s in LOCKED for m in MODELS[s]]


# ---------------------------------------------------------------- plan

def make_plan(base: Path = HERE, verdicts: dict | None = None) -> dict:
    verdicts = read_verdicts() if verdicts is None else verdicts
    arms, left = pick_arms(verdicts)
    for arm in arms:
        check_frozen(arm, verdicts[arm["of"]], base)
        arm["runs"] = runs_of(arm, base)
    spec = verdict.bars_spec()["together"]
    return {"arms": arms, "left_out": left, "sets": {s: sets.ids(s) for s in LOCKED}, "app_models": {s: list(MODELS[s]) for s in LOCKED},
            "bars": spec}


def _committed(arms: list[dict], base: Path) -> list[Path]:
    files = [base / "together.py", *(f for a in arms for f in freeze._files_of(a["name"], base))]
    if loose := [f.name for f in files if not freeze._is_committed(f, base)]:
        raise Refused(f"commit these first: {loose}")
    return files


def plan(base: Path = HERE, verdicts: dict | None = None) -> dict:
    if "results" in load_state():
        raise Refused("the locked sets are already scored; the plan can't change")
    made = make_plan(base, verdicts)
    _committed(made["arms"], base)
    head = subprocess.run(["git", "-C", str(base), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    state = {"plan": made, "planned_at": datetime.now(timezone.utc).isoformat(), "code_commit": head}
    common.write_json(state_path(), state)
    return state


# ---------------------------------------------------------------- run

def app_run(root: Path, model: str, rec_id: str, window: int = 10) -> Path:
    return runner.run_path(root, "app", f"w{window}", model, rec_id)


def arm_run(root: Path, arm: str, model: str, rec_id: str) -> Path:
    return runner.run_path(root, arm, "w10", model, rec_id)


def check_saved_app(rows_of=sets.recordings) -> int:
    """Every saved run of today's app is what the runner would read back now. One that isn't stops the run: nothing is decoded again."""
    root, stale, seen = freeze.run_dir() / "reserve", [], 0
    hash_ = freeze.arm_hash("app")
    for set_name in LOCKED:
        for row in rows_of(set_name):
            for model, window in [(m, 10) for m in MODELS[set_name]] + [(baseline.SPEAKER_MODEL[row["language"]], 5)]:
                path = app_run(root, model, row["id"], window)
                if not path.is_file():
                    continue  # scoring leaves this recording out and names it
                parts = runner.inputs(row["audio"], model, "1.12.35", True, row["language"])
                saved = json.loads(path.read_text())
                seen += 1
                if saved["arm_hash"] != hash_ or saved["inputs_hash"] != runner.inputs_hash(parts):
                    stale.append(f"{row['id']} {model} w{window}: {sorted(k for k in parts if saved['inputs'].get(k) != parts[k]) or ['arm']}")
    if stale:
        raise Refused(f"saved app runs no longer match this code, so they would be decoded again: {stale}")
    return seen


def run_arms(the_plan: dict, rows_of=sets.recordings, run=runner.run, say=lambda text: print(text, flush=True)) -> list[dict]:
    """Decodes every planned arm run. One that throws is noted (the recording and the error's type) and the others go on."""
    failed = []
    for arm in the_plan["arms"]:
        for item in arm["runs"]:
            if not item["runs"]:
                continue
            for row in rows_of(item["set"]):
                try:
                    run(row, item["model"], arm["name"], log=lambda *_: None)
                except Exception as error:  # noqa: BLE001  acceptance test 5: the recording is left out and named
                    failed.append({"meeting": row["id"], "model": item["model"], "arm": arm["name"], "error": type(error).__name__})
                    say(f"FAILED {arm['name']} {row['id']} {item['model']}: {type(error).__name__}")
                    continue
                say(f"{arm['name']} {row['id']} {item['model']}")
    return failed


def checked_state(base: Path = HERE) -> dict:
    """The plan in together.json, still true: made by the committed files as they are now, from the verdicts as they are now."""
    state = load_state()
    if "plan" not in state:
        raise Refused("no plan yet: run `python together.py plan`")
    if "results" in state:
        raise Refused("the locked sets are already scored. They are scored once")
    made = state["plan"]
    if make_plan(base) != made:
        raise Refused("the plan no longer matches the verdicts or the arms: run `python together.py plan` again, before unlocking")
    if not _git_same(state["code_commit"], _committed(made["arms"], base), base):
        raise Refused("the script or an arm changed since the plan was written")
    return state


def run_all() -> int:
    if os.environ.get("SCR1759_RESERVE") != "1":
        raise sets.ReserveLocked("the combined run needs SCR1759_RESERVE=1")
    state = checked_state()
    say = lambda text: print(text, flush=True)
    say(f"{check_saved_app()} saved runs of today's app are read as they are")
    failed = run_arms(state["plan"])
    state.update({"ran_at": datetime.now(timezone.utc).isoformat(), "run_failures": failed})
    common.write_json(state_path(), state)
    say(f"run finished, {len(failed)} failed")
    return 0


# ---------------------------------------------------------------- score

def rate(rows: list[dict], metric: str) -> dict:
    """One pooled error in percent with its 95% interval, from blocks of 60 s drawn again (as scoring.compare does)."""
    over, count = scoring.METRICS[metric]
    blocks = np.array([(b[over], b[count]) for r in rows for b in r["blocks"].values()], float)
    nothing = np.column_stack([blocks[:, 0], np.zeros(len(blocks))])
    got = scoring._interval(nothing, blocks, scoring.SEED)
    return {"value": got["diff"], "low": got["low"], "high": got["high"]}


def summary(rows: list[dict], words: bool = True) -> dict:
    """Pooled figures of some recordings of one set and model. A 5 minute row has no words to pool."""
    out = {"recordings": len(rows), "speaker": rate(rows, "speaker"), "people_found": sum(r["speaker"]["people_found"] for r in rows),
           "people_real": sum(r["speaker"]["people_real"] for r in rows)}
    if words:
        pooled = scoring.pooled(rows)
        out.update({"words": rate(rows, "words"), "ref_tokens": pooled["ref_tokens"], "unit": pooled["unit"]})
        if pooled["vs_base"] is not None:
            out["vs_app"] = pooled["vs_base"]
    return out


def pieces_of(rows: list[dict], base_rows: list[dict] | None = None) -> dict:
    """The lines of the report for one set and model: all recordings, each group of people, and the two with new voices only."""
    split = {"all": [r["meeting"] for r in rows]}
    for r in rows:
        split.setdefault(f"group {r['group']}", []).append(r["meeting"])
    if new := [r["meeting"] for r in rows if r["meeting"] in NEW_VOICES_ONLY]:
        split[" + ".join(new)] = new
    out = {}
    for name, ids in split.items():
        mine = [r for r in rows if r["meeting"] in ids]
        out[name] = summary(mine)
        if base_rows is not None:
            base = [r for r in base_rows if r["meeting"] in ids]
            out[name]["diff"] = {m: {k: v for k, v in scoring.compare(base, mine, m).items() if k in ("diff", "low", "high")}
                                 for m in ("words", "speaker")}
    return out


def score_runs(the_plan: dict, root: Path, rows_of=sets.recordings, problem=problems.problem) -> dict:
    """Rows, pooled figures, problem counts and extra decoding from saved runs alone. A recording with a run missing in any
    arm or model is left out of every arm's figures, and named."""
    meetings = {s: rows_of(s) for s in the_plan["sets"]}
    excluded = {}
    for set_name, rows in meetings.items():
        for row in rows:
            needed = [("app", m, app_run(root, m, row["id"])) for m in the_plan["app_models"][set_name]]
            needed += [(a["name"], i["model"], arm_run(root, a["name"], i["model"], row["id"]))
                       for a in the_plan["arms"] for i in a["runs"] if i["set"] == set_name and i["runs"]]
            if lost := [f"{arm} {model}" for arm, model, path in needed if not path.is_file()]:
                excluded[row["id"]] = lost
    out = {"excluded": excluded, "rows": {"app": {}}, "figures": {"app": {}}, "problems": {}, "decoding": {}, "app_w5": {}}
    base_runs = {}
    for set_name, rows in meetings.items():
        kept = [r for r in rows if r["id"] not in excluded]
        if not kept:
            raise Refused(f"{set_name}: no recording has all its runs")
        for model in the_plan["app_models"][set_name]:
            key = f"{set_name}:{model}"
            base_runs[key] = {r["id"]: json.loads(app_run(root, model, r["id"]).read_text()) for r in kept}
            scored = [scoring.score(r, base_runs[key][r["id"]]) for r in kept]
            out["rows"]["app"][key] = {r["meeting"]: r for r in scored}
            out["figures"]["app"][key] = pieces_of(scored)
        # Today's app with 5 minute windows: speaker figures only, from the warm-up's runs where they are.
        model5 = baseline.SPEAKER_MODEL[kept[0]["language"]]
        five = [r for r in kept if app_run(root, model5, r["id"], 5).is_file()]
        if five:
            scored5 = [scoring.score(r, json.loads(app_run(root, model5, r["id"], 5).read_text())) for r in five]
            out["app_w5"][set_name] = {"rows": {r["meeting"]: baseline.without_words(r) for r in scored5},
                                       "figures": summary(scored5, words=False)}
    for arm in the_plan["arms"]:
        name = arm["name"]
        out["rows"][name], out["figures"][name], out["problems"][name], out["decoding"][name] = {}, {}, {}, {}
        for item in arm["runs"]:
            set_name, key = item["set"], f"{item['set']}:{item['model']}"
            kept = [r for r in meetings[set_name] if r["id"] not in excluded]
            scored, decoding, counts = [], {}, {}
            for row in kept:
                base = base_runs[key][row["id"]]
                run = json.loads(arm_run(root, name, item["model"], row["id"]).read_text()) if item["runs"] else base
                scored.append(scoring.score(row, run, base))
                if item["runs"]:
                    decoding[row["id"]] = {"app_decode_s": base["decode_s"], "extra_decode_s": run["decode_s"] - base["decode_s"],
                                           "app_decoded_audio_s": base["decoded_samples"] / runner.RATE,
                                           "extra_decoded_audio_s": (run["decoded_samples"] - base["decoded_samples"]) / runner.RATE}
                    counts[row["id"]] = problem(PROBLEMS[arm["of"]], row, base, run)
            out["rows"][name][key] = {r["meeting"]: r for r in scored}
            out["figures"][name][key] = pieces_of(scored, list(out["rows"]["app"][key].values()))
            if item["runs"]:
                out["decoding"][name][key] = decoding
                out["problems"][name][key] = counts
    for table in [*(t for by_key in out["rows"].values() for t in by_key.values()), *(v["rows"] for v in out["app_w5"].values())]:
        for r in table.values():
            verdict.check_row(r, r["meeting"])  # a Row holds no words
    return out


def together_bars(arm: dict, results: dict) -> tuple[list[dict], list[str]]:
    """The measured bars of one arm, in K6's shape, from the saved rows. Word and speaker error take the worst model the arm can
    change; where it can change none, today's app is compared with itself. `fixes-share-of-alone` is not measured: it compares
    a run of several changes with a run of one, and there is no run of several."""
    bars, notes = [], []
    for set_name in LOCKED:
        language = set_name.split("-")[1]
        ran = [i["model"] for i in arm["runs"] if i["set"] == set_name and i["runs"]]
        keys = [f"{set_name}:{m}" for m in ran] or [f"{set_name}:{next(i['model'] for i in arm['runs'] if i['set'] == set_name)}"]
        if not ran:
            notes.append(f"{set_name}: the change can't alter a run of any model here, so the difference is 0 by construction, not measured")
        for bar, metric in (("word", "words"), ("speaker", "speaker")):
            got = [scoring.compare(list(results["rows"]["app"][k].values()), list(results["rows"][arm["name"]][k].values()), metric) for k in keys]
            worst = max(got, key=lambda c: c["diff"])
            bars.append({"name": f"reserve-{bar}-error-worse-{language}", "value": worst["diff"], "n": len(results["rows"]["app"][keys[0]]),
                         "interval": [worst["low"], worst["high"]]})
    notes.append("fixes-share-of-alone: not measured, no run holds more than one change")
    return bars, notes


def try_final(change: str, bars: list[dict]) -> dict:
    """What verdict.final gives, worked out on a copy of the verdict file. The file itself is not touched."""
    real = freeze.run_dir()
    before = os.environ.get("SCR1759_RUN")
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / "verdicts").mkdir()
        shutil.copy(real / "verdicts" / f"{change}.json", Path(tmp) / "verdicts")
        os.environ["SCR1759_RUN"] = tmp
        try:
            return verdict.final(change, bars)
        finally:
            if before is None:
                del os.environ["SCR1759_RUN"]
            else:
                os.environ["SCR1759_RUN"] = before


def changes_of(the_plan: dict, results: dict) -> dict:
    out = {}
    for arm in the_plan["arms"]:
        bars, notes = together_bars(arm, results)
        after = try_final(arm["of"], bars)
        judged = after["together"]
        status = verdict.worked_out(judged)
        out[arm["of"]] = {"arm": arm["name"], "given_to_final": bars, "bars": judged, "notes": notes,
                          "status": {"build": "passed", "dont-build": "failed", "needs-more": "not-judged"}[status],
                          "verdict_alone": after["alone"], "verdict_after": after["verdict"]}
    return out


def new_sets_of_app() -> dict:
    """Today's app on the `new` sets, from baseline.json's rows, summed the same way as on the locked sets."""
    data = json.loads((freeze.run_dir() / "baseline.json").read_text())
    out = {}
    for set_name, new in NEW.items():
        for model in MODELS[set_name]:
            out[f"{new}:{model}:w10"] = summary(list(data["rows"][f"{new}:{model}:w10"].values()))
        model5 = baseline.SPEAKER_MODEL[set_name.split("-")[1]]
        out[f"{new}:{model5}:w5"] = summary(list(data["rows"][f"{new}:{model5}:w5"].values()), words=False)
    return out


def score_once() -> int:
    if os.environ.get("SCR1759_RESERVE") != "1":
        raise sets.ReserveLocked("scoring the locked sets needs SCR1759_RESERVE=1")
    state = checked_state()
    if "ran_at" not in state:
        raise Refused("the arms have not run: `python together.py run` first")
    results = score_runs(state["plan"], freeze.run_dir() / "reserve")
    results["changes"] = changes_of(state["plan"], results)
    results["app_on_new"] = new_sets_of_app()
    state.update({"results": results, "scored_at": datetime.now(timezone.utc).isoformat()})
    common.write_json(state_path(), state)
    print(f"scored into {state_path()}, {len(results['excluded'])} recordings left out", flush=True)
    return 0


# ---------------------------------------------------------------- report

def _pct(x: dict) -> str:
    return f"{x['value']:.1f} ({x['low']:.1f} to {x['high']:.1f})"


def _diff(x: dict) -> str:
    return f"{x['diff']:+.2f} ({x['low']:+.2f} to {x['high']:+.2f})"


def report_text(state: dict) -> str:
    the_plan, res = state["plan"], state["results"]
    out = ["# The combined run on the locked recordings", "",
           f"Scored once, {state['scored_at'][:10]}. Arms and bars fixed {state['planned_at'][:16]} UTC at commit {state['code_commit'][:8]}.", ""]
    out += ["## Arms", "", "- `app`: today's app, the main arm. No change to transcripts passed."]
    out += [f"- `{a['name']}`: {a['of']} alone ({a['verdict_alone']}), frozen arm `{a['source']}`." for a in the_plan["arms"]]
    out += [f"- Left out: {x['change']}, {x['why']}." for x in the_plan["left_out"]]
    for a in the_plan["arms"]:
        skipped = [f"{i['model']} on {i['set']}" for i in a["runs"] if not i["runs"]]
        if skipped:
            out.append(f"- `{a['name']}` was not run with {', '.join(skipped)}: its code reads only the model's id there and hands the app's piece back.")
    if res["excluded"]:
        out += ["", "Left out of every total because a run failed: " + ", ".join(f"{k} ({', '.join(v)})" for k, v in res["excluded"].items()) + "."]
    else:
        out += ["", "No recording failed."]
    for c, x in res["changes"].items():
        count = {k: sum(b["status"] == k for b in x["bars"]) for k in ("passed", "failed", "not-judged")}
        out += ["", f"## {c} on the locked sets: {count['passed']} bars passed, {count['failed']} failed, {count['not-judged']} not judged", "", f"Verdict before: {x['verdict_alone']}. After: {x['verdict_after']}.", "",
                "| Bar | Value | Limit | n | Status |", "|---|---|---|---|---|"]
        for b in x["bars"]:
            value = "-" if b["value"] is None else f"{b['value']:+.2f} ({b['interval'][0]:+.2f} to {b['interval'][1]:+.2f})"
            out.append(f"| {b['name']} | {value} | {b['limit']} {b['unit']} | {b['n']} | {b['status']} |")
        out += [""] + [f"- {n}" for n in x["notes"]]
    out += ["", "## Today's app: locked recordings next to the `new` ones", "",
            "Error in percent with a 95% interval. Thai word error counts characters.", "",
            "| Set | Model | Window | Recordings | Word error | Speaker error | People found / real |", "|---|---|---|---|---|---|---|"]
    rows = [(k, v) for k, v in res["app_on_new"].items()]
    rows += [(f"{k}:w10", v["all"]) for k, v in res["figures"]["app"].items()]
    rows += [(f"{s}:{baseline.SPEAKER_MODEL[s.split('-')[1]]}:w5", v["figures"]) for s, v in res["app_w5"].items()]
    for key, v in sorted(rows, key=lambda kv: (kv[0].split("-")[1], kv[0].split(":")[1:], kv[0])):
        set_name, model, window = key.split(":")
        words = _pct(v["words"]) if "words" in v else "-"
        out.append(f"| {set_name} | {model} | {window[1:]} min | {v['recordings']} | {words} | {_pct(v['speaker'])} | {v['people_found']} / {v['people_real']} |")
    out += ["", "The intervals treat 60 s blocks as independent. Recordings of one group share people, so they are too narrow. "
            "The locked English set has one group of people, so nothing here says how it would go with others."]
    out += ["", "## Today's app, by group and recording", "", "| Set and model | Part | Recordings | Word error | Speaker error | People |", "|---|---|---|---|---|---|"]
    for key, parts in res["figures"]["app"].items():
        out += [f"| {key} | {name} | {v['recordings']} | {_pct(v['words'])} | {_pct(v['speaker'])} | {v['people_found']} / {v['people_real']} |" for name, v in parts.items()]
    for key, table in res["rows"]["app"].items():
        out += [f"| {key} | {m} | 1 | {r['error'] * 100:.1f} | {r['speaker']['error'] * 100:.1f} | {r['speaker']['people_found']} / {r['speaker']['people_real']} |"
                for m, r in table.items()]
    for a in the_plan["arms"]:
        name = a["name"]
        out += ["", f"## `{name}` against today's app", "",
                "Differences in points, the arm minus the app (a plus is worse). Words recovered and lost are reference words.", "",
                "| Set and model | Part | Word error diff | Speaker error diff | Recovered | Lost |", "|---|---|---|---|---|---|"]
        ran = [f"{i['set']}:{i['model']}" for i in a["runs"] if i["runs"]]
        for key in ran:
            out += [f"| {key} | {part} | {_diff(v['diff']['words'])} | {_diff(v['diff']['speaker'])} | {v['vs_app']['recovered']} | {v['vs_app']['lost']} |"
                    for part, v in res["figures"][name][key].items()]
        out += ["", "| Set and model | Recording | Word error | Speaker error | Recovered | Lost | Added | Cases | Fixed | Harmed | Extra audio decoded (s) | Extra decoding (s) |",
                "|---|---|---|---|---|---|---|---|---|---|---|---|"]
        for key in ran:
            total = {}
            for m, r in res["rows"][name][key].items():
                base, c, d = res["rows"]["app"][key][m], res["problems"][name][key][m], res["decoding"][name][key][m]
                line = [r["vs_base"]["recovered"], r["vs_base"]["lost"], r["vs_base"]["added"], c["cases"], c["fixed"], c["harmed"],
                        d["extra_decoded_audio_s"], d["extra_decode_s"]]
                total = {i: total.get(i, 0) + v for i, v in enumerate(line)}
                out.append(f"| {key} | {m} | {base['error'] * 100:.2f} to {r['error'] * 100:.2f} | {base['speaker']['error'] * 100:.2f} to {r['speaker']['error'] * 100:.2f} | "
                           + " | ".join(f"{v:.0f}" for v in line) + " |")
            was, now = res["figures"]["app"][key]["all"], res["figures"][name][key]["all"]
            out.append(f"| {key} | total | {was['words']['value']:.2f} to {now['words']['value']:.2f} | {was['speaker']['value']:.2f} to {now['speaker']['value']:.2f} | "
                       + " | ".join(f"{v:.0f}" for v in total.values()) + " |")
            app_s = sum(d["app_decoded_audio_s"] for d in res["decoding"][name][key].values())
            out += ["", f"{key}: {100 * total[6] / app_s:.1f}% more audio decoded than today.", ""]
        out += ["Extra decoding seconds are wall time on a shared host, so they move with its load. The audio decoded does not."]
    out += ["", "No run holds two changes, so nothing here says whether changes help or hurt each other."]
    return "\n".join(out) + "\n"


def report() -> int:
    state = load_state()
    if "results" not in state:
        raise Refused("nothing is scored yet")
    path = freeze.run_dir() / f"together-{date.today().isoformat()}.md"
    path.write_text(report_text(state))
    print(path, flush=True)
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("command", choices=["arms", "plan", "run", "score", "report"])
    command = ap.parse_args(argv).command
    if command == "arms":
        arms, left = pick_arms(read_verdicts())
        written, absent = write_arms(arms)
        print(*written, sep="\n")
        for x in left:
            print(f"left out: {x['change']}: {x['why']}")
        for x in absent:
            print(f"NOT WRITTEN: {x}", file=sys.stderr)
        return 1 if absent else 0
    if command == "plan":
        state = plan()
        for a in state["plan"]["arms"]:
            print(a["name"], [f"{i['set']}:{i['model']}" for i in a["runs"] if i["runs"]])
        return 0
    return {"run": run_all, "score": score_once, "report": report}[command]()


if __name__ == "__main__":
    sys.exit(main())
