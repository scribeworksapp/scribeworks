"""Timing mode: no decode cache, every part in a fresh process, seconds per stage and per chunk, and peak memory.

  speakers   the speaker finder on every window. Like the app, the models are loaded again for each window, and the one that
             makes the voice vectors only once the finder is gone.
  speech     the speech model on every phrase, at all of a run's settings. Speaker turns come from the saved windows.
  both       the two at the same time, for what sharing the processor costs each, and the memory of both loaded.

What only this harness does is kept out of the numbers: the recording is cut into phrases in a process of its own, samples are
read from the file a piece at a time, and the memory Python and its libraries hold before any model is loaded is taken off.
  timing.py list    the runs of timing_runs.json and which are done
  timing.py run N   one of them (timing_plan.sh does all, when the machine is quiet)
`run.py time` works as before: alone is the speakers and then the speech, each in its own process; --both is the two at once.

While a run works, the processor time used by everything else is sampled. A run is `loaded`, and not a speed result, when the
load was over 2 before it, or other work took more than OUTSIDE_CORES cores for a minute.
"""
import json, os, subprocess, sys, tempfile, time
from pathlib import Path

import numpy as np
import psutil
import soundfile as sf

from common import RATE, RESULTS, Clock, load_audio, load_now, write_json

OUTSIDE_CORES = 1.0
EVERY_S = 5  # between samples of the processor


def _status_mb(field):
    for line in open("/proc/self/status"):
        if line.startswith(field):
            return int(line.split()[1]) / 1024


class Samples:
    """The recording as the phone has it: on disk, read a piece at a time, the same floats load_audio gives."""

    def __init__(self, path):
        self.path, self.length = path, sf.info(path).frames

    def __len__(self):
        return self.length

    def __getitem__(self, piece):
        a, b, _ = piece.indices(self.length)
        return sf.read(self.path, start=a, stop=b, dtype="float32")[0]


class NoCache:
    key = staticmethod(lambda *parts: None)

    def get(self, key):
        return None

    def put(self, *_):
        pass


class OnUse:
    """A model loaded at its first use, with the seconds that took."""

    def __init__(self, load, first=lambda: None):
        self.load, self.first, self.model, self.seconds = load, first, None, 0.0

    def __getattr__(self, name):
        if self.model is None:
            self.first()
            with Clock() as clock:
                self.model = self.load()
            self.seconds = clock.s
        return getattr(self.model, name)

    def release(self):
        self.model = None


class Stages:
    """Seconds and peak memory of each stage; the kernel's high-water mark is reset between stages."""

    def __init__(self):
        self.own_mb, self.done = _status_mb("VmRSS"), {}

    def run(self, name, work):
        Path("/proc/self/clear_refs").write_text("5")
        with Clock() as clock:
            value = work()
        self.done[name] = {"seconds": clock.s, "peak_mb": round(_status_mb("VmHWM") - self.own_mb)}
        return value


def closing_times(raw, merged, cap_s, gap_ms):
    """When the cutter lets go of each merged phrase, in ms. `raw`: the phrases before merging.
    A phrase ended by the cap is let go when the cap is reached: only then does the cutter look back for the quietest point. A
    merged one waits for the gap to run out, or, when the next phrase starts in time, until that phrase makes the whole too long."""
    cap_ms = cap_s * 1000
    let_go = [p.start_ms + cap_ms if p.why == "cap" else p.end_ms for p in raw]
    if gap_ms is None:
        return let_go
    out, n = [], 0
    for m in merged:
        while raw[n].end < m.end:
            n += 1
        if n + 1 == len(raw) or raw[n + 1].start_ms - raw[n].end_ms > gap_ms:
            out.append(max(let_go[n], raw[n].end_ms + gap_ms))
        else:
            out.append(max(let_go[n], min(let_go[n + 1], m.start_ms + cap_ms)))
    return out


def prepare(s, meeting, folder):
    """Cuts the recording, and measures its voice when the second decode needs it. The phone does both as the sound comes in."""
    import again, cutter
    x = load_audio(meeting["audio"])
    with Clock() as clock:
        phrases = cutter.phrases_for(x, s)[0]
        voice = again.Voice(x) if "retry" in s else None
    raw = cutter.phrases_for(x, {k: v for k, v in s.items() if k != "merge_gap_ms"})[0]
    if voice:
        np.save(folder / "voice.npy", voice.total)
    closes = closing_times(raw, phrases, s["cap_s"], s.get("merge_gap_ms"))
    return {"cut_s": clock.s, "phrases": [[p.start, p.end, p.why, min(c, len(x) * 1000 / RATE)] for p, c in zip(phrases, closes)]}


def find_speakers(s, meeting):
    from finder import diarize_window, window_spans
    from models import load_diarizer, load_embedder
    x, st, windows = Samples(meeting["audio"]), Stages(), []
    for i, span in enumerate(window_spans(len(x), s["window_min"])):
        at = time.time()
        diarizer = OnUse(load_diarizer)
        embedder = OnUse(load_embedder, diarizer.release)
        w = st.run(f"window {i}", lambda: diarize_window(diarizer, embedder, x, i, *span))
        embedder.release()
        # The two clocks in diarize_window run over the loads.
        windows.append({**w, "at": at, "load_s": diarizer.seconds + embedder.seconds,
                        "diarize_s": w["diarize_s"] - diarizer.seconds, "centroid_s": w["centroid_s"] - embedder.seconds})
    import speakers
    st.run("join", lambda: speakers.join_windows(windows, s["join_threshold"]))
    return {"own_mb": st.own_mb, "stages": st.done, "windows": windows}


def piece_decoder(decoder, s, meeting, x, voice):
    """The decode of pipeline.Runner.run, at all of a run's settings. same_as_run() compares the two."""
    import again, cutter

    def decode(a, b):
        gain = cutter.phrase_gain(x[a:b], s["phrase_level"], s.get("gain_limit")) if "phrase_level" in s else None
        once = lambda p, q, pad_s=s.get("pad_s"): decoder.decode(
            s["model"], meeting, lambda: x, p, q, None if gain == 1 else gain, dither=s.get("dither"), pad_s=pad_s)
        return again.decode(once, x, a, b, s["retry"], voice) if voice else once(a, b)
    return decode


def same_as_run(s, lines):
    """How many lines (text, times and speaker) are also in the accuracy run at the same setting; None when there is no such run."""
    from pipeline import run_path
    if not run_path(s).exists():
        return None
    there = {(x["start"], x["end"], x["text"], x["speaker"]) for x in json.loads(run_path(s).read_text())["lines"]}
    return {"lines": len(lines), "lines_there": len(there), "same": sum((x["start"], x["end"], x["text"], x["speaker"]) in there for x in lines)}


def transcribe(s, meeting, cut, folder):
    import again, pipeline, speakers
    from cutter import Phrase
    from decoder import Decoder
    from finder import windows_path
    phrases = [Phrase(*p[:3]) for p in cut["phrases"]]
    turns, voice = [], None
    if s["order"] == "turns" or windows_path(meeting, s["window_min"]).exists():  # the other orders only give lines a speaker by them
        turns = speakers.join_windows(json.loads(windows_path(meeting, s["window_min"]).read_text())["windows"], s["join_threshold"])["turns"]
    if "retry" in s:
        voice = again.Voice.__new__(again.Voice)
        voice.total = np.load(folder / "voice.npy")
    x, decoder, ats = Samples(meeting["audio"]), Decoder(NoCache()), []
    from common import fingerprint
    fingerprint(meeting["audio"])  # the decoder asks for it; worked out before the clock starts
    piece = piece_decoder(decoder, s, meeting, x, voice)

    def decode(a, b):
        ats.append(time.time())
        return piece(a, b)

    st = Stages()
    st.run("load speech model", lambda: decoder.load(s["model"], meeting["language"], pipeline.engine.TODAY, "int8"))
    lines, pieces, _, _ = st.run("decode", lambda: pipeline.transcribe(s, meeting, phrases, turns, decode))
    return {"own_mb": st.own_mb, "stages": st.done, "characters": sum(len(line["text"]) for line in lines), "same_as_run": same_as_run(s, lines),
            "chunks": [{"at": at, **{k: p[k] for k in ("start", "end", "seconds", "tokens", "retried")},
                        **({"again_s": p["again"]["seconds"]} if "again" in p else {})} for at, p in zip(ats, pieces, strict=True)]}


def child(part, folder):
    """One part in its own process: reads the job, writes its result beside it."""
    folder = Path(folder)
    job = json.loads((folder / "job.json").read_text())
    s, meeting = job["setting"], job["meeting"]
    if part == "cut":
        done = prepare(s, meeting, folder)
    elif part == "speakers":
        done = find_speakers(s, meeting)
    else:
        done = transcribe(s, meeting, json.loads((folder / "cut").read_text()), folder)
    (folder / part).write_text(json.dumps(done))


class Processor:
    """Cores used by everything but this run."""

    def __init__(self):
        self.tick, self.samples, self.last = os.sysconf("SC_CLK_TCK"), [], None

    def _now(self, live):
        v = [int(n) for n in open("/proc/stat").readline().split()[1:]]
        busy = (v[0] + v[1] + v[2] + v[5] + v[6] + v[7]) / self.tick
        t = os.times()  # our own, and children that have ended
        own = t.user + t.system + t.children_user + t.children_system
        for p in live:
            try:
                c = p.cpu_times()
                own += c.user + c.system
            except psutil.Error:
                pass
        return time.time(), busy, own

    def sample(self, live, at_least=EVERY_S):
        now = self._now(live)
        if self.last and now[0] - self.last[0] < at_least:
            return
        if self.last:
            took, busy, own = (a - b for a, b in zip(now, self.last))
            self.samples.append((took, max(0.0, (busy - own) / took)))
        self.last = now

    def worst_minute(self):
        n = round(60 / EVERY_S)
        runs = [self.samples[k:k + n] for k in range(max(1, len(self.samples) - n + 1))]
        return max((sum(t * c for t, c in r) / sum(t for t, _ in r) for r in runs if r), default=0.0)


def run_parts(parts, folder):
    """Runs the parts at the same time. (what other work took, highest [(MB in each part)] by what it adds up to)"""
    work = {p: subprocess.Popen([sys.executable, __file__, "_part", p, str(folder)]) for p in parts}
    seen, cores, held = {p: psutil.Process(c.pid) for p, c in work.items()}, Processor(), []
    try:
        while any(c.poll() is None for c in work.values()):
            now = {}
            for p, process in seen.items():
                try:
                    now[p] = process.memory_info().rss / 2**20
                except psutil.Error:
                    pass
            held.append(now)
            cores.sample([p for k, p in seen.items() if work[k].returncode is None])
            time.sleep(0.1)
    finally:
        for c in work.values():
            if c.poll() is None:
                c.kill()
                c.wait()
    if any(c.returncode for c in work.values()):
        raise RuntimeError(f"a timed process failed: { {p: c.returncode for p, c in work.items()} }")
    return cores, held


def name_of(s, meeting, part):
    from pipeline import tag
    return f"{meeting['id']}__speakers__w{s['window_min']:g}" if part == "speakers" else f"{meeting['id']}__{s['model']}__{tag(s)}__{part}"


def measure(s, meeting, part, log=print):
    if part is False:  # run.py time
        return [measure(s, meeting, p, log) for p in ("speakers", "speech")]
    part = "both" if part is True else part
    if s["decode_level"] or {"engine", "weights"} & set(s):
        raise ValueError("timing mode has no decode level, other engine or float weights")
    if part == "both" and s["order"] == "turns":
        raise ValueError("cutting at turns needs the speakers first; use order overlap or token with both")
    with tempfile.TemporaryDirectory() as d:
        folder = Path(d)
        (folder / "job.json").write_text(json.dumps({"setting": s, "meeting": meeting}))
        before, started = load_now(), time.time()
        parts = ["speakers", "speech"] if part == "both" else [part]
        cut = None
        if "speech" in parts:
            run_parts(["cut"], folder)
            cut = json.loads((folder / "cut").read_text())
        cores, held = run_parts(parts, folder)
        result = {p: json.loads((folder / p).read_text()) for p in parts}
    outside = cores.worst_minute()
    net = max(sum(max(0.0, mb - result[p]["own_mb"]) for p, mb in now.items()) for now in held)
    net = max(net, *(v["peak_mb"] for r in result.values() for v in r["stages"].values()))  # a spike between two samples
    done = {"setting": s, "meeting": meeting["id"], "audio_s": meeting["duration_s"], "mode": part, "cut": cut, "parts": result,
            "peak_mb": round(net), "peak_with_python_mb": round(max(sum(now.values()) for now in held)),
            "load_before": before, "load_after": load_now(), "outside_cores": [[round(t, 1), round(c, 2)] for t, c in cores.samples],
            "outside_worst_minute": round(outside, 2), "loaded": before[0] > 2 or outside > OUTSIDE_CORES, "started": started}
    path = RESULTS / "timing" / f"{name_of(s, meeting, part)}__{int(started)}.json"
    write_json(path, done)
    log(f"{path.name}\n  {time.time() - started:.0f} s in all, peak {done['peak_mb']} MB without Python's own, load {before[0]} before, "
        f"other work {outside:.2f} cores in its worst minute{'  LOADED: not a speed result' if done['loaded'] else ''}")
    for p, r in result.items():
        log(f"  {p}: " + ", ".join(f"{n} {v['seconds']:.1f} s {v['peak_mb']} MB" for n, v in r["stages"].items()))
        if r.get("same_as_run"):
            log(f"  same lines as the accuracy run: {r['same_as_run']}")
    return done


def main():
    if sys.argv[1] == "_part":
        return child(*sys.argv[2:])
    from replay import Timings
    timings = Timings()
    if sys.argv[1] == "run":
        item = timings.items[int(sys.argv[2])]
        return measure(item["setting"], timings.meetings[item["meeting"]], item["part"])
    for n, item in enumerate(timings.items):
        state = "done" if timings.result(item) else "todo"
        print(f"{n}|{state}|{item['estimate_min']}|{timings.name_of(item['setting'], timings.meetings[item['meeting']], item['part'])}")


if __name__ == "__main__":
    main()
