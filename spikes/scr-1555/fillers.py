"""SCR-1555 fillers: put words into a piece from audio evidence at the places a detector names, or by a vote between models.

Every filler is fill_<name>(meeting, model, sites, **params) -> (texts, stats); texts = {piece index: new raw text} for
core.save_arm. Sites are the detector format (core.sites_path docstring): kind "gap" (words may be missing between word
`after` and after+1 of timed_words()[piece]) or kind "word" (word `word` is suspect).

  fill_mark   [unclear] at each gap, around each suspect word. No accuracy change expected.
  fill_same   decode padded audio around the site with the same model, put what is new at the gap (or replace the word).
  fill_cross  the same with the other model.
  fill_rover  word-level vote between the two models' pieces; needs no sites.

CLI: python fillers.py testsites [A,B,C]
     python fillers.py run <filler> <detector/variant|a/v+b/v|-> <models> <meetings> [key=value ...] [arm=NAME]
"""
import difflib, json, math, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import core  # noqa: E402
import again, common, decoder, paired  # noqa: E402  (core put scr-1355 on the path)

WORDS = paired.WORDS
OTHER = {"whisper-small": "parakeet", "parakeet": "whisper-small"}
MARK = "[unclear]"


# ---------------------------------------------------------------- text edits in token space

def spans_of(text):
    """Character spans of the scorer's tokens in `text` (the text itself, or its lowercase form if lowering changes length)."""
    low = text.lower()
    if len(low) != len(text):
        text = low
    return text, [(m.start(), m.end()) for m in WORDS.finditer(low)]


def inside_brackets(text, i):
    """True when token i of `text` sits inside [..] or (..): a marker there would stop afterDecode recognising a label
    such as "[ static ]" or "(door slams)" and drop it, which changes the accuracy numbers."""
    text, sp = spans_of(text)
    if not sp or i >= len(sp):
        return False
    depth = 0
    for ch in text[:sp[i][0]]:
        depth += (ch in "[(") - (ch in "])" and depth > 0)
    return depth > 0


def apply_edits(text, edits):
    """edits: ("ins", i, string) puts `string` before token i (at the end when i = number of tokens);
    ("rep", i1, i2, string) replaces tokens i1..i2-1 by `string`. Several inserts at one place keep their order."""
    text, sp = spans_of(text)
    n = len(sp)
    ops = []
    for order, e in enumerate(edits):
        if e[0] == "ins":
            i, s = e[1], e[2]
            if n == 0:
                ops.append((0, 0, order, s + " ", ""))
            elif i < n:
                ops.append((sp[i][0], sp[i][0], order, s + " ", ""))
            else:
                ops.append((sp[-1][1], sp[-1][1], order, "", " " + s))
        else:
            ops.append((sp[e[1]][0], sp[e[2] - 1][1], order, e[3], ""))
    for a, b, order, pre, post in sorted(ops, key=lambda o: (o[0], o[2]), reverse=True):
        text = text[:a] + pre + post + text[b:]
    return text


# ---------------------------------------------------------------- run context: audio, voice, decoders, cost

class Ctx:
    def __init__(self, meeting):
        self.id = meeting
        self.row = core.meetings()[meeting]
        self.x = common.load_audio(self.row["audio"])
        self._voice = None
        self.pieces = {m: core.capture(meeting, m)["pieces"] for m in core.MODELS}
        self.words = {m: core.timed_words(meeting, m) for m in core.MODELS}
        self.seen = {}

    @property
    def voice(self):
        if self._voice is None:
            self._voice = again.Voice(self.x)
        return self._voice

    def decode(self, model, a, b, gain):
        """Cached decode of samples a..b; counted once per distinct window in the cost (audio s, decode s)."""
        r = DEC(model).decode(model, self.row, lambda: self.x, a, b, gain)
        self.seen[(model, a, b, gain)] = (b - a) / common.RATE, r["seconds"]
        return r


_DECS = {}


def DEC(model):
    if model not in _DECS:
        _DECS[model] = decoder.Decoder(decoder.Cache())
    return _DECS[model]


def cost(ctx, model, stats, base_model):
    """Extra decode audio seconds and decode seconds, and the share of the base model's baseline decode time."""
    mine = [v for k, v in ctx.seen.items() if k[0] == model]
    stats["decodes"] = len(mine)
    stats["extra_audio_s"] = sum(v[0] for v in mine)
    stats["extra_decode_s"] = sum(v[1] for v in mine)
    base = core.capture(ctx.id, base_model)["decode_s_loaded"]
    stats["baseline_decode_s"] = base
    stats["cost_share"] = stats["extra_decode_s"] / max(1e-9, base)
    stats["minutes"] = ctx.row["duration_s"] / 60
    return stats


# ---------------------------------------------------------------- sites

def load_sites(spec, meeting, model):
    """spec: "detector/variant", several joined by "+" (union: duplicates by piece and place are dropped), or "-" for none."""
    if spec in ("-", "", None):
        return []
    out, seen = [], set()
    for one in spec.split("+"):
        if "/" in one:
            det, var = one.split("/", 1)
        else:  # "detector" alone: its default variant for this model (sites/defaults.json)
            det = one
            var = json.loads((core.RUN / "sites" / "defaults.json").read_text()).get(det, {}).get(model)
            if var is None:
                continue
        path = core.sites_path(det, var, meeting, model)
        if not path.exists():
            continue
        for s in json.loads(path.read_text()):
            key = (s["piece"], s["kind"], s.get("after") if s["kind"] == "gap" else s.get("word"))
            if key not in seen:
                seen.add(key)
                out.append(s)
    return out


def make_test_sites(meeting, model, gap_s=0.5, voice=0.5):
    """TEST detector, not a result: a gap between two words of a piece that lasts at least gap_s with at least `voice` share voiced."""
    ctx = CTX(meeting)
    out = []
    for k, ws in enumerate(ctx.words[model]):
        for i in range(len(ws) - 1):
            t0, t1 = ws[i][2], ws[i + 1][1]
            if t1 - t0 >= gap_s and ctx.voice.between(t0, t1) >= voice * (t1 - t0):
                out.append({"piece": k, "t0": t0, "t1": t1, "kind": "gap", "after": i, "word": None,
                            "score": ctx.voice.between(t0, t1)})
    return out


def make_test_word_sites(meeting, model, lp=-1.5):
    """TEST word detector (Parakeet only): words whose lowest token log probability is below lp."""
    ctx = CTX(meeting)
    out = []
    for k, ws in enumerate(ctx.words[model]):
        for i, w in enumerate(ws):
            if w[3] is not None and w[3] < lp:
                out.append({"piece": k, "t0": w[1], "t1": w[2], "kind": "word", "after": None, "word": i, "score": -w[3]})
    return out


_CTX = {}


def CTX(meeting):
    if meeting not in _CTX:
        _CTX[meeting] = Ctx(meeting)
    return _CTX[meeting]


# ---------------------------------------------------------------- the fillers

def fill_mark(meeting, model, sites, **_):
    """Marker only: [unclear] at each gap, [unclear] word [unclear] around each suspect word."""
    ctx = CTX(meeting)
    edits, n_g, n_w, skipped = {}, 0, 0, 0
    for s in sites:
        k = s["piece"]
        raw = ctx.pieces[model][k]["text"]
        at = s["after"] + 1 if s["kind"] == "gap" else s["word"]
        if inside_brackets(raw, at) or (s["kind"] == "word" and inside_brackets(raw, at + 1)) or again.is_silence_or_label(raw):
            skipped += 1
            continue
        e = edits.setdefault(k, [])
        if s["kind"] == "gap":
            e.append(("ins", s["after"] + 1, MARK))
            n_g += 1
        else:
            e.append(("ins", s["word"], MARK))
            e.append(("ins", s["word"] + 1, MARK))
            n_w += 1
    texts = {k: apply_edits(ctx.pieces[model][k]["text"], e) for k, e in edits.items()}
    st = {"skipped_in_label": skipped, "markers": n_g + 2 * n_w, "gap_markers": n_g, "word_markers": n_w}
    st["markers_per_min"] = st["markers"] / (ctx.row["duration_s"] / 60)
    return texts, st


def _window(ctx, piece, t0, t1, pad, min_s, clip=True):
    """Samples a..b: the site padded by `pad`, grown to at least min_s, and kept inside the piece (clip) and the recording."""
    lo, hi = t0 - pad, t1 + pad
    if hi - lo < min_s:
        mid = (lo + hi) / 2
        lo, hi = mid - min_s / 2, mid + min_s / 2
    if clip:
        lo, hi = max(lo, piece["start"]), min(hi, piece["end"])
    a, b = max(0, int(lo * common.RATE)), min(len(ctx.x), int(hi * common.RATE))
    return a, b


def _redecode(meeting, model, sites, dmodel, pad=0.25, min_s=0.0, clip=True, max_rate=4.0, slack=0, word_replace=True, **_):
    ctx = CTX(meeting)
    pieces, words = ctx.pieces[model], ctx.words[model]
    edits = {}
    st = {"sites": len(sites), "filled": 0, "inserted_words": 0, "replaced": 0, "dropped_silence": 0, "dropped_rate": 0}
    for s in sites:
        k = s["piece"]
        p, ws = pieces[k], words[k]
        if not ws and s["kind"] == "word":
            continue
        a, b = _window(ctx, p, s["t0"], s["t1"], pad, min_s, clip)
        if b - a < 0.2 * common.RATE:
            continue
        gain = p["gain"] if dmodel == model else core.capture(meeting, dmodel)["pieces"][k]["gain"]
        r = ctx.decode(dmodel, a, b, gain)
        if again.is_silence_or_label(r["text"]):
            st["dropped_silence"] += 1
            continue
        cand = WORDS.findall(r["text"].lower())
        if not cand:
            continue
        wa, wb = a / common.RATE, b / common.RATE
        inside = [i for i, w in enumerate(ws) if (w[1] + w[2]) / 2 >= wa and (w[1] + w[2]) / 2 <= wb]
        lo, hi = (inside[0], inside[-1] + 1) if inside else (None, None)
        if s["kind"] == "gap":
            g = s["after"] + 1
            if lo is None:
                lo = hi = g
            lo, hi = min(lo, g), max(hi, g)
            ref = [w[0] for w in ws[lo:hi]]
            for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, ref, cand, autojunk=False).get_opcodes():
                if op != "insert" or abs(lo + i1 - g) > slack:
                    continue
                new = cand[j1:j2]
                if len(new) > max_rate * (s["t1"] - s["t0"]) + 1:
                    st["dropped_rate"] += 1
                    continue
                edits.setdefault(k, []).append(("ins", g, " ".join(new)))
                st["filled"] += 1
                st["inserted_words"] += len(new)
        elif word_replace and lo is not None:
            w = s["word"]
            if not lo <= w < hi:
                continue
            ref = [x[0] for x in ws[lo:hi]]
            for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, ref, cand, autojunk=False).get_opcodes():
                if op == "replace" and i1 <= w - lo < i2 and i2 - i1 <= 2 and j2 > j1 and j2 - j1 <= 2:
                    edits.setdefault(k, []).append(("rep", lo + i1, lo + i2, " ".join(cand[j1:j2])))
                    st["replaced"] += 1
                    break
    texts = {}
    for k, e in edits.items():
        e = _no_overlap(e)
        texts[k] = apply_edits(pieces[k]["text"], e)
    return texts, cost(ctx, dmodel, st, model)


def _no_overlap(edits):
    """Drop a replace that overlaps another replace; keep every insert."""
    out, last = [], -1
    for e in sorted(edits, key=lambda e: (e[1], 0 if e[0] == "ins" else 1)):
        if e[0] == "rep":
            if e[1] < last:
                continue
            last = e[2]
        out.append(e)
    return out


def fill_same(meeting, model, sites, **params):
    return _redecode(meeting, model, sites, model, **params)


def fill_cross(meeting, model, sites, **params):
    return _redecode(meeting, model, sites, OTHER[model], **params)


def fill_rover(meeting, model, sites=None, variant="a", thr=-0.5, min_run=2, **_):
    """Word-level vote between Whisper's and Parakeet's words of each piece, edited into the base model's own text.
    a: union of gaps (words the base lacks, the other model has). b: as a but only runs of >= min_run words.
    c: where they disagree take Parakeet's words when their min log prob >= thr, else Whisper's (an insert in Whisper's
       base needs the same)."""
    ctx = CTX(meeting)
    W, P = ctx.words["whisper-small"], ctx.words["parakeet"]
    base, other = (W, P) if model == "whisper-small" else (P, W)
    pieces = ctx.pieces[model]
    texts, st = {}, {"pieces_changed": 0, "inserted_words": 0, "replaced_words": 0, "skipped_mismatch": 0}
    for k, (bw, ow) in enumerate(zip(base, other)):
        if not ow:
            continue
        toks = [w[0] for w in bw]
        if len(toks) != len(WORDS.findall(pieces[k]["text"].lower())):
            st["skipped_mismatch"] += 1
            continue
        edits = []
        for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, toks, [w[0] for w in ow], autojunk=False).get_opcodes():
            new = [w[0] for w in ow[j1:j2]]
            if variant in ("a", "b"):
                if op == "insert" and (variant == "a" or len(new) >= min_run):
                    edits.append(("ins", i1, " ".join(new)))
                    st["inserted_words"] += len(new)
            elif variant == "c" and op in ("replace", "insert"):
                if model == "whisper-small":
                    lp = min((w[3] for w in ow[j1:j2] if w[3] is not None), default=None)
                    take = lp is not None and lp >= thr
                else:  # base is Parakeet: it keeps its own words when confident; a replace goes to Whisper otherwise
                    lp = min((w[3] for w in bw[i1:i2] if w[3] is not None), default=None) if op == "replace" else None
                    take = op == "replace" and lp is not None and lp < thr
                if take:
                    if op == "insert":
                        edits.append(("ins", i1, " ".join(new)))
                        st["inserted_words"] += len(new)
                    else:
                        edits.append(("rep", i1, i2, " ".join(new)))
                        st["replaced_words"] += i2 - i1
        if edits:
            texts[k] = apply_edits(pieces[k]["text"], _no_overlap(edits))
            st["pieces_changed"] += 1
    st["extra_audio_s"] = st["extra_decode_s"] = st["cost_share"] = 0.0
    return texts, st


FILLERS = {"mark": fill_mark, "same": fill_same, "cross": fill_cross, "rover": fill_rover}


# ---------------------------------------------------------------- running arms

def arm_name(filler, params, det):
    bits = {"mark": "", "rover": ""}.get(filler)
    if filler == "same" or filler == "cross":
        bits = f"-p{params.get('pad', 0.25)}" + (f"-m{params['min_s']}" if params.get("min_s") else "")
        if params.get("slack"):
            bits += f"-s{params['slack']}"
        if params.get("word_replace") is False:
            bits += "-nowr"
    if filler == "rover":
        v = params.get("variant", "a")
        bits = f"-{v}" + (f"{params.get('thr', -0.5)}" if v == "c" else "") + (f"-n{params.get('min_run', 2)}" if v == "b" else "")
    return f"F-{filler}{bits}@{det.replace('/', '_')}"


def run(filler, det, models, meetings, arm=None, **params):
    fn = FILLERS[filler]
    name = arm or arm_name(filler, params, det if filler != "rover" else "none")
    out = {}
    for model in models:
        for m in meetings:
            sites = load_sites(det, m, model)
            texts, st = fn(m, model, sites, **params)
            row = core.save_arm(name, model, m, texts, extra=st)
            out[(model, m)] = (row, st)
            p = row["plaud"]
            print(f"{name} {model} {m} agree {p['agree_ref']:.4f} run {p['agree_run']:.4f} "
                  f"+{row['vs_base']['recovered']} -{row['vs_base']['lost']} inv {row['vs_base']['invented']} "
                  f"{ {k: (round(v, 3) if isinstance(v, float) else v) for k, v in st.items() if k in ('sites', 'filled', 'inserted_words', 'replaced', 'markers', 'cost_share')} }",
                  flush=True)
    return name


def parse(v):
    for f in (int, float):
        try:
            return f(v)
        except ValueError:
            pass
    return {"true": True, "false": False}.get(v, v)


def main(argv):
    if argv[0] == "testsites":
        meetings = argv[1].split(",") if len(argv) > 1 else core.TUNE
        for m in meetings:
            for model in core.MODELS:
                for gap in (0.5, 0.3):
                    s = make_test_sites(m, model, gap_s=gap)
                    p = core.sites_path("test-gap", f"g{gap}", m, model)
                    common.write_json(p, s)
                    print(m, model, f"g{gap}", len(s), "sites")
        for m in meetings:
            s = make_test_word_sites(m, "parakeet")
            common.write_json(core.sites_path("test-word", "lp-1.5", m, "parakeet"), s)
            common.write_json(core.sites_path("test-word", "lp-1.5", m, "whisper-small"), [])
            print(m, "word sites", len(s))
    elif argv[0] == "run":
        filler, det, models, meetings = argv[1], argv[2], argv[3].split(","), argv[4].split(",")
        kv = dict(a.split("=", 1) for a in argv[5:])
        arm = kv.pop("arm", None)
        run(filler, det, models, meetings, arm=arm, **{k: parse(v) for k, v in kv.items()})


if __name__ == "__main__":
    main(sys.argv[1:])
