"""One phrase in, text out, as speech/createSherpaDecoder.ts does it with one language on, with every decode cached."""
import hashlib, json, sqlite3, time

import numpy as np
import sherpa_onnx

from common import CACHE, RATE, Clock, fingerprint, load_now
from engine import TODAY, Worker
from models import OPTIONS, THREADS, is_whisper, load_speech

# speech/whisperLimit.ts
TOKENS_PER_SECOND, PAD_FACTOR, MAX_PADDED_S = 6, 3, 28


def hit_limit(tokens: int, samples: int) -> bool:
    cap = int(samples / RATE * TOKENS_PER_SECOND)
    return cap > 0 and tokens > 0 and tokens >= cap


def padded_length(samples: int):
    longest = MAX_PADDED_S * RATE
    return None if samples <= 0 or samples >= longest else min(samples * PAD_FACTOR, longest)


def dithered(x, level: float):
    """Very quiet random noise on the samples, always the same noise for the same length."""
    return x + np.random.default_rng(0).standard_normal(len(x), np.float32) * np.float32(level)


def _once(recognizer, x):
    stream = recognizer.create_stream()
    stream.accept_waveform(RATE, x)
    recognizer.decode_stream(stream)
    r = stream.result
    return {"text": r.text.strip(), "lang": r.lang, "tokens": list(r.tokens),
            "times": [round(float(t), 4) for t in r.timestamps],
            "durations": [round(float(t), 4) for t in (getattr(r, "durations", None) or [])]}


def decode(recognizer, model, x) -> dict:
    """The app's result plus what happened on the way. `hit` means the first decode was cut at Whisper's token limit."""
    x = np.ascontiguousarray(x)
    with Clock() as clock:
        out = _once(recognizer, x)
        hit = is_whisper(model) and hit_limit(len(out["tokens"]), len(x))
        retried = rescued = still_hit = False
        longer = padded_length(len(x)) if hit else None
        if longer is not None:
            retried = True
            again = _once(recognizer, np.concatenate([x, np.zeros(longer - len(x), np.float32)]))
            rescued = len(again["text"]) > len(out["text"])
            if rescued:
                still_hit = hit_limit(len(again["tokens"]), longer)
                out = {**again, "first_text": out["text"]}
    return {**out, "hit": hit, "retried": retried, "rescued": rescued, "still_hit": still_hit, "seconds": clock.s}


class Cache:
    """SQLite in WAL mode: each decode is its own commit, so a kill loses one at most and two processes can share it."""

    def __init__(self, path=None):
        path = path or CACHE / "decodes.sqlite"
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, timeout=120, isolation_level=None)
        self.db.execute("pragma journal_mode=wal")
        self.db.execute("pragma synchronous=normal")
        self.db.execute("create table if not exists decodes (key text primary key, model text, audio text, start int, "
                        "length int, options text, result text, seconds real, load1 real, at real) without rowid")

    @staticmethod
    def key(*parts):
        return hashlib.sha256(json.dumps(parts, sort_keys=True).encode()).hexdigest()

    def get(self, key):
        row = self.db.execute("select result, load1 from decodes where key = ?", (key,)).fetchone()
        return None if row is None else {**json.loads(row[0]), "load1": row[1]}

    def put(self, key, model, audio, start, length, options, result, load1):
        self.db.execute("insert or ignore into decodes values (?,?,?,?,?,?,?,?,?,?)",
                        (key, model, audio, start, length, json.dumps(options, sort_keys=True),
                         json.dumps(result, ensure_ascii=False), result["seconds"], load1, time.time()))


class Decoder:
    """Loads the model at the first decode that isn't cached."""

    def __init__(self, cache: Cache):
        if sherpa_onnx.__version__ != TODAY:
            raise SystemExit(f"this venv has sherpa-onnx {sherpa_onnx.__version__}; the app has {TODAY}")
        self.cache, self.loaded, self.recognizer, self.misses = cache, None, None, 0

    def load(self, model, language, engine, weights):
        want = (model, language if is_whisper(model) or model == "cohere-transcribe-v1" else "", engine, weights)
        if self.loaded == want:
            return
        if isinstance(self.recognizer, Worker):
            self.recognizer.close()
        self.recognizer = None  # frees the last one before the next loads
        self.recognizer = Worker(engine, model, language, weights) if (engine, weights) != (TODAY, "int8") else load_speech(model, language)
        self.loaded = want

    def decode(self, model, meeting, audio, start, end, gain=None, engine=TODAY, dither=None, pad_s=None, weights="int8"):
        language = meeting["language"]
        options = {**OPTIONS[model], "threads": THREADS, "sherpa": engine}
        if is_whisper(model) or model == "cohere-transcribe-v1":
            options["language"] = language
        if gain is not None:
            options["gain"] = gain
        if dither is not None:
            options["dither"] = dither
        if pad_s is not None:
            options["pad_s"] = pad_s
        if weights != "int8":
            options["weights"] = weights
        name = f"{meeting['id']}-{fingerprint(meeting['audio'])}"
        key = self.cache.key(model, name, start, end, options)
        found = self.cache.get(key)
        if found is None:
            self.load(model, language, engine, weights)
            load1 = load_now()[0]
            x = audio()[start:end] if gain is None else audio()[start:end] * np.float32(gain)
            if dither is not None:
                x = dithered(x, dither)
            if pad_s is not None:
                x = np.concatenate([x, np.zeros(int(pad_s * RATE), np.float32)])
            found = self.recognizer.decode(x) if isinstance(self.recognizer, Worker) else decode(self.recognizer, model, x)
            self.cache.put(key, model, name, start, end - start, options, found, load1)
            found["load1"] = load1
            self.misses += 1
        return found
