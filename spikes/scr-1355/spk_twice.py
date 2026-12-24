"""SCR-1358: a middle way for a model without word times. Decode phrases at once; when the speakers are known, cut the
phrases that hold more than one of them at the turns and decode only those again. How much work is that?
Uses the app's own cut_at_turns, so a phrase counts when today's app would cut it. Nothing is decoded here.
A phrase that isn't cut keeps its first decode: it is the same audio in both orders."""
import cutter
import speakers
from common import load_audio, load_rttm
from spk_lib import MEETINGS, SETS, in_set, joined

SETTING = {"pause_ms": 300, "cut_level": cutter.TARGET_LEVEL}


def encoder_s(ms):
    """Seconds Whisper's encoder sees for a piece: tail_paddings 1000 adds 10 s, 30 s at most. Calculated, not timed."""
    return min(30, ms / 1000 + 10)


def share(meeting, cap, whose):
    """`whose` turns: a join threshold on the 10 minute windows, or "real" for the reference's."""
    phrases, _ = cutter.phrases_for(load_audio(meeting["audio"]), {**SETTING, "cap_s": cap})
    turns = ([(s * 1000, e * 1000, w) for s, e, w in load_rttm(meeting["rttm"])] if whose == "real"
             else joined(meeting, 10, threshold=whose)["turns"])
    cut = [(p, speakers.cut_at_turns(p.start_ms, p.end_ms, turns)) for p in phrases]
    again = [(p, spans) for p, spans in cut if len(spans) > 1]
    return {"phrases": len(phrases), "again": len(again), "pieces": sum(len(s) for _, s in again),
            "audio": sum(p.end_ms - p.start_ms for p in phrases) / 1000, "again_audio": sum(p.end_ms - p.start_ms for p, _ in again) / 1000,
            "encoder": sum(encoder_s(p.end_ms - p.start_ms) for p in phrases),
            "again_encoder": sum(encoder_s(e - s) for _, spans in again for s, e in spans)}


if __name__ == "__main__":
    print("| set | meeting | cap | turns from | phrases | hold more than one speaker | % of phrases | % of phrase audio | pieces to decode again | extra Whisper encoder work, % (calculated) |\n" + "|---" * 10 + "|")
    for s in SETS:
        for cap in (15, 28):
            for whose in (0.5, 0.6, "real"):
                rows = [(m["id"], share(m, cap, whose)) for m in in_set(s)]
                if len(rows) > 1:
                    rows.append(("**all**", {k: sum(r[k] for _, r in rows) for k in rows[0][1]}))
                for name, r in rows:
                    print(f"| {s} | {name} | {cap} | {'reference' if whose == 'real' else f'join {whose}'} | {r['phrases']} | {r['again']} | {100 * r['again'] / r['phrases']:.0f} "
                          f"| {100 * r['again_audio'] / r['audio']:.0f} | {r['pieces']} | {100 * r['again_encoder'] / r['encoder']:.0f} |", flush=True)
