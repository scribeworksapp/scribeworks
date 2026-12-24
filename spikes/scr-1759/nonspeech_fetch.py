"""Reads single meetings out of the public AMI shards on Hugging Face (diarizers-community/ami, config sdm, one distant microphone Array1-01,
CC BY 4.0) with HTTP range requests, so no shard is ever stored: only the bytes of one meeting are in memory, and only its quiet clips are kept.

    index() -> {meeting: (shard file, row group)}      reads each shard's footer and the `audio.path` column only
    meeting(name) -> (samples at 16 kHz, turns, speakers)

Every request is retried up to RETRIES times; after that the error is raised with the file name. Nothing here transcribes or scores.
"""
import io
import json
import shutil
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
import soundfile as sf

BASE = "https://huggingface.co/datasets/diarizers-community/ami"
RETRIES = 4
PAUSES = (2, 5, 15, 45)
SHARD_LIMIT_BYTES = 3 * 1024 ** 3  # never hold more than this at once (a meeting is about 100 MB)
MIN_FREE_BYTES = 8 * 1024 ** 3


class NotEnoughSpace(Exception):
    """The drive behind the disk has too little room; nothing was fetched."""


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

        data = _retry(self.name, get)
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


def _file(path: str) -> pq.ParquetFile:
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


def meeting(name: str, where: tuple[str, int]):
    """(mono samples at 16 kHz, turns [(start, end, speaker)], speakers) of one meeting. A row group may hold several meetings; only this one is kept."""
    import soxr
    check_space()
    path, rg = where
    pf = _file(path)
    meta = pf.metadata.row_group(rg)
    if meta.total_byte_size > SHARD_LIMIT_BYTES:
        raise FetchFailed(f"{name}: row group {rg} of {path} is {meta.total_byte_size} bytes, over the limit")
    rows = [r for r in pf.read_row_group(rg).to_pylist() if r["audio"]["path"].split(".")[0] == name]
    if len(rows) != 1:
        raise FetchFailed(f"{name}: row group {rg} of {path} holds it {len(rows)} times")
    r = rows[0]
    x, sr = sf.read(io.BytesIO(r["audio"]["bytes"]), dtype="float32", always_2d=True)
    if x.shape[1] != 1:
        raise ValueError(f"{name}: not mono")
    x = x[:, 0]
    if sr != 16000:
        x = soxr.resample(x, sr, 16000).astype(np.float32)
    turns = sorted(zip(r["timestamps_start"], r["timestamps_end"], r["speakers"]))
    return x, [(float(s), float(e), sp) for s, e, sp in turns], sorted(set(r["speakers"]))
