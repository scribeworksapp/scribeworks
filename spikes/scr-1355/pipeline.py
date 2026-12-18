"""One setting on one meeting: cut, find speakers, decode, give lines their speakers, score."""
import fcntl, itertools, json, platform, unicodedata
from collections import Counter
from functools import lru_cache

import again, cutter, engine, speakers
from common import RUNS, js_round, load_audio, load_now, load_rttm, write_json
from decoder import MAX_PADDED_S, Cache, Decoder
from finder import find_windows
from models import LANGUAGES, is_whisper
from phraselevel import phrase_level_db
from score import VERSION, diarization_error, score

TODAY = {"cap_s": 15, "pause_ms": 300, "order": "turns", "window_min": 10, "join_threshold": speakers.JOIN_THRESHOLD,
         "cut_level": cutter.TARGET_LEVEL, "decode_level": None}
# Left out of a run's settings and name at these values, so runs made before they existed keep both.
EXTRA = {"cutter": "app", "cut_gain": "level", "merge_gap_ms": None, "engine": engine.TODAY, "dither": None,
         "pad_s": None, "retry": None, "phrase_level": None, "gain_limit": None, "weights": "int8"}
HAS_TIMES = ("parakeet", "sensevoice", "thai")


def expand(items, meetings) -> list[dict]:
    """Queue items to single settings. Any value may be a list; "set" names sets, "meeting" names meetings."""
    out = []
    for item in items:
        unknown = set(item) - {*TODAY, *EXTRA, "model", "set", "meeting"}
        if unknown:
            raise ValueError(f"unknown setting {unknown}")
        many = {k: v if isinstance(v, list) else [v] for k, v in {**TODAY, **item}.items()}
        sets, names = many.pop("set", []), many.pop("meeting", [])
        missing = [n for n in names if n not in meetings] + [s for s in sets if s not in {m["set"] for m in meetings.values()}]
        if missing:
            raise ValueError(f"not in the test set: {missing}")
        chosen = [m for m in meetings.values() if m["set"] in sets or m["id"] in names]
        for values in itertools.product(*many.values()):
            s = dict(zip(many, values))
            if s["order"] == "token" and s["model"] not in HAS_TIMES:
                raise ValueError(f"{s['model']} returns no token times")
            if (is_whisper(s["model"]) or s["model"] == "cohere-transcribe-v1") and s["cap_s"] > 30:
                raise ValueError("Whisper takes 30 s at most")
            if s.get("engine", engine.TODAY) != engine.TODAY and (s["model"] != "parakeet" or s["engine"] not in engine.VENVS):
                raise ValueError("another engine is for parakeet only: " + ", ".join(engine.VENVS))
            if s.get("weights", "int8") != "int8" and (s["model"], s["weights"]) != ("parakeet", "float"):
                raise ValueError("float weights are for parakeet only")
            if s.get("phrase_level") and s["decode_level"] or s.get("gain_limit") and not s.get("phrase_level"):
                raise ValueError("phrase_level and decode_level don't go together, and gain_limit needs phrase_level")
            if s.get("retry"):
                again.parse(s["retry"])
                if again.is_whisper(s["retry"]):
                    if s["model"] != "whisper-small" or s.get("pad_s") or again.parse(s["retry"])[0] == "pad":
                        raise ValueError("the whisper retry is thirds or halves, for whisper-small, and doesn't go with pad_s")
                elif s["model"] not in HAS_TIMES or s.get("pad_s"):
                    raise ValueError("retry needs token times, and doesn't go with pad_s")
            s = {k: v for k, v in s.items() if k not in EXTRA or v != EXTRA[k]}
            out += [{**s, "meeting": m["id"]} for m in chosen if m["language"] in LANGUAGES[s["model"]]]
    return out


def tag(s) -> str:
    join = "" if s["join_threshold"] == TODAY["join_threshold"] else f"-j{s['join_threshold']:g}"
    cut_level = "" if s["cut_level"] == TODAY["cut_level"] else f"-l{s['cut_level']:g}"
    decode_level = f"-d{s['decode_level']:g}" if s["decode_level"] else ""
    extra = f"-{s['cutter']}" if "cutter" in s else ""
    extra += "-raw" if s.get("cut_gain") == "none" else ""
    extra += f"-m{s['merge_gap_ms']}" if "merge_gap_ms" in s else ""
    extra += f"-e{s['engine']}" if "engine" in s else ""
    extra += f"-n{s['dither']:g}" if "dither" in s else ""
    extra += f"-s{s['pad_s']:g}" if "pad_s" in s else ""
    extra += f"-r{s['retry']}" if "retry" in s else ""
    if "phrase_level" in s:
        extra += f"-v{s['phrase_level']:g}" + (f"x{s['gain_limit']:g}" if "gain_limit" in s else "")
    extra += f"-{s['weights']}" if "weights" in s else ""
    return f"cap{s['cap_s']:g}-p{s['pause_ms']}-{s['order']}-w{s['window_min']:g}{join}{cut_level}{decode_level}{extra}"


def run_path(s):
    return RUNS / f"{s['meeting']}__{s['model']}__{tag(s)}.json"


class Audio:
    """The meeting's samples, read when first needed and kept for the next setting on the same meeting."""

    def __init__(self):
        self.path = self.x = None

    def of(self, meeting):
        def get():
            if self.path != meeting["audio"]:
                self.path, self.x = meeting["audio"], load_audio(meeting["audio"])
            return self.x
        return get


@lru_cache(maxsize=32)
def _cut(path, settings):
    return cutter.phrases_for(load_audio(path), dict(settings))


CUTS = ("cap_s", "pause_ms", "cut_level", "cutter", "cut_gain", "merge_gap_ms")  # the settings that move a phrase


def token_lines(phrase, decoded, turns):
    """Each word goes to the speaker at its token time, and the line splits where the speaker changes. Thai has no spaces
    between words, so there the unit is one token; a mark that can't stand alone stays with the token before it."""
    tokens, times, lengths = decoded["tokens"], decoded["times"], decoded["durations"]
    words = []  # [text, start, end] in s from the phrase's start
    thai = any("฀" <= c <= "๿" for c in decoded["text"])
    for k, token in enumerate(tokens):
        token = token.replace("▁", " ")
        end = times[k] + lengths[k] if lengths else times[k + 1] if k + 1 < len(tokens) else times[k] + 0.2
        stuck = unicodedata.category(token[0])[0] == "M" if token else True
        if words and (stuck or (not thai and not token.startswith(" "))):
            words[-1][0] += token
            words[-1][2] = max(words[-1][2], end)
        else:
            words.append([token, times[k], end])
    lines = []
    for text, start, end in words:
        at = phrase.start_ms + js_round(start * 1000)
        # SenseVoice and Thai give no durations, so a word is at most 0.4 s long there; a word is at least 80 ms.
        to = phrase.start_ms + js_round(max(start + 0.08, end if lengths else min(end, start + 0.4)) * 1000)
        who = speakers.speaker_of(at, to, turns)
        if lines and lines[-1]["speaker"] == who:
            lines[-1]["text"] += text
            lines[-1]["end"] = to / 1000
        else:
            lines.append({"start": at / 1000, "end": to / 1000, "text": text, "speaker": who})
    return [{**line, "text": line["text"].strip()} for line in lines if line["text"].strip()]


def transcribe(s, meeting, phrases, turns, decode, level=None):
    """Lines, pieces and cuts. `decode(start sample, end sample)` gives the decoder's result. `level(a, b)`, when given, is
    the piece's phraseLevelDb on its own samples before any gain; every line of the piece stores it as `levelDb`."""
    lines, pieces, turn_cuts = [], [], []
    for p in phrases:
        spans = [(p.start_ms, p.end_ms)]
        if s["order"] == "turns" and turns:
            spans = speakers.cut_at_turns(p.start_ms, p.end_ms, turns)
            turn_cuts += [b / 1000 for _, b in spans[:-1]]
        for start, end in spans:
            first = p.start * cutter.FRAME
            a, b = (first + js_round((ms - p.start_ms) * 16) for ms in (start, end))
            d = decode(a, b)
            pieces.append({"start": a, "end": b, **{k: d[k] for k in ("hit", "retried", "rescued", "still_hit", "lang", "seconds", "load1")},
                           "empty": not d["text"], "tokens": len(d["tokens"]), **({"again": d["again"]} if "again" in d else {})})
            if not d["text"]:
                continue
            before = len(lines)
            if s["order"] == "token":
                lines += token_lines(p, d, turns)
            else:
                lines.append({"start": js_round(start) / 1000, "end": js_round(end) / 1000, "text": d["text"],
                              "speaker": speakers.speaker_of(start, end, turns)})
            if level:
                for line in lines[before:]:
                    line["levelDb"] = level(a, b)
    why = Counter(p.why for p in phrases)
    cuts = {"cap": [p.end_ms / 1000 for p in phrases if p.why == "cap"], "turn": turn_cuts,
            "pause_end": [p.end_ms / 1000 for p in phrases if p.why == "pause"],
            "after_pause": [p.start_ms / 1000 for q, p in zip([None, *phrases], phrases) if q is None or q.why != "cap"],
            "other": [p.end_ms / 1000 for p in phrases if p.why in ("recovery", "flush")]}
    return lines, pieces, cuts, why


def retry_counts(pieces):
    """How often the second decode ran, how often it was kept, and what it cost. The seconds were taken under load."""
    notes = [p["again"] for p in pieces if "again" in p]
    audio = sum(p["end"] - p["start"] for p in pieces) / 16000
    return {"pieces": len(notes), "share": len(notes) / len(pieces) if pieces else 0, "kept": sum(n["kept"] for n in notes),
            "tokens_gained": sum(n["second_tokens"] - n["first_tokens"] for n in notes if n["kept"]),
            "extra_audio_share": sum(n["audio_s"] for n in notes) / audio if audio else 0,
            "extra_decode_s_loaded": sum(n["seconds"] for n in notes), "decode_s_loaded": sum(p["seconds"] for p in pieces)}


def counts(phrases, pieces, why):
    lengths = sorted((p.end - p.start) / 50 for p in phrases)
    long = MAX_PADDED_S * 16000
    return {
        "phrases": len(phrases), "ended_by": dict(why), "pieces": len(pieces), "empty": sum(p["empty"] for p in pieces),
        "phrase_s": {"median": lengths[len(lengths) // 2] if lengths else None, "longest": lengths[-1] if lengths else None,
                     "total": sum(lengths)},
        "limit": {"hit": sum(p["hit"] for p in pieces), "retried": sum(p["retried"] for p in pieces),
                  "rescued": sum(p["rescued"] for p in pieces), "still_hit": sum(p["still_hit"] for p in pieces),
                  "too_long_to_retry": sum(p["hit"] and p["end"] - p["start"] >= long for p in pieces)},
        "heard": dict(Counter(p["lang"] for p in pieces if p["lang"])),
    }


def scored(meeting, lines, phrases, cuts, turns):
    reference = json.loads(open(meeting["reference"]).read())
    out = score(reference, meeting["language"], lines, phrases, cuts)
    rttm = load_rttm(meeting["rttm"])
    out["diarization"] = {**diarization_error(rttm, turns, meeting["duration_s"]),
                          "people_found": len({t[2] for t in turns}), "people_real": meeting["speakers"]}
    return out


class Runner:
    def __init__(self, log=print):
        self.audio, self.decoder, self.log = Audio(), Decoder(Cache()), log

    def run(self, s, meeting):
        before = load_now()
        samples = self.audio.of(meeting)
        phrases, gain = _cut(meeting["audio"], tuple((k, s[k]) for k in CUTS if k in s))
        windows = find_windows(meeting, s["window_min"], samples, self.log)
        turns = speakers.join_windows(windows, s["join_threshold"])["turns"]
        missed = self.decoder.misses
        louder = cutter.cutting_gain(samples(), s["decode_level"]) if s["decode_level"] else None
        voice = again.Voice(samples()) if "retry" in s and not again.is_whisper(s["retry"]) else None

        def decode(a, b):
            gain = cutter.phrase_gain(samples()[a:b], s["phrase_level"], s.get("gain_limit")) if "phrase_level" in s else louder
            # A second decode gets the samples as they were raised for the first.
            once = lambda p, q, pad_s=s.get("pad_s"): self.decoder.decode(
                s["model"], meeting, samples, p, q, None if gain == 1 and "phrase_level" in s else gain,
                s.get("engine", engine.TODAY), s.get("dither"), pad_s, s.get("weights", "int8"))
            if "retry" in s and again.is_whisper(s["retry"]):
                return again.decode_whisper(once, samples(), a, b, s["retry"])
            return again.decode(once, samples(), a, b, s["retry"], voice) if voice else once(a, b)

        level = (lambda a, b: phrase_level_db(samples()[a:b])) if meeting["set"] == "paired" else None
        lines, pieces, cuts, why = transcribe(s, meeting, phrases, turns, decode, level)
        spans = [(p.start_ms / 1000, p.end_ms / 1000) for p in phrases]
        seconds = sum(p["seconds"] for p in pieces)
        return {
            "setting": s, "tag": tag(s), "set": meeting["set"], "language": meeting["language"], "gain": gain,
            "score": scored(meeting, lines, spans, cuts, turns), "counts": {**counts(phrases, pieces, why), **({"again": retry_counts(pieces)} if "retry" in s else {})},
            # Not a speed result: summed from the cache, taken under whatever load there was.
            "loaded_timing": {"decode_s": seconds, "audio_s": meeting["duration_s"], "load": [before, load_now()],
                              "diarize_s": sum(w["diarize_s"] + w["centroid_s"] for w in windows)},
            "new_decodes": self.decoder.misses - missed, "host": platform.node(),
            "lines": lines, "phrases": [[*span, p.why] for span, p in zip(spans, phrases)], "cuts": cuts, "turns": turns,
        }


def queue(settings, meetings, log=print):
    """Runs what isn't done. A run another process holds is left for a second pass."""
    runner, waiting, failed = Runner(log), list(settings), 0
    for patient in (False, True):
        left = []
        for k, s in enumerate(waiting):
            path = run_path(s)
            if path.exists():
                continue
            path.parent.mkdir(parents=True, exist_ok=True)
            lock_path = path.parent / "locks" / path.name
            lock_path.parent.mkdir(exist_ok=True)
            with open(lock_path, "w") as lock:
                try:
                    fcntl.flock(lock, fcntl.LOCK_EX | (0 if patient else fcntl.LOCK_NB))
                except BlockingIOError:
                    left.append(s)
                    continue
                if path.exists():
                    continue
                try:
                    done = runner.run(s, meetings[s["meeting"]])
                except Exception as error:  # one bad run must not stop a night's queue
                    failed += 1
                    log(f"FAILED {path.stem}: {type(error).__name__}: {error}")
                    continue
                write_json(path, done)
                r = done["score"]
                log(f"[{k + 1}/{len(waiting)}] {path.stem}: error {r['error']:.1%}, wrong speaker {r['wrong_speaker']:.1%}, "
                    f"{done['new_decodes']} new decodes, load {load_now()[0]}")
        waiting = left
    return failed


def rescore(path, meetings):
    done = json.loads(path.read_text())
    m = meetings[done["setting"]["meeting"]]
    done["score"] = scored(m, done["lines"], [(a, b) for a, b, _ in done["phrases"]], done["cuts"], [tuple(t) for t in done["turns"]])
    write_json(path, done)
    return VERSION
