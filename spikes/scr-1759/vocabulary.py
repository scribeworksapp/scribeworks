"""SCR-1754: does sending the word list to a cloud speech model help? Lists, phrases, counters, the request and the sender.

    python vocabulary.py build      # writes vocab/lists.json and vocab/plan.json from the public references (no model, no network)
    python vocabulary.py estimate   # requests, audio minutes and cost of the saved plan

Sending is `run_plan(Sender(api_key, limit_usd=…, ledger=…), load_plan(), …)`. Nothing here reads a key or a key file.

Rules of the lists (fixed before any reply was seen; no list uses anything a model wrote):
- English: a word of the recording's reference, letters only, 4 or more (spelled letters such as L_C_D_ count from 3), not a
  hesitation or exclamation. The yardstick is the AMI manual annotations of every meeting that shares nobody with a `new` or
  `reserve` recording. `name` = never written in lower case there (nor in this recording), and written with a capital inside a
  sentence at least once (there or in this recording), so that a word only ever seen starting a sentence isn't one. Names and
  spelled letters are always listed; any other word only when at most 2 meetings outside its own series (ES2004a-d is one) say it. Order: names and spelled
  letters, then said in fewer meetings, more often here, longer, a to z.
- Thai: a word (pythainlp newmm) of 4 or more characters, not a stop word or a number word, that no other Thai reference holds
  (Latin words, which are mostly product words: at most 1 other). Order: Latin first, then more often here, longer, a to z.
- A Latin term is matched as a whole word, also in Thai text. A Thai-script term is matched on characters.
- Each term has a class: name, spelled, other (English), thai or latin (the script of a term in a Thai list). The judged figure
  counts names (with spelled letters), other English and Thai script. Latin terms in Thai text are shown beside it.
- At most 40 per recording and at most PROMPT_TOKENS Whisper tokens, so every model gets the same list; a term that would pass the
  token limit is skipped. At least 10, or the build fails.
- Wrong list: the same length, drawn (seeded) from other recordings' lists of the same language, none of them anywhere in this
  recording's reference. A term too long to leave room for the rest under the token limit is passed over.
A term is "said" in a phrase when the middle of it, placed by its position in its reference entry, lies in the phrase.
"""
import argparse
import base64
import contextlib
import fcntl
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
import xml.etree.ElementTree as ET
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
# What the sender takes, and nothing else: the 13 public tune and check recordings, and the AMI meetings the quiet clips come from.
# Written out here, so that no saved file can widen it. A made clip is sent under its list's recording.
RECORDINGS = ("ES2004a", "IS1009a", "TS3003a", "EN2002b", "IS1009b", "IS1008a", "TS3004a",
              *("Hijack_" + c for c in "S011_T051 S012_T073 S013_T014 S014_T018 S016_T008 S019_T044".split()))
CLIP_MEETINGS = frozenset("""EN2001a EN2001b EN2001d EN2001e EN2002a EN2002b EN2002c EN2002d EN2003a EN2006a EN2006b EN2009b EN2009c
ES2002a ES2002b ES2002c ES2002d ES2003a ES2003b ES2003c ES2003d ES2004a ES2004d ES2005a ES2005b ES2005c ES2005d ES2006a ES2006b
ES2006c ES2006d ES2007a ES2007b ES2007c ES2007d ES2008a ES2008b ES2008c ES2008d ES2009a ES2009b ES2009c ES2009d ES2010a ES2010b
ES2010c ES2012a ES2012b ES2012c ES2012d ES2013a ES2013b ES2013c ES2013d ES2014a ES2014b ES2014c ES2014d IS1008a IS1009a IS1009b
IS1009c IS1009d TS3003a TS3003b TS3003c TS3003d TS3004a""".split())
OUTSIDE_MEETINGS = 2  # an English word that is no name is listed when at most this many meetings outside its series say it
# A term's class in lists.json -> the class its counts go to.
CLASS_OF = {"name": "names", "spelled": "names", "other": "other-english", "thai": "thai", "latin": "latin"}
CLASSES = ("names", "other-english", "thai", "latin")
JUDGED = ("names", "other-english", "thai")  # Latin terms in Thai text are not judged: the same word may come back in Thai letters
ROLES = {"keyterms": "verdict", "prompt": "second", "neither": "control"}
MAX_REFUSED_IN_A_ROW = 5  # 429 or 404 answers for one model and arm, with no reply between them
CLIP_FROM = ("tune-en", "check-en", "quiet-only")
CAP_MS = 15_000  # EnergyPhraseSegmenter.MAX_PHRASE_SAMPLES: the server cuts for every cloud model at 15 s
MIN_TERMS, MAX_TERMS = 10, 40
PROMPT_TOKENS = 220  # Groq allows 224 tokens of prompt (OpenRouter's guide)
NEAR_S = 1.0  # a term said this close to a phrase is not counted as invented
ARMS = ("none", "right", "wrong")
CLIPS = {("ami", "voiced"): 38, ("ami", "no-voice"): 22, ("made", "noise"): 15}  # 75, so a few failures leave the bar its 60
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
    Thai has no spaces, so it counts characters (after the scorer's own normalising), except for a Latin term, which counts
    where no Latin letter or digit touches it."""
    if language == "th" and term.isascii():
        hay, needle = text.lower(), term.lower()
        return ([m.span() for m in re.finditer(rf"(?<![a-z0-9]){re.escape(needle)}(?![a-z0-9])", hay)] if needle else []), len(hay)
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


def series(meeting: str) -> str:
    """ES2004a, ES2004b … are one team's meetings: ES2004."""
    return re.sub(r"[a-z]$", "", meeting)


def ami_text(meeting: str) -> str:
    """A meeting's words and punctuation as written in the AMI manual annotations, one speaker after another."""
    import nonspeech

    out = []
    for path in sorted(Path(nonspeech.MANUAL, "words").glob(f"{meeting}.*.words.xml")):
        out += [w.text for w in ET.parse(path).getroot().iter("w") if w.text and not w.get("trunc")] + ["."]
    if not out:
        raise ValueError(f"{meeting}: no manual word file")
    return " ".join(out)


def ami_corpus() -> dict[str, str]:
    """Meeting -> ami_text of every meeting in which nobody of a `new` or `reserve` recording speaks. The others are not opened."""
    import nonspeech

    speakers = nonspeech.speakers_of_meetings()
    meetings = sorted({p.name.split(".")[0] for p in Path(nonspeech.MANUAL, "words").glob("*.words.xml")})
    return {m: ami_text(m) for m in meetings if not speakers[m] & nonspeech.LATER_PEOPLE}


def _in_sentences(text: str):
    """(word as _surface gives it, whether it starts a sentence) of an ami_text."""
    start = True
    for token in text.split():
        if token in (".", "?", "!"):
            start = True
            continue
        for w in _surface(token):
            yield w, start
            start = False


def english_candidates(references: dict[str, list[dict]], corpus: dict[str, str], own: dict[str, str]) -> dict[str, list[tuple[str, str]]]:
    """Recording -> its candidate (term, class) in list order, from its reference, the corpus of `ami_corpus` and `own`, the
    ami_text of the recording itself (the references have no punctuation)."""
    said_in: dict[str, set[str]] = {}
    lower: set[str] = set()
    inside: set[str] = set()  # written with a capital where no sentence starts
    for meeting, text in [*corpus.items(), *((None, t) for t in own.values())]:
        for w, starts in _in_sentences(text):
            if meeting:
                said_in.setdefault(w.casefold(), set()).add(meeting)
            if w[0].islower():
                lower.add(w.casefold())
            elif not starts:
                inside.add(w.casefold())
    out = {}
    for rec, ref in references.items():
        forms: dict[str, list[str]] = {}
        for entry in ref:
            for w in _surface(entry["text"]):
                forms.setdefault(w.casefold(), []).append(w)
        ranked = []
        for key, here in forms.items():
            if not re.fullmatch(r"[a-z]+", key) or key in FILLERS:
                continue
            spelled = key not in lower and all(w.isupper() and len(w) > 1 for w in here)
            name = not spelled and key not in lower and key in inside and all(w[0].isupper() for w in here)
            if len(key) < (3 if spelled else 4):
                continue
            outside = sum(series(m) != series(rec) for m in said_in.get(key, ()))
            if not (spelled or name) and outside > OUTSIDE_MEETINGS:
                continue
            term = max(sorted(set(here)), key=here.count)
            kind = "spelled" if spelled else "name" if name else "other"
            ranked.append(((not (spelled or name), outside, -len(here), -len(key), key), (term, kind)))
        out[rec] = [t for _, t in sorted(ranked)]
    return out


def thai_candidates(references: dict[str, list[dict]]) -> dict[str, list[tuple[str, str]]]:
    from pythainlp.corpus.common import thai_stopwords
    from pythainlp.tokenize import word_tokenize

    stop = thai_stopwords()
    numbers = re.compile(r"(?:ศูนย์|หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า|สิบ|เอ็ด|ยี่|ร้อย|พัน|หมื่น|แสน|ล้าน)+")
    whole = {rec: " | ".join(e["text"] for e in ref) for rec, ref in references.items()}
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
            others = sum(count(t, w, "th") > 0 for r, t in whole.items() if r != rec)
            if others > (1 if latin else 0):
                continue
            ranked.append(((not latin, -n, -len(norm), norm), w))
        seen, terms = set(), []
        for _, w in sorted(ranked):
            if normalise.thai_text(w) not in seen:
                seen.add(normalise.thai_text(w))
                terms.append((w, "latin" if w.isascii() else "thai"))
        out[rec] = terms
    return out


def _fits(terms: list[str], ranks) -> bool:
    return ranks is None or whisper_token_count(prompt_of(terms), ranks) <= PROMPT_TOKENS


def draw(pool: list[str], n: int, ranks) -> list[str]:
    """The first `n` terms of `pool` that fit the token limit together (fewer when there are not enough). A term is passed over
    when even the shortest ones left could not fill the rest of the list after it."""
    size = {t: 0 if ranks is None else whisper_token_count(t, ranks) for t in pool}
    out: list[str] = []
    for i, t in enumerate(pool):
        if len(out) == n:
            break
        fill = sorted(pool[i + 1:], key=size.get)[:n - len(out) - 1]
        if _fits(out + [t] + fill, ranks):
            out.append(t)
    return out


def build_lists(references: dict[str, list[dict]], languages: dict[str, str], ranks: dict[bytes, int] | None,
                corpus: dict[str, str], own: dict[str, str]) -> dict:
    """recording -> {"language", "right": [...], "wrong": [...], "classes": {term of either list: class}}."""
    by_language = {lang: {r: references[r] for r in references if languages[r] == lang} for lang in sorted(set(languages.values()))}
    right, kinds = {}, {}
    for language, refs in by_language.items():
        candidates = thai_candidates(refs) if language == "th" else english_candidates(refs, corpus, own)
        for rec, terms in candidates.items():
            chosen = []
            for t, kind in terms:
                if len(chosen) == MAX_TERMS:
                    break
                if occurrences(refs[rec], t, language) and _fits(chosen + [t], ranks):
                    chosen.append(t)
                    kinds[rec, t] = kind
            if len(chosen) < MIN_TERMS:
                raise ValueError(f"{rec}: only {len(chosen)} terms, want {MIN_TERMS} or more")
            right[rec] = chosen
    out = {}
    for rec in references:
        language = languages[rec]
        whole = [e["text"] for e in references[rec]]
        hay = normalise.thai_text(" ".join(whole)) if language == "th" else " ".join(english_words(" ".join(whole)))
        norm = normalise.thai_text if language == "th" else (lambda t: " ".join(english_words(t)))
        source = {t: kinds[r, t] for r, ts in right.items() if r != rec and languages[r] == language for t in ts if norm(t) not in hay}
        pool = sorted(source)
        random.Random(f"{SEED}:{rec}").shuffle(pool)
        wrong = draw(pool, len(right[rec]), ranks)
        if len(wrong) != len(right[rec]):
            raise ValueError(f"{rec}: only {len(wrong)} wrong terms for {len(right[rec])} right ones")
        out[rec] = {"language": language, "right": right[rec], "wrong": wrong,
                    "classes": {**{t: source[t] for t in wrong}, **{t: kinds[rec, t] for t in right[rec]}}}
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
    """75 judged quiet clips by a fixed seeded rule, one per stretch: 38 AMI clips where the app hears voice (1 s or more), 22 AMI
    clips where it doesn't, 15 made noise clips (2 or 3 of each kind). Never digital silence, never the twelve that may hold talk.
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
    each, spare = divmod(CLIPS["made", "noise"], len(kinds))
    for i, kind in enumerate(kinds):
        out += take([r for r in ok if r["source"] == "made" and r["kind"] == kind], each + (i < spare), stretches)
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


class RequestFailed(Exception):
    """The request could not be made for a reason of our own side. It names the kind of error and nothing from it."""


class Sender:
    """One POST per phrase, like CloudSpeechSession: a server error, a timeout or a dropped connection is tried once more, a refusal
    is not. On top of the app: a 400 to a request with a word list is sent again without it and counted as a refusal.
    The limit holds over every run and process that shares `ledger`. Before each attempt the file is locked and added up again,
    and the worst-case price is booked; a reported cost above it is booked after the reply. A booking is never taken back."""

    def __init__(self, api_key: str, *, limit_usd: float, ledger: Path, models: dict, base_url: str = "https://openrouter.ai/api/v1",
                 timeout: float = 120):
        # Checked here because an http library quotes a header value it refuses, key and all. This message must not quote it.
        if not re.fullmatch(r"[!-~]+", api_key):
            raise ValueError("api_key is empty or holds whitespace, a control character or a non-ASCII character")
        if not limit_usd > 0:
            raise ValueError("limit_usd must be above 0")
        self._key, self.limit, self.ledger, self.models = api_key, float(limit_usd), Path(ledger), models
        self.url, self.timeout = urlsplit(base_url.rstrip("/") + "/audio/transcriptions"), timeout
        self.spent = 0.0
        with self._locked_ledger():
            pass

    @contextlib.contextmanager
    def _locked_ledger(self):
        """The ledger file, held by this thread alone, with `spent` added up from it."""
        self.ledger.parent.mkdir(parents=True, exist_ok=True)
        with open(self.ledger, "a+") as f:
            fcntl.flock(f, fcntl.LOCK_EX)  # held until the file is closed
            f.seek(0)
            self.spent = sum(json.loads(x)["usd"] for x in f.read().splitlines())
            yield f

    def __repr__(self):
        return f"Sender(host={self.url.hostname}, limit_usd={self.limit}, spent={self.spent:.4f})"

    def price(self, model: str, seconds: float, with_list: bool) -> float:
        m = self.models[model]
        return m["usd_per_s"] * max(seconds, m["min_s"]) * (1 + (m["list_surcharge"] if with_list else 0))

    def _book(self, f, usd: float, what: str, **extra):
        f.write(json.dumps({"usd": usd, "what": what, **extra}) + "\n")
        f.flush()
        os.fsync(f.fileno())
        self.spent += usd

    def send(self, meeting: str, samples: np.ndarray, codes: list[str], model: str, terms: list[str] = (), field: str | None = None) -> dict:
        """`samples` as the app would send them (after its gain). -> {status "ok"|"failed", text, cost_usd, attempts, refused, kind, http}.
        Raises NotPublic, LimitReached or KeyRefused."""
        if meeting not in public_meetings():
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
                with self._locked_ledger() as ledger:
                    if self.spent + estimate > self.limit:
                        raise LimitReached(f"limit {self.limit} USD: spent {self.spent:.6f}, the next request may cost {estimate:.6f}")
                    self._book(ledger, estimate, f"{model} {meeting} {seconds:.3f}s")
                out["attempts"] += 1
                kind, status, reply = self._post(parts)
                out.update(kind=kind, http=status)
                if kind is None:
                    cost = (reply.get("usage") or {}).get("cost")
                    out.update(status="ok", text=reply["text"].strip(), cost_usd=cost)
                    if cost is not None:
                        with self._locked_ledger() as ledger:
                            self._book(ledger, max(0.0, cost - estimate), f"{model} {meeting} reply", reported_usd=cost)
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
        unexpected = None
        try:
            connection.request("POST", self.url.path, multipart(parts, boundary),
                               {"Authorization": f"Bearer {self._key}", "Content-Type": f'multipart/form-data; boundary="{boundary}"'})
            response = connection.getresponse()
            body = response.read()
        except socket.timeout:
            return "TimedOut", None, None
        except (OSError, http.client.HTTPException):
            return "Unreachable", None, None
        except Exception as error:  # a library's own words can quote the headers: keep the kind of error only
            unexpected = type(error).__name__
        finally:
            connection.close()
        if unexpected:  # raised outside the except block, so the original error is not chained to it
            raise RequestFailed(f"the request could not be made ({unexpected})")
        if not 200 <= response.status < 300:
            return ("ServerError" if response.status >= 500 else "RateLimited" if response.status == 429 else "Rejected"), response.status, None
        try:
            reply = json.loads(body)
            if not isinstance(reply.get("text"), str) or self._key in reply["text"]:
                raise ValueError
        except (ValueError, AttributeError):
            return "BadResponse", response.status, None
        return None, response.status, reply


# ---------------------------------------------------------------- what is public, the saved files, the run

def public_meetings() -> frozenset[str]:
    """The fixed list above, without anything internal."""
    return (frozenset(RECORDINGS) | CLIP_MEETINGS) - INTERNAL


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

    check_plan(plan)
    quiet = {r["id"]: r for r in quiet_rows()}
    for p in plan["phrases"]:
        yield p["id"], p["meeting"], p["meeting"], (lambda p=p: phrase_audio(p)), rows[p["meeting"]]["language"]
    for c in plan["clips"]:
        if (source := quiet[c["id"]]["from_meeting"]) and source != c["meeting"]:
            raise NotPublic(f"{c['id']}: the plan says it is from {c['meeting']}, it is from {source}")
        yield c["id"], c["meeting"], c["list"], (lambda c=c: common.load_audio(quiet[c["id"]]["audio"])), "en"


def check_plan(plan: dict, todo=()) -> None:
    """Raises NotPublic when the plan or the work list names anything that is not on the fixed list, before anything is sent."""
    public = public_meetings()
    named = [(p["meeting"], p["meeting"]) for p in plan["phrases"]] + [(c["meeting"], c["list"]) for c in plan["clips"]]
    for meeting, listed in named + [(meeting, listed) for _, meeting, listed, _, _ in todo]:
        if meeting not in public or listed not in RECORDINGS:
            raise NotPublic(f"{meeting} with the list of {listed}: only public tune and check recordings and public quiet clips are sent")


def jobs_of(todo: list, models: list[str]) -> list[tuple]:
    """(item, model, arm) in one seeded, mixed order over recordings, clips, models and lists. The three lists of one item and
    model follow each other, so a stopped run is not lopsided."""
    rng = random.Random(f"{SEED}:order")
    todo = list(todo)
    rng.shuffle(todo)
    return [(item, model, arm) for item in todo for model in rng.sample(models, len(models)) for arm in rng.sample(ARMS, len(ARMS))]


def run_plan(sender: Sender, plan: dict, lists: dict, out: Path, todo, gain, models=None, workers: int = 4) -> dict:
    """Each item of `todo` (see items()) with each model and arm, saved as <out>/<model>/<arm>/<item id>.json. A saved "ok" reply for
    the same audio and words is not sent again. LimitReached and KeyRefused stop the run; what was saved stays. After
    MAX_REFUSED_IN_A_ROW answers of 429 or 404 for one model and arm, nothing more is started for that model (requests already on
    their way are finished); it is named under "stopped", and the same call goes on with it later."""
    todo = list(todo)
    check_plan(plan, todo)
    jobs = jobs_of(todo, list(models or plan["models"]))
    tally = {"sent": 0, "kept": 0, "failed": 0, "stopped": []}
    lock, stop, refused = threading.Lock(), [], {}

    def one(job):
        (item, meeting, listed, load, language), model, arm = job
        if stop or model in tally["stopped"]:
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
                if reply["status"] == "ok":
                    refused[model, arm] = 0
                elif reply["http"] in (404, 429):
                    refused[model, arm] = refused.get((model, arm), 0) + 1
                    if refused[model, arm] >= MAX_REFUSED_IN_A_ROW and model not in tally["stopped"]:
                        tally["stopped"].append(model)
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

def figure(arms: dict, key: str) -> dict:
    """One class (or "judged", "all") over the three arms: times said, times right per arm, and the share right with the right list
    (and with the wrong one) minus the share with no list, in points."""
    said = arms["none"]["right_list"][key]["said"]
    right = {a: arms[a]["right_list"][key]["right"] for a in ARMS}
    gain = lambda a: 100 * (right[a] - right["none"]) / said if said else None
    return {"said": said, "right": right, "gain_points": gain("right"), "wrong_list_gain_points": gain("wrong")}


def summarise(plan: dict, lists: dict, replies: Path, rows: dict, work: Path) -> dict:
    """Per model, from the saved replies: `role` (ROLES), `result`, the `judged` figure (names, other English, Thai script), the
    figure of each class beside it, how many more listed terms were invented with the right list than with none (all classes), and
    the control model's judged figure. A model other than the control whose every list was refused reads "not tested" and carries
    no figure; so does a model with nothing to compare. Only items with an "ok" reply in all three arms are compared; the rest are
    listed under `left_out`. Under `arms`: every reply counted against its recording's right and wrong list, per class; the word
    error per recording over the sent phrases; and how many clip replies hold a term of the list sent (no list: the right list)."""
    phrases, clips = {p["id"]: p for p in plan["phrases"]}, {c["id"]: c for c in plan["clips"]}
    refs = {r: json.loads(Path(row["reference"]).read_text()) for r, row in rows.items()}
    said = {(r, t): occurrences(refs[r], t, lists[r]["language"]) for r in rows for t in lists[r]["right"] + lists[r]["wrong"]}
    out = {}
    for model in plan["models"]:
        have = {a: {p.stem: json.loads(p.read_text()) for p in (Path(replies) / model / a).glob("*.json")} for a in ARMS}
        ok = {i for i in [*phrases, *clips] if all(have[a].get(i, {}).get("status") == "ok" for a in ARMS)}
        listed_replies = [r for a in ("right", "wrong") for r in have[a].values() if r["status"] == "ok" or r["refused"]]
        all_refused = bool(listed_replies) and all(r["refused"] for r in listed_replies)
        one = out[model] = {"role": ROLES.get(model), "result": "tested", "left_out": sorted(set([*phrases, *clips]) - ok),
                            "refused": sum(r["refused"] for a in ARMS for r in have[a].values())}
        if not ok or (all_refused and one["role"] != "control"):
            one["result"] = "not tested"
            continue
        one["arms"] = {}
        for arm in ARMS:
            keys = ("all", "judged", *CLASSES)
            empty = lambda: {key: {"said": 0, "right": 0, "invented": 0} for key in keys}
            a = {"right_list": empty(), "wrong_list": empty(), "clips": len(ok & set(clips)), "clips_repeating": 0, "words": {},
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
                        kind = CLASS_OF[lists[rec]["classes"][term]]
                        for key in ("all", kind, *(["judged"] if kind in JUDGED else [])):
                            for k in got:
                                a[f"{which}_list"][key][k] += got[k]
            for rec, spoken in sent.items():
                row = words_row(rows[rec], spoken, Path(work) / "ref-sent")
                a["words"][rec] = {k: row[k] for k in ("unit", "ref_tokens", "error", "missing", "wrong", "added")}
            one["arms"][arm] = a
        one["judged"] = figure(one["arms"], "judged")
        one["classes"] = {c: figure(one["arms"], c) for c in CLASSES}
        one["invented_listed_more"] = one["arms"]["right"]["right_list"]["all"]["invented"] - one["arms"]["none"]["right_list"]["all"]["invented"]
    control = next((m for m, one in out.items() if one["role"] == "control"), None)
    for model, one in out.items():
        if model != control and one["result"] == "tested":
            one["control"] = {"model": control, "judged": out[control].get("judged") if control else None}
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


# Prices and hosts read on 2026-12-24: openrouter.ai/api/v1/models?output_modalities=transcription and …/models/<id>/endpoints.
# `min_s` (console.groq.com/docs/speech-to-text) and `list_surcharge` (elevenlabs.io/docs/api-reference/speech-to-text/convert)
# are the hosts' own billing rules, read the same day. ElevenLabs' pricing page names 0.05 USD an hour for keyterms instead, which
# is 25% of its 0.20. `only` pins a model to one host, so that its three lists run on the same one.
MODELS = {
    "keyterms": {"id": "elevenlabs/scribe-v3", "field": "keyterms", "only": None, "usd_per_s": 0.0000555555555556, "min_s": 0, "list_surcharge": 0.2},
    "prompt": {"id": "openai/whisper-large-v3", "field": "prompt", "only": "groq", "usd_per_s": 0.0000308333333333, "min_s": 10, "list_surcharge": 0},
    "neither": {"id": "qwen/qwen3-asr-1.7b", "field": "prompt", "only": "deepinfra", "usd_per_s": 0.0000075, "min_s": 0, "list_surcharge": 0},
}


def build() -> dict:
    import common

    rows = recording_rows()
    references = {r: json.loads(Path(row["reference"]).read_text()) for r, row in rows.items()}
    languages = {r: row["language"] for r, row in rows.items()}
    ranks = load_ranks(common.PROOF / "whisper-small/small-tokens.txt")
    own = {r: ami_text(r) for r in rows if languages[r] == "en"}
    lists = build_lists(references, languages, ranks, ami_corpus(), own)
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
