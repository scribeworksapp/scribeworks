"""SCR-1358: is it the room or the voices? Voice embeddings on the reference's lone-speaker speech, from the distant mic and,
for Thai, each person's own close mic and the mix of the close mics. `spk_mics.py [embedding.onnx] [label]`

Pieces of 3 to 6 s with nobody else speaking, at most 16 a person spread over the meeting. A voice is the mean of half a
person's pieces, so "same" compares the two halves (odd and even pieces) and "different" compares people."""
import itertools, json, sys

import numpy as np
import sherpa_onnx
import soundfile as sf
import soxr

from common import DATA, RATE, load_audio, load_rttm
from models import SPEAKER_FILES
from spk_lib import MEETINGS, OUT, write

model, label = (sys.argv[1], sys.argv[2]) if len(sys.argv) > 2 else (str(SPEAKER_FILES["embedding"]), "campplus")
LEAST, MOST, PIECES, EDGE = 3.0, 6.0, 16, 0.2
extractor = sherpa_onnx.SpeakerEmbeddingExtractor(sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=model, num_threads=2))


def lone_pieces(meeting):
    """{person: [(start, end)]} where nobody else speaks, EDGE s inside the turn."""
    rttm = load_rttm(meeting["rttm"])
    frames = np.zeros((len({w for *_, w in rttm}), int(meeting["duration_s"] * 100) + 2), bool)
    names = sorted({w for *_, w in rttm})
    for s, e, w in rttm:
        frames[names.index(w), int(s * 100): int(e * 100)] = True
    out = {}
    for k, name in enumerate(names):
        mask = np.concatenate([[False], frames[k] & (frames.sum(0) == 1), [False]])
        at = np.flatnonzero(np.diff(mask.astype(int)))
        pieces = []
        for s, e in zip(at[::2] / 100 + EDGE, at[1::2] / 100 - EDGE):
            while e - s >= LEAST:
                pieces.append((s, min(e, s + MOST)))
                s += MOST
        step = max(1, len(pieces) / PIECES)
        out[name] = [pieces[int(i * step)] for i in range(min(PIECES, len(pieces)))]
    return out


def embed(x, s, e):
    stream = extractor.create_stream()
    stream.accept_waveform(RATE, np.ascontiguousarray(x[int(s * RATE): int(e * RATE)]))
    stream.input_finished()
    v = np.array(extractor.compute(stream), dtype=np.float64)
    return v / np.linalg.norm(v)


def raw(name):
    x, rate = sf.read(DATA / f"lotus-wav-raw/{name}.wav", dtype="float32", always_2d=True)
    return np.ascontiguousarray(soxr.resample(x.mean(1), rate, RATE), dtype=np.float32)


def measure(vectors):
    unit = lambda v: v / np.linalg.norm(v)
    people = [p for p in vectors if len(vectors[p]) >= 4]
    halves = {p: (unit(sum(vectors[p][::2])), unit(sum(vectors[p][1::2]))) for p in people}
    same = [halves[p][0] @ halves[p][1] for p in people]
    diff = {f"{a}-{b}": float(np.mean([x @ y for x in halves[a] for y in halves[b]])) for a, b in itertools.combinations(people, 2)}
    one_same = [a @ b for p in people for a, b in itertools.combinations(vectors[p], 2)]
    one_diff = [a @ b for p, q in itertools.combinations(people, 2) for a in vectors[p] for b in vectors[q]]
    cuts = np.linspace(-0.2, 1, 601)
    miss, fa = np.array([np.mean(np.array(one_same) < t) for t in cuts]), np.array([np.mean(np.array(one_diff) >= t) for t in cuts])
    k = int(np.argmin(np.abs(miss - fa)))
    return {"same": [round(float(v), 2) for v in same], "different": {k2: round(v, 2) for k2, v in diff.items()},
            "piece_same": round(float(np.mean(one_same)), 2), "piece_diff": round(float(np.mean(one_diff)), 2),
            "equal_error": round(float((miss[k] + fa[k]) / 2), 3), "equal_error_at": round(float(cuts[k]), 2)}


mics = json.loads((DATA / "th-align2.json").read_text())
out = {}
for m in MEETINGS.values():
    if m["set"] == "long":
        continue
    pieces = lone_pieces(m)
    distant = load_audio(m["audio"])
    sources = {"distant": {p: distant for p in pieces}}
    if m["language"] == "th":
        own = {info["speaker"]: raw(f"{m['id']}_{con}") for con, info in mics[m["id"]].items()}
        sources["own close mic"] = own
        mix = raw(f"{m['id']}_Con123")
        sources["close mics mixed"] = {p: mix for p in pieces}
    for source, audio in sources.items():
        if set(audio) < set(pieces):
            print(m["id"], source, "no mic for", set(pieces) - set(audio))
        r = measure({p: [embed(audio[p], s, e) for s, e in pieces[p]] for p in pieces if p in audio})
        out[f"{m['id']}|{source}"] = r
        print(m["id"], source, {p: len(v) for p, v in pieces.items()}, r, flush=True)
write(f"mics-{label}.json", out)
