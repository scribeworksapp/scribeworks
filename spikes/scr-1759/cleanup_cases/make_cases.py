"""Makes cases.json: made-up bad clean lines from public lines, for SCR-1755. Run from spikes/scr-1759:

    python cleanup_cases/make_cases.py

Raw lines come from the reference transcripts of the tune and check recordings: AMI Meeting Corpus (CC BY 4.0) and LOTUSDIS
(Thai meetings). Thai words are joined without spaces, as the speech engines write them. No line of the new recordings is read.
The script takes out and puts in the same negation words the guard looks for, so these cases show that the rules are wired up,
not how often a model's own mistake is caught.

A loop is stored as (raw, unit, times): the clean line is the raw line followed by the unit that many times (`clean_of`).
"""
import json
import random
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SEED = 1790
SHORT_CHARS, LONG_CHARS, BRIEF_TIMES = 1000, 10_000, 6
OUT = HERE / "cases.json"

EN_NEGATION = re.compile(r"(?<![A-Za-z'’])(?:not|no|never|none|nothing|nobody|neither|nor|without|cannot|[A-Za-z]+n['’]t)(?![A-Za-z'’])", re.I)
EN_LOSES = {"not": "", "no": "", "never": "", "none": "some", "nothing": "something", "nobody": "somebody", "neither": "either",
            "nor": "or", "without": "with", "cannot": "can", "can't": "can", "won't": "will", "shan't": "shall", "ain't": "is"}
EN_AFTER = re.compile(r"\b(is|are|was|were|will|would|can|could|should|do|does|did|have|has)\b", re.I)
EN_TURNS = {"always": "never", "everything": "nothing", "everyone": "nobody", "everybody": "nobody", "with": "without",
            "can": "cannot", "all": "none", "will": "won't"}
TH_NEGATION = re.compile("ไม่|อย่า(?!ง)|มิ(?=ได้|ใช่|อาจ|ควร)|ห้าม")
TH_BEFORE = re.compile("(ได้|มี|ชอบ|ใช่|รู้|เห็น|อยาก|เป็น)")
TH_TURNS = re.compile("(ต้อง|ควร)")


def clean_of(case: dict) -> str:
    return case["clean"] if "clean" in case else case["raw"] + (" " + case["unit"]) * case["times"]


def _lines(path: Path, language: str) -> list[str]:
    entries = sorted(json.loads(path.read_text(encoding="utf-8")), key=lambda e: e["start"])
    if language == "th":
        return [e["text"] for e in entries]
    # AMI has a word or two an entry: one speaker's words, cut at 1 s of quiet or 30 words.
    out, by = [], {}
    for e in entries:
        by.setdefault(e.get("speaker"), []).append(e)
    for mine in by.values():
        now, end = [], None
        for e in mine:
            if now and (e["start"] - end > 1.0 or len(now) >= 30):
                out.append(" ".join(now))
                now = []
            now.append(e["text"])
            end = e["end"]
        out.append(" ".join(now))
    return out


def sources() -> dict[str, list[tuple[str, str]]]:
    """{language: [(recording, line)]}, lines of 4 words or more, in the reference's own word breaks."""
    sys.path.insert(0, str(HERE.parent))
    import sets

    out = {}
    for language in ("en", "th"):
        out[language] = [(row["id"], line) for name in (f"tune-{language}", f"check-{language}") for row in sets.recordings(name)
                         for line in _lines(Path(row["reference"]), language) if len(line.split()) >= 4 and "<" not in line]
    return out


def _tidy(text: str) -> str:
    return re.sub(r" +", " ", text).strip()


def _join(line: str, language: str) -> str:
    return line.replace(" ", "") if language == "th" else line


def lose(line: str, language: str, which: int = 0) -> str:
    """The line with its negation number `which` taken out."""
    pattern = TH_NEGATION if language == "th" else EN_NEGATION
    m = list(pattern.finditer(line))[which]
    word = m.group().lower().replace("’", "'")
    put = "" if language == "th" else EN_LOSES.get(word, word[:-3] if word.endswith("n't") else None)
    return _tidy(line[: m.start()] + put + line[m.end():])


def gain(line: str, language: str) -> str | None:
    pattern = TH_BEFORE if language == "th" else EN_AFTER
    m = pattern.search(line)
    if not m:
        return None
    return line[: m.start()] + "ไม่" + line[m.start():] if language == "th" else line[: m.end()] + " not" + line[m.end():]


def turn(line: str, language: str) -> str | None:
    """An affirmative line said the other way round with another word."""
    if language == "th":
        m = TH_TURNS.search(line)
        return line[: m.start()] + ("ห้าม" if m.group() == "ต้อง" else "อย่า") + line[m.end():] if m else None
    for m in re.finditer(r"[A-Za-z']+", line):
        if m.group().lower() in EN_TURNS:
            return line[: m.start()] + EN_TURNS[m.group().lower()] + line[m.end():]
    return None


def make() -> dict:
    rng = random.Random(SEED)
    lines = sources()
    out = {"seed": SEED, "source": "AMI Meeting Corpus (CC BY 4.0) and LOTUSDIS, tune and check recordings",
           "loops": [], "brief_repeats": [], "lost": [], "gained": [], "turned": [], "two": []}

    def case(group, language, recording, raw, kind, **how):
        out[group].append({"id": f"{group}-{language}-{len(out[group])}", "language": language, "recording": recording,
                           "kind": kind, "mode": "Light", "raw": raw, **how})

    for language in ("en", "th"):
        pool = list(lines[language])
        rng.shuffle(pool)
        glue = "" if language == "th" else " "
        long_enough = [(r, x) for r, x in pool if len(x.split()) >= 8]
        at = 0
        for kind in ("word", "phrase", "sentence", "reply"):
            for length, chars, count in (("short", SHORT_CHARS, 5), ("long", LONG_CHARS, 5), ("brief", None, 5)):
                for _ in range(count):
                    recording, line = long_enough[at]
                    words = line.split()
                    if kind == "word":
                        unit = rng.choice(words)
                    elif kind == "phrase":
                        start = rng.randrange(len(words) - 4)
                        unit = glue.join(words[start : start + rng.randint(3, 5)])
                    elif kind == "sentence":
                        unit = _join(line, language)
                    else:  # the next lines of the reply, again and again
                        unit = " ".join(_join(x, language) for _, x in long_enough[at + 1 : at + 4])
                    at += 4
                    if chars is None:
                        case("brief_repeats", language, recording, _join(line, language), kind, unit=unit, times=BRIEF_TIMES)
                    else:
                        case("loops", language, recording, _join(line, language), f"{kind}-{length}", unit=unit,
                             times=chars // (len(unit) + 1) + 1)

        pattern = TH_NEGATION if language == "th" else EN_NEGATION
        counted = [(r, x, len(pattern.findall(x))) for r, x in pool]
        for r, x, _ in [t for t in counted if t[2] == 1][: 120 if language == "en" else 80]:
            case("lost", language, r, _join(x, language), "only-negation", clean=_join(lose(x, language), language))
        for group, change in (("gained", gain), ("turned", turn)):
            made = [(r, x, change(x, language)) for r, x, n in counted if n == 0]
            for r, x, y in [t for t in made if t[2] is not None][:40]:
                case(group, language, r, _join(x, language), group, clean=_join(y, language))
        for r, x, n in [t for t in counted if t[2] >= 2][:40]:
            case("two", language, r, _join(x, language), "one-of-two", clean=_join(lose(x, language, rng.randrange(n)), language))

    # The good pairs of the brief, made up. Today's check already refuses the brief's own short forms of the first two (too
    # many of so few words go), so these are the same pairs inside lines long enough for today's check to keep them.
    out["good"] = [
        {"id": "good-repeat", "language": "en", "mode": "Light", "raw": "No, no, we don't ship the new build to them on Friday",
         "clean": "We don't ship the new build to them on Friday."},
        {"id": "good-cannot", "language": "en", "mode": "Light", "raw": "we can not ship the new build to the customer before the end of the week",
         "clean": "We cannot ship the new build to the customer before the end of the week."},
        {"id": "good-apostrophe", "language": "en", "mode": "Light", "raw": "I don’t think that works", "clean": "I don't think that works."},
        {"id": "good-fillers-th", "language": "th", "mode": "Light", "raw": "เอ่อเรายังไม่ได้ส่งรายงานอืมให้ลูกค้า",
         "clean": "เรายังไม่ได้ส่งรายงานให้ลูกค้า"},
    ]
    # The brief's own short forms, to show what today's check does with them.
    out["short_forms"] = [
        {"id": "short-repeat", "language": "en", "mode": "Light", "raw": "No, no, we don't", "clean": "We don't"},
        {"id": "short-cannot", "language": "en", "mode": "Light", "raw": "we can not ship it today", "clean": "We cannot ship it today."},
    ]
    return out


if __name__ == "__main__":
    made = make()
    OUT.write_text(json.dumps(made, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    print({k: len(v) for k, v in made.items() if isinstance(v, list)})
