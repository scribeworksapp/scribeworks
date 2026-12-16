#!/usr/bin/env python3
"""The one command of the SCR-1355 spike. See README.md."""
import argparse, json, os, sys
from pathlib import Path

os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
import common


def say(text):
    import time
    print(f"{time.strftime('%H:%M:%S')} {text}", flush=True)


def meetings_for(args):
    return common.testset(args.testset)


def settings_args(p):
    p.add_argument("meeting")
    p.add_argument("model", choices=["whisper-small", "parakeet", "sensevoice", "thai"])
    p.add_argument("--cap", type=float, default=15, dest="cap_s")
    p.add_argument("--pause", type=int, default=300, dest="pause_ms")
    p.add_argument("--order", choices=["turns", "overlap", "token"], default="turns")
    p.add_argument("--window", type=float, default=10, dest="window_min")
    p.add_argument("--join", type=float, default=0.5, dest="join_threshold")
    p.add_argument("--cut-level", type=float, default=0.06)
    p.add_argument("--decode-level", type=float)
    p.add_argument("--cutter", choices=["app", "silero", "floor"], default="app")
    p.add_argument("--cut-gain", choices=["level", "none"], default="level")
    p.add_argument("--merge-gap", type=int, dest="merge_gap_ms")
    p.add_argument("--engine", default="1.12.35", help="sherpa-onnx release; 1.13.5 for parakeet only")
    p.add_argument("--dither", type=float, help="noise added before decoding, as a standard deviation")
    p.add_argument("--pad", type=float, dest="pad_s", help="seconds of silence after every phrase")
    p.add_argument("--phrase-level", type=float, help="raise each phrase to this level before decoding")
    p.add_argument("--gain-limit", type=float, help="the most phrase-level may raise a phrase")
    p.add_argument("--weights", choices=["int8", "float"], default="int8")
    p.add_argument("--retry", help="thirds@2, halves@2 or pad6@2: how, and the voiced seconds without text that start it")


def one_setting(args, meetings):
    from pipeline import expand
    keys = ("meeting", "model", "cap_s", "pause_ms", "order", "window_min", "join_threshold", "cut_level", "decode_level", "cutter", "cut_gain", "merge_gap_ms", "engine", "dither", "pad_s", "retry", "phrase_level", "gain_limit", "weights")
    found = expand([{k: getattr(args, k) for k in keys}], meetings)
    if not found:
        sys.exit(f"{args.model} doesn't take this meeting's language")
    return found[0]


def main():
    if sys.argv[1:2] == ["_time"]:
        import timing
        part, setting, meeting, out = sys.argv[2:]
        return timing.child(part, json.loads(setting), json.loads(meeting), out)
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--testset", help="default: data/testset.jsonl in the run folder")
    sub = ap.add_subparsers(dest="command", required=True)
    p = sub.add_parser("check", help="the port checks and the scorer's own checks")
    p.add_argument("what", nargs="*", default=["models", "turns", "join", "score", "online", "retry", "level", "cutter"])
    p.add_argument("--paired", action="store_true", help="only what works without SCR-1355's data: models, K4 twin, after verb, scorer, cutter on A")
    p = sub.add_parser("paired-report", help="the paired set: agreement, lines, noise labels, checks, speakers")
    p.add_argument("names", nargs="+")
    p.add_argument("--app", type=Path, help="a worktree root: lines go through its afterDecode.ts first, before and after are printed")
    p.add_argument("--out", type=Path, help="also write the table here")
    settings_args(sub.add_parser("one", help="one setting on one meeting"))
    p = sub.add_parser("queue", help="a JSON list of settings; skips what is done")
    p.add_argument("settings", type=Path)
    p.add_argument("--models", help="comma separated: only these, so two processes can share one list")
    p.add_argument("--sets", help="comma separated: only these sets")
    p.add_argument("--dry", action="store_true", help="list the runs and stop")
    p = sub.add_parser("speakers", help="speaker windows only")
    p.add_argument("--sets", default="en-tune,en-check,th-tune,th-check")
    p.add_argument("--windows", default="10")
    for name, text in (("table", "every setting, pooled over the meetings of a set"), ("compare", "differences from one setting, with 95%% intervals")):
        p = sub.add_parser(name, help=text)
        p.add_argument("--set")
        p.add_argument("--model")
        if name == "compare":
            p.add_argument("--base", default="cap15-p300-turns-w10")
    p = sub.add_parser("cuts", help="how each cutter cuts, with no speech model")
    p.add_argument("--sets", default="en-tune,th-tune")
    p.add_argument("--cap", type=float, default=15)
    p.add_argument("--pause", type=int, default=300)
    p.add_argument("--merge-gap", type=int)
    p = sub.add_parser("show", help="reference and found text side by side")
    p.add_argument("run")
    p.add_argument("--from", type=float, default=0, dest="start")
    p.add_argument("--lines", type=int, default=12)
    sub.add_parser("rescore", help="score the saved lines again after a scorer change")
    p = sub.add_parser("time", help="fresh process, no cache, seconds and memory")
    settings_args(p)
    p.add_argument("--both", action="store_true", help="speaker finder and speech model at the same time")
    args = ap.parse_args()

    if args.command == "paired-report":
        import paired
        return paired.report(args.names, meetings_for(args), app=args.app and args.app.resolve(), out=args.out)
    if args.command == "check":
        import checks
        if args.paired:
            return 0 if checks.run_paired(meetings_for(args)) else 1
        return 0 if checks.run(args.what, meetings_for(args)) else 1
    if args.command in ("table", "compare"):
        import stats
        found = stats.runs(args.model, args.set)
        return stats.print_table(found) if args.command == "table" else stats.print_compare(found, args.base)
    if args.command == "show":
        import show
        return show.show(args.run, meetings_for(args), args.start, args.lines)

    meetings = meetings_for(args)
    if args.command == "cuts":
        import cuts
        return cuts.table([m for m in meetings.values() if m["set"] in args.sets.split(",")], args.cap, args.pause, args.merge_gap)
    if args.command == "rescore":
        from pipeline import rescore
        for path in sorted(common.RUNS.glob("*.json")):
            rescore(path, meetings)
            say(path.stem)
        return
    if args.command == "time":
        import timing
        timing.measure(one_setting(args, meetings), meetings[args.meeting], args.both)
        return
    if args.command == "speakers":
        from finder import find_windows
        from pipeline import Audio
        audio = Audio()
        for m in meetings.values():
            if m["set"] in args.sets.split(","):
                for minutes in args.windows.split(","):
                    find_windows(m, float(minutes), audio.of(m), say)
        return
    import models
    only = ("whisper-small", "speakers") if args.command == "queue" and isinstance(json.loads(args.settings.read_text()), dict) else None
    if not (common.CACHE / "models-verified.json").exists() and not models.verify(say, only):
        sys.exit("a model file doesn't match the app's catalog")
    from pipeline import expand, queue, run_path
    if args.command == "one":
        s = one_setting(args, meetings)
        failed = queue([s], meetings, say)
        if not failed:
            r = json.loads(run_path(s).read_text())
            say(f"{run_path(s)}\n{json.dumps({k: v for k, v in r['score'].items() if k not in ('blocks', 'token_errors', 'near_at')}, indent=1)}\n{json.dumps(r['counts'])}")
        return 1 if failed else 0
    items = json.loads(args.settings.read_text())
    if isinstance(items, dict):  # paired-runs.json: {name: settings}; the phone's transcript is not a decode
        items = [{"model": "whisper-small", "set": "paired", **v} for v in items.values() if "source" not in v]
    settings = expand(items, meetings)
    if args.models:
        settings = [s for s in settings if s["model"] in args.models.split(",")]
    if args.sets:
        settings = [s for s in settings if meetings[s["meeting"]]["set"] in args.sets.split(",")]
    todo = [s for s in settings if not run_path(s).exists()]
    say(f"{len(settings)} runs, {len(settings) - len(todo)} done already")
    if args.dry:
        return print("\n".join(run_path(s).stem for s in todo))
    failed = queue(todo, meetings, say)
    say(f"queue finished, {failed} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
