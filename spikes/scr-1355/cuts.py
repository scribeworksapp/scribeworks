"""What each cutter does to a set, with no speech model: endings, lengths, words it leaves out, audio it keeps."""
import json, statistics
from collections import Counter

import cutter
from common import RATE, Clock, load_audio, load_now
from pipeline import TODAY
from score import reference_tokens


def table(meetings, cap_s, pause_ms, merge_gap_ms):
    print("| set | meeting | cutter | gain | phrases | pause | cap | recovery | flush | median s | words outside % | audio decoded % | s per hour of audio |")
    print("|" + "---|" * 13)
    total: dict = {}
    for m in meetings:
        x = load_audio(m["audio"])
        middle = [(r[1] + r[2]) / 2 for r in reference_tokens(json.loads(open(m["reference"]).read()), m["language"])]
        for how in ("app", "silero", "floor"):
            for gain in ("level", "none"):
                s = {**TODAY, "cap_s": cap_s, "pause_ms": pause_ms, "cutter": how, "cut_gain": gain, "merge_gap_ms": merge_gap_ms}
                with Clock() as clock:
                    phrases, used = cutter.phrases_for(x, s)
                inside = bytearray(len(x) // cutter.FRAME + 1)
                for p in phrases:
                    inside[p.start : p.end] = b"\1" * (p.end - p.start)
                outside = sum(not inside[min(int(t * 50), len(inside) - 1)] for t in middle)
                row = [Counter(p.why for p in phrases), [(p.end - p.start) / 50 for p in phrases], outside, len(middle), len(x) / RATE, clock.s]
                _print(m["set"], m["id"], how, f"x{used:.1f}", row)
                key = (m["set"], how, gain)
                total[key] = row if key not in total else [a + b for a, b in zip(total[key], row)]
    for (set_name, how, gain), row in sorted(total.items()):
        _print(set_name, "**all**", how, gain, row)
    print(f"\nload {load_now()[0]}: the last column is loaded, not a speed result")


def _print(set_name, name, how, gain, row):
    why, lengths, outside, words, seconds, took = row
    print(f"| {set_name} | {name} | {how} | {gain} | {len(lengths)} | " + " | ".join(str(why[w]) for w in ("pause", "cap", "recovery", "flush"))
          + f" | {statistics.median(lengths) if lengths else 0:.1f} | {100 * outside / words:.1f} | {100 * sum(lengths) / seconds:.0f} | {took * 3600 / seconds:.0f} |")
