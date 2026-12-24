"""Two decoding processes at a time. Each slot is a file lock under
<run>/locks/, so a process that dies frees its slot by itself."""
import fcntl
import os
import time
from contextlib import contextmanager
from pathlib import Path

# Memory is 19 GB, shared with other services: two decodes fit, three do not.
SLOTS = 2
POLL_S = 0.2


def _locks_dir() -> Path:
    run = Path(os.environ.get("SCR1759_RUN") or Path.home() / "_REPOS" / "scr-1759-run")
    d = run / "locks"
    d.mkdir(parents=True, exist_ok=True)
    return d


@contextmanager
def slot():
    d = _locks_dir()
    fh = None
    while fh is None:
        for i in range(SLOTS):
            f = open(d / f"slot{i}.lock", "w")
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                fh = f
                break
            except BlockingIOError:
                f.close()
        if fh is None:
            time.sleep(POLL_S)
    try:
        yield
    finally:
        fcntl.flock(fh, fcntl.LOCK_UN)
        fh.close()
