"""Timing mode: no cache, every run in fresh processes, seconds per stage and per chunk, and peak memory.

`alone`: one process does what the phone does. `both`: the speaker finder and the speech model run at the same time in
two processes, for the slowdown of sharing the processor; memory is then the highest sum of the two.
"""
import json, subprocess, sys, tempfile, time
from pathlib import Path

import psutil

from common import RESULTS, Clock, load_audio, load_now, write_json


def _peak_mb():
    for line in open("/proc/self/status"):
        if line.startswith("VmHWM"):
            return int(line.split()[1]) / 1024


class Stages:
    """Seconds and peak memory of each stage; the kernel's high-water mark is reset between stages."""

    def __init__(self):
        self.done = {}

    def run(self, name, work):
        Path("/proc/self/clear_refs").write_text("5")
        with Clock() as clock:
            value = work()
        self.done[name] = {"seconds": clock.s, "peak_mb": round(_peak_mb()), "load": load_now()}
        return value


def child(part, s, meeting, out):
    """part: alone | speakers | speech. Runs in its own process."""
    import cutter, speakers
    from decoder import decode
    from finder import diarize_window, window_spans
    from models import load_diarizer, load_embedder, load_speech
    from pipeline import transcribe
    if s["decode_level"] or {"engine", "dither", "pad_s", "retry", "phrase_level", "weights"} & set(s):
        raise ValueError("timing mode has no decode level, other engine, dither, padding, retry, phrase level or float weights")
    st, result = Stages(), {}
    x = st.run("read audio", lambda: load_audio(meeting["audio"]))
    turns = []
    if part != "speech":
        diarizer, embedder = st.run("load speaker models", lambda: (load_diarizer(), load_embedder()))
        windows = st.run("find speakers", lambda: [diarize_window(diarizer, embedder, x, i, *span)
                                                   for i, span in enumerate(window_spans(len(x), s["window_min"]))])
        turns = st.run("join", lambda: speakers.join_windows(windows, s["join_threshold"])["turns"])
        result["windows"] = [{k: w[k] for k in ("startMs", "endMs", "diarize_s", "centroid_s")} for w in windows]
        del diarizer, embedder
    if part != "speakers":
        phrases = st.run("cut", lambda: cutter.phrases_for(x, s)[0])
        recognizer = st.run("load speech model", lambda: load_speech(s["model"], meeting["language"]))
        _, pieces, _, _ = st.run("decode", lambda: transcribe(
            s, meeting, phrases, turns, lambda a, b: {**decode(recognizer, s["model"], x[a:b]), "load1": load_now()[0]}))
        # A piece can be decoded once its phrase has closed, not when the piece itself ends.
        result["chunks"] = [{k: p[k] for k in ("start", "end", "seconds", "tokens", "retried", "load1")} for p in pieces]
        result["phrase_ends_ms"] = [[p.start_ms, p.end_ms] for p in phrases]
    Path(out).write_text(json.dumps({"stages": st.done, **result}))


def measure(s, meeting, both=False, log=print):
    if both and s["order"] == "turns":
        raise ValueError("cutting at turns needs the speakers first; use order overlap or token with --both")
    before, started = load_now(), time.time()
    with tempfile.TemporaryDirectory() as d:
        parts = {p: Path(d) / p for p in (("speakers", "speech") if both else ("alone",))}
        work = {p: subprocess.Popen([sys.executable, Path(__file__).with_name("run.py"), "_time", p, json.dumps(s), json.dumps(meeting), out])
                for p, out in parts.items()}
        seen, peak = {p: psutil.Process(c.pid) for p, c in work.items()}, 0
        while any(c.poll() is None for c in work.values()):
            total = 0
            for p in seen.values():
                try:
                    total += p.memory_info().rss
                except psutil.Error:
                    pass
            peak = max(peak, total)
            time.sleep(0.2)
        if any(c.returncode for c in work.values()):
            raise RuntimeError(f"a timed process failed: {[c.returncode for c in work.values()]}")
        result = {p: json.loads(out.read_text()) for p, out in parts.items()}
    after = load_now()
    # One model process at 4 threads adds up to 4 to the load by itself.
    busy = before[0] > 2
    done = {"setting": s, "meeting": meeting["id"], "audio_s": meeting["duration_s"], "mode": "both" if both else "alone",
            "parts": result, "peak_mb": round(peak / 2**20), "load_before": before, "load_after": after,
            "loaded": busy, "started": started}
    from pipeline import tag
    path = RESULTS / "timing" / f"{meeting['id']}__{s['model']}__{tag(s)}__{done['mode']}__{int(started)}.json"
    write_json(path, done)
    log(f"{path}\n  peak {done['peak_mb']} MB, load {before[0]} before, {after[0]} after"
        f"{'  LOADED: not a speed result' if busy else ''}")
    for part, r in result.items():
        for name, v in r["stages"].items():
            log(f"  {part:9} {name:20} {v['seconds']:8.1f} s  peak {v['peak_mb']} MB")
    return done
