"""Who spoke when, window by window, as speakers/nativeDiarizer.ts does it. Each window's result is saved."""
import fcntl, json, math

import numpy as np

from common import CACHE, RATE, Clock, fingerprint, js_round, load_now, write_json
from models import load_diarizer, load_embedder

CENTROID_TURNS, CENTROID_MIN_S = 20, 1


def window_spans(samples: int, minutes: float):
    """[(start ms, end ms)]; the length in whole ms, as a recording's durationMs is."""
    length, step = samples * 1000 // RATE, int(minutes * 60_000)
    return [(s, min(s + step, length)) for s in range(0, length, step)]


def centroids(embedder, x, turns):
    """speakerCentroids() in the binding: the mean of unit embeddings of up to 20 longest turns of 1 s or more."""
    by_speaker: dict[int, list] = {}
    for t in turns:
        if t[1] - t[0] >= CENTROID_MIN_S:
            by_speaker.setdefault(t[2], []).append(t)
    out = {}
    for who, mine in by_speaker.items():
        total = None
        for start, end, _ in sorted(mine, key=lambda t: -(t[1] - t[0]))[:CENTROID_TURNS]:
            at, n = math.floor(start * RATE), math.floor((end - start) * RATE)
            stream = embedder.create_stream()
            stream.accept_waveform(RATE, x[at : at + n])
            stream.input_finished()
            v = np.array(embedder.compute(stream), dtype=np.float64)
            v /= np.linalg.norm(v) or 1
            total = v if total is None else total + v
        out[who] = (total / (np.linalg.norm(total) or 1)).tolist()
    return out


def diarize_window(diarizer, embedder, x, index, start_ms, end_ms):
    part = np.ascontiguousarray(x[start_ms * 16 : end_ms * 16])
    with Clock() as finding:
        turns = [(s.start, s.end, int(s.speaker)) for s in diarizer.process(part).sort_by_start_time()]
    with Clock() as embedding:
        vectors = centroids(embedder, part, turns)
    ms = lambda seconds: min(end_ms, max(start_ms, start_ms + js_round(seconds * 1000)))
    placed = [{"startMs": ms(s), "endMs": ms(e), "local": who} for s, e, who in turns]
    speech: dict[int, int] = {}
    for t in placed:
        speech[t["local"]] = speech.get(t["local"], 0) + t["endMs"] - t["startMs"]
    return {
        "index": index, "startMs": start_ms, "endMs": end_ms, "turns": placed,
        "speakers": [{"local": k, "centroid": vectors.get(k), "speechMs": v} for k, v in speech.items()],
        "diarize_s": finding.s, "centroid_s": embedding.s,
    }


def windows_path(meeting, minutes):
    return CACHE / "speakers" / f"{meeting['id']}-{fingerprint(meeting['audio'])}-w{minutes:g}.json"


def find_windows(meeting, minutes, audio, log=print):
    """The saved windows, or makes the missing ones. `audio()` gives the samples, only when they are needed."""
    path = windows_path(meeting, minutes)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(f"{path}.lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)  # two queues on one meeting: the second waits and reads the first's
        saved = json.loads(path.read_text()) if path.exists() else {"windows": [], "complete": False}
        if saved["complete"]:
            return saved["windows"]
        x = audio()
        spans = window_spans(len(x), minutes)
        diarizer, embedder = load_diarizer(), load_embedder()
        for index in range(len(saved["windows"]), len(spans)):
            before = load_now()
            window = diarize_window(diarizer, embedder, x, index, *spans[index])
            window["load"] = [before, load_now()]
            saved["windows"].append(window)
            saved["complete"] = len(saved["windows"]) == len(spans)
            write_json(path, saved)
            log(f"  speakers {meeting['id']} {minutes:g} min: window {index + 1}/{len(spans)}, "
                f"{window['diarize_s'] + window['centroid_s']:.0f} s, load {window['load'][1][0]}")
        return saved["windows"]
