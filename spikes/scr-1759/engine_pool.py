"""Speech engines for the runner: one recogniser per (engine, model, language), and the decode cache (K4).

    pool = EnginePool(run_dir)            # real engines; EnginePool(run_dir, factory=fake) for tests
    result = pool.decode("1.12.35", "parakeet", "en", samples)

`result` is {text, lang, tokens, times, durations, seconds, decodedSamples}. The cache is `<run_dir>/cache/decodes.sqlite`; its key
is the model and its files, the thread count, the engine version, the options from `models.OPTIONS`, the language and the SHA-256 of the samples, so two processes
can share it and a changed piece never meets an old decode. A decode that is not in the cache needs an engine, and only then is
one loaded. Engine 1.12.35 runs in this process; 1.13.5 runs in its own venv, `<run_dir>/.venv1135`, through `engine.Worker`.

Every child process (this module's workers and the runner's Node host) is started with `spawn_child`, which makes it end when its
parent ends, even when the parent is killed.
"""
import ctypes
import hashlib
import json
import os
import signal
import sqlite3
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scr-1355"))
import engine as worker_engine  # noqa: E402  (spikes/scr-1355, imported and never edited)
import models  # noqa: E402

TODAY = worker_engine.TODAY
OTHER_VENVS = {"1.13.5": ".venv1135"}
_PR_SET_PDEATHSIG = 1


class EngineMissing(Exception):
    """The venv of another sherpa-onnx release is not there; the message holds the command that makes it."""


def spawn_child(command, **kwargs) -> subprocess.Popen:
    """Starts a child that is killed when this process ends, however it ends (the kernel sends SIGKILL when the parent thread
    that started it exits). Call it from the main thread, as the signal follows the thread that forked."""
    parent = os.getpid()

    def die_with_parent():
        libc = ctypes.CDLL("libc.so.6", use_errno=True)
        if libc.prctl(_PR_SET_PDEATHSIG, signal.SIGKILL) != 0:
            os._exit(111)
        if os.getppid() != parent:  # the parent ended before the signal was set
            os._exit(111)

    return subprocess.Popen([str(c) for c in command], preexec_fn=die_with_parent, **kwargs)


class OtherEngine(worker_engine.Worker):
    """`engine.Worker` with the venv path given by the caller, and a child that ends with its parent."""

    def __init__(self, version, model, language, run_dir: Path, weights="int8"):
        venv = Path(run_dir) / OTHER_VENVS[version]
        python = venv / "bin" / "python"
        if not python.is_file():
            raise EngineMissing(
                f"engine {version} needs its own venv at {venv}. Make it with: "
                f"python3 -m venv {venv} && {python} -m pip install sherpa-onnx=={version} numpy soundfile")
        self.process = spawn_child([python, worker_engine.__file__, version, model, language, weights],
                                   stdin=subprocess.PIPE, stdout=subprocess.PIPE)


_IDS: dict = {}


def file_id(path) -> str:
    """A quick identity for a big file: its size and the SHA-256 of its first and last megabyte. Kept for the life of the process."""
    path = Path(path)
    st = path.stat()
    key = (str(path), st.st_size, st.st_mtime_ns)
    if key not in _IDS:
        h = hashlib.sha256(str(st.st_size).encode())
        with open(path, "rb") as f:
            h.update(f.read(1 << 20))
            f.seek(max(0, st.st_size - (1 << 20)))
            h.update(f.read(1 << 20))
        _IDS[key] = h.hexdigest()
    return _IDS[key]


def model_identity(model: str) -> dict:
    """The files of one speech model, as {role: quick id}: part of every decode's cache key."""
    return {role: file_id(path) for role, path in sorted(models.FILES[model].items())}


class RealEngine:
    """One recogniser. `decode(x)` gives the app's result for one piece, whether the first decode hit Whisper's token limit and the
    padded one ran or not; `decodedSamples` counts every sample that went to the engine."""

    def __init__(self, version, model, language, run_dir):
        self.model = model
        if version == TODAY:
            import sherpa_onnx
            if sherpa_onnx.__version__ != TODAY:
                raise SystemExit(f"this venv has sherpa-onnx {sherpa_onnx.__version__}; the app has {TODAY}")
            self.recognizer, self.worker = models.load_speech(model, language), None
        elif version in OTHER_VENVS:
            if model != "parakeet":
                raise ValueError(f"engine {version} is for parakeet only")
            self.recognizer, self.worker = None, OtherEngine(version, model, language, run_dir)
        else:
            raise ValueError(f"unknown engine {version!r}; use {TODAY} or {list(OTHER_VENVS)}")

    def decode(self, x) -> dict:
        import decoder
        x = np.ascontiguousarray(x, np.float32)
        out = self.worker.decode(x) if self.worker else decoder.decode(self.recognizer, self.model, x)
        sent = len(x) + (decoder.padded_length(len(x)) or 0 if out["retried"] else 0)
        return {k: out[k] for k in ("text", "lang", "tokens", "times", "durations", "seconds")} | {"decodedSamples": sent}

    def close(self):
        if self.worker:
            self.worker.close()
        self.recognizer = None


class Cache:
    """SQLite in WAL mode: each decode is its own commit, so a kill loses one at most and two processes can share it."""

    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, timeout=120, isolation_level=None)
        self.db.execute("pragma journal_mode=wal")
        self.db.execute("pragma synchronous=normal")
        self.db.execute("create table if not exists decodes (key text primary key, model text, engine text, language text, "
                        "options text, samples int, result text, at real) without rowid")

    @staticmethod
    def key(engine, model, language, samples) -> tuple[str, str]:
        options = json.dumps(models.OPTIONS[model], sort_keys=True)
        sha = hashlib.sha256(np.ascontiguousarray(samples, np.float32).tobytes()).hexdigest()
        # The model's files and the thread count are part of the key too, as a decode can change with either.
        whole = [model, engine, options, language, sha, models.THREADS, model_identity(model)]
        return hashlib.sha256(json.dumps(whole, sort_keys=True).encode()).hexdigest(), options

    def get(self, key):
        row = self.db.execute("select result from decodes where key = ?", (key,)).fetchone()
        return None if row is None else json.loads(row[0])

    def put(self, key, engine, model, language, options, samples, result):
        self.db.execute("insert or ignore into decodes values (?,?,?,?,?,?,?,?)",
                        (key, model, engine, language, options, samples, json.dumps(result, ensure_ascii=False), time.time()))

    def close(self):
        self.db.close()


class EnginePool:
    def __init__(self, run_dir, factory=None, cache_dir: Path | None = None):
        """`run_dir` is always the run folder itself (the other engine's venv is looked for there, also for the reserve sets);
        `cache_dir` is where `decodes.sqlite` goes, `<run>/reserve/cache` for them."""
        self.run_dir = Path(run_dir)
        self.factory = factory or (lambda engine, model, language: RealEngine(engine, model, language, self.run_dir))
        self.cache = Cache((cache_dir or self.run_dir / "cache") / "decodes.sqlite")
        self.engines: dict[tuple, object] = {}
        self.misses = 0  # decodes that were not in the cache

    def decode(self, engine: str, model: str, language: str, samples) -> dict:
        key, options = self.cache.key(engine, model, language, samples)
        found = self.cache.get(key)
        if found is not None:
            return found
        want = (engine, model, language)
        if want not in self.engines:
            self.close_engines()  # one recogniser at a time: memory is shared
            self.engines[want] = self.factory(*want)
        result = self.engines[want].decode(samples)
        self.cache.put(key, engine, model, language, options, len(samples), result)
        self.misses += 1
        return result

    def close_engines(self):
        for e in self.engines.values():
            e.close()
        self.engines = {}

    def close(self):
        self.close_engines()
        self.cache.close()
