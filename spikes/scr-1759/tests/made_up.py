"""Made-up recordings for the scorer's tests: a row, a reference and an rttm in a temporary folder, no audio, no model."""
import json
import random
from pathlib import Path

SYLLABLES = ["ba", "ko", "ru", "mi", "te", "sa", "no", "li", "pe", "du", "fa", "go", "hu", "ji", "ve", "wo"]


def vocabulary(n=300, seed=5):
    rng = random.Random(seed)
    words = set()
    while len(words) < n:
        words.add("".join(rng.choice(SYLLABLES) for _ in range(3)))
    return sorted(words)


def make_row(folder: Path, name, entries, language="en", set_name="made-up", group="g1", duration_s=None, folder_name="ref"):
    """`entries`: [{start, end, speaker, text}]. The rttm has one turn per entry."""
    folder = Path(folder)
    ref_dir = folder / folder_name
    ref_dir.mkdir(parents=True, exist_ok=True)
    (ref_dir / f"{name}.json").write_text(json.dumps(entries, ensure_ascii=False))
    rttm = folder / f"{name}.rttm"
    rttm.write_text("".join(f"SPEAKER {name} 1 {e['start']:.3f} {e['end'] - e['start']:.3f} <NA> <NA> {e['speaker']} <NA> <NA>\n"
                            for e in entries))
    return {"id": name, "set": set_name, "language": language, "audio": str(folder / f"{name}.wav"),
            "reference": str(ref_dir / f"{name}.json"), "rttm": str(rttm),
            "duration_s": duration_s or max(e["end"] for e in entries) + 1, "speakers": len({e["speaker"] for e in entries}),
            "group": group, "heard_before": []}


def long_entries(seed, minutes=20, words_per_line=12, every_s=5):
    rng = random.Random(seed)
    vocab = vocabulary()
    return [{"start": t, "end": t + 4.0, "speaker": f"p{(t // every_s) % 2}", "text": " ".join(rng.choice(vocab) for _ in range(words_per_line))}
            for t in range(0, minutes * 60, every_s)]


def _alpha(n):
    out = ""
    while True:
        out = "abcdefghijklmnopqrstuvwxyz"[n % 26] + out
        n = n // 26 - 1
        if n < 0:
            return out


def lines_with_errors(entries, share, seed):
    """The reference as lines, with exactly `share` of its words replaced. The same seed gives the same order, so a smaller
    share replaces a subset of the words a larger share does."""
    rng = random.Random(seed)
    total = sum(len(e["text"].split()) for e in entries)
    order = list(range(total))
    rng.shuffle(order)
    rank = {i: r for r, i in enumerate(order)}
    wrong = round(share * total)
    out, i = [], 0
    for e in entries:
        words = []
        for w in e["text"].split():
            words.append(f"zq{_alpha(rank[i])}" if rank[i] < wrong else w)
            i += 1
        out.append({"start": e["start"], "end": e["end"], "text": " ".join(words), "speaker": e["speaker"]})
    return out


def turns_of(entries):
    return [[round(e["start"] * 1000), round(e["end"] * 1000), e["speaker"]] for e in entries]
