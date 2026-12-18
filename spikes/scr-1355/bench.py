#!/usr/bin/env python3
"""SCR-1570: one speech model on one paired meeting, with no decode cache: agreement with the reference, decode seconds
(real-time factor) and peak memory. A fresh process per (model, meeting), so the memory is that model's alone.

    taskset -c 0-3 /usr/bin/time -v python bench.py run whisper-large-v3-turbo A --out results/bench/x.json
    python bench.py table results/bench            # agreement, RTF and memory over what is there
    python bench.py rtf-rerun                      # prints the command that reruns the speed part only

The cut is today's: the app's cutter on the raw audio, 15 s cap, 300 ms pause, cut at speaker turns (the saved speaker windows).
Only text is compared and only numbers are written: no transcript text leaves this script.
"""
import json, os, resource, subprocess, sys, time
from pathlib import Path

os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
import common
import decoder as decoder_module
import paired
from common import load_now, write_json

MODELS = ("whisper-small", "parakeet", "whisper-large-v3-turbo", "cohere-transcribe-v1", "whisper-large-v3")
MEETINGS = ("A", "B", "C")


class NullCache(decoder_module.Cache):
    """A cache that never answers, so every phrase is decoded and timed."""

    def __init__(self):
        pass

    def get(self, key):
        return None

    def put(self, *args):
        pass


def uptime() -> str:
    return subprocess.run(["uptime"], capture_output=True, text=True).stdout.strip()


def rss_mb() -> float:
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024


def run(model, meeting_id, out):
    import models
    from pipeline import Runner, expand
    meetings = common.testset()
    m = meetings[meeting_id]
    [s] = expand([{"model": model, "meeting": meeting_id, "cut_gain": "none"}], meetings)
    started = {"uptime": uptime(), "load": load_now(), "taskset": subprocess.run(["taskset", "-p", str(os.getpid())], capture_output=True, text=True).stdout.strip()}
    runner = Runner(log=lambda *_: None)
    runner.decoder = decoder_module.Decoder(NullCache())
    load_s = {}
    original = runner.decoder.load

    def timed_load(*a):
        t = time.perf_counter()
        original(*a)
        if "s" not in load_s:  # the first call loads; later calls find the model in place
            load_s["s"] = time.perf_counter() - t
            load_s["rss_after_load_mb"] = rss_mb()

    runner.decoder.load = timed_load
    wall = time.perf_counter()
    done = runner.run(s, m)
    wall = time.perf_counter() - wall
    peak = rss_mb()
    reference = json.loads(Path(m["reference"]).read_text())
    ref_tokens = [t for r in reference for t in paired.tokens(r["text"])]
    hyp_tokens = [t for l in done["lines"] for t in paired.tokens(l["text"])]
    in_ref, in_hyp = paired.matched(ref_tokens, hyp_tokens)
    decode_s = done["loaded_timing"]["decode_s"]
    result = {
        "model": model, "meeting": meeting_id, "threads": models.THREADS, "audio_s": m["duration_s"],
        "ref_tokens": len(ref_tokens), "ref_matched": sum(in_ref), "run_tokens": len(hyp_tokens), "run_matched": sum(in_hyp),
        "agree_ref": sum(in_ref) / len(ref_tokens), "agree_run": sum(in_hyp) / max(1, len(hyp_tokens)),
        "lines": len(done["lines"]), "pieces": done["counts"]["pieces"], "empty_pieces": done["counts"]["empty"],
        "decode_s": decode_s, "rtf": decode_s / m["duration_s"], "load_s": load_s.get("s"),
        "rss_after_load_mb": load_s.get("rss_after_load_mb"), "rss_peak_mb": peak, "wall_s": wall,
        "new_decodes": done["new_decodes"], "start": started, "end": {"uptime": uptime(), "load": load_now()},
        "files_bytes": sum(p.stat().st_size for p in models.FILES[model].values()),
        "sherpa": __import__("sherpa_onnx").__version__,
    }
    write_json(Path(out), result)
    os.sync()
    print(json.dumps({k: v for k, v in result.items() if k not in ("start", "end")}))


def table(folder):
    rows = {}
    for p in sorted(Path(folder).glob("*.json")):
        r = json.loads(p.read_text())
        rows.setdefault(r["model"], {}).setdefault(r["meeting"], []).append((p.name, r))
    for model, by in rows.items():
        print(f"\n{model}")
        tot = [0, 0]
        for mt in MEETINGS:
            for name, r in by.get(mt, []):
                print(f"  {mt} {name}: agree {r['agree_ref']:.2%}  RTF {r['rtf']:.3f}  peak {r['rss_peak_mb']:.0f} MB  load {r['start']['load'][0]}->{r['end']['load'][0]}")
        for mt in MEETINGS:
            if mt in by:
                r = by[mt][0][1]
                tot[0] += r["ref_matched"]; tot[1] += r["ref_tokens"]
        print(f"  pooled (first file per meeting): {tot[0] / max(1, tot[1]):.2%}")


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "run":
        run(sys.argv[2], sys.argv[3], sys.argv[sys.argv.index("--out") + 1])
    elif cmd == "table":
        table(sys.argv[2])
