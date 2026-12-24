"""Measures today's app (the arm `app`) on every set, so later tasks share one "before".

    python baseline.py windows            speaker windows, 10 and 5 minutes, for new-en and new-th (no words are decoded after the join)
    python baseline.py decode <model>     10 minute runs of `tune`, `check`, `new-en` and `new-th` with one model (parakeet, thai, whisper-small)
    SCR1759_RESERVE=1 python baseline.py reserve    warm-up of the reserve: decodes and prints only the ids that finished. Nothing is scored.
    python baseline.py build              scores the saved runs, writes <run>/baseline.json and <run>/baseline-<date>.md

What is measured (`plan`): every recording of the sets below, with the models that take its language, at 10 minutes (words and
speakers). The 5 minute windows give speaker figures only, and use `parakeet` (English) or `thai` (Thai): the speakers do not depend
on the model. A run that threw is written to `<run>/baseline-errors.jsonl` (meeting, model, window and the name of the error, never
its message); the other runs go on. `build` names every run that is missing under `failed`; the reserve is never read by `build`.
"""
import argparse
import json
import os
import sys
from datetime import date, datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "scr-1355"))

import common  # noqa: E402
import sets  # noqa: E402

ARM = "app"
WORDS_SETS = ("tune-internal", "tune-en", "tune-th", "check-internal", "check-en", "check-th", "new-en", "new-th")
RESERVE_SETS = ("reserve-en", "reserve-th")
MODELS = {"en": ("parakeet", "whisper-small"), "th": ("thai", "whisper-small")}
SPEAKER_MODEL = {"en": "parakeet", "th": "thai"}


def language_of(set_name: str) -> str:
    """Internal meetings are English; the other sets end in their language."""
    return "en" if set_name.endswith("internal") else set_name.rsplit("-", 1)[-1]


def plan(set_names=WORDS_SETS + ("new-en", "new-th"), windows=(10, 5)) -> list[dict]:
    """What the baseline holds: {set, model, window, speakers_only}. Words and speakers at 10 minutes, speakers only at 5."""
    out = []
    for name in dict.fromkeys(set_names):
        lang = language_of(name)
        for window in windows:
            if window == 10:
                out += [{"set": name, "model": m, "window": 10, "speakers_only": False} for m in MODELS[lang]]
            elif name.startswith(("new-", "reserve-")):
                out.append({"set": name, "model": SPEAKER_MODEL[lang], "window": window, "speakers_only": True})
    return out


def errors_path() -> Path:
    import freeze
    return freeze.run_dir() / "baseline-errors.jsonl"


def _note_error(row, model, window, error) -> None:
    path = errors_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a") as f:
        f.write(json.dumps({"meeting": row["id"], "set": row["set"], "model": model, "window": window, "error": type(error).__name__}) + "\n")


def execute(items, say=lambda text: print(text, flush=True)) -> list[dict]:
    """Runs each plan item for each recording of its set. One that throws is noted and the rest go on. `say` hears finished ids only."""
    import runner
    failed = []
    for item in items:
        for row in sets.recordings(item["set"]):
            try:
                runner.run(row, item["model"], ARM, item["window"], speakers_only=item["speakers_only"], log=lambda *_: None)
            except Exception as error:  # noqa: BLE001  the brief asks for the rest to finish
                _note_error(row, item["model"], item["window"], error)
                failed.append({"meeting": row["id"], **item, "error": type(error).__name__})
                continue
            say(f"{row['id']} {item['model']} w{item['window']}")
    return failed


# ---------------------------------------------------------------- build

def reserve_ids() -> set[str]:
    return set(sets.ids("reserve"))


def reserve_found(data: dict) -> list[str]:
    """Reserve recording ids anywhere in a baseline: as a row, a pooled row or a failed entry."""
    text = json.dumps(data)
    return sorted(i for i in reserve_ids() if f'"{i}"' in text)


def _run_file(root: Path, item, meeting_id: str) -> Path:
    import runner
    folder = f"w{item['window']:g}"
    return runner.run_path(root, ARM, folder, item["model"], meeting_id)


def _known_errors() -> dict:
    path = errors_path()
    out = {}
    if path.is_file():
        for line in path.read_text().splitlines():
            e = json.loads(line)
            out[(e["meeting"], e["model"], e["window"])] = e["error"]
    return out


def build(items=None, root: Path | None = None, rows_of=sets.recordings) -> dict:
    """{rows: {"<set>:<model>:w<min>": {id: Row}}, pooled: {same key: Row}, failed: [...]}. Never reads a reserve set."""
    import scoring
    import freeze
    root = root or freeze.run_dir()
    items = plan() if items is None else items
    known = _known_errors()
    out = {"arm": ARM, "made_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "rows": {}, "pooled": {}, "speakers_only": [],
           "failed": []}
    for item in items:
        if item["set"].startswith("reserve-"):
            raise ValueError("the baseline never scores a reserve set")
        key = f"{item['set']}:{item['model']}:w{item['window']}"
        if item["speakers_only"]:
            out["speakers_only"].append(key)
        rows = {}
        for meeting in rows_of(item["set"]):
            path = _run_file(root, item, meeting["id"])
            if not path.is_file():
                out["failed"].append({"meeting": meeting["id"], "set": item["set"], "model": item["model"], "window": item["window"],
                                      "error": known.get((meeting["id"], item["model"], item["window"]), "no saved run")})
                continue
            rows[meeting["id"]] = scoring.score(meeting, json.loads(path.read_text()))
        out["rows"][key] = rows
        if rows:
            out["pooled"][key] = scoring.pooled(rows.values())
    return out


def table(data: dict) -> str:
    """Markdown: one line per set, model and window; shares are percent, with the number of recordings. Words are not scored at 5 minutes."""
    lines = ["| Set | Model | Window | Recordings | Word error | Speaker error | People found / real |", "|---|---|---|---|---|---|---|"]
    for key, row in data["pooled"].items():
        name, model, window = key.split(":")
        n = len(data["rows"][key])
        words = "-" if key in data["speakers_only"] else f"{row['error'] * 100:.1f}%"
        s = row["speaker"]
        lines.append(f"| {name} | {model} | {window[1:]} min | {n} | {words} | {s['error'] * 100:.1f}% | {s['people_found']} / {s['people_real']} |")
    if data["failed"]:
        lines += ["", "Failed: " + ", ".join(f"{f['meeting']} {f['model']} w{f['window']} ({f['error']})" for f in data["failed"])]
    return "\n".join(lines) + "\n"


def write(data: dict, root: Path | None = None) -> Path:
    import freeze
    root = root or freeze.run_dir()
    if found := reserve_found(data):
        raise ValueError(f"reserve recordings in the baseline: {found}")
    path = root / "baseline.json"
    common.write_json(path, data)
    (root / f"baseline-{date.today().isoformat()}.md").write_text(table(data))
    return path


def print_id(text: str) -> None:
    print(text.split()[0], flush=True)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("command", choices=["windows", "decode", "reserve", "build"])
    ap.add_argument("model", nargs="?", choices=["parakeet", "whisper-small", "thai"])
    args = ap.parse_args(argv)
    if args.command == "windows":
        failed = execute([{"set": name, "model": SPEAKER_MODEL[language_of(name)], "window": w, "speakers_only": True}
                          for name in ("new-en", "new-th") for w in (10, 5)])
    elif args.command == "decode":
        if not args.model:
            ap.error("decode needs a model")
        failed = execute([i for i in plan(windows=(10,)) if i["model"] == args.model])
    elif args.command == "reserve":
        if os.environ.get("SCR1759_RESERVE") != "1":
            raise sets.ReserveLocked("the warm-up needs SCR1759_RESERVE=1")
        failed = execute(plan(RESERVE_SETS, (10,)) + plan(RESERVE_SETS, (5,)), say=print_id)
    else:
        data = build()
        print(write(data), f"{sum(len(v) for v in data['rows'].values())} rows, {len(data['failed'])} failed")
        return 1 if data["failed"] else 0
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
