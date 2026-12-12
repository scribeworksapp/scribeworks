"""Text to the tokens that are scored: words for English, characters for Thai. Every token keeps the index of the source
it came from (a reference word, or a hypothesis piece), so times and speakers survive the normalising.

English: whisper's EnglishTextNormalizer over the whole text, the same for both sides. AMI writes spelled letters as
"L_C_D_"; they become "LCD" first. Brackets are dropped line by line, so one stray "(" can't swallow a meeting.

Thai, the same for both sides: NFC; sara am written as two characters becomes one; digits (Thai or Arabic) become Thai
number words, since LOTUSDIS spells numbers out; "ๆ" becomes the word before it again, since LOTUSDIS writes repeats in
full; Latin letters stay, lower case, so an English word the reference has in Thai script counts as wrong. Then only
letters, vowel and tone marks, and digits are kept.
"""
import re, unicodedata
from functools import lru_cache

from pythainlp.tokenize import word_tokenize
from pythainlp.util import num_to_thaiword
from rapidfuzz.distance import Levenshtein
from whisper_normalizer.english import EnglishTextNormalizer

_english = EnglishTextNormalizer()
_word = lru_cache(maxsize=None)(lambda text: tuple(_english(text).split()))
_SPELLED = re.compile(r"\b(?:[A-Za-z]_)+[A-Za-z]?")
_BRACKETS = re.compile(r"[<\[][^>\]]*[>\]]|\([^)]*\)")
_NUMBER = re.compile(r"\d[\d,]*")
_THAI_DIGITS = str.maketrans("๐๑๒๓๔๕๖๗๘๙", "0123456789")


def english(sources: list[str]) -> list[tuple[str, int]]:
    words, owner = [], []
    for k, text in enumerate(sources):
        text = _SPELLED.sub(lambda m: m[0].replace("_", ""), text)
        text = re.sub(r"[\[\]()<>]", " ", _BRACKETS.sub(" ", text))
        for w in text.split():
            words.append(w)
            owner.append(k)
    whole = _english(" ".join(words)).split()
    # Numbers and contractions change the word count, so tokens find their source through the word-by-word version.
    alone = [(t, owner[i]) for i, w in enumerate(words) for t in _word(w)]
    out: list[tuple[str, int]] = []
    for op in Levenshtein.opcodes([t for t, _ in alone], whole):
        a, n = op.src_start, op.src_end - op.src_start
        for j in range(op.dest_start, op.dest_end):
            if n:
                source = alone[a + (j - op.dest_start) * n // (op.dest_end - op.dest_start)][1]
            else:
                source = alone[max(0, min(a, len(alone) - 1) - 1)][1] if alone else 0
            out.append((whole[j], source))
    return out


def _spoken(digits: str) -> str:
    """A number as read out; one with a leading zero, like a speaker's number, is read digit by digit."""
    if len(digits) > 1 and digits[0] == "0":
        return "".join(num_to_thaiword(int(d)) for d in digits)
    return num_to_thaiword(int(digits))


def thai_text(text: str) -> str:
    text = unicodedata.normalize("NFC", text).replace("ํา", "ำ").translate(_THAI_DIGITS).lower()
    text = _NUMBER.sub(lambda m: _spoken(m[0].replace(",", "")), text)
    if "ๆ" in text:
        words = []
        for w in word_tokenize(text.replace("ๆ", " ๆ "), keep_whitespace=False):
            if w == "ๆ":
                words += words[-1:]
            else:
                words.append(w)
        text = "".join(words)
    return "".join(c for c in text if unicodedata.category(c)[0] in "LMN")


def thai(sources: list[str]) -> list[tuple[str, int]]:
    return [(c, k) for k, text in enumerate(sources) for c in thai_text(text)]


TOKENS = {"en": english, "th": thai}
