"""Paths, audio loading and the test set. Nothing here knows about models or scoring."""
import hashlib, json, math, os, time
from functools import lru_cache
from pathlib import Path

import numpy as np
import soundfile as sf

HOME = Path.home()
RUN = Path(os.environ.get("SCR1355_RUN", HOME / "_REPOS/scr-1355-run"))
DATA, RESULTS, CACHE, LOGS = RUN / "data", RUN / "results", RUN / "cache", RUN / "logs"
RUNS = RESULTS / "runs"
REPO = Path(__file__).resolve().parents[2]
# SCR1355_APP names a worktree root whose app source the port checks and ts_driver.mjs load; default is this worktree.
APP = Path(os.environ.get("SCR1355_APP") or REPO) / "src/ScribeWorks.Mobile/src"
PAIRED = Path(os.environ.get("SCR1513_RUN", HOME / "_REPOS/scr-1513-run"))
B861 = HOME / "_REPOS/scr-861-spike-b"
PROOF = HOME / "_REPOS/scr-1128-run/proof"
RATE = 16000


def js_round(x: float) -> int:
    """Math.round: half goes up, unlike Python's round."""
    return math.floor(x + 0.5)


def load_audio(path) -> np.ndarray:
    x, rate = sf.read(path, dtype="float32", always_2d=True)
    if rate != RATE or x.shape[1] != 1:
        raise ValueError(f"{path}: want 16 kHz mono, got {rate} Hz, {x.shape[1]} channels")
    return np.ascontiguousarray(x[:, 0])


@lru_cache(maxsize=None)
def fingerprint(path: str) -> str:
    """First 12 hex digits of the file's sha256: a re-made file with the same id never meets the old cache."""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while block := f.read(1 << 20):
            h.update(block)
    return h.hexdigest()[:12]


def write_json(path: Path, value) -> None:
    """Written beside the target and renamed, so a kill never leaves half a file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False))
    os.replace(tmp, path)


def paired_set() -> dict[str, dict]:
    """The paired meetings (A, B, C, plus the held-out H1602 and H1701 when their wavs exist) in the shape of the other sets' rows: audio, reference, rttm."""
    out = {}
    for name in ("A", "B", "C", "H1602", "H1701"):
        audio = PAIRED / "audio" / f"{name}.wav"
        if not audio.exists():
            continue
        rttm = PAIRED / "reference" / f"{name}.rttm"
        info = sf.info(audio)
        out[name] = {"id": name, "set": "paired", "language": "en", "audio": str(audio), "duration_s": info.frames / info.samplerate,
                     "reference": str(PAIRED / "reference" / f"{name}.json"), "rttm": str(rttm),
                     "speakers": len({t[2] for t in load_rttm(rttm)})}
        if name.startswith("H"):
            out[name]["heldout"] = True
    return out


def testset(path=None) -> dict[str, dict]:
    path = Path(path or DATA / "testset.jsonl")
    rows = [json.loads(line) for line in path.read_text().splitlines() if line.strip()] if path.exists() else []
    return {**{row["id"]: row for row in rows}, **paired_set()}


def load_rttm(path) -> list[tuple[float, float, str]]:
    turns = []
    for line in Path(path).read_text().splitlines():
        p = line.split()
        if p and p[0] == "SPEAKER":
            turns.append((float(p[3]), float(p[3]) + float(p[4]), p[7]))
    return sorted(turns)


def load_now() -> list[float]:
    return [round(v, 2) for v in os.getloadavg()]


class Clock:
    def __enter__(self):
        self.t0 = time.perf_counter()
        return self

    def __exit__(self, *_):
        self.s = time.perf_counter() - self.t0
