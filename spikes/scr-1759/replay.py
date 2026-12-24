"""SCR-1776: the speaker test (SCR-1757). Scores the speaker join on saved windows of the public recordings.

    python replay.py [--join <module.ts>] [--csharp] [--limit <file>] [--windows <folder>] [--only id,id]
    python replay.py --smallest                     which recordings catch each rule of rules/bad/, and the fewest that catch them all
    python replay.py --write-limits <file>          today's figures, taken from the app's saved runs
    python replay.py --export <folder> [--only ...] the saved windows with voice prints rounded to 4 decimals

The join runs in the app's own TypeScript (host.mjs, the same path the runner takes), or in the module `--join` names. Nothing
here goes through the runner or the freeze: no audio is read, nothing is decoded and no value is chosen. Internal and reserve
recordings are never read. A set's speaker error may rise by at most 1.0 point over today's (protocol.md), for 10 and for 5
minute windows apart; recordings over that margin are named. `--csharp` also runs the server's own join and wants the same
speaker for every turn.

Exit codes: 0 within the limits, 1 a limit is broken or the two versions differ, 2 it could not check (a window file is missing
or damaged, or there are no figures to compare with).
"""
import argparse
import itertools
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "scr-1355"))

import csharp  # noqa: E402
import runner  # noqa: E402
import scoring  # noqa: E402
import sets  # noqa: E402

SETS = ("tune-en", "tune-th", "check-en", "check-th", "new-en", "new-th")  # public, and never the reserve
WINDOWS = (10, 5)
MARGIN_POINTS = 1.0
DECIMALS = 4
MODELS = {"en": "parakeet", "th": "thai"}  # whose app run holds today's turns; the speakers do not depend on the model


class CannotCheck(Exception):
    pass


class DamagedWindows(CannotCheck):
    pass


def default_limits() -> Path:
    return runner.run_dir() / "results" / "speaker-test" / "limits.json"


def public_rows(only=None) -> list[dict]:
    rows = [row for name in SETS for row in sets.recordings(name)]
    if only:
        if unknown := sorted(set(only) - {r["id"] for r in rows}):
            raise CannotCheck(f"not public recordings of {', '.join(SETS)}: {', '.join(unknown)}")
        rows = [r for r in rows if r["id"] in only]
    return rows


# ---------------------------------------------------------------- windows

def window_file(rec_id: str, minutes: int, folder: Path | None = None) -> Path:
    """`<folder>/<id>-w<minutes>.json`, or without a folder the runner's cache, where the name also carries the audio's hash."""
    if folder:
        path = Path(folder) / f"{rec_id}-w{minutes}.json"
        if not path.is_file():
            raise CannotCheck(f"no window file {path}")
        return path
    found = sorted((runner.run_dir() / "cache").glob(f"models-*/speakers/{rec_id}-{'[0-9a-f]' * 12}-w{minutes}.json"))
    if len(found) != 1:
        raise CannotCheck(f"{rec_id} w{minutes}: want one saved window file, found {len(found)}")
    return found[0]


def load_windows(path: Path) -> list[dict]:
    """The windows of one file. Anything wrong with it raises DamagedWindows with the file's name."""
    try:
        saved = json.loads(Path(path).read_text())
        if saved["complete"] is not True or not saved["windows"]:
            raise ValueError("not complete")
        sizes = set()
        for w in saved["windows"]:
            whole = [w["index"], w["startMs"], w["endMs"]]
            whole += [v for t in w["turns"] for v in (t["startMs"], t["endMs"], t["local"])]
            whole += [v for s in w["speakers"] for v in (s["local"], s["speechMs"])]
            if any(type(v) is not int for v in whole):
                raise ValueError("a time or a number is not a whole number")
            for s in w["speakers"]:
                if s["centroid"] is not None:
                    if any(type(v) not in (int, float) for v in s["centroid"]):
                        raise ValueError("a voice print holds something that is not a number")
                    sizes.add(len(s["centroid"]))
        if len(sizes) > 1 or 0 in sizes:
            raise ValueError("voice prints of different lengths")
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise DamagedWindows(f"damaged window file {path}: {type(error).__name__} {error}") from None
    return saved["windows"]


def load_all(rows, minutes=WINDOWS, folder=None) -> dict:
    """{(id, minutes): windows}. Every file is needed: a missing or damaged one stops the run."""
    return {(r["id"], m): load_windows(window_file(r["id"], m, folder)) for r in rows for m in minutes}


def rounded(windows) -> list[dict]:
    """Only what the join reads, with voice prints to 4 decimals: what would go into a repository."""
    return [{"index": w["index"], "startMs": w["startMs"], "endMs": w["endMs"],
             "turns": [{k: t[k] for k in ("startMs", "endMs", "local")} for t in w["turns"]],
             "speakers": [{"local": s["local"], "centroid": None if s["centroid"] is None else [round(v, DECIMALS) for v in s["centroid"]],
                           "speechMs": s["speechMs"]} for s in w["speakers"]]} for w in windows]


def export(rows, folder: Path, source=None) -> int:
    """Writes the rounded windows and returns their size in bytes."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    size = 0
    for (rec_id, minutes), windows in load_all(rows, folder=source).items():
        path = folder / f"{rec_id}-w{minutes}.json"
        path.write_text(json.dumps({"windows": rounded(windows), "complete": True}, separators=(",", ":")) + "\n")
        size += path.stat().st_size
    return size


# ---------------------------------------------------------------- the two joins

def join_ts(windows: dict, module: Path | None = None) -> dict:
    """{key: [(startMs, endMs, speaker)]} from the app's joinWindows, or from `module`."""
    host = runner.Host()
    try:
        spec = None
        if module:
            if not Path(module).is_file():
                raise CannotCheck(f"no join module {module}")
            spec = {"module": str(Path(module).resolve())}
        runner._load_arm_into(host, {"join": spec, "piece": [], "lines": None}, HERE)
        return {key: _turns(host.call("join", windows=found, numClusters=None)) for key, found in windows.items()}
    finally:
        host.close()


def join_cs(windows: dict) -> dict:
    """The same from the server's SpeakerJoin with its own default numbers."""
    keys = list(windows)
    answers = csharp.join([{"windows": windows[k], "options": "default"} for k in keys])
    return {key: _turns(answer) for key, answer in zip(keys, answers, strict=True)}


def _turns(answer) -> list[tuple]:
    return [(t["startMs"], t["endMs"], t["speaker"]) for t in answer["turns"]]


def differing(a: dict, b: dict) -> list:
    """Keys where the turns or their speakers are not the same."""
    if a.keys() != b.keys():
        raise ValueError("the two results are not of the same files")
    return [k for k in a if a[k] != b[k]]


# ---------------------------------------------------------------- figures and limits

def figures(rows, turns: dict) -> dict:
    """{(id, minutes): {total, wrong (seconds), people}}."""
    by_id = {r["id"]: r for r in rows}
    out = {}
    for (rec_id, minutes), found in turns.items():
        seconds, _ = scoring.speaker_figures(by_id[rec_id], found)
        out[rec_id, minutes] = {"total": seconds["total"], "wrong": seconds["missed"] + seconds["false_alarm"] + seconds["confusion"],
                                "people": len({who for _, _, who in found})}
    return out


def percent(parts) -> float:
    total = sum(p["total"] for p in parts)
    return 100 * sum(p["wrong"] for p in parts) / total if total else 0.0


def app_run_turns(row, minutes) -> list[tuple]:
    path = runner.run_path(runner.run_dir(), "app", f"w{minutes}", MODELS[row["language"]], row["id"])
    if not path.is_file():
        raise CannotCheck(f"{row['id']} w{minutes}: no saved run of today's app")
    return [tuple(t) for t in json.loads(path.read_text())["turns"]]


def today(rows) -> dict:
    return figures(rows, {(r["id"], m): app_run_turns(r, m) for r in rows for m in WINDOWS})


def write_limits(path: Path, rows) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"margin_points": MARGIN_POINTS, "today": {f"{i}:w{m}": v for (i, m), v in today(rows).items()}}, indent=1) + "\n")
    return path


def read_limits(path: Path) -> dict:
    try:
        saved = json.loads(Path(path).read_text())
        return {"margin_points": float(saved["margin_points"]),
                "today": {(k.rsplit(":w", 1)[0], int(k.rsplit(":w", 1)[1])): {f: v[f] for f in ("total", "wrong", "people")} for k, v in saved["today"].items()}}
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise CannotCheck(f"cannot read the limits in {path}: {type(error).__name__} {error}") from None


def judge(rows, now: dict, limits: dict) -> dict:
    """{"sets": [...], "recordings": [...], "broken": [set keys]}. A set is judged over the recordings replayed, its limit
    pooled from the same recordings' figures of today."""
    before, margin = limits["today"], limits["margin_points"]
    if missing := sorted(f"{i} w{m}" for i, m in now if (i, m) not in before):
        raise CannotCheck(f"the limits have no figures for {', '.join(missing)}")
    line = lambda a, b: {"today": a, "now": b, "over": b > a + margin + 1e-9}
    recordings = [{"id": i, "window": m, **line(percent([before[i, m]]), percent([now[i, m]])), "people_today": before[i, m]["people"],
                   "people": now[i, m]["people"]} for i, m in now]
    home = {r["id"]: r["set"] for r in rows}
    out_sets = []
    for name in SETS:
        for m in WINDOWS:
            keys = [k for k in now if home[k[0]] == name and k[1] == m]
            if keys:
                out_sets.append({"set": name, "window": m, "n": len(keys), **line(percent([before[k] for k in keys]), percent([now[k] for k in keys]))})
    return {"sets": out_sets, "recordings": recordings, "broken": [f"{s['set']}:w{s['window']}" for s in out_sets if s["over"]]}


# ---------------------------------------------------------------- which recordings are needed

def breaks(rows, ids, now: dict, limits: dict) -> bool:
    """Does the test, run on these recordings only, break a limit with these figures?"""
    return bool(judge([r for r in rows if r["id"] in ids], {k: v for k, v in now.items() if k[0] in ids}, limits)["broken"])


def smallest(rows, rules: dict, limits: dict, sizes: dict) -> dict | None:
    """The fewest recordings that still catch every rule of `rules` ({name: figures}); of those, the one with the fewest bytes."""
    ids = [r["id"] for r in rows]
    for k in range(1, len(ids) + 1):
        good = [c for c in itertools.combinations(ids, k) if all(breaks(rows, set(c), now, limits) for now in rules.values())]
        if good:
            best = min(good, key=lambda c: sum(sizes[i] for i in c))
            return {"needed": k, "choices": len(good), "ids": list(best), "bytes": sum(sizes[i] for i in best)}
    return None


def smallest_report(rows, limits: dict, folder=None) -> str:
    windows = load_all(rows, folder=folder)
    rules = {p.stem: figures(rows, join_ts(windows, p)) for p in sorted((HERE / "rules" / "bad").glob("*.ts"))}
    # in a repository: the rounded windows of both lengths and the reference turns
    sizes = {r["id"]: Path(r["rttm"]).stat().st_size + sum(len(json.dumps({"windows": rounded(windows[r["id"], m]), "complete": True},
             separators=(",", ":"))) + 1 for m in WINDOWS) for r in rows}
    out = []
    for name, now in rules.items():
        missed = [r["id"] for r in rows if not breaks(rows, {r["id"]}, now, limits)]
        out.append(f"{name}: caught by {len(rows) - len(missed)} of {len(rows)} recordings alone; not by {', '.join(missed) or 'none'}")
    for label, some in (("all public recordings", rows), ("tune and check only", [r for r in rows if not r["set"].startswith("new-")])):
        best = smallest(some, rules, limits, sizes)
        out.append(f"smallest set from {label}: " + (f"{best['needed']} recording(s), {best['choices']} choices, smallest {', '.join(best['ids'])} "
                   f"({best['bytes']} bytes)" if best else "no set catches every rule"))
    out.append(f"all {len(rows)} recordings: {sum(sizes.values())} bytes")
    return "\n".join(out)


def report(result: dict) -> str:
    out = ["recording                window  today   now    people"]
    for r in result["recordings"]:
        out.append(f"{r['id']:24} w{r['window']:<6} {r['today']:5.1f} {r['now']:6.1f}   {r['people_today']} -> {r['people']}{'   OVER' if r['over'] else ''}")
    out += ["", "set          window  n   today   now"]
    for s in result["sets"]:
        out.append(f"{s['set']:12} w{s['window']:<6} {s['n']:2}  {s['today']:5.1f} {s['now']:6.1f}{'   BROKEN' if s['over'] else ''}")
    over = sum(r["over"] for r in result["recordings"])
    out.append(f"\n{len(result['broken'])} of {len(result['sets'])} set limits broken; {over} of {len(result['recordings'])} recording figures over the margin")
    return "\n".join(out)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--join", type=Path, help="a join module to try in place of the app's")
    ap.add_argument("--csharp", action="store_true", help="also run the server's join and compare every turn")
    ap.add_argument("--limit", type=Path, help="the limits file (default: <run>/results/speaker-test/limits.json)")
    ap.add_argument("--windows", type=Path, help="a folder of <id>-w<minutes>.json files instead of the run's cache")
    ap.add_argument("--only", help="recording ids separated by commas")
    ap.add_argument("--write-limits", type=Path)
    ap.add_argument("--smallest", action="store_true")
    ap.add_argument("--export", type=Path)
    args = ap.parse_args(argv)
    try:
        rows = public_rows(args.only.split(",") if args.only else None)
        if args.write_limits:
            print(write_limits(args.write_limits, rows))
            return 0
        if args.export:
            print(f"{export(rows, args.export, args.windows)} bytes in {args.export}")
            return 0
        limits = read_limits(args.limit or default_limits())
        if args.smallest:
            print(smallest_report(rows, limits, args.windows))
            return 0
        windows = load_all(rows, folder=args.windows)
        turns = join_ts(windows, args.join)
        result = judge(rows, figures(rows, turns), limits)
        print(report(result))
        different = []
        if args.csharp:
            different = differing(turns, join_cs(windows))
            print(f"TypeScript and C#: {len(different)} of {len(turns)} window files differ" + "".join(f"\n  differs: {i} w{m}" for i, m in different))
    except (CannotCheck, runner.ModuleError, sets.NotPrepared, sets.BadRow) as error:
        print(f"cannot check: {error}", file=sys.stderr)
        return 2
    return 1 if result["broken"] or different else 0


if __name__ == "__main__":
    sys.exit(main())
