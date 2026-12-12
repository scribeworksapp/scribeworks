"""SCR-1358: the transcript's wrong-speaker share under any join, from cached decodes only (it never loads a model).
Words cut at pauses, speakers by token time. `spk_rejoin.py [set ...]`"""
import json, sys

import cutter
import speakers
import spk_joins
import stats
from common import load_audio
from decoder import Cache, Decoder
from pipeline import Audio, transcribe
from score import score
from spk_lib import in_set, windows, write

JOINS = {
    "app 0.5": lambda w, n: speakers.join_windows(w, 0.5),
    "app 0.6": lambda w, n: speakers.join_windows(w, 0.6),
    "big 0.6": lambda w, n: spk_joins.big(w, 0.6),
    "big 0.65": lambda w, n: spk_joins.big(w, 0.65),
    "big 0.7": lambda w, n: spk_joins.big(w, 0.7),
    "app 0.5, count known": lambda w, n: speakers.join_windows(w, 0.5, count=n),
    "big 0.65, count known": lambda w, n: spk_joins.big(w, 0.65, most=n),
    "app 0.6, count known": lambda w, n: speakers.join_windows(w, 0.6, count=n),
    "told": lambda w, n: spk_joins.told(w, n),
}
MODELS = {"en": [("parakeet", 15, 0.06), ("sensevoice", 15, None)], "th": [("thai", 28, None)]}


class CachedOnly(Decoder):
    def load(self, *_):
        raise LookupError("not decoded yet")


def run(meeting, model, cap, level, turns, decoder, phrases, audio, louder):
    samples = audio.of(meeting)
    decode = lambda a, b: decoder.decode(model, meeting, samples, a, b, louder)
    lines, _, cuts, _ = transcribe({"order": "token"}, meeting, phrases, turns, decode)
    spans = [(p.start_ms / 1000, p.end_ms / 1000) for p in phrases]
    return {"score": score(json.loads(open(meeting["reference"]).read()), meeting["language"], lines, spans, cuts)}


if __name__ == "__main__":
    decoder, audio, kept = CachedOnly(Cache()), Audio(), {}
    print("| set | model | window | join | wrong speaker % | people | points against app 0.5, 10 min (95%) |\n" + "|---" * 7 + "|")
    for s in sys.argv[1:] or ("en-tune", "th-tune", "en-check", "en-fresh", "th-check"):
        meetings = in_set(s)
        for model, cap, level in MODELS[meetings[0]["language"]]:
            cut = {}
            for m in meetings:
                x = load_audio(m["audio"])
                cut[m["id"]] = (cutter.phrases_for(x, {"cap_s": cap, "pause_ms": 300, "cut_level": cutter.TARGET_LEVEL})[0],
                                cutter.cutting_gain(x, level) if level else None)
            base = None
            for minutes in (10, 5, 3):
                if any(windows(m, minutes) is None for m in meetings):
                    continue
                for name, join in JOINS.items():
                    runs, people = {}, []
                    try:
                        for m in meetings:
                            j = join(windows(m, minutes), m["speakers"])
                            people.append(f"{j['count']}/{m['speakers']}")
                            runs[m["id"]] = run(m, model, cap, level, j["turns"], decoder, cut[m["id"]][0], audio, cut[m["id"]][1])
                    except LookupError as e:
                        print(f"| {s} | {model} | {minutes} | {name} | {e} | | |")
                        break
                    base = base or runs
                    d = stats.bootstrap(base, runs, 2, 3)
                    share = 100 * stats._pooled(list(runs.values()), "aligned", "wrong_speaker")
                    kept[f"{s}|{model}|{minutes}|{name}"] = {"wrong_speaker": share, **{k: d[k] for k in ("diff", "low", "high")}, "people": people}
                    print(f"| {s} | {model} {cap} s | {minutes} | {name} | {share:.1f} | {' '.join(people)} | {d['diff']:+.1f} ({d['low']:+.1f} to {d['high']:+.1f}) |", flush=True)
    write(f"rejoin-{'-'.join(sys.argv[1:]) or 'all'}.json", kept)
