"""SCR-1778: the test of SCR-1752. Prints counts and ids, never words.

    python empty_test.py tune     every candidate on the tuning recordings, and the first test again on the internal meetings
    python empty_test.py prove    the frozen arm, once: new-en and the quiet clips; rows, listening queue and verdict

`prove` needs arms/empty-retry.json committed (the freeze). Figures are saved to <run>/empty/<step>.json.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import engine_pool  # noqa: E402
import listen  # noqa: E402
import runner  # noqa: E402
import scoring  # noqa: E402
import sets  # noqa: E402
import verdict  # noqa: E402
import soundfile as sf  # noqa: E402
from problems import empty_phrases  # noqa: E402

CHANGE = "SCR-1752"
MODEL = "parakeet"
FROZEN = "empty-retry"
CANDIDATES = ["empty-500ms", "empty-1s", "empty-2s", "empty-8s", "empty-2s-8s"]
ENGLISH = ["tune-internal", "tune-en", "check-internal", "check-en", "new-en"]


def saved(meeting: dict, arm: str) -> dict:
    """The finished run of today's app, as SCR-1773 saved it."""
    return json.loads(runner.run_path(runner.run_dir(), arm, "w10", MODEL, meeting["id"]).read_text())


def recordings(*names):
    return [m for name in names for m in sets.recordings(name)]


def run_set(meetings, arm, pool):
    return {m["id"]: runner.run(m, MODEL, arm, pool=pool, log=lambda *_: None) for m in meetings}


def pool():
    return engine_pool.EnginePool(runner.run_dir())


def figures(meetings, runs) -> dict:
    """What the empty pieces did, per recording and in total."""
    per = {}
    for m in meetings:
        base, run = saved(m, "app"), runs[m["id"]]
        rows = empty_phrases.empty_pieces(m, base, run)
        retried = [p for p in run["pieces"] if "emptyRetry" in p["notes"]]
        speech = [r for r in rows if r["speech"]]
        per[m["id"]] = {
            "set": m["set"], "group": m.get("group"), "pieces": len(base["pieces"]), "empty": len(rows), "retried": len(retried),
            "kept": sum(p["notes"]["emptyRetry"] == "kept" for p in retried),
            "speech": len(speech), "speech_retried": sum(r["retry"] is not None for r in speech), "back": sum(r["back"] for r in speech),
            "words": sum(r["words"] for r in speech), "matched": sum(r["matched"] for r in speech),
            "quiet_back": sum(r["back"] for r in rows if not r["speech"]), "quiet_words": sum(r["words"] for r in rows if not r["speech"]),
            "words_all": sum(r["words"] for r in rows), "matched_all": sum(r["matched"] for r in rows),
            "extra_samples": run["decoded_samples"] - base["decoded_samples"], "base_samples": base["decoded_samples"],
            "extra_s": run["decode_s"] - base["decode_s"], "base_s": base["decode_s"],
            "cases": [{k: r[k] for k in ("words", "matched", "back", "speech")} for r in rows],
        }
    return per


def total(per: dict, sets_: list[str] | None = None) -> dict:
    mine = [v for v in per.values() if sets_ is None or v["set"] in sets_]
    return {k: sum(v[k] for v in mine) for k in mine[0] if k not in ("set", "group", "cases")}


def save(name: str, value: dict) -> None:
    path = runner.run_dir() / "empty" / f"{name}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=1) + "\n")


def show(label, t):
    print(label, " ".join(f"{k}={v:.0f}" if isinstance(v, float) else f"{k}={v}" for k, v in t.items()), flush=True)


def tune():
    out, p = {}, pool()
    meetings = recordings("tune-internal", "tune-en")
    for arm in CANDIDATES:
        out[arm] = figures(meetings, run_set(meetings, arm, p))
        for name in ("tune-internal", "tune-en"):
            show(f"{arm} {name}", total(out[arm], [name]))
        show(f"{arm} tune", total(out[arm]))
    internal = recordings("tune-internal", "check-internal")
    out["first-test"] = figures(internal, run_set(internal, "empty-500ms", p))
    for rec, v in out["first-test"].items():
        show(f"first test {rec}", {k: x for k, x in v.items() if k != "cases"})
    show("first test total", total(out["first-test"]))
    p.close()
    save("tune", out)


# ---------------------------------------------------------------- the proof

def twelve() -> set:
    """The judged clips that may hold faint talk, as protocol.md names them."""
    line = next(l for l in (HERE / "protocol.md").read_text().splitlines() if l.startswith("- **Twelve judged clips"))
    ids = set(re.findall(r"\b[A-Z]{2}\d{4}[a-d]-\d{7}-\d{7}-(?:long|short)\b", line))
    if len(ids) != 12:
        raise ValueError(f"protocol.md names {len(ids)} faint-talk clips, not 12")
    return ids


def noise_count(clips: list[dict], runs: dict) -> dict:
    """Over the clips given: how many the retry ran on, and how many of those give a stored line."""
    ran = [c for c in clips if any("emptyRetry" in p["notes"] for p in runs[c["id"]]["pieces"])]
    lines = [c for c in ran if runs[c["id"]]["lines"]]
    return {"clips": len(clips), "ran": len(ran), "lines": len(lines), "stretches_ran": len({c["stretch"] for c in ran}),
            "stretches_lines": len({c["stretch"] for c in lines}), "line_ids": [c["id"] for c in lines]}


def quiet_clips() -> list[dict]:
    return [json.loads(l) for l in (runner.run_dir() / "data" / "quiet.jsonl").read_text().splitlines() if l.strip()]


def run_clips(clips, arm, p) -> dict:
    out = {}
    for n, c in enumerate(clips, 1):
        out[c["id"]] = runner.run_clip(c, MODEL, arm, pool=p)
        if n % 250 == 0:
            print(f"{arm}: {n} of {len(clips)} clips", flush=True)
    return out


def share_of_words(cases: list[dict], seed=1759) -> tuple[float | None, list | None]:
    """Matched words over words that came back, in percent, with a 95% interval drawn over pieces (words of one piece go together)."""
    a = np.array([(c["words"], c["matched"]) for c in cases], float)
    if not len(a) or not a[:, 0].sum():
        return None, None
    value = 100 * a[:, 1].sum() / a[:, 0].sum()
    draws = a[np.random.default_rng(seed).integers(0, len(a), (2000, len(a)))].sum(1)
    low, high = np.percentile(100 * draws[:, 1] / np.maximum(1, draws[:, 0]), [2.5, 97.5])
    return float(value), [min(float(low), float(value)), max(float(high), float(value))]


def rows_of(meetings, runs) -> tuple[list, list]:
    base = [scoring.score(m, saved(m, "app")) for m in meetings]
    mine = [scoring.score(m, runs[m["id"]], base=saved(m, "app")) for m in meetings]
    return base, mine


def prove():
    frozen = subprocess.run(["git", "-C", str(HERE), "log", "-1", "--format=%H", "--", f"arms/{FROZEN}.json", "rules/empty-retry.ts"],
                            capture_output=True, text=True, check=True).stdout.strip()
    out, p = {"frozen_commit": frozen, "rows": {}}, pool()
    all_runs, new_rows = {}, None
    for name in ENGLISH:  # new-en last, once
        meetings = recordings(name)
        runs = run_set(meetings, FROZEN, p)
        all_runs.update(runs)
        base, mine = rows_of(meetings, runs)
        out["rows"][name] = {"base": base, "change": mine, "base_pooled": scoring.pooled(base), "change_pooled": scoring.pooled(mine),
                             **{f"compare_{m}": scoring.compare(base, mine, m) for m in ("words", "speaker", "agree_ref")}}
        print(f"{name}: scored {len(meetings)}", flush=True)
        if name == "new-en":
            new_rows = (base, mine)
    meetings = recordings(*ENGLISH)
    per = figures(meetings, all_runs)
    out["pieces"] = per
    for name in ENGLISH:
        show(name, total(per, [name]))

    clips = quiet_clips()
    app_runs, change_runs = run_clips(clips, "app", p), run_clips(clips, FROZEN, p)
    p.close()
    faint = twelve()
    judged = [c for c in clips if c["judged"]]
    noise = {"judged": noise_count(judged, change_runs), "judged_without_twelve": noise_count([c for c in judged if c["id"] not in faint], change_runs),
             "all": noise_count(clips, change_runs), "twelve": noise_count([c for c in judged if c["id"] in faint], change_runs),
             "app_judged_lines": sum(bool(app_runs[c["id"]]["lines"]) for c in judged),
             "change_judged_lines": sum(bool(change_runs[c["id"]]["lines"]) for c in judged),
             "digital_silence_judged": sum(not np.any(sf.read(c["audio"])[0]) for c in judged)}
    out["noise"] = noise
    for k in ("judged", "judged_without_twelve", "all", "twelve"):
        show(f"quiet {k}", {x: y for x, y in noise[k].items() if x != "line_ids"})

    heard = noise["judged"]["line_ids"]
    by_id = {c["id"]: c for c in clips}
    if heard:
        listen.add(CHANGE, [{"id": i, "meeting": i, "start": 0.0, "end": by_id[i]["seconds"], "kind": "quiet-clip",
                             "question": "No words are written down here. Did someone say this?",
                             "text": " ".join(l["text"] for l in change_runs[i]["lines"])} for i in heard])
    out["queued"] = heard

    new = [v for v in per.values() if v["set"] == "new-en"]
    cases = [c for v in new for c in v["cases"] if c["speech"]]
    n, back = len(cases), sum(c["back"] for c in cases)
    share, interval = share_of_words(cases)
    j, w = noise["judged"], noise["judged_without_twelve"]
    bars = [{"name": "empty-pieces-back", "value": 100 * back / n if n else None, "n": n, "interval": verdict.rate_interval(back, n) if n else None},
            {"name": "recovered-words-match", "value": share, "n": n, "interval": interval},
            {"name": "quiet-clips-stored-line", "value": 100 * j["lines"] / j["ran"] if j["ran"] else None, "n": j["ran"],
             "interval": verdict.rate_interval(j["lines"], j["ran"]) if j["ran"] else None}]
    notes = [
        f"Frozen arm: {json.loads((HERE / 'arms' / f'{FROZEN}.json').read_text())['piece'][0]['options']}.",
        f"Quiet clips: {j['lines']} lines on {j['ran']} judged clips where the retry ran ({j['stretches_lines']} of {j['stretches_ran']} stretches); "
        f"without the twelve possibly faint clips {w['lines']} on {w['ran']}; all clips {noise['all']['lines']} on {noise['all']['ran']}.",
        f"{len(heard)} clip lines wait in the listening queue. Each counts as made up until heard.",
    ]
    if j["ran"] >= 100 and 100 * j["lines"] / j["ran"] > 2 >= 100 * w["lines"] / w["ran"]:
        notes.append("The clip bar passes only without the twelve clips, so it stays open until someone has listened.")
    path = verdict.write(CHANGE, FROZEN, {"new-en:parakeet": new_rows[1]}, bars,
                         ["Phone speed and battery", "Several languages switched on", "Vocabulary words", "Transcribing while recording",
                          "A phone's processor", "The server's C# copy of the rule"],
                         notes, frozen_commit=frozen, base_rows_by_set={"new-en:parakeet": new_rows[0]}, affects=["new-en"])
    out["verdict"] = json.loads(Path(path).read_text())
    for bar in out["verdict"]["bars"]:
        print(bar, flush=True)
    print("verdict", out["verdict"]["verdict"], flush=True)
    save("prove", out)


if __name__ == "__main__":
    {"tune": tune, "prove": prove}[sys.argv[1]]()
