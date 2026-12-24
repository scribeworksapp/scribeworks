"""K10: the listening queue. Lines nobody else can judge go on one private page that Joel listens to.

    import listen
    listen.add("SCR-1756", [{"id": "x1", "meeting": "A", "start": 61.0, "end": 66.5, "question": "Is this line real?",
                             "kind": "short", "text": "...", "clean": "..."}])   # text and clean are optional
    listen.labels("SCR-1756")        # {id: "real" | "made-up" | "cant-tell"}, empty until Joel's answers are imported

    python listen.py build           # build <run>/listen/index.html again
    python listen.py import labels.json   # the file the page's Save answers button downloads
    python listen.py serve [port]    # optional: the same folder on 127.0.0.1 only, for opening from the Windows side

Everything made here sits under `<run>/listen/` (clips, topic files, the page). It holds internal audio and words and never goes in git;
`listen/page.html` is the template and holds none. The page opens straight from disk: no server, no network, no outside script or font.
A clip is the line with CONTEXT_S on each side (kept inside the recording), written as 32-bit float 16 kHz wav, so its samples are the recording's.
"""
import argparse
import functools
import http.server
import json
import re
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sets  # noqa: E402

CONTEXT_S = 2.0
RATE = 16000
LABELS = ("real", "made-up", "cant-tell")
FIELDS = ("id", "meeting", "start", "end", "question", "kind")
OPTIONAL = ("text", "clean")
SAFE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
TEMPLATE = Path(__file__).resolve().parent / "listen" / "page.html"


class BadItem(Exception):
    """An item failed its checks; the message starts with the topic and the item's id."""


class UnknownIds(Exception):
    """An answers file names ids that no topic holds."""


def folder() -> Path:
    return sets.RUN / "listen"


def _topic_path(topic: str) -> Path:
    if not SAFE.match(topic):
        raise BadItem(f"topic {topic!r}: use letters, digits, dot, dash and underscore")
    return folder() / f"{topic}.json"


def _labels_path(topic: str) -> Path:
    _topic_path(topic)
    return folder() / f"{topic}.labels.json"


def _write(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=1) + "\n")
    tmp.replace(path)


def _read(path: Path, default):
    return json.loads(path.read_text()) if path.exists() else default


def find_recording(meeting: str) -> dict:
    """The K1 row of a meeting, looked up by id in the sets table. A reserve meeting raises ReserveLocked as everywhere else."""
    for name, ids in sets.SETS.items():
        if meeting in ids:
            for row in sets.recordings(name):
                if row["id"] == meeting:
                    return row
            raise BadItem(f"{meeting}: in set {name} but not among its rows")
    raise BadItem(f"{meeting}: no such meeting in any set")


def _check(topic: str, item: dict) -> dict:
    name = f"{topic}/{item.get('id', '?')}"
    missing = [f for f in FIELDS if f not in item]
    if missing:
        raise BadItem(f"{name}: missing fields {missing}")
    extra = [k for k in item if k not in FIELDS + OPTIONAL]
    if extra:
        raise BadItem(f"{name}: unknown fields {extra}")
    if not isinstance(item["id"], str) or not SAFE.match(item["id"]):
        raise BadItem(f"{name}: id must be letters, digits, dot, dash or underscore")
    for f in ("start", "end"):
        if isinstance(item[f], bool) or not isinstance(item[f], (int, float)):
            raise BadItem(f"{name}: {f} must be a number of seconds")
    for f in ("meeting", "question", "kind") + OPTIONAL:
        if f in item and item[f] is not None and not isinstance(item[f], str):
            raise BadItem(f"{name}: {f} must be text")
    return item


def find_clip(clip_id: str) -> dict | None:
    """A quiet clip (K11) by id, or None. Read from <run>/data/quiet.jsonl."""
    path = sets.RUN / "data" / "quiet.jsonl"
    if not path.exists():
        return None
    for line in path.read_text().splitlines():
        if line.strip():
            row = json.loads(line)
            if row["id"] == clip_id:
                return row
    return None


def _bounds(topic: str, item: dict) -> tuple[dict, int, int]:
    """Checks the item against its recording and returns the row and the clip's first and last sample."""
    name = f"{topic}/{item['id']}"
    clip = None if item["meeting"] in _known_meetings() else find_clip(item["meeting"])
    if clip is not None:
        return _clip_bounds(name, item, clip)
    row = find_recording(item["meeting"])
    info = sf.info(row["audio"])
    if info.samplerate != RATE or info.channels != 1:
        raise BadItem(f"{name}: {item['meeting']} audio is {info.samplerate} Hz, {info.channels} channels; want 16 kHz mono")
    if not (0 <= item["start"] < item["end"] <= info.frames / RATE):
        raise BadItem(f"{name}: {item['start']}-{item['end']} s is outside {item['meeting']} (0-{info.frames / RATE:.1f} s) or not in order")
    a = max(0, int(round((item["start"] - CONTEXT_S) * RATE)))
    b = min(info.frames, int(round((item["end"] + CONTEXT_S) * RATE)))
    return row, a, b


def _known_meetings() -> set:
    return {m for ids in sets.SETS.values() for m in ids}


def _clip_bounds(name: str, item: dict, clip: dict) -> tuple[dict, int, int]:
    """A quiet clip is played whole; the item's start and end are seconds in the clip."""
    if clip["from_set"].startswith("reserve-"):
        raise BadItem(f"{name}: clip {clip['id']} comes from a locked set")
    info = sf.info(clip["audio"])
    if info.samplerate != RATE or info.channels != 1:
        raise BadItem(f"{name}: clip {clip['id']} audio is {info.samplerate} Hz, {info.channels} channels; want 16 kHz mono")
    if not (0 <= item["start"] < item["end"] <= info.frames / RATE):
        raise BadItem(f"{name}: {item['start']}-{item['end']} s is outside clip {clip['id']} (0-{info.frames / RATE:.1f} s) or not in order")
    return clip, 0, info.frames


def _origin(item: dict) -> str | None:
    clip = None if item["meeting"] in _known_meetings() else find_clip(item["meeting"])
    return f"clip from {clip['from_meeting']} at {_clock(clip['start'])}-{_clock(clip['end'])}" if clip else None


def _cut(topic: str, item: dict, row: dict, a: int, b: int) -> None:
    samples, _ = sf.read(row["audio"], start=a, stop=b, dtype="float32")
    out = folder() / "clips" / topic / f"{item['id']}.wav"
    out.parent.mkdir(parents=True, exist_ok=True)
    sf.write(out, np.ascontiguousarray(samples), RATE, subtype="FLOAT")


def add(topic: str, items: list[dict]) -> Path:
    """Adds items to a topic (an id already there is replaced), cuts their clips and builds the page again. Answers already given stay."""
    path = _topic_path(topic)
    items = [dict(i) for i in items]
    seen = set()
    for item in items:
        _check(topic, item)
        if item["id"] in seen:
            raise BadItem(f"{topic}/{item['id']}: twice in this call")
        seen.add(item["id"])
    cuts = [(item, *_bounds(topic, item)) for item in items]  # every check before any file is written
    for item in items:
        origin = _origin(item)
        if origin:
            item["origin"] = origin
    for item, row, a, b in cuts:
        _cut(topic, item, row, a, b)
    held = {i["id"]: i for i in _read(path, [])}
    held.update({i["id"]: {k: v for k, v in i.items() if v is not None} for i in items})
    _write(path, list(held.values()))
    return build()


def labels(topic: str) -> dict:
    return _read(_labels_path(topic), {})


def _all_topics() -> dict[str, list[dict]]:
    return {p.stem: json.loads(p.read_text()) for p in sorted(folder().glob("*.json")) if not p.name.endswith(".labels.json")}


def _clock(s: float) -> str:
    s = int(s)
    return f"{s // 3600}:{s % 3600 // 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"


def build() -> Path:
    """One page for every topic: <run>/listen/index.html, with the clips beside it."""
    queue, preset = [], {}
    for topic, items in _all_topics().items():
        preset[topic] = labels(topic)
        for i in items:
            queue.append({"topic": topic, "id": i["id"], "meeting": i.get("origin") or i["meeting"], "time": f"{_clock(i['start'])}-{_clock(i['end'])}",
                          "question": i["question"], "kind": i["kind"], "clip": f"clips/{topic}/{i['id']}.wav",
                          "text": i.get("text"), "clean": i.get("clean")})

    def js(value) -> str:  # a script block must not be closed or confused by the data
        return json.dumps(value, ensure_ascii=False).replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")

    page = TEMPLATE.read_text()
    for tag, value in (("QUEUE", queue), ("PRESET", preset), ("SALT", str(folder()))):
        page, n = re.subn(rf"/\*{tag}\*/.*?/\*END\*/", lambda _m, v=value: js(v), page, count=1, flags=re.S)
        if n != 1:
            raise RuntimeError(f"listen/page.html has no /*{tag}*/ slot")
    out = folder() / "index.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page)
    return out


def import_labels(path: str | Path) -> dict[str, int]:
    """Reads the file Save answers downloaded: {topic: {id: label}}. Refuses it, writing nothing, when a topic or id is unknown or a label is not one of LABELS."""
    data = json.loads(Path(path).read_text())
    if not isinstance(data, dict):
        raise UnknownIds(f"{path}: want an object of topics")
    known = {t: {i["id"] for i in items} for t, items in _all_topics().items()}
    problems = []
    for topic, answers in data.items():
        if topic not in known:
            problems.append(f"topic {topic}")
            continue
        if not isinstance(answers, dict):
            problems.append(f"topic {topic}: want an object of ids")
            continue
        for id_, label in answers.items():
            if id_ not in known[topic]:
                problems.append(f"{topic}/{id_}: unknown id")
            elif label not in LABELS:
                problems.append(f"{topic}/{id_}: label {label!r} is not one of {list(LABELS)}")
    if problems:
        raise UnknownIds(f"{path}: refused, nothing imported: " + "; ".join(problems))
    counts = {}
    for topic, answers in data.items():
        merged = labels(topic)
        merged.update(answers)
        _write(_labels_path(topic), merged)
        counts[topic] = len(answers)
    build()
    return counts


SERVED = re.compile(r"^/(index\.html)?$|^/clips/[A-Za-z0-9][A-Za-z0-9._-]*/[A-Za-z0-9][A-Za-z0-9._-]*\.wav$")


class _Handler(http.server.SimpleHTTPRequestHandler):
    """Read-only, and only the page and the clips: no folder listing, no topic or answer files."""

    def _allowed(self) -> bool:
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        if not SERVED.match(path):
            self.send_error(404)
            return False
        if path == "/":
            self.path = "/index.html"
        return True

    def do_GET(self):
        if self._allowed():
            super().do_GET()

    def do_HEAD(self):
        if self._allowed():
            super().do_HEAD()

    do_POST = do_PUT = do_DELETE = do_PATCH = lambda self: self.send_error(405)


def make_server(port: int = 8765) -> http.server.ThreadingHTTPServer:
    return http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(_Handler, directory=str(folder())))


def serve(port: int = 8765) -> None:
    """The page and its clips over http on 127.0.0.1 only. Optional: the page also opens from disk."""
    with make_server(port) as srv:
        print(f"http://localhost:{srv.server_address[1]}/index.html  (127.0.0.1 only; Ctrl-C stops it)", flush=True)
        srv.serve_forever()


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("build")
    sub.add_parser("import").add_argument("file")
    sub.add_parser("serve").add_argument("port", nargs="?", type=int, default=8765)
    a = p.parse_args(argv)
    if a.cmd == "build":
        print(build())
    elif a.cmd == "import":
        print(import_labels(a.file))
    else:
        serve(a.port)
    return 0


if __name__ == "__main__":
    sys.exit(main())
