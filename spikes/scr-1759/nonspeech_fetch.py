"""Reads single meetings out of the public AMI shards on Hugging Face (diarizers-community/ami, config sdm, one distant microphone Array1-01,
CC BY 4.0) with HTTP range requests, so no shard is ever stored. A row group holds several meetings: it is read once, its wanted meetings are written
to a spill folder as FLAC, and each is deleted when its clips are saved.

    index() -> {meeting: (shard file, row group)}      reads each shard's footer and the `audio.path` column only
    Cache(wanted, where, spill).meeting(name) -> (samples at 16 kHz, turns, speakers); .done(name) deletes its spill files

Every request is retried up to RETRIES times; after that the error is raised with the file name. Nothing here transcribes or scores.
"""
import io
import json
import shutil
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import soundfile as sf

BASE = "https://huggingface.co/datasets/diarizers-community/ami"
RETRIES = 4
PAUSES = (2, 5, 15, 45)
SHARD_LIMIT_BYTES = 3 * 1024 ** 3  # never hold more than this at once (a meeting is about 100 MB)
MIN_FREE_BYTES = 8 * 1024 ** 3
MAX_FETCH_BYTES = 20 * 10 ** 9  # at most this much is fetched in all
_fetched = [0]
_ledger: list = [None]  # a json file that keeps the total across restarts


class NotEnoughSpace(Exception):
    """The drive behind the disk has too little room; nothing was fetched."""


class FetchLimit(Exception):
    """MAX_FETCH_BYTES would be passed; nothing more is fetched."""


class Unusable(Exception):
    """The copy of a meeting is not 16 kHz mono; the message says what it is. Nothing is mixed down or resampled."""


class FetchFailed(Exception):
    """A request failed after all retries; the message names the file."""


def free_bytes(path="/mnt/c") -> int:
    return shutil.disk_usage(path).free


def check_space(path="/mnt/c") -> None:
    if (free := free_bytes(path)) < MIN_FREE_BYTES:
        raise NotEnoughSpace(f"{path}: {free / 1024 ** 3:.1f} GB free, at least {MIN_FREE_BYTES / 1024 ** 3:.0f} GB needed")


def _retry(what: str, fn):
    last = None
    for i in range(RETRIES):
        try:
            return fn()
        except (urllib.error.URLError, OSError, TimeoutError) as e:
            last = e
            time.sleep(PAUSES[i])
    raise FetchFailed(f"{what}: failed {RETRIES} times, last error {type(last).__name__}")


class RangeFile(io.RawIOBase):
    """A read-only file over one URL, read with Range requests (the redirect is resolved once and again after a failure)."""

    def __init__(self, url: str, name: str):
        self.url, self.name, self.pos = url, name, 0
        self.final = None
        self.size = int(_retry(name, lambda: self._head()))

    def _open(self, headers):
        req = urllib.request.Request(self.final or self.url, headers=headers)
        return urllib.request.urlopen(req, timeout=60)

    def _head(self):
        with self._open({"Range": "bytes=0-0"}) as r:
            self.final = r.geturl()
            return r.headers["Content-Range"].split("/")[1]

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = {0: off, 1: self.pos + off, 2: self.size + off}[whence]
        return self.pos

    def read(self, n=-1):
        n = self.size - self.pos if n is None or n < 0 else min(n, self.size - self.pos)
        if n <= 0:
            return b""

        def get():
            try:
                with self._open({"Range": f"bytes={self.pos}-{self.pos + n - 1}"}) as r:
                    return r.read()
            except (urllib.error.URLError, OSError):
                self.final = None  # the signed address may have run out: resolve it again
                raise

        if _fetched[0] + n > MAX_FETCH_BYTES:
            raise FetchLimit(f"{self.name}: {_fetched[0]} bytes fetched, {MAX_FETCH_BYTES} is the most")
        data = _retry(self.name, get)
        _fetched[0] += len(data)
        if _ledger[0] is not None:
            _ledger[0].write_text(json.dumps({"bytes": _fetched[0]}))
        if len(data) != n:
            raise FetchFailed(f"{self.name}: asked for {n} bytes, got {len(data)}")
        self.pos += n
        return data

    def readinto(self, b):
        data = self.read(len(b))
        b[:len(data)] = data
        return len(data)


def shards() -> list[str]:
    def get():
        with urllib.request.urlopen(f"https://huggingface.co/api/datasets/diarizers-community/ami/tree/main/sdm", timeout=60) as r:
            return json.load(r)
    return [f["path"] for f in _retry("shard list", get) if f["path"].endswith(".parquet")]


def _file(path: str):
    import pyarrow.parquet as pq  # only the data venv has it
    return pq.ParquetFile(RangeFile(f"{BASE}/resolve/main/{path}", path), buffer_size=1 << 20)


def index(cache: Path | None = None) -> dict[str, tuple[str, int]]:
    if cache and cache.is_file():
        return {k: tuple(v) for k, v in json.loads(cache.read_text()).items()}
    out = {}
    for path in shards():
        pf = _file(path)
        for rg in range(pf.num_row_groups):
            names = pf.read_row_group(rg, columns=["audio.path"]).column("audio").to_pylist()
            for a in names:
                out[a["path"].split(".")[0]] = (path, rg)
    if cache:
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(out))
    return out


def use_ledger(path: Path) -> None:
    """Keeps the bytes fetched in a file, so a restart does not forget what was read; MAX_FETCH_BYTES counts all of it."""
    _ledger[0] = path
    _fetched[0] = json.loads(path.read_text())["bytes"] if path.is_file() else 0


def fetched_bytes() -> int:
    return _fetched[0]


class Cache:
    """Reads each row group once. The first meeting asked for from a group writes every wanted meeting of that group to `spill` (FLAC, lossless),
    so nothing stays in memory and a restart reads nothing again. `done` deletes a meeting's files."""

    def __init__(self, wanted: list[str], where: dict, spill: Path):
        self.wanted, self.where, self.spill = set(wanted), where, spill

    def _paths(self, name: str) -> tuple[Path, Path]:
        return self.spill / f"{name}.flac", self.spill / f"{name}.json"  # the json is written last: it says the flac is whole

    def meeting(self, name: str):
        """(mono samples at 16 kHz as float32, turns [(start, end, speaker)], speakers) of one meeting."""
        audio, info = self._paths(name)
        if not info.is_file():
            self._read(name)
            _release()  # again, now that the reader and its buffers are gone: 1.5 GB stayed otherwise
        d = json.loads(info.read_text())
        if "unusable" in d:
            raise Unusable(d["unusable"])
        x, _ = sf.read(audio, dtype="float32")
        return x, [tuple(t) for t in d["turns"]], d["speakers"]

    def done(self, name: str) -> None:
        self.wanted.discard(name)
        for p in reversed(self._paths(name)):
            p.unlink(missing_ok=True)

    def clear(self) -> None:
        """Removes what was read ahead and never asked for."""
        shutil.rmtree(self.spill, ignore_errors=True)

    def _read(self, name: str) -> None:
        check_space()
        path, rg = self.where[name]
        pf = _file(path)
        meta = pf.metadata.row_group(rg)
        if meta.total_byte_size > SHARD_LIMIT_BYTES:
            raise FetchFailed(f"{name}: row group {rg} of {path} is {meta.total_byte_size} bytes, over the limit")
        self.spill.mkdir(parents=True, exist_ok=True)
        seen = 0
        for batch in pf.iter_batches(batch_size=1, row_groups=[rg]):  # one meeting at a time: the whole row group in memory passed the build's limit
            m = batch.column("audio").field("path").to_pylist()[0].split(".")[0]
            seen += m == name
            if m in self.wanted | {name} and not self._paths(m)[1].is_file():
                check_space()
                audio, info = self._paths(m)
                try:
                    samples, turns, speakers = _decode(batch.to_pylist()[0])
                except Unusable as e:
                    info.write_text(json.dumps({"unusable": str(e)}))  # raised when this meeting is asked for, not in the middle of another one's read
                else:
                    sf.write(audio, samples, 16000, subtype="PCM_16", format="FLAC")
                    info.write_text(json.dumps({"turns": turns, "speakers": speakers}))
                    del samples
            del batch
            _release()
        if seen != 1:
            raise FetchFailed(f"{name}: row group {rg} of {path} holds it {seen} times")


def _release() -> None:
    """Gives freed memory back to the system. pyarrow keeps freed memory in its own pool, which `malloc_trim` does not reach."""
    import ctypes
    import gc
    gc.collect()
    if "pyarrow" in sys.modules:
        sys.modules["pyarrow"].default_memory_pool().release_unused()
    ctypes.CDLL("libc.so.6").malloc_trim(0)


def _decode(r: dict):
    x, sr = sf.read(io.BytesIO(r["audio"]["bytes"]), dtype="int16", always_2d=True)
    if x.shape[1] != 1 or sr != 16000:
        raise Unusable(f"the copy is not 16 kHz mono: {sr} Hz, {x.shape[1]} channels")
    turns = sorted(zip(r["timestamps_start"], r["timestamps_end"], r["speakers"]))
    return x[:, 0].copy(), [(float(s), float(e), sp) for s, e, sp in turns], sorted(set(r["speakers"]))
