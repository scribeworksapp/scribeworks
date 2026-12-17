"""SCR-1555 detectors: Whisper confidence port over every Whisper piece. Resumable cache in <RUN>/whisper-conf/<meeting>.json.
Run: .venv-ort/bin/python whisper_conf.py A [B ...]   (one process per meeting group, 4 threads each)."""
import json, sys, time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "scr-1355"))
import common, confidence  # noqa: E402

RUN = Path.home() / "_REPOS/scr-1555-run"
DIR = RUN / "whisper-conf"


def path(m):
    return DIR / f"{m}.json"


def load(m):
    return json.loads(path(m).read_text()) if path(m).exists() else {"meeting": m, "pieces": {}, "seconds": 0.0}


def run(m):
    pieces = json.loads((RUN / "pieces" / f"{m}__whisper-small.json").read_text())["pieces"]
    x = common.load_audio(common.paired_set()[m]["audio"])
    d = load(m)
    done = d["pieces"]
    t_last = time.time()
    for k, p in enumerate(pieces):
        if str(k) in done:
            continue
        y = x[p["a"]:p["b"]]
        if p["gain"] is not None:
            y = y * np.float32(p["gain"])
        t = time.time()
        r = confidence.decode_with_conf("whisper-small", y)
        done[str(k)] = {"text": r["text"], "tokens": r["tokens"], "log_probs": [round(v, 4) for v in r["log_probs"]],
                        "same": r["text"].strip() == p["text"].strip(), "s": round(time.time() - t, 2)}
        if time.time() - t_last > 60:
            d["seconds"] = sum(v["s"] for v in done.values())
            common.write_json(path(m), d)
            t_last = time.time()
            print(m, k, len(pieces), flush=True)
    d["seconds"] = sum(v["s"] for v in done.values())
    common.write_json(path(m), d)
    print(m, "done", d["seconds"], flush=True)


if __name__ == "__main__":
    DIR.mkdir(parents=True, exist_ok=True)
    for m in sys.argv[1:]:
        run(m)
