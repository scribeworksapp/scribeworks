"""K4: runs a recording, or a quiet clip, through the app's own code with a stack of changes, and saves the Run.

    python runner.py <arm> <model> <set or id,id,...> [--window 5] [--people 3] [--speakers-only]
    run(meeting_row, "parakeet", "app")           -> Run, saved in <run>/runs/<arm>-w<minutes>[-p<people>]/<model>/<id>.json
    run_clip(clip_row, "whisper-small", "app")    -> Run, saved in <run>/runs/<arm>-clips/<model>/<clip id>.json

Order of work, as in the app: cut the audio into phrases (the settings of `core.CUT` in spikes/scr-1555, the longest phrase from the
app's `phraseCapMs`), find speaker windows (`finder.find_windows`) and join them with the arm's join module, cut phrases where
the speaker changes, decode each piece through the arm's stack of piece modules (the app's own decode is always innermost; the
first module in the arm's list is the outermost), push the lines through the arm's lines module. Gain, loudness, the join's numbers, the
decode rules and the lines are the app's TypeScript, run by host.mjs; Python cuts, cuts at turns, runs the engine and keeps the files.

Before its first decode a run calls `freeze.check` and then `freeze.record`, and decodes inside `slots.slot()`. A run saved with the
arm's current `arm_hash` and the same `inputs_hash` is read back and nothing runs. `inputs_hash` covers what the arm hash does not:
the app's source, the rule modules (the app's own included), host.mjs, runner.py, engine_pool.py, loader.mjs, the audio file, the model
files (size and a quick hash), the speaker models and the engine. A mismatch decodes again (the decode cache still helps); it is
never a freeze error, because the arm has not changed. Anything made from a reserve set goes under `<run>/reserve/`.

A quiet clip run counts as proof whatever its `from_set`: `run_clip` checks and records in the `new` family (as `new-quiet`), because
the clips decide pass bars and are run after the freeze. Where a clip's files go (the reserve folder or not) follows its `from_set`.

With `people=N` the runner cuts and decodes again, while the app only relabels lines after transcribing. Speaker figures are the
same; lines and words of a `-p<N>` run are not what a person would see on a phone.

K4 fields added by this runner: `raw_lines` hold `language` (the joiner needs it), `speakers_only` (true for a run that stopped after
the speaker join). `pieces[].times` are seconds from the start of the piece, as the DecodedPiece has them. A raw line's `i` is the
index of its piece; `dropped[].raw_line` is that `i`.
"""
import argparse
import ast
import base64
import difflib
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "scr-1355"))
sys.path.insert(0, str(HERE.parent / "scr-1555"))

import common  # noqa: E402
import core  # noqa: E402  (spikes/scr-1555: CUT is the app's cutting settings)
import cutter  # noqa: E402
import engine_pool  # noqa: E402
import finder  # noqa: E402
import freeze  # noqa: E402
import models  # noqa: E402
import sets  # noqa: E402
import slots  # noqa: E402
import speakers  # noqa: E402

RATE = 16000
# What a saved Run depends on besides the arm (see `inputs`). Tests point these at small stand-ins.
APP_SRC = HERE.parents[1] / "src" / "ScribeWorks.Mobile" / "src"
RULES = HERE / "rules"
# What the app-arm rules import is covered with them; an arm's own modules are in the arm hash.
APP_RULES = ("app-join.ts", "app-piece.ts", "app-lines.ts")
OWN_FILES = [HERE / "host.mjs", HERE / "loader.mjs"]
PYTHON_DIRS = [HERE.parent / "scr-1555", HERE.parent / "scr-1355"]  # the order sys.path gives them
PYTHON_START = [HERE / "runner.py", HERE / "engine_pool.py"]
CLIP_SET = "new-quiet"
MODEL_IDS = {"parakeet": "parakeet-tdt-0.6b-int8", "whisper-small": "whisper-small", "thai": "gigaspeech2-thai"}
LANGUAGES = {"parakeet": ("en",), "whisper-small": ("en", "th"), "thai": ("th",)}
OLD_SPEAKERS = Path.home() / "_REPOS" / "scr-1355-run" / "cache" / "speakers"
NODE_ARGS = ["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON"]


class ModuleError(Exception):
    """A module (or the app's code) threw in Node; the message is the one it threw."""


# ---------------------------------------------------------------- Node host

class Host:
    """host.mjs as a child process. One command at a time; decode requests from Node are answered through `serve`."""

    def __init__(self):
        self.process = engine_pool.spawn_child(NODE_ARGS + [HERE / "host.mjs"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        self.n = 0

    def call(self, cmd, serve=None, **args) -> dict:
        self.n += 1
        mine = self.n
        self._send({"cmd": cmd, "id": mine, **args})
        while True:
            line = self.process.stdout.readline()
            if not line:
                code = self.process.wait()
                raise ModuleError(f"the Node host ended (exit {code}) while {cmd} was running")
            answer = json.loads(line)
            if answer["type"] == "error":
                raise ModuleError(answer["error"])
            if answer["type"] == "decode":
                try:
                    reply = {"type": "decoded", "id": answer["id"], **serve(_unpack(answer["samples"]))}
                except Exception as error:
                    self._send({"type": "decoded", "id": answer["id"], "error": f"{type(error).__name__}: {error}"})
                    raise
                self._send(reply)
                continue
            if answer["type"] == cmd and answer["id"] == mine:
                return answer
            raise ModuleError(f"the Node host answered {answer['type']} while {cmd} was running")

    def _send(self, value):
        self.process.stdin.write((json.dumps(value) + "\n").encode())
        self.process.stdin.flush()

    def close(self):
        try:
            self.process.stdin.close()
        finally:
            self.process.wait()
            self.process.stdout.close()


def _pack(x) -> str:
    return base64.b64encode(np.ascontiguousarray(x, np.float32).tobytes()).decode()


def _unpack(text) -> np.ndarray:
    return np.frombuffer(base64.b64decode(text), np.float32)


def phrase_cap_s(model: str, host: Host) -> float:
    """The longest phrase for a model, from the app's own speech/phraseCap.ts."""
    return host.call("cap", modelId=MODEL_IDS[model])["capMs"] / 1000


# ---------------------------------------------------------------- arms and paths

def _spec(entry, base: Path):
    if entry is None:
        return None
    return {"path": str((base / entry["module"]).resolve()), "options": entry.get("options") or {}}


def load_arm(arm, base: Path = HERE) -> dict:
    """The arm file as data, checked by the freeze's own loader."""
    _, data = freeze._load_arm(arm, Path(base))
    return data


def run_dir() -> Path:
    return freeze.run_dir()


def _reserved(set_name: str) -> bool:
    return set_name.startswith("reserve-")


def _root(set_name: str) -> Path:
    if _reserved(set_name) and os.environ.get("SCR1759_RESERVE") != "1":
        raise sets.ReserveLocked(f"{set_name}: the reserve is locked; only the combined run, the preparation tasks and the warm-up set SCR1759_RESERVE=1")
    return run_dir() / "reserve" if _reserved(set_name) else run_dir()


def run_path(root: Path, arm: str, kind: str, model: str, rec_id: str) -> Path:
    return root / "runs" / f"{arm}-{kind}" / model / f"{rec_id}.json"


def _tree_hash(root: Path) -> str:
    h = hashlib.sha256()
    for f in sorted(p for p in Path(root).rglob("*") if p.is_file() and "__pycache__" not in p.parts and "node_modules" not in p.parts):
        h.update(str(f.relative_to(root)).encode() + b"\0" + f.read_bytes() + b"\0")
    return h.hexdigest()


def _digest(files) -> str:
    h = hashlib.sha256()
    for f in sorted(set(files)):
        h.update(f.name.encode() + b"\0" + f.read_bytes() + b"\0")
    return h.hexdigest()


def rule_files() -> list[Path]:
    """The app arm's rule modules and the files of rules/ they import."""
    found, todo = set(), [RULES / n for n in APP_RULES]
    while todo:
        f = todo.pop()
        if f in found:
            continue
        found.add(f)
        for _, spec in freeze._QUOTED_REL.findall(f.read_text()):
            target = Path(os.path.normpath(f.parent / spec))
            if RULES in target.parents:
                hit = freeze._resolve(target)
                if hit is None:
                    raise FileNotFoundError(f"{f} refers to {spec}, which is missing under rules/")
                todo.append(hit.resolve())
    return sorted(found)


def python_files() -> list[Path]:
    """The Python that shapes a run: runner.py, engine_pool.py and every file of spikes/scr-1355 and spikes/scr-1555 they import,
    directly or through each other (any `import` in the file, also inside a function). Found from the source, so it does not depend on
    what else has been imported in this process."""
    found, todo = set(), list(PYTHON_START)
    while todo:
        f = todo.pop()
        if f in found:
            continue
        found.add(f)
        for node in ast.walk(ast.parse(f.read_text())):
            names = [a.name for a in node.names] if isinstance(node, ast.Import) else [node.module] if isinstance(node, ast.ImportFrom) and node.module else []
            for name in names:
                for d in PYTHON_DIRS:
                    if (d / f"{name.split('.')[0]}.py").is_file():
                        todo.append(d / f"{name.split('.')[0]}.py")
                        break
    return sorted(found)


def inputs(audio: str, model: str, engine: str, speaker_models: bool, language: str) -> dict:
    """Everything besides the arm that shapes a Run, each as a hash; `inputs_hash` is the hash of all of them."""
    out = {"app_src": _tree_hash(APP_SRC), "rules": _digest(rule_files()), "node_files": _digest(OWN_FILES), "python": _digest(python_files()),
           "audio": common.fingerprint(str(audio)), "language": language, "engine": engine, "model_files": engine_pool.model_identity(model)}
    if speaker_models:
        out["speaker_models"] = speaker_models_id()
    return out


def inputs_hash(parts: dict) -> str:
    return hashlib.sha256(json.dumps(parts, sort_keys=True).encode()).hexdigest()


def _stored(path: Path, hash_: str, inputs_: str, speakers_only: bool):
    """The saved Run when it was made by this arm's current files and the same inputs (and, for a full run, is a full run)."""
    if not path.is_file():
        return None
    saved = json.loads(path.read_text())
    if saved.get("arm_hash") != hash_ or saved.get("inputs_hash") != inputs_ or (saved.get("speakers_only") and not speakers_only):
        return None
    return saved


# ---------------------------------------------------------------- words in and out of the lines seam

def _words(text: str) -> list[str]:
    """Words for comparing; punctuation and case are ignored, and Thai (no spaces) counts one character as one word."""
    out = []
    for w in re.findall(r"[^\W_]+", text.casefold()):
        out += list(w) if re.search("[฀-๿]", w) else [w]
    return out


def dropped_lines(raw_lines: list[dict], lines: list[dict]) -> list[dict]:
    """The raw lines whose words are not all in the output. `what` is `all` when none of its words made it, `part` when some did.
    The words going in and coming out are lined up as two sequences, so a joined line (every word still there) and a line with its
    punctuation changed are not reported. Lines that came out as they went in are lined up first, whole; only the stretches between
    them are lined up word by word, which keeps a meeting's worth of repeated small words fast."""
    going_in = [_words(line["text"]) for line in raw_lines]
    coming_out = [_words(line["text"]) for line in lines]
    kept = [0] * len(raw_lines)
    by_line = difflib.SequenceMatcher(None, [" ".join(w) for w in going_in], [" ".join(w) for w in coming_out], autojunk=False)
    for tag, a0, a1, b0, b1 in by_line.get_opcodes():
        if tag == "equal":
            for k in range(a0, a1):
                kept[k] = len(going_in[k])
        elif tag in ("replace", "delete"):
            owner = [k for k in range(a0, a1) for _ in going_in[k]]
            flat_in = [w for k in range(a0, a1) for w in going_in[k]]
            flat_out = [w for k in range(b0, b1) for w in coming_out[k]]
            for block in difflib.SequenceMatcher(None, flat_in, flat_out, autojunk=False).get_matching_blocks():
                for at in range(block.a, block.a + block.size):
                    kept[owner[at]] += 1
    return [{"raw_line": raw_lines[k]["i"], "what": "all" if kept[k] == 0 else "part"}
            for k in range(len(raw_lines)) if going_in[k] and kept[k] < len(going_in[k])]


# ---------------------------------------------------------------- the run

def round_ms(x) -> int:
    return common.js_round(x)


def _empty_run(rec_id, model, arm, hash_, parts, engine, window_min, people, base, audio_s) -> dict:
    return {"meeting": rec_id, "model": model, "arm": arm, "arm_hash": hash_, "inputs_hash": inputs_hash(parts), "inputs": parts, "engine": engine, "window_min": window_min,
            "people_asked": people, "code_commit": freeze.src_commit(base), "made_at": datetime.now(timezone.utc).isoformat(),
            "audio_s": audio_s, "decode_s": 0.0, "decoded_samples": 0, "people": 0, "pieces": [], "raw_lines": [], "dropped": [],
            "lines": [], "turns": []}


class _Pieces:
    """Decodes pieces one after the other through the arm's stack and keeps what the Run holds about them."""

    def __init__(self, host, pool, version, model, language):
        self.host, self.pool, self.version, self.model, self.language = host, pool, version, model, language
        self.pieces, self.raw_lines, self.decode_s = [], [], 0.0

    def serve(self, samples):
        out = self.pool.decode(self.version, self.model, self.language, samples)
        self.decode_s += out["seconds"]
        return out

    def add(self, x, a, b, start_ms, end_ms, speaker):
        """`x` are the piece's samples, `a` and `b` where they sit in the recording."""
        answer = self.host.call("piece", serve=self.serve, raw=_pack(x), modelId=MODEL_IDS[self.model], codes=[self.language])
        d, level = answer["piece"], answer["levelDb"]
        i = len(self.pieces)
        self.pieces.append({"i": i, "start": a / RATE, "end": b / RATE, "text": d["text"], "tokens": d["tokens"], "times": d["times"],
                            "durations": d["durations"], "levelDb": level, "speaker": speaker, "decoded_samples": d["decodedSamples"],
                            "notes": d.get("notes") or {}})
        if d["text"]:
            self.raw_lines.append({"i": i, "start": round_ms(start_ms) / 1000, "end": round_ms(end_ms) / 1000, "text": d["text"],
                                   "speaker": speaker, "levelDb": level, "language": d["language"]})

    def finish(self, out: dict, with_speaker: bool) -> dict:
        pushes = []
        for r in self.raw_lines:
            segment = {"startMs": round_ms(r["start"] * 1000), "endMs": round_ms(r["end"] * 1000), "text": r["text"]}
            if r["language"]:
                segment["language"] = r["language"]
            if with_speaker:
                segment["speaker"] = r["speaker"]
            pushes.append({"segment": segment, "levelDb": r["levelDb"]})
        segments = self.host.call("lines", pushes=pushes)["segments"]
        lines = [{"start": s["startMs"] / 1000, "end": s["endMs"] / 1000, "text": s["text"], "speaker": s.get("speaker")} for s in segments]
        out.update({"pieces": self.pieces, "raw_lines": self.raw_lines, "dropped": dropped_lines(self.raw_lines, lines), "lines": lines,
                    "decode_s": self.decode_s, "decoded_samples": sum(p["decoded_samples"] for p in self.pieces)})
        return out


def speaker_models_id() -> str:
    """The speaker models' quick ids as one short name: saved speaker windows are kept under it, so another model never reads them."""
    ids = {role: engine_pool.file_id(p) for role, p in sorted(models.SPEAKER_FILES.items())}
    return hashlib.sha256(json.dumps(ids, sort_keys=True).encode()).hexdigest()[:12]


@contextmanager
def _finder_cache(root: Path):
    """finder.py has its own CACHE; point it at this run's folder (and the speaker models' own subfolder), and put it back after."""
    before, finder.CACHE = finder.CACHE, root / "cache" / f"models-{speaker_models_id()}"
    try:
        yield
    finally:
        finder.CACHE = before


def _windows_cache(root: Path, meeting, minutes) -> Path:
    """Where this recording's speaker windows are saved (under `root`); an older recording's file is copied there first."""
    with _finder_cache(root):
        path = finder.windows_path(meeting, minutes)
    if not path.exists() and not _reserved(meeting["set"]):
        old = OLD_SPEAKERS / path.name
        if old.is_file():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(old.read_bytes())
    return path


def _load_arm_into(host, data, base):
    host.call("load", join=_spec(data["join"], base), piece=[_spec(p, base) for p in data["piece"]], lines=_spec(data["lines"], base))


def run(meeting: dict, model: str, arm: str = "app", window_min: float = 10, people: int | None = None,
        speakers_only: bool = False, base: Path = HERE, pool: engine_pool.EnginePool | None = None, log=print) -> dict:
    """One recording through one arm. `pool` is for tests: an EnginePool with an engine of their own."""
    base = Path(base)
    if meeting["language"] not in LANGUAGES[model]:
        raise ValueError(f"{model} does not take {meeting['language']} ({meeting['id']})")
    root = _root(meeting["set"])
    data = load_arm(arm, base)
    hash_ = freeze.arm_hash(arm, base)
    folder = f"w{window_min:g}" + (f"-p{people}" if people else "")
    path = run_path(root, data["name"], folder, model, meeting["id"])
    parts = inputs(meeting["audio"], model, data["engine"], True, meeting["language"])
    saved = _stored(path, hash_, inputs_hash(parts), speakers_only)
    if saved is not None:
        return saved
    freeze.check(arm, meeting["set"], base)
    freeze.record(arm, meeting["set"], meeting["id"], model, base, inputs_hash(parts))
    host = Host()
    own_pool = pool is None
    try:
        with slots.slot():
            pool = pool or engine_pool.EnginePool(run_dir(), cache_dir=root / "cache")
            x = common.load_audio(meeting["audio"])
            _load_arm_into(host, data, base)
            cap_s = phrase_cap_s(model, host)
            _windows_cache(root, meeting, window_min)
            with _finder_cache(root):
                windows = finder.find_windows(meeting, window_min, lambda: x, log)
            joined = host.call("join", windows=windows, numClusters=people)
            turns = [(t["startMs"], t["endMs"], t["speaker"]) for t in joined["turns"]]
            out = _empty_run(meeting["id"], model, data["name"], hash_, parts, data["engine"], window_min, people, base, len(x) / RATE)
            out["turns"] = [list(t) for t in turns]
            out["people"] = len({t[2] for t in turns})
            if speakers_only:
                out["speakers_only"] = True
                return _finish(out, path)
            decoded = _Pieces(host, pool, data["engine"], model, meeting["language"])
            for p in cutter.phrases_for(x, {**core.CUT, "cap_s": cap_s})[0]:
                spans = speakers.cut_at_turns(p.start_ms, p.end_ms, turns) if turns else [(p.start_ms, p.end_ms)]
                for start, end in spans:
                    first = p.start * cutter.FRAME
                    a, b = (first + common.js_round((ms - p.start_ms) * 16) for ms in (start, end))
                    decoded.add(x[a:b], a, b, start, end, speakers.speaker_of(start, end, turns) if turns else None)
            return _finish(decoded.finish(out, bool(turns)), path)
    finally:
        host.close()
        if own_pool and pool is not None:
            pool.close()


def run_clip(clip: dict, model: str, arm: str = "app", base: Path = HERE, pool: engine_pool.EnginePool | None = None) -> dict:
    """A quiet clip (K11): the whole clip is one piece, with no cutting and no speakers, through the arm's piece and lines modules.
    `clip["language"]` is required (K11). The freeze sees every clip run as proof: `check` and `record` in the `new` family
    (`new-quiet`), whatever the clip's `from_set`. The reserve lock and folder follow `from_set`."""
    base = Path(base)
    if "language" not in clip:
        raise ValueError(f"{clip.get('id', '?')}: a quiet clip needs a language (K11)")
    language = clip["language"]
    if language not in LANGUAGES[model]:
        raise ValueError(f"{model} does not take {language} ({clip['id']})")
    root = _root(clip["from_set"])
    data = load_arm(arm, base)
    hash_ = freeze.arm_hash(arm, base)
    path = run_path(root, data["name"], "clips", model, clip["id"])
    parts = inputs(clip["audio"], model, data["engine"], False, language)
    saved = _stored(path, hash_, inputs_hash(parts), False)
    if saved is not None:
        return saved
    freeze.check(arm, CLIP_SET, base)
    freeze.record(arm, CLIP_SET, clip["id"], model, base, inputs_hash(parts))
    host = Host()
    own_pool = pool is None
    try:
        with slots.slot():
            pool = pool or engine_pool.EnginePool(run_dir(), cache_dir=root / "cache")
            x = common.load_audio(clip["audio"])
            _load_arm_into(host, data, base)
            out = _empty_run(clip["id"], model, data["name"], hash_, parts, data["engine"], None, None, base, len(x) / RATE)
            decoded = _Pieces(host, pool, data["engine"], model, language)
            decoded.add(x, 0, len(x), 0, len(x) / 16, None)
            return _finish(decoded.finish(out, False), path)
    finally:
        host.close()
        if own_pool and pool is not None:
            pool.close()


def _finish(row: dict, path: Path) -> dict:
    common.write_json(path, row)
    return row


def recording(rec_id: str) -> dict:
    """The row of one recording id, asking only for the sets it belongs to (so `tune` ids work before the `new` manifests exist,
    and a reserve id raises ReserveLocked)."""
    homes = [name for name, ids in sets.SETS.items() if rec_id in ids]
    if not homes:
        raise SystemExit(f"{rec_id}: not a set and not a recording of any set")
    return next(r for r in sets.recordings(homes[0]) if r["id"] == rec_id)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("arm")
    ap.add_argument("model", choices=list(MODEL_IDS))
    ap.add_argument("recordings", help="a set name (new-en, tune, ...) or recording ids separated by commas")
    ap.add_argument("--window", type=float, default=10)
    ap.add_argument("--people", type=int)
    ap.add_argument("--speakers-only", action="store_true")
    args = ap.parse_args(argv)
    names = args.recordings.split(",")
    rows = []
    for name in names:
        if name in sets.SETS or name in sets.KINDS:
            rows += sets.recordings(name)
        else:
            rows.append(recording(name))
    for row in rows:
        if row["language"] not in LANGUAGES[args.model]:
            continue
        got = run(row, args.model, args.arm, args.window, args.people, args.speakers_only)
        print(f"{row['id']}: {len(got['pieces'])} pieces, {len(got['lines'])} lines, {got['people']} people, {got['decode_s']:.0f} s decoding", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
