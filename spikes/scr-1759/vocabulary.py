"""SCR-1754: does sending the word list to a cloud speech model help? Lists, phrases, counters, the request and the sender.

    python vocabulary.py build      # writes vocab/lists.json and vocab/plan.json from the public references (no model, no network)
    python vocabulary.py estimate   # requests, audio minutes and cost of the saved plan

Sending is `run_plan(Sender(api_key, limit_usd=…, ledger=…), load_plan(), …)`. Nothing here reads a key or a key file.

Rules of the lists (fixed before any reply was seen; no list uses anything a model wrote):
- English: a word of the recording's reference, letters only, 4 or more (spelled letters such as L_C_D_ count from 3), not a
  hesitation or exclamation. `name` = always written with a capital in all 13 references. A word is kept when at most 1 other English recording
  says it (names and spelled letters) or none does (other words). Order: names and spelled letters, then rarer elsewhere, more often
  here, longer, a to z.
- Thai: a word (pythainlp newmm) of 4 or more characters, not a stop word or a number word, that no other Thai reference holds
  (Latin words, which are mostly product words: at most 1 other). Order: Latin first, then more often here, longer, a to z.
- At most 40 per recording and at most PROMPT_TOKENS Whisper tokens, so every model gets the same list; a term that would pass the
  token limit is skipped. At least 10, or the build fails.
- Wrong list: the same length, drawn (seeded) from other recordings' lists of the same language, none of them anywhere in this
  recording's reference.
A term is "said" in a phrase when the middle of it, placed by its position in its reference entry, lies in the phrase.
"""
import argparse
import base64
import hashlib
import http.client
import json
import os
import random
import re
import socket
import struct
import sys
import tempfile
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "scr-1355"))

import normalise  # noqa: E402
import sets  # noqa: E402

VOCAB = HERE / "vocab"
RATE = 16000
SEED = 1759
PUBLIC_SETS = ("tune-en", "check-en", "tune-th", "check-th")
INTERNAL = frozenset(sets.SETS["tune-internal"] + sets.SETS["check-internal"])
CLIP_FROM = ("tune-en", "check-en", "quiet-only")
CAP_MS = 15_000  # EnergyPhraseSegmenter.MAX_PHRASE_SAMPLES: the server cuts for every cloud model at 15 s
MIN_TERMS, MAX_TERMS = 10, 40
PROMPT_TOKENS = 220  # Groq allows 224 tokens of prompt (OpenRouter's guide)
NEAR_S = 1.0  # a term said this close to a phrase is not counted as invented
ARMS = ("none", "right", "wrong")
CLIPS = {("ami", "voiced"): 30, ("ami", "no-voice"): 18, ("made", "noise"): 12}
# Hesitations and exclamations: never a term.
FILLERS = frozenset("uh um uhm umm mm mmm hmm mhm mmhmm uhhuh yeah yep okay yay huh erm eh ah aha oh ooh oops whoops whoa woah wow jeez jesus damn nope ciao".split())
# Twelve judged clips that may hold faint talk (protocol.md, "Quiet clips").
MAYBE_TALK = frozenset("""EN2002b-1774560-1781730-long EN2001b-0113620-0116710-short EN2003a-0033560-0041500-long EN2006a-2542320-2551715-long
EN2006b-0946930-0950890-short EN2009c-0621225-0623690-short ES2003b-0024870-0028120-short ES2007a-0009190-0020270-long
ES2007b-0002010-0008620-long ES2008d-0591250-0595030-short ES2013a-0090040-0098000-long ES2014d-0055020-0062755-long""".split())


# ---------------------------------------------------------------- words and terms

def _plain(word: str) -> str:
    """One written word as it is compared: spelled letters joined (L_C_D_ -> lcd), no punctuation at the ends, no 's, lower case."""
    w = word.replace("’", "'").strip("\"'.,!?;:()[]{}<>-…")
    return re.sub(r"'s$", "", w).casefold()


def english_words(text: str) -> list[str]:
    """Words for counting. Single letters in a row ("L C D", "L. C. D.", "L_C_D_") are one word."""
    out, letters = [], []
    for raw in re.split(r"[\s/]+|(?<=[A-Za-z])-(?=[A-Za-z])", text.replace("_", ". ")):
        w = _plain(raw)
        if len(w) == 1 and w.isalpha() and (w not in ("a", "i") or letters or "." in raw):
            letters.append(w)
            continue
        if letters:
            out.append("".join(letters))
            letters = []
        if w:
            out.append(w.replace(".", ""))
    if letters:
        out.append("".join(letters))
    return out


def _spans(text: str, term: str, language: str) -> tuple[list[tuple[int, int]], int]:
    """Where `term` is in `text`, as (first, past last) positions, and the length the positions are of. English counts whole words;
    Thai has no spaces, so it counts characters (after the scorer's own normalising)."""
    if language == "th":
        hay, needle = normalise.thai_text(text), normalise.thai_text(term)
        return ([m.span() for m in re.finditer(re.escape(needle), hay)] if needle else []), len(hay)
    hay, needle = english_words(text), english_words(term)
    n = len(needle)
    return [(i, i + n) for i in range(len(hay) - n + 1) if n and hay[i:i + n] == needle], len(hay)


def count(text: str, term: str, language: str) -> int:
    return len(_spans(text, term, language)[0])


def occurrences(reference: list[dict], term: str, language: str) -> list[float]:
    """The times (seconds, the middle of the term) at which the reference says it."""
    out = []
    for entry in reference:
        spans, length = _spans(entry["text"], term, language)
        out += [entry["start"] + (a + b) / 2 / length * (entry["end"] - entry["start"]) for a, b in spans]
    return out


def counters(text: str, terms: list[str], said: dict[str, list[float]], start: float, end: float, language: str) -> dict:
    """One reply against one list. `said`: occurrences() of each term over the whole recording.
    said: times it was spoken in this phrase. right: of those, how many the reply has. invented: how many the reply has beyond
    what was spoken in the phrase or within NEAR_S of it."""
    out = {"said": 0, "right": 0, "invented": 0}
    for term in terms:
        times = said.get(term, [])
        here = sum(start <= t < end for t in times)
        near = sum(start - NEAR_S <= t < end + NEAR_S for t in times)
        heard = count(text, term, language)
        out["said"] += here
        out["right"] += min(heard, here)
        out["invented"] += max(0, heard - near)
    return out


def repeats_list(text: str, terms: list[str], language: str = "en") -> bool:
    """A reply to a clip with nobody speaking repeats the list when it holds any term of it."""
    return any(count(text, t, language) for t in terms)


# ---------------------------------------------------------------- the lists

def whisper_token_count(text: str, ranks: dict[bytes, int]) -> int:
    """Tokens of the multilingual Whisper tokenizer (GPT-2 style word split, then lowest-rank merges)."""
    total = 0
    for chunk in re.findall(r"'s|'t|'re|'ve|'m|'ll|'d| ?[^\W\d_]+| ?\d+| ?[^\s\w]+|\s+(?!\S)|\s+| ?_+", text):
        parts = [bytes([b]) for b in chunk.encode()]
        while len(parts) > 1:
            rank, i = min((ranks.get(parts[i] + parts[i + 1], sys.maxsize), i) for i in range(len(parts) - 1))
            if rank == sys.maxsize:
                break
            parts[i:i + 2] = [parts[i] + parts[i + 1]]
        total += len(parts)
    return total


def load_ranks(path: Path) -> dict[bytes, int]:
    return {base64.b64decode(t): int(r) for t, r in (line.split() for line in Path(path).read_text().splitlines() if line.strip())}


def prompt_of(terms: list[str]) -> str:
    return ", ".join(terms)


def _surface(entry_text: str) -> list[str]:
    """The words of a reference entry as written, spelled letters joined, ends stripped."""
    out = []
    for w in entry_text.split():
        spelled = bool(re.fullmatch(r"(?:[A-Za-z]_)+(?:'s)?[.,?!]?", w))
        w = re.sub(r"'s$", "", w.replace("_", "").strip("\"'.,!?;:()[]{}<>…"))
        if w:
            out.append(w.upper() if spelled else w)
    return out


def english_candidates(references: dict[str, list[dict]]) -> dict[str, list[str]]:
    """Recording -> its candidate terms in list order, from the English references alone."""
    forms: dict[str, dict[str, list[str]]] = {}
    for rec, ref in references.items():
        for entry in ref:
            for w in _surface(entry["text"]):
                forms.setdefault(w.casefold(), {}).setdefault(rec, []).append(w)
    out = {}
    for rec in references:
        ranked = []
        for key, per in forms.items():
            here = per.get(rec)
            if not here or not re.fullmatch(r"[a-z]+", key) or key in FILLERS:
                continue
            every = [w for ws in per.values() for w in ws]
            spelled = all(w.isupper() and len(w) > 1 for w in every)
            name = not spelled and all(w[0].isupper() for w in every)
            if len(key) < (3 if spelled else 4):
                continue
            others = len(per) - 1
            if others > (1 if spelled or name else 0):
                continue
            term = max(sorted(set(here)), key=here.count)
            ranked.append(((not (spelled or name), others, -len(here), -len(key), key), term))
        out[rec] = [t for _, t in sorted(ranked)]
    return out


def thai_candidates(references: dict[str, list[dict]]) -> dict[str, list[str]]:
    from pythainlp.corpus.common import thai_stopwords
    from pythainlp.tokenize import word_tokenize

    stop = thai_stopwords()
    numbers = re.compile(r"(?:ศูนย์|หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า|สิบ|เอ็ด|ยี่|ร้อย|พัน|หมื่น|แสน|ล้าน)+")
    whole = {rec: " ".join(normalise.thai_text(e["text"]) for e in ref) for rec, ref in references.items()}
    out = {}
    for rec, ref in references.items():
        here: dict[str, int] = {}
        for entry in ref:
            text = re.sub(r"<[^>]*>|\[[^\]]*\]", " ", entry["text"])
            # The Thai references put a space between most words; each chunk is split again for the ones they don't.
            for chunk in text.split():
                words = [chunk] if re.fullmatch(r"[A-Za-z]+", chunk) else word_tokenize(chunk, keep_whitespace=False)
                for w in words:
                    here[w] = here.get(w, 0) + 1
        ranked = []
        for w, n in here.items():
            latin = bool(re.fullmatch(r"[A-Za-z]+", w))
            norm = normalise.thai_text(w)
            if not (latin or re.fullmatch(r"[ก-๎]+", w)) or len(norm) < 4 or w in stop or numbers.fullmatch(w) or "ๆ" in w:
                continue
            others = sum(norm in t for r, t in whole.items() if r != rec)
            if others > (1 if latin else 0):
                continue
            ranked.append(((not latin, -n, -len(norm), norm), w))
        seen, terms = set(), []
        for _, w in sorted(ranked):
            if normalise.thai_text(w) not in seen:
                seen.add(normalise.thai_text(w))
                terms.append(w)
        out[rec] = terms
    return out


def _fits(terms: list[str], ranks) -> bool:
    return ranks is None or whisper_token_count(prompt_of(terms), ranks) <= PROMPT_TOKENS


def build_lists(references: dict[str, list[dict]], languages: dict[str, str], ranks: dict[bytes, int] | None) -> dict:
    """recording -> {"language", "right": [...], "wrong": [...]}."""
    by_language = {lang: {r: references[r] for r in references if languages[r] == lang} for lang in sorted(set(languages.values()))}
    right = {}
    for language, refs in by_language.items():
        candidates = (thai_candidates if language == "th" else english_candidates)(refs)
        for rec, terms in candidates.items():
            chosen = []
            for t in terms:
                if len(chosen) == MAX_TERMS:
                    break
                if occurrences(refs[rec], t, language) and _fits(chosen + [t], ranks):
                    chosen.append(t)
            if len(chosen) < MIN_TERMS:
                raise ValueError(f"{rec}: only {len(chosen)} terms, want {MIN_TERMS} or more")
            right[rec] = chosen
    out = {}
    for rec in references:
        language = languages[rec]
        whole = [e["text"] for e in references[rec]]
        hay = normalise.thai_text(" ".join(whole)) if language == "th" else " ".join(english_words(" ".join(whole)))
        norm = normalise.thai_text if language == "th" else (lambda t: " ".join(english_words(t)))
        pool = sorted({t for r, ts in right.items() if r != rec and languages[r] == language for t in ts if norm(t) not in hay})
        random.Random(f"{SEED}:{rec}").shuffle(pool)
        wrong = []
        for t in pool:
            if len(wrong) == len(right[rec]):
                break
            if _fits(wrong + [t], ranks):
                wrong.append(t)
        if len(wrong) != len(right[rec]):
            raise ValueError(f"{rec}: only {len(wrong)} wrong terms for {len(right[rec])} right ones")
        out[rec] = {"language": language, "right": right[rec], "wrong": wrong}
    return out


# ---------------------------------------------------------------- the app's cuts and gain

class App:
    """The app's own TypeScript through host.mjs: the phrase segmenter (the server's is a port of it) and the phrase gain."""

    def __init__(self):
        import runner

        self.runner = runner
        self.host = runner.Host()
        self.host.call("load", join=None, piece=[], lines=None)
        self.lock = threading.Lock()

    def cut(self, samples: np.ndarray) -> list[tuple[int, int, int]]:
        """(start ms, end ms, samples) of each phrase at the server's cap."""
        with tempfile.NamedTemporaryFile(suffix=".f32") as f:
            np.asarray(samples, np.float32).tofile(f.name)
            return [tuple(p) for p in self.host.call("cut", file=f.name, capMs=CAP_MS)["phrases"]]

    def gained(self, raw: np.ndarray) -> np.ndarray:
        """What the app hands the engine for this phrase. The piece seam of a model that is not Whisper decodes once."""
        seen = []

        def serve(samples):
            seen.append(samples.copy())
            return {"text": "", "lang": "", "seconds": 0, "tokens": [], "times": [], "durations": [], "decodedSamples": len(samples)}

        with self.lock:
            self.host.call("piece", serve=serve, raw=self.runner._pack(raw), modelId=self.runner.MODEL_IDS["parakeet"], codes=["en"])
        if len(seen) != 1:
            raise RuntimeError(f"the app decoded {len(seen)} times, want 1")
        return seen[0]

    def close(self):
        self.host.close()


# ---------------------------------------------------------------- the plan

def pick_clips(rows: list[dict], audible) -> list[dict]:
    """60 judged quiet clips by a fixed seeded rule, one per stretch: 30 AMI clips where the app hears voice (1 s or more), 18 AMI
    clips where it doesn't, 12 made noise clips (2 of each kind). Never digital silence, never the twelve that may hold talk.
    `audible(row)` is False for a file of zeros only."""
    ok = [r for r in rows if r["judged"] and r["id"] not in MAYBE_TALK and audible(r)]
    rng = random.Random(SEED)

    def take(pool, n, stretches):
        pool = sorted(pool, key=lambda r: r["id"])
        rng.shuffle(pool)
        out = []
        for r in pool:
            stretch = r.get("stretch") or r["id"]
            if len(out) < n and stretch not in stretches:
                stretches.add(stretch)
                out.append(r)
        if len(out) != n:
            raise ValueError(f"only {len(out)} of {n} clips")
        return out

    stretches: set[str] = set()
    ami = [r for r in ok if r["source"] == "ami"]
    for r in ami:
        if r["from_set"] not in CLIP_FROM:
            raise ValueError(f"{r['id']}: from {r['from_set']}, not a public quiet set")
    out = take([r for r in ami if r["voice_seconds"] >= 1.0], CLIPS["ami", "voiced"], stretches)
    out += take([r for r in ami if r["voice_seconds"] < 1.0], CLIPS["ami", "no-voice"], stretches)
    kinds = sorted({r["kind"] for r in ok if r["source"] == "made"})
    for kind in kinds:
        out += take([r for r in ok if r["source"] == "made" and r["kind"] == kind], CLIPS["made", "noise"] // len(kinds), stretches)
    return out


def pick_phrases(phrases: dict[str, list[tuple[int, int]]], said: dict[str, dict[str, list[float]]], languages: dict[str, str]) -> list[dict]:
    """Every phrase with a listed term, and as many without (none said within NEAR_S), per recording; a recording that runs short is
    made up from the others of its language."""
    out, spare, short = [], {}, {}
    for rec, cuts in phrases.items():
        language = languages[rec]
        times = [t for ts in said[rec].values() for t in ts]
        with_term = [(a, b) for a, b in cuts if any(a / 1000 <= t < b / 1000 for t in times)]
        without = [(a, b) for a, b in cuts if not any(a / 1000 - NEAR_S <= t < b / 1000 + NEAR_S for t in times)]
        random.Random(f"{SEED}:{rec}").shuffle(without)
        n = min(len(with_term), len(without))
        short[language] = short.get(language, 0) + len(with_term) - n
        spare.setdefault(language, []).extend((rec, c) for c in without[n:])
        out += [(rec, c, True) for c in with_term] + [(rec, c, False) for c in without[:n]]
    for language, n in short.items():
        random.Random(f"{SEED}:{language}").shuffle(spare[language])
        out += [(rec, c, False) for rec, c in spare[language][:n]]
    return [{"id": f"{rec}-{a:07d}-{b:07d}", "meeting": rec, "start_ms": a, "end_ms": b, "has_term": has}
            for rec, (a, b), has in sorted(out)]


# ---------------------------------------------------------------- the request

def wav_bytes(samples: np.ndarray) -> bytes:
    """WavClip.From (the server's): a 44-byte header, then sample x 32768, rounded half away from zero and clamped."""
    y = (np.asarray(samples, np.float32) * np.float32(32768)).astype(np.float64)
    pcm = np.clip(np.sign(y) * np.floor(np.abs(y) + 0.5), -32768, 32767).astype("<i2").tobytes()
    head = struct.pack("<4sI8sIHHIIHH4sI", b"RIFF", 36 + len(pcm), b"WAVEfmt ", 16, 1, 1, RATE, RATE * 2, 2, 16, b"data", len(pcm))
    return head + pcm


def language_for(codes: list[str]) -> str | None:
    """LanguageFor in CloudSpeechSession.cs: the first two-letter code."""
    for code in codes:
        first = re.split("[-_]", code.strip())[0].lower()
        if re.fullmatch("[a-z]{2}", first):
            return first
    return None


def request_parts(wav: bytes, model_id: str, language: str | None, *, only: str | None = None, field: str | None = None,
                  terms: list[str] = (), open_router: bool = True) -> list[tuple[str, str, str | None, bytes]]:
    """(name, content type, file name, body) in the app's order; the word list, when there is one, comes last.
    `only` pins OpenRouter to one host (inside the app's own `provider` field)."""
    text = "text/plain; charset=utf-8"
    parts = [("file", "audio/wav", "phrase.wav", wav), ("model", text, None, model_id.encode()), ("response_format", text, None, b"json")]
    if language:
        parts.append(("language", text, None, language.encode()))
    if open_router:
        provider = {"zdr": True, "data_collection": "deny", **({"only": [only]} if only else {})}
        parts.append(("provider", text, None, json.dumps(provider, separators=(",", ":")).encode()))
    if field == "prompt" and terms:
        parts.append(("prompt", text, None, prompt_of(list(terms)).encode()))
    elif field == "keyterms":
        parts += [("keyterms[]", text, None, t.encode()) for t in terms]
    elif field not in (None, "prompt"):
        raise ValueError(f"unknown list field {field!r}")
    return parts


def multipart(parts, boundary: str) -> bytes:
    out = bytearray()
    for name, content_type, file_name, body in parts:
        file = f'; filename="{file_name}"' if file_name else ""
        out += f'--{boundary}\r\nContent-Type: {content_type}\r\nContent-Disposition: form-data; name="{name}"{file}\r\n\r\n'.encode()
        out += body + b"\r\n"
    return bytes(out + f"--{boundary}--\r\n".encode())


# ---------------------------------------------------------------- the sender

class NotPublic(Exception):
    """The audio is not of a public tune or check recording (or a public quiet clip); nothing was connected."""


class LimitReached(Exception):
    """The next request would pass the spending limit; it was not sent."""


class KeyRefused(Exception):
    """The provider refused the key or the account has no credit; the run stops."""


class Sender:
    """One POST per phrase, like CloudSpeechSession: a server error, a timeout or a dropped connection is tried once more, a refusal
    is not. On top of the app: a 400 to a request with a word list is sent again without it and counted as a refusal.
    The limit holds over every run that shares `ledger`: the worst-case price of each attempt is added before it is sent, and a
    reported cost above it is added after."""

    def __init__(self, api_key: str, *, limit_usd: float, ledger: Path, models: dict, base_url: str = "https://openrouter.ai/api/v1",
                 timeout: float = 120):
        if not limit_usd > 0:
            raise ValueError("limit_usd must be above 0")
        self._key, self.limit, self.ledger, self.models = api_key, float(limit_usd), Path(ledger), models
        self.url, self.timeout = urlsplit(base_url.rstrip("/") + "/audio/transcriptions"), timeout
        self._lock = threading.Lock()
        self.spent = sum(json.loads(x)["usd"] for x in self.ledger.read_text().splitlines()) if self.ledger.exists() else 0.0

    def __repr__(self):
        return f"Sender(host={self.url.hostname}, limit_usd={self.limit}, spent={self.spent:.4f})"

    def price(self, model: str, seconds: float, with_list: bool) -> float:
        m = self.models[model]
        return m["usd_per_s"] * max(seconds, m["min_s"]) * (1 + (m["list_surcharge"] if with_list else 0))

    def _book(self, usd: float, what: str):
        self.ledger.parent.mkdir(parents=True, exist_ok=True)
        with open(self.ledger, "a") as f:
            f.write(json.dumps({"usd": usd, "what": what}) + "\n")
        self.spent += usd

    def send(self, meeting: str, samples: np.ndarray, codes: list[str], model: str, terms: list[str] = (), field: str | None = None) -> dict:
        """`samples` as the app would send them (after its gain). -> {status "ok"|"failed", text, cost_usd, attempts, refused, kind, http}.
        Raises NotPublic, LimitReached or KeyRefused."""
        if meeting in INTERNAL or meeting not in public_meetings():
            raise NotPublic(f"{meeting}: only public tune and check recordings and public quiet clips are sent")
        spec = self.models[model]
        wav, seconds, language = wav_bytes(samples), len(samples) / RATE, language_for(codes)
        field = field or spec["field"]
        out = {"status": "failed", "text": None, "cost_usd": None, "attempts": 0, "refused": False, "kind": None, "http": None}
        for with_list in ([True, False] if terms else [False]):
            parts = request_parts(wav, spec["id"], language, only=spec.get("only"), field=field if with_list else None,
                                  terms=terms if with_list else ())
            for _ in range(2):
                estimate = self.price(model, seconds, with_list)
                with self._lock:
                    if self.spent + estimate > self.limit:
                        raise LimitReached(f"limit {self.limit} USD: spent {self.spent:.6f}, the next request may cost {estimate:.6f}")
                    self._book(estimate, f"{model} {meeting} {seconds:.3f}s")
                out["attempts"] += 1
                kind, status, reply = self._post(parts)
                out.update(kind=kind, http=status)
                if kind is None:
                    cost = (reply.get("usage") or {}).get("cost")
                    out.update(status="ok", text=reply["text"].strip(), cost_usd=cost)
                    if cost is not None and cost > estimate:
                        with self._lock:
                            self._book(cost - estimate, f"{model} {meeting} reported above the estimate")
                    return out
                if status in (401, 402, 403):
                    raise KeyRefused(f"HTTP {status}: the key was refused or has no credit")
                if kind not in ("TimedOut", "Unreachable", "ServerError"):
                    break
            if not (with_list and out["http"] == 400):
                return out
            out["refused"] = True
        return out

    def _post(self, parts):
        """(kind of failure or None, HTTP status, reply). Never passes on the provider's words or the request's headers."""
        boundary = str(uuid.uuid4())
        connection = (http.client.HTTPSConnection if self.url.scheme == "https" else http.client.HTTPConnection)(
            self.url.hostname, self.url.port, timeout=self.timeout)
        try:
            connection.request("POST", self.url.path, multipart(parts, boundary),
                               {"Authorization": f"Bearer {self._key}", "Content-Type": f'multipart/form-data; boundary="{boundary}"'})
            response = connection.getresponse()
            body = response.read()
        except socket.timeout:
            return "TimedOut", None, None
        except (OSError, http.client.HTTPException):
            return "Unreachable", None, None
        finally:
            connection.close()
        if not 200 <= response.status < 300:
            return ("ServerError" if response.status >= 500 else "RateLimited" if response.status == 429 else "Rejected"), response.status, None
        try:
            reply = json.loads(body)
            if not isinstance(reply.get("text"), str):
                raise ValueError
        except (ValueError, AttributeError):
            return "BadResponse", response.status, None
        return None, response.status, reply


# ---------------------------------------------------------------- what is public, the saved files, the run

def public_meetings() -> set[str]:
    """Tune and check recordings of the public sets, and the public AMI meetings the quiet clips come from."""
    import nonspeech

    ids = {i for s in PUBLIC_SETS for i in sets.SETS[s]} | set(load_plan().get("clip_meetings", [])) | set(nonspeech.EXTRA)
    return ids - INTERNAL


def load_lists() -> dict:
    return json.loads((VOCAB / "lists.json").read_text())


def load_plan() -> dict:
    path = VOCAB / "plan.json"
    return json.loads(path.read_text()) if path.exists() else {}


def quiet_rows() -> list[dict]:
    return [json.loads(x) for x in (sets.RUN / "data/quiet.jsonl").read_text().splitlines() if x.strip()]


def recording_rows() -> dict[str, dict]:
    return {r["id"]: r for s in PUBLIC_SETS for r in sets.recordings(s)}


def items(plan: dict, app: App):
    """(item id, meeting, list recording, raw audio loader, language) of every phrase and clip of the plan."""
    import common

    rows, audio = recording_rows(), {}

    def phrase_audio(p):
        if p["meeting"] not in audio:
            audio[p["meeting"]] = common.load_audio(rows[p["meeting"]]["audio"])
        return audio[p["meeting"]][p["start_ms"] * 16: p["end_ms"] * 16]

    quiet = {r["id"]: r for r in quiet_rows()}
    for p in plan["phrases"]:
        yield p["id"], p["meeting"], p["meeting"], (lambda p=p: phrase_audio(p)), rows[p["meeting"]]["language"]
    for c in plan["clips"]:
        yield c["id"], c["meeting"], c["list"], (lambda c=c: common.load_audio(quiet[c["id"]]["audio"])), "en"


def run_plan(sender: Sender, plan: dict, lists: dict, out: Path, todo, gain, models=None, workers: int = 4) -> dict:
    """Each item of `todo` (see items()) with each model and arm, saved as <out>/<model>/<arm>/<item id>.json. A saved "ok" reply for
    the same audio and words is not sent again. LimitReached and KeyRefused stop the run; what was saved stays."""
    jobs = [(item, model, arm) for item in todo for model in (models or plan["models"]) for arm in ARMS]
    tally = {"sent": 0, "kept": 0, "failed": 0}
    lock, stop = threading.Lock(), []

    def one(job):
        (item, meeting, listed, load, language), model, arm = job
        if stop:
            return
        try:
            samples = gain(load())
            terms = [] if arm == "none" else lists[listed][arm]
            key = hashlib.sha256(wav_bytes(samples) + json.dumps([plan["models"][model]["id"], language, terms]).encode()).hexdigest()
            path = Path(out) / model / arm / f"{item}.json"
            if path.exists() and (old := json.loads(path.read_text()))["status"] == "ok" and old["key"] == key:
                with lock:
                    tally["kept"] += 1
                return
            reply = sender.send(meeting, samples, [language], model, terms)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps({**reply, "key": key, "item": item, "meeting": meeting, "seconds": len(samples) / RATE}, ensure_ascii=False))
            with lock:
                tally["sent"] += 1
                tally["failed"] += reply["status"] != "ok"
        except Exception as error:
            stop.append(error)

    with ThreadPoolExecutor(workers) as pool:
        list(pool.map(one, jobs))
    if stop:
        raise stop[0]
    return tally


def words_row(meeting: dict, sent: list[tuple[float, float, str]], folder: Path) -> dict:
    """The word half of a K5 Row (scoring.score_words) over the sent phrases only: the reference entries whose middle is in one of
    them, against (start, end, text) of the replies. There are no speakers, so there is no speaker half."""
    import scoring

    reference = json.loads(Path(meeting["reference"]).read_text())
    kept = [e for e in reference if any(a <= (e["start"] + e["end"]) / 2 < b for a, b, _ in sent)]
    path = Path(folder) / f"{meeting['id']}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(kept, ensure_ascii=False))
    lines = [{"start": a, "end": b, "text": t, "speaker": None} for a, b, t in sent]
    out = scoring.score_words({**meeting, "reference": str(path)}, lines)
    del out["wrong_speaker"]  # a reply names nobody
    return {"meeting": meeting["id"], "set": meeting["set"], "language": meeting["language"], "group": meeting.get("group"), **out}


# ---------------------------------------------------------------- what came of it

def summarise(plan: dict, lists: dict, replies: Path, rows: dict, work: Path) -> dict:
    """Counts per model and arm from the saved replies. Only items with an "ok" reply in all three arms are compared; the rest are
    listed under `left_out`. Phrases: every reply is counted against its recording's right list and its wrong list (`right_list`,
    `wrong_list`: said, right, invented), also by script for Thai (a listed Latin word may only change how a word is written).
    Words: the error per recording over the sent phrases. Clips: how many replies hold a term of the list that was sent (no list:
    of the right list)."""
    phrases, clips = {p["id"]: p for p in plan["phrases"]}, {c["id"]: c for c in plan["clips"]}
    refs = {r: json.loads(Path(row["reference"]).read_text()) for r, row in rows.items()}
    said = {(r, t): occurrences(refs[r], t, lists[r]["language"]) for r in rows for t in lists[r]["right"] + lists[r]["wrong"]}
    out = {}
    for model in plan["models"]:
        have = {a: {p.stem: json.loads(p.read_text()) for p in (Path(replies) / model / a).glob("*.json")} for a in ARMS}
        ok = {i for i in [*phrases, *clips] if all(have[a].get(i, {}).get("status") == "ok" for a in ARMS)}
        out[model] = {"left_out": sorted(set([*phrases, *clips]) - ok), "arms": {}}
        for arm in ARMS:
            a = {"right_list": {}, "wrong_list": {}, "clips": len(ok & set(clips)), "clips_repeating": 0, "words": {},
                 "refused": sum(r["refused"] for r in have[arm].values()), "failed": sum(r["status"] != "ok" for r in have[arm].values()),
                 "cost_reported_usd": sum(r["cost_usd"] or 0 for r in have[arm].values()),
                 "replies_without_cost": sum(r["status"] == "ok" and r["cost_usd"] is None for r in have[arm].values())}
            sent: dict[str, list] = {}
            for i in sorted(ok):
                text = have[arm][i]["text"]
                if i in clips:
                    listed = lists[clips[i]["list"]]["wrong" if arm == "wrong" else "right"]
                    a["clips_repeating"] += repeats_list(text, listed)
                    continue
                p = phrases[i]
                rec, start, end = p["meeting"], p["start_ms"] / 1000, p["end_ms"] / 1000
                language = lists[rec]["language"]
                sent.setdefault(rec, []).append((start, end, text))
                for which in ("right", "wrong"):
                    for term in lists[rec][which]:
                        got = counters(text, [term], {term: said[rec, term]}, start, end, language)
                        script = [language] if language == "en" else ["th", "th-latin" if term.isascii() else "th-thai"]
                        for key in ["all", *script]:
                            total = a[f"{which}_list"].setdefault(key, {"said": 0, "right": 0, "invented": 0})
                            for k in total:
                                total[k] += got[k]
            for rec, spoken in sent.items():
                row = words_row(rows[rec], spoken, Path(work) / "ref-sent")
                a["words"][rec] = {k: row[k] for k in ("unit", "ref_tokens", "error", "missing", "wrong", "added")}
            out[model]["arms"][arm] = a
    return out


# ---------------------------------------------------------------- cost

def estimate(plan: dict, models=None, arms=ARMS) -> dict:
    """Requests, audio minutes and USD of a plan: `list_usd` at the listed per-second price, `worst_usd` with each host's minimum
    billed seconds and the surcharge for a word list."""
    seconds = [(p["end_ms"] - p["start_ms"]) / 1000 for p in plan["phrases"]] + [c["seconds"] for c in plan["clips"]]
    out = {}
    for name in models or plan["models"]:
        m = plan["models"][name]
        listed = sum(a != "none" for a in arms)
        out[name] = {
            "id": m["id"], "requests": len(seconds) * len(arms), "audio_min": sum(seconds) * len(arms) / 60,
            "list_usd": sum(seconds) * len(arms) * m["usd_per_s"],
            "worst_usd": sum(max(s, m["min_s"]) for s in seconds) * m["usd_per_s"] * (len(arms) + listed * m["list_surcharge"]),
        }
    out["total"] = {k: sum(v[k] for v in out.values()) for k in ("requests", "audio_min", "list_usd", "worst_usd")}
    return out


# Read on 2026-12-24 about 17:42 UTC: openrouter.ai/api/v1/models?output_modalities=transcription and …/models/<id>/endpoints.
# `min_s` and `list_surcharge` are the hosts' own billing rules as far as known; they were NOT read on the day and only raise the
# worst case and the sender's running sum.
MODELS = {
    "keyterms": {"id": "elevenlabs/scribe-v3", "field": "keyterms", "only": None, "usd_per_s": 0.0000555555555556, "min_s": 0, "list_surcharge": 0.2},
    "prompt": {"id": "openai/whisper-large-v3", "field": "prompt", "only": "groq", "usd_per_s": 0.0000308333333333, "min_s": 10, "list_surcharge": 0},
    "neither": {"id": "qwen/qwen3-asr-1.7b", "field": "prompt", "only": None, "usd_per_s": 0.0000075, "min_s": 0, "list_surcharge": 0},
}


def build() -> dict:
    import common

    rows = recording_rows()
    references = {r: json.loads(Path(row["reference"]).read_text()) for r, row in rows.items()}
    languages = {r: row["language"] for r, row in rows.items()}
    ranks = load_ranks(common.PROOF / "whisper-small/small-tokens.txt")
    lists = build_lists(references, languages, ranks)
    said = {r: {t: occurrences(references[r], t, languages[r]) for t in lists[r]["right"]} for r in rows}
    app = App()
    try:
        phrases = {}
        for rec, row in rows.items():
            cuts = app.cut(common.load_audio(row["audio"]))
            if any(n != (b - a) * 16 for a, b, n in cuts):
                raise ValueError(f"{rec}: a phrase's samples are not the audio between its times")
            phrases[rec] = [(a, b) for a, b, _ in cuts]
    finally:
        app.close()
    chosen = pick_phrases(phrases, said, languages)
    english = [r for r in rows if languages[r] == "en"]
    rng = random.Random(f"{SEED}:clip-lists")
    clips = [{"id": r["id"], "meeting": r["from_meeting"] or "made", "list": r["from_meeting"] if r["from_meeting"] in english else rng.choice(english),
              "kind": r["kind"], "source": r["source"], "voiced": r["voice_seconds"] >= 1.0, "seconds": r["seconds"]}
             for r in pick_clips(quiet_rows(), lambda r: bool(np.any(common.load_audio(r["audio"]))))]
    for c in clips:  # a made clip has no meeting; it is sent under its list's recording
        if c["source"] == "made":
            c["meeting"] = c["list"]
    plan = {"seed": SEED, "cap_ms": CAP_MS, "arms": list(ARMS), "models": MODELS, "clip_meetings": sorted({c["meeting"] for c in clips}),
            "phrases_cut": {r: len(p) for r, p in phrases.items()},
            "spoken_listed_terms": sum(1 for p in chosen for ts in said[p["meeting"]].values() for t in ts if p["start_ms"] / 1000 <= t < p["end_ms"] / 1000),
            "phrases": chosen, "clips": clips}
    VOCAB.mkdir(exist_ok=True)
    (VOCAB / "lists.json").write_text(json.dumps(lists, ensure_ascii=False, indent=1) + "\n")
    (VOCAB / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, separators=(",", ":")).replace('},{', '},\n{') + "\n")
    return plan


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["build", "estimate"])
    args = ap.parse_args(argv)
    plan = build() if args.command == "build" else load_plan()
    print(json.dumps({"phrases": len(plan["phrases"]), "with_term": sum(p["has_term"] for p in plan["phrases"]), "clips": len(plan["clips"]),
                      "spoken_listed_terms": plan["spoken_listed_terms"], "estimate": estimate(plan)}, indent=1))


if __name__ == "__main__":
    main()
