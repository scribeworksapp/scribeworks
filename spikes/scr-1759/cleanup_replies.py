"""K12: makes the clean-up replies the clean-up test judges. Real lines, the server's own prompt, a model on this host, no check.

    python cleanup_replies.py internal    the internal Verbatim replies, repeated from a copy of the SCR-1555 cache
    python cleanup_replies.py run         internal first, then the public jobs; continues where it stopped; ends with "all done"
    python cleanup_replies.py plan        counts only: which jobs have their runs, how many lines each picks

Writes <run>/cleanup/: replies.jsonl (one row per reply, saved as it arrives), pairs.jsonl (K12), counts.json.

The pick (nothing in it looks at a reply or judges a line):
1. A job is picked only when the saved `app` run of every recording of its sets is there for both speech models of the language, so
   the pick cannot depend on which runs happened to finish. Nothing is decoded here.
2. Lines without a letter or a digit are skipped. A line both models heard the same (equal letters and digits, times overlapping) is
   counted once; which model's copy stays is set by the seed.
3. Within a recording the lines are ordered by a hash of the seed and the line's id, the two models in turn. The job takes one line
   from each recording in turn until it has its number. So a smaller job (Verbatim, Polished) holds the first lines of the larger one.

A reply is asked for in parts of about PART_TOKENS tokens: the picked lines of one recording and model, in time order. The server
splits at its own much larger budget; SCR-1555 found this local model echoes or gives one line on large parts. A reply with no
readable line is asked again, ATTEMPTS times in all, then its lines are counted as failed. A line a readable reply leaves out is
counted as missing. `model` in a pair is the speech model; the cleaning model is BACKEND's.

A request may be answered with at most CAP_FACTOR times the tokens of its numbered lines (counted by the model server), and
never less than CAP_FLOOR. A reply that reaches the cap is kept as it is and not asked again: at temperature 0 the same request
gives the same loop. It is marked `finish: length` in replies.jsonl, its readable lines are pairs (named in cut-off.json), its
other lines are counted as cut off, apart from unreadable and missing ones. The server itself sends no limit.
"""
import argparse
import hashlib
import json
import os
import shutil
import signal
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "scr-1355"))
sys.path.insert(0, str(HERE.parent / "scr-1555"))

import common  # noqa: E402
import csharp  # noqa: E402
import freeze  # noqa: E402
import llm  # noqa: E402  (spikes/scr-1555, imported and never edited)
import sets  # noqa: E402

SEED = "SCR-1784"
ARM = "app"
BACKEND = "qwen3b"
PART_TOKENS = 350  # llm_arms.F_PART_TOKENS
ATTEMPTS = llm.ATTEMPTS
CAP_FACTOR = 4
CAP_FLOOR = 512
CONTAINER = "scr3-llm"
BASELINE_UNIT = "scr1759-baseline"
NEED_AVAILABLE_GB = 6
MAX_CONTAINER_GB = 5
RECYCLE_GB = 4.5  # the server keeps a prompt cache of up to 8 GB; a restart between two parts empties it
MEMORY_CHECK_AFTER = 10
IDLE_S = 300

MODELS = {"en": ("parakeet", "whisper-small"), "th": ("thai", "whisper-small")}
INTERNAL_MEETINGS = tuple(sets.ids("tune-internal") + sets.ids("check-internal"))
INTERNAL_SPEECH_MODELS = ("parakeet", "whisper-small")
LOOPBACK = ("127.0.0.1", "localhost", "::1")


def _job(name, mode, set_names, target):
    return {"name": name, "mode": mode, "sets": set_names, "language": set_names[0].rsplit("-", 1)[-1], "target": target}


# Groups in the order they are asked. Within a group the parts of its jobs alternate (English, Thai).
JOB_GROUPS = [
    [_job("new-en-light", "Light", ("new-en",), 750), _job("new-th-light", "Light", ("new-th",), 750)],
    [_job("choose-en-light", "Light", ("tune-en", "check-en"), 300), _job("choose-th-light", "Light", ("tune-th", "check-th"), 300)],
    [_job(f"new-{lang}-{mode.lower()}", mode, (f"new-{lang}",), 200) for mode in ("Verbatim", "Polished") for lang in ("en", "th")],
]
JOBS = [job for group in JOB_GROUPS for job in group]
# Not made, to finish in time: these would be asked after the Thai Light lines of `new`, whose Whisper runs arrive last, so only
# they push the end back. The other reporting and choosing jobs run while those runs are still being made.
CUT = ("new-th-verbatim", "new-th-polished")


class Refused(Exception):
    """Internal lines were about to be sent somewhere other than this host."""


class NotCached(Exception):
    """An internal request is not in the copy of the SCR-1555 cache."""


def out_dir() -> Path:
    return sets.RUN / "cleanup"


# ---------------------------------------------------------------- the pick

def _letters(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKC", text).casefold() if unicodedata.category(c)[0] in "LMN")


def has_word(text: str) -> bool:
    return any(unicodedata.category(c)[0] in "LN" for c in text)


def _rank(*parts) -> str:
    return hashlib.sha256("|".join([SEED, *map(str, parts)]).encode()).hexdigest()


def saved_run(meeting: str, model: str) -> dict | None:
    """The baseline's saved `app` run, or None when it is not there (or was made with another app arm, or stopped early)."""
    path = sets.RUN / "runs" / f"{ARM}-w10" / model / f"{meeting}.json"
    if not path.is_file():
        return None
    run = json.loads(path.read_text(encoding="utf-8"))
    if run["arm_hash"] != freeze.arm_hash(ARM) or run.get("speakers_only"):
        return None
    return run


def missing_runs(job: dict, load=saved_run) -> list[str]:
    return [f"{meeting}:{model}" for s in job["sets"] for meeting in sets.ids(s) for model in MODELS[job["language"]]
            if load(meeting, model) is None]


def candidates(job: dict, load=saved_run) -> dict[str, list[dict]]:
    """{meeting: its lines in pick order}."""
    out = {}
    for set_name in job["sets"]:
        for meeting in sets.ids(set_name):
            by_model = {}
            for model in MODELS[job["language"]]:
                by_model[model] = [
                    {"meeting": meeting, "set": set_name, "language": job["language"], "model": model, "index": i,
                     "start": line["start"], "end": line["end"], "text": line["text"]}
                    for i, line in enumerate(load(meeting, model)["lines"]) if has_word(line["text"])]
            first, second = MODELS[job["language"]]
            dropped = set()
            for a in by_model[first]:
                for b in by_model[second]:
                    if (second, b["index"]) in dropped or a["start"] >= b["end"] or b["start"] >= a["end"]:
                        continue
                    if _letters(a["text"]) == _letters(b["text"]):
                        keep_first = int(_rank("same", meeting, a["index"], b["index"]), 16) % 2 == 0
                        dropped.add((second, b["index"]) if keep_first else (first, a["index"]))
                        break
            queues = [sorted((x for x in by_model[m] if (m, x["index"]) not in dropped),
                             key=lambda x: _rank(meeting, x["model"], x["index"]))
                      for m in sorted(MODELS[job["language"]], key=lambda m: _rank("first", meeting, m))]
            out[meeting] = _in_turn(queues)
    return out


def _in_turn(queues: list[list]) -> list:
    out = []
    for i in range(max((len(q) for q in queues), default=0)):
        out += [q[i] for q in queues if i < len(q)]
    return out


def pick(job: dict, load=saved_run) -> list[dict]:
    return _in_turn(list(candidates(job, load).values()))[: job["target"]]


def parts_of(job: dict, lines: list[dict]) -> list[dict]:
    """The requests of a job without their messages, in an order that spreads the recordings over the whole job."""
    groups = {}
    for line in lines:
        groups.setdefault((line["set"], line["meeting"], line["model"]), []).append(line)
    out = []
    for (set_name, meeting, model), group in groups.items():
        by_index = {x["index"]: x for x in sorted(group, key=lambda x: x["index"])}
        for segs in llm.split_parts([(i, x["text"]) for i, x in by_index.items()], PART_TOKENS):
            out.append({"job": job["name"], "set": set_name, "meeting": meeting, "model": model, "mode": job["mode"],
                        "language": job["language"], "lines": [by_index[i] for i, _ in segs]})
    return sorted(out, key=lambda p: _rank("part", p["job"], p["meeting"], p["model"], p["lines"][0]["index"]))


def add_messages(parts: list[dict], prompt=csharp.prompt) -> None:
    """The messages of each part from the server's own CleanupPrompt (K7), and the key its replies are saved under."""
    asked = [{"id": i, "mode": p["mode"], "lines": [{"index": x["index"], "text": x["text"]} for x in p["lines"]]}
             for i, p in enumerate(parts)]
    answers = {a["id"]: a["messages"] for a in prompt(asked)}
    for i, part in enumerate(parts):
        part["messages"] = answers[i]
        part["key"] = hashlib.sha256(json.dumps(
            [BACKEND, part["set"], part["meeting"], part["model"], part["mode"], answers[i]], sort_keys=True).encode()).hexdigest()


# ---------------------------------------------------------------- asking

class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def _post(url: str, body: dict, meetings: list[str]) -> dict:
    """One call, never through a proxy or a redirect. Internal meetings go to this host or nowhere."""
    if not meetings:
        raise Refused("a request must name its meetings")
    if set(meetings) & set(INTERNAL_MEETINGS) and urlsplit(url).hostname not in LOOPBACK:
        raise Refused(f"internal meetings {sorted(set(meetings) & set(INTERNAL_MEETINGS))} stay on this host")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect)
    request = urllib.request.Request(url, json.dumps(body).encode(), {"content-type": "application/json"})
    with opener.open(request, timeout=7200) as reply:
        return json.load(reply)


def send(url: str, messages: list[dict], meetings: list[str], max_tokens: int) -> tuple[str, str]:
    """One chat call: (the reply, why it ended: "stop", or "length" at max_tokens)."""
    body = {"model": llm.BACKENDS[BACKEND]["model"], "temperature": 0, "max_tokens": max_tokens, "messages": messages}
    choice = _post(url, body, meetings)["choices"][0]
    return choice["message"]["content"] or "", choice["finish_reason"]


def cap_for(url: str, messages: list[dict], meetings: list[str]) -> int:
    """The most tokens a reply may have, from the server's own count of the numbered lines' tokens."""
    tokens = _post(url.split("/v1/")[0] + "/tokenize", {"content": messages[-1]["content"]}, meetings)["tokens"]
    return max(CAP_FLOOR, CAP_FACTOR * len(tokens))


def read_rows(path: Path) -> list[dict]:
    """The saved rows. A last line without its newline is a write that was cut off; it is removed and asked again."""
    if not path.exists():
        return []
    data = path.read_bytes()
    whole = data[: data.rfind(b"\n") + 1]
    if len(whole) != len(data):
        os.truncate(path, len(whole))
    return [json.loads(line) for line in whole.decode().splitlines()]


def append_row(path: Path, row: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")
        f.flush()
        os.fsync(f.fileno())


def readable(reply: str, part: dict) -> dict[int, str]:
    return llm.parse_lines(reply, {x["index"] for x in part["lines"]})[0]


def cut_off(row: dict) -> bool:
    return row.get("finish") == "length"  # rows saved before there was a cap have no `finish`


def settled(part: dict, rows: list[dict]) -> bool:
    mine = [r for r in rows if r["key"] == part["key"]]
    return len(mine) >= ATTEMPTS or any(cut_off(r) or readable(r["reply"], part) for r in mine)


def ask_part(part: dict, rows: list[dict], path: Path, ask, url: str, cap) -> int:
    """Asks until the part is settled, saving every reply. Returns how many replies were asked for."""
    asked = 0
    while not settled(part, rows):
        start = time.time()
        limit = cap(url, part["messages"], [part["meeting"]])
        reply, finish = ask(url, part["messages"], [part["meeting"]], limit)
        row = {"key": part["key"], "job": part["job"], "meeting": part["meeting"], "model": part["model"], "mode": part["mode"],
               "attempt": sum(r["key"] == part["key"] for r in rows), "reply": reply, "finish": finish, "max_tokens": limit,
               "seconds": round(time.time() - start, 1)}
        append_row(path, row)
        rows.append(row)
        asked += 1
    return asked


# ---------------------------------------------------------------- pairs and counts

def pair(line: dict, mode: str, clean: str) -> dict:
    return {"id": f"{line['set']}:{line['meeting']}:{line['model']}:{mode}:{line['index']}", "meeting": line["meeting"],
            "set": line["set"], "language": line["language"], "mode": mode, "model": line["model"], "raw": line["text"],
            "clean": clean}


def results(parts: list[dict], rows: list[dict]) -> tuple[list[dict], list[dict], list[dict]]:
    """(pairs, one tally row per line, one tally row per part). A line's state is paired, missing, failed, cut_off or pending;
    a paired line from a reply that was cut off has `cut` set."""
    by_key = {}
    for r in rows:
        by_key.setdefault(r["key"], []).append(r)
    pairs, lines, tallies = [], [], []
    for part in parts:
        got, unreadable, cut, mine = {}, 0, False, by_key.get(part["key"], [])
        for r in mine:
            found = readable(r["reply"], part)
            if cut_off(r):
                got, cut = found, True
                break
            if found:
                got = found
                break
            unreadable += 1
        gave_up = not got and not cut and len(mine) >= ATTEMPTS
        label = {k: part[k] for k in ("job", "set", "language", "mode", "model", "meeting")}
        for line in part["lines"]:
            if line["index"] in got:
                state = "paired"
                pairs.append(pair(line, part["mode"], got[line["index"]]))
                if cut:
                    lines.append({**label, "state": state, "cut": pairs[-1]["id"]})
                    continue
            else:
                state = "cut_off" if cut else "missing" if got else "failed" if gave_up else "pending"
            lines.append({**label, "state": state})
        tallies.append({**label, "replies": len(mine), "unreadable": unreadable, "failed": gave_up, "cut": cut})
    return pairs, lines, tallies


def counts(lines: list[dict], tallies: list[dict], not_ready: dict[str, list[str]]) -> dict:
    states = ("paired", "missing", "failed", "cut_off", "pending")
    jobs = {}
    for job in JOBS + [{"name": "internal", "target": None}]:
        mine = [x for x in lines if x["job"] == job["name"]]
        jobs[job["name"]] = {"target": job["target"], "picked": len(mine), **{s: sum(x["state"] == s for x in mine) for s in states},
                             "shortfall": None if job["target"] is None else job["target"] - len(mine),
                             "runs_missing": not_ready.get(job["name"], []), "cut": job["name"] in CUT}
    by = {}
    for x in lines:
        key = (x["job"], x["language"], x["mode"], x["model"], x["meeting"])
        row = by.setdefault(key, dict.fromkeys(("picked", *states, "replies", "unreadable", "failed_parts", "cut_off_replies"), 0))
        row["picked"] += 1
        row[x["state"]] += 1
    for t in tallies:
        row = by[(t["job"], t["language"], t["mode"], t["model"], t["meeting"])]
        row["replies"] += t["replies"]
        row["unreadable"] += t["unreadable"]
        row["failed_parts"] += t["failed"]
        row["cut_off_replies"] += t.get("cut", False)
    return {"cleaner": llm.BACKENDS[BACKEND]["model"], "part_tokens": PART_TOKENS, "seed": SEED, "jobs": jobs,
            "rows": [dict(zip(("job", "language", "mode", "model", "meeting"), k), **v) for k, v in sorted(by.items())]}


def write_outputs(parts: list[dict], rows: list[dict], internal: tuple, not_ready: dict, folder: Path) -> None:
    pairs, lines, tallies = results(parts, rows)
    in_pairs, in_lines, in_tallies = internal
    folder.mkdir(parents=True, exist_ok=True)
    tmp = folder / "pairs.jsonl.tmp"
    tmp.write_text("".join(json.dumps(p, ensure_ascii=False) + "\n" for p in in_pairs + pairs), encoding="utf-8")
    os.replace(tmp, folder / "pairs.jsonl")
    common.write_json(folder / "counts.json", counts(in_lines + lines, in_tallies + tallies, not_ready))
    common.write_json(folder / "cut-off.json", [x["cut"] for x in lines if "cut" in x])


# ---------------------------------------------------------------- internal: repeated from the saved cache

def internal_replies(source: Path, folder: Path) -> tuple:
    """The `control` run of llm_arms.py again, answered only by a copy of its cache. Returns what `results` returns."""
    folder.mkdir(parents=True, exist_ok=True)
    cache = folder / "llm-cache-1555.sqlite"
    shutil.copyfile(source / "llm-cache.sqlite", cache)
    old_cache, old_url = llm.CACHE, llm.BACKENDS[BACKEND]["url"]
    llm.CACHE, llm.BACKENDS[BACKEND]["url"] = cache, "cache-only:"  # not an address: a request not in the cache cannot be sent
    try:
        pairs, lines, tallies = [], [], []
        for meeting in INTERNAL_MEETINGS:
            set_name = "tune-internal" if meeting in sets.ids("tune-internal") else "check-internal"
            for model in INTERNAL_SPEECH_MODELS:
                pieces = json.loads((source / "pieces" / f"{meeting}__{model}.json").read_text())["pieces"]
                segs = [(i, p["text"]) for i, p in enumerate(pieces) if p["text"].strip()]
                for n, part in enumerate(llm.split_parts(segs, llm.budget(BACKEND, llm.VERBATIM_SYSTEM))):
                    user = "\n".join(f"[{i}] {llm.one_line(t)}" for i, t in part)
                    got, replies, unreadable = {}, 0, 0
                    while not got and replies < ATTEMPTS:
                        try:
                            reply = llm.complete(BACKEND, llm.VERBATIM_SYSTEM, user)
                        except urllib.error.URLError:  # urllib cannot open the non-address: the request was not in the cache
                            raise NotCached(f"{meeting} {model} part {n} ({len(part)} lines) is not in the cache") from None
                        got = llm.parse_lines(reply, {i for i, _ in part})[0]
                        replies += 1
                        unreadable += not got
                    label = {"job": "internal", "set": set_name, "language": "en", "mode": "Verbatim", "model": model, "meeting": meeting}
                    for i, text in part:
                        if i in got:
                            pairs.append(pair({**label, "index": i, "text": text}, "Verbatim", got[i]))
                        lines.append({**label, "state": "paired" if i in got else "missing" if got else "failed"})
                    tallies.append({**label, "replies": replies, "unreadable": unreadable, "failed": not got})
        return pairs, lines, tallies
    finally:
        llm.CACHE, llm.BACKENDS[BACKEND]["url"] = old_cache, old_url


# ---------------------------------------------------------------- the container

def _sh(*args) -> str:
    return subprocess.run(args, capture_output=True, text=True, timeout=120, check=True).stdout.strip()


def available_gb() -> float:
    for line in Path("/proc/meminfo").read_text().splitlines():
        if line.startswith("MemAvailable:"):
            return int(line.split()[1]) / 1024 / 1024
    raise RuntimeError("no MemAvailable in /proc/meminfo")


def container_gb() -> float:
    used = _sh("docker", "stats", "--no-stream", "--format", "{{.MemUsage}}", CONTAINER).split("/")[0].strip()
    for unit, size in (("GiB", 1.0), ("MiB", 1 / 1024), ("KiB", 1 / 1024 / 1024)):
        if used.endswith(unit):
            return float(used[: -len(unit)]) * size
    raise RuntimeError(f"cannot read the container's memory: {used}")


class Container:
    """scr3-llm, started only while there is something to ask. The marker file says this job started it, also after a restart."""

    def __init__(self, folder: Path):
        self.marker = folder / "started-container"

    def running(self) -> bool:
        return _sh("docker", "inspect", "-f", "{{.State.Running}}", CONTAINER) == "true"

    def start(self):
        if not self.running():
            while available_gb() < NEED_AVAILABLE_GB:
                print(f"waiting: {available_gb():.1f} GB available, need {NEED_AVAILABLE_GB}", flush=True)
                time.sleep(IDLE_S)
            self.marker.touch()
            _sh("docker", "start", CONTAINER)
            print(f"started {CONTAINER}, {available_gb():.1f} GB was available", flush=True)
        health = llm.BACKENDS[BACKEND]["url"].split("/v1/")[0] + "/health"
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        for _ in range(120):
            try:
                with opener.open(health, timeout=5):
                    return
            except OSError:  # not listening yet, or 503 while the model loads
                time.sleep(2)
        raise RuntimeError(f"{CONTAINER} did not become ready")

    def stop(self):
        if self.marker.exists():
            _sh("docker", "stop", CONTAINER)
            self.marker.unlink()
            print(f"stopped {CONTAINER}", flush=True)


def keep_small(container, used_gb: float, say) -> None:
    """Stops the container between two parts when it has grown; the next part starts it again, with an empty cache."""
    if used_gb > RECYCLE_GB:
        say(f"{CONTAINER} uses {used_gb:.2f} GB, over {RECYCLE_GB}: restarting it")
        container.stop()


def baseline_active() -> bool:
    return subprocess.run(["systemctl", "--user", "is-active", "--quiet", BASELINE_UNIT], timeout=60).returncode == 0


# ---------------------------------------------------------------- the job

def run_jobs(folder: Path, internal: tuple, *, ask=send, cap=cap_for, url=None, load=saved_run, prompt=csharp.prompt,
             more_coming=baseline_active, wait=lambda: time.sleep(IDLE_S), before=lambda: None, idle=lambda: None,
             after=lambda asked: None, say=lambda text: print(text, flush=True)) -> None:
    """Works through JOB_GROUPS. After every part it looks again, so a group whose runs have just arrived goes first."""
    url = url or llm.BACKENDS[BACKEND]["url"]
    path = folder / "replies.jsonl"
    rows = read_rows(path)
    planned: dict[str, list[dict]] = {}
    asked = 0
    while True:
        not_ready = {}
        for job in JOBS:
            if job["name"] in planned or job["name"] in CUT:
                continue
            absent = missing_runs(job, load)
            if absent:
                not_ready[job["name"]] = absent
                continue
            parts = parts_of(job, pick(job, load))
            add_messages(parts, prompt)
            planned[job["name"]] = parts
            say(f"picked {job['name']}: {sum(len(p['lines']) for p in parts)} lines in {len(parts)} parts")
        everything = [p for job in JOBS for p in planned.get(job["name"], [])]
        write_outputs(everything, rows, internal, not_ready, folder)
        queue = []
        for group in JOB_GROUPS:  # in turn first, then filtered, so a job that arrives late catches up
            queue = [p for p in _in_turn([planned.get(j["name"], []) for j in group]) if not settled(p, rows)]
            if queue:
                break
        if queue:
            before()
            part = queue[0]
            start = time.time()
            n = ask_part(part, rows, path, ask, url, cap)
            asked += n
            say(f"{part['job']} {part['meeting']} {part['model']}: {len(part['lines'])} lines, {n} replies, "
                f"{time.time() - start:.0f} s, {len(queue) - 1} parts left in this group"
                + (f", CUT OFF at {rows[-1]['max_tokens']} tokens" if n and cut_off(rows[-1]) else ""))
            after(asked)
            continue
        if not not_ready:
            return
        if not more_coming():
            say(f"no more runs are coming; not picked: {', '.join(sorted(not_ready))}")
            return
        idle()
        say(f"waiting for runs of: {', '.join(sorted(not_ready))}")
        wait()


def _run_on_host():
    folder = out_dir()
    internal = internal_replies(llm.RUN, folder)
    say = lambda text: print(f"{time.strftime('%H:%M:%S')} {text}", flush=True)
    say(f"internal: {len(internal[0])} pairs from the cache")
    container = Container(folder)
    checked = False

    def after(asked):
        nonlocal checked
        if not checked and asked >= MEMORY_CHECK_AFTER:
            used = container_gb()
            say(f"{CONTAINER} uses {used:.2f} GB after {asked} replies")
            if used > MAX_CONTAINER_GB:
                raise RuntimeError(f"{CONTAINER} uses {used:.2f} GB, over {MAX_CONTAINER_GB}")
            checked = True
        keep_small(container, container_gb(), say)

    def stopped(*_):
        signal.signal(signal.SIGTERM, signal.SIG_IGN)  # systemd signals again while the container is being stopped
        sys.exit(143)

    signal.signal(signal.SIGTERM, stopped)
    try:
        run_jobs(folder, internal, before=container.start, idle=container.stop, after=after, say=say)
        if checked:
            say(f"{CONTAINER} used {container_gb():.2f} GB at the end" if container.running() else f"{CONTAINER} already stopped")
    finally:
        container.stop()
    print("all done", flush=True)


def _plan():
    for job in JOBS:
        if job["name"] in CUT:
            print(f"{job['name']}: cut")
            continue
        absent = missing_runs(job)
        if absent:
            print(f"{job['name']}: {len(absent)} runs missing")
            continue
        have = sum(map(len, candidates(job).values()))
        picked = pick(job)
        parts = parts_of(job, picked)
        print(f"{job['name']}: {have} lines to pick from, {len(picked)} of {job['target']} picked, {len(parts)} parts, "
              f"{sum(len(x['text']) for x in picked)} characters")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("command", choices=("internal", "run", "plan"))
    command = parser.parse_args().command
    if command == "run":
        _run_on_host()
    elif command == "plan":
        _plan()
    else:
        got = internal_replies(llm.RUN, out_dir())
        print(json.dumps(counts(got[1], got[2], {})["jobs"]["internal"]))
