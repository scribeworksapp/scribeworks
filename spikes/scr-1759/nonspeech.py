"""K11: clips in which nobody speaks (`<run>/data/quiet/*.wav`, `<run>/data/quiet.jsonl`, `<run>/data/quiet-summary.json`).

    python -I nonspeech.py extract   # data venv: audio and speaker times of the nine extra AMI meetings -> <run>/data/quiet-src/
    python -B nonspeech.py build     # cuts the clips, makes the 50 made ones, measures the voice in each

Stretches: where the hand-made reference has no word and no speaker turn, with MARGIN_S of distance on both sides, and only between the
meeting's first and last turn or word. A stretch of at least MIN_S is cut into clips of about 3 s; a stretch of LONG_S or more is also kept
as `long` clips, whole up to MAX_S and in equal pieces of at most MAX_S above that, so the long clips overlap the short clips of the same
stretch. A clip with a `gap` mark of the source words inside it is dropped. Every row has the id of its `stretch`.
The meetings: the seven of `tune-en` and `check-en`, nine more on disk (`quiet-only`, EXTRA), and further AMI meetings fetched one at a time
by nonspeech_fetch.py, chosen by `choose` and added whole until FETCH_UNTIL clips hold voice (or the meetings run out). Nothing here
transcribes or scores. `voice_seconds` is the app's own measure (rules/voice.ts through Node), taken on the saved wav.
"""
import glob
import json
import math
import subprocess
import sys
import shutil
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "scr-1355"))
sys.path.insert(0, str(HERE))
import common  # noqa: E402  (spikes/scr-1355, imported and never edited)
import sets  # noqa: E402

RUN = sets.RUN
RATE = 16000
MARGIN_S = 1.0
MIN_S = 1.0
LONG_S = 5.0
MAX_S = 15.0  # the app never sends a model more than this in one phrase
CLIP_S = 3.0
SEED = 1759
LEVELS_DB = (-60, -45, -30)  # rms, dB below full scale
MADE = (("silence", None, 8),) + tuple((kind, db, 7) for kind in ("white-noise", "hum-50hz") for db in LEVELS_DB)  # 8 + 21 + 21 = 50
MANUAL = str(Path.home() / "_REPOS/scr-1355-run/data/ami-manual")
NEVER = ("ES2004b", "ES2004c")
FETCH_UNTIL = 150
ORIGIN = "AMI Meeting Corpus, single distant microphone (Array1-01) via diarizers-community/ami config sdm; words and gap marks from the AMI manual annotations"
LICENCE = "CC BY 4.0"
EXTRA = ("TS3003b", "TS3003c", "TS3003d", "IS1009c", "IS1009d", "EN2002a", "EN2002c", "EN2002d", "ES2004d")
FROM_SETS = ("tune-en", "check-en", "quiet-only")
VOICE_MIN_S = 1.0  # a clip "holds voice" from here
LATER_PEOPLE = {p for n in ("new-en", "new-th", "reserve-en", "reserve-th") for i in sets.SETS[n] for p in sets.PEOPLE[i].split()}
WANT = {"short": 600, "long": 120, "made": 50, "voiced": 150}  # "about 700 short and 130 long"; the brief's minimums


class EmptyReference(Exception):
    """A meeting's reference has no speaker turn (or no word although it came with words); the message starts with the meeting's name."""


def src_dir(run: Path | None = None) -> Path:
    return (run or RUN) / "data" / "quiet-src"


def stretches(turns, words, margin: float = MARGIN_S, min_len: float = MIN_S) -> list[tuple[float, float]]:
    """Quiet stretches (start, end) in seconds: the gaps between the busy time (turns and words, merged), pulled in by `margin` on both sides.
    Only time between the first and the last turn or word counts: the annotation stops there, so it is no evidence of silence before or after.
    A stretch shorter than `min_len` is left out."""
    busy = sorted([(s, e) for s, e, *_ in turns] + [(w["start"], w["end"]) for w in words or []])
    merged: list[list[float]] = []
    for s, e in busy:
        if merged and s <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    out = []
    for (_, before), (after, _) in zip(merged, merged[1:]):
        lo, hi = math.ceil((before + margin) * 1000 - 1e-6) / 1000, math.floor((after - margin) * 1000 + 1e-6) / 1000  # inward to the millisecond, never outward
        if hi - lo >= min_len:
            out.append((lo, hi))
    return out


def cut(stretch: tuple[float, float]) -> list[tuple[float, float, str]]:
    """The clips of one stretch: short pieces of about CLIP_S (equal length); and `long` ones: the whole stretch from LONG_S up to MAX_S, or equal
    pieces of at most MAX_S when it is longer (the app never sends a model more than MAX_S)."""
    s, e = stretch
    n = max(1, round((e - s) / CLIP_S))
    size = (e - s) / n
    clips = [(round(s + i * size, 3), round(s + (i + 1) * size, 3), "short") for i in range(n)]
    if e - s >= LONG_S:
        m = math.ceil((e - s) / MAX_S - 1e-9)
        size = (e - s) / m
        clips += [(round(s + i * size, 3) if i else s, round(s + (i + 1) * size, 3) if i < m - 1 else e, "long") for i in range(m)]
    return clips


def meeting_stretches(name: str, turns, words) -> list[tuple[float, float]]:
    """Raises EmptyReference naming the meeting when there is nothing to keep clear of: an empty reference would call the whole recording quiet."""
    if not turns:
        raise EmptyReference(f"{name}: the reference has no speaker turn")
    if not words:
        raise EmptyReference(f"{name}: the reference has no word")
    return stretches(turns, words)


def manual_marks(meeting: str, manual: str = MANUAL) -> tuple[list[dict], list[tuple[float, float]]]:
    """From the AMI manual annotations: every word with times (as {start, end}, no text kept) and the spans (start, end) of the `gap` marks."""
    files = sorted(glob.glob(f"{manual}/words/{meeting}.*.words.xml"))
    if not files:
        raise EmptyReference(f"{meeting}: no manual word file under {manual}")
    words, gaps = [], []
    for f in files:
        for el in ET.parse(f).getroot().iter():
            tag = el.tag.rsplit("}", 1)[-1]
            if el.get("starttime") is None:
                continue
            start = float(el.get("starttime"))
            end = float(el.get("endtime") if el.get("endtime") is not None else start)
            if tag == "w":
                words.append({"start": start, "end": end})
            elif tag == "gap":
                gaps.append((start, end))
    return words, sorted(gaps)


def speakers_of_meetings() -> dict[str, set[str]]:
    root = ET.parse(f"{MANUAL}/corpusResources/meetings.xml").getroot()
    return {m.get("observation"): {s.get("global_name") for s in m.iter("speaker")} for m in root.iter("meeting")}


def choose(available: list[str], speakers: dict[str, set[str]], used: set[str], later_people: set[str], never=NEVER) -> tuple[list[str], dict[str, str]]:
    """The meetings that may be added, in alphabetical order, and why each other one is left out: not used yet, not ES2004b or ES2004c, and
    nobody in it is in a `new` or `reserve` recording. Nothing else decides."""
    chosen, skipped = [], {}
    for m in sorted(available):
        if m in used:
            continue
        if m in never:
            skipped[m] = "never used"
        elif speakers[m] & later_people:
            skipped[m] = "shares " + ", ".join(sorted(speakers[m] & later_people))
        else:
            chosen.append(m)
    return chosen, skipped


def extract(run: Path | None = None) -> None:
    """Data venv: audio (16 kHz mono) and speaker times of the nine extra meetings, from the AMI shards read by spikes/scr-1355/data_en.py."""
    import io

    import pyarrow.parquet as pq
    import soxr

    out = src_dir(run)
    out.mkdir(parents=True, exist_ok=True)
    got = set()
    for f in sorted(glob.glob(str(Path.home() / "_REPOS/scr-1355-run/data/dl-ami-sdm/test-*.parquet"))):
        pf = pq.ParquetFile(f)
        for rg in range(pf.num_row_groups):
            for r in pf.read_row_group(rg).to_pylist():
                m = r["audio"]["path"].split(".")[0]
                if m not in EXTRA:
                    continue
                x, sr = sf.read(io.BytesIO(r["audio"]["bytes"]), dtype="float32", always_2d=True)
                if x.shape[1] != 1:
                    raise ValueError(f"{m}: not mono")
                x = x[:, 0]
                if sr != RATE:
                    x = soxr.resample(x, sr, RATE).astype(np.float32)
                sf.write(out / f"{m}.wav", x, RATE, subtype="PCM_16")
                write_rttm(out / f"{m}.rttm", m, zip(r["timestamps_start"], r["timestamps_end"], r["speakers"]))
                got.add(m)
    if missing := sorted(set(EXTRA) - got):
        raise FileNotFoundError(f"not found in the test shards: {missing}")


def write_rttm(path: Path, meeting: str, turns) -> None:
    with open(path, "w") as fh:
        for s, e, sp in turns:
            fh.write(f"SPEAKER {meeting} 1 {s:.3f} {e - s:.3f} <NA> <NA> {sp} <NA> <NA>\n")


def sources(run: Path | None = None) -> list[dict]:
    """The meetings on disk the clips come from: id, from_set, audio, rttm. The words and gap marks come from the manual annotations."""
    out = []
    for name in ("tune-en", "check-en"):
        for r in sets.recordings(name):
            out.append({"id": r["id"], "from_set": name, "audio": r["audio"], "rttm": r["rttm"]})
    for m in EXTRA:
        d = src_dir(run)
        for ext in ("wav", "rttm"):
            if not (d / f"{m}.{ext}").is_file():
                raise FileNotFoundError(f"{m}: {d / (m + '.' + ext)} is missing; run `extract` with the data venv first")
        out.append({"id": m, "from_set": "quiet-only", "audio": str(d / f"{m}.wav"), "rttm": str(d / f"{m}.rttm")})
    return out


PITCH_BAND = (150.0, 3400.0)
PITCH_FRAME = 640  # 40 ms
PITCH_LAGS = (45, 199)  # 80 to 355 Hz
PITCH_CORR = 0.6
PITCH_OVER_DB = 10.0
PITCH_FLOOR_PERCENTILE = 10
PITCH_MAX_SHARE = 0.10  # a meeting with a larger share of talking-pitch frames in its short clips is left out


def fast_len(n: int) -> int:
    """The smallest length of at least `n` whose only prime factors are 2, 3 and 5. An FFT of a length with a large prime factor needs many times
    the memory (a whole recording then takes over 10 GB). Written here because the data venv has no scipy."""
    best, p5 = 2 * n, 1
    while p5 < best:
        p35 = p5
        while p35 < best:
            p = p35
            while p < n:
                p *= 2
            best = min(best, p)
            p35 *= 3
        p5 *= 5
    return best


def pitch_prepare(x: np.ndarray) -> tuple[np.ndarray, float]:
    """The recording cut to the 150 to 3400 Hz band (a spectral mask), and the energy a frame needs to count: PITCH_OVER_DB over the recording's own
    10th percentile frame (frames of PITCH_FRAME samples)."""
    size = fast_len(len(x))  # zeros added at the end, cut off again below
    spec = np.fft.rfft(x.astype(np.float32, copy=False), size)
    step = RATE / size  # Hz per bin
    spec[:int(np.ceil(PITCH_BAND[0] / step))] = 0
    spec[int(np.floor(PITCH_BAND[1] / step)) + 1:] = 0
    y = np.fft.irfft(spec, size)[:len(x)].astype(np.float32, copy=False)
    del spec
    n = len(y) // PITCH_FRAME
    rms = np.empty(n)
    for i in range(0, n, 4096):  # in blocks: a float64 copy of a whole recording is large too
        f = y[i * PITCH_FRAME:min(n, i + 4096) * PITCH_FRAME].reshape(-1, PITCH_FRAME).astype(np.float64)
        rms[i:i + len(f)] = np.sqrt((f ** 2).mean(axis=1))
    return y, float(np.percentile(rms, PITCH_FLOOR_PERCENTILE)) * 10 ** (PITCH_OVER_DB / 20)


def pitched_frames(y: np.ndarray, start: float, end: float, gate: float) -> tuple[int, int]:
    """(frames with a steady talking pitch, frames) in y[start:end] seconds. Frames of PITCH_FRAME samples start at the clip's start. A frame counts
    when its rms is at least `gate` and its normalised autocorrelation (the product at a lag over the energies of the two stretches it uses) is over
    PITCH_CORR at some lag in PITCH_LAGS."""
    seg = y[round(start * RATE):round(end * RATE)]
    n = len(seg) // PITCH_FRAME
    if n == 0:
        return 0, 0
    f = seg[:n * PITCH_FRAME].reshape(n, PITCH_FRAME).astype(np.float64)
    rms = np.sqrt((f ** 2).mean(axis=1))
    spec = np.fft.rfft(f, 2 * PITCH_FRAME, axis=1)
    ac = np.fft.irfft(spec * np.conj(spec), axis=1)[:, :PITCH_LAGS[1] + 1]
    cum = np.concatenate([np.zeros((n, 1)), np.cumsum(f ** 2, axis=1)], axis=1)
    best = np.full(n, -1.0)
    for lag in range(PITCH_LAGS[0], PITCH_LAGS[1] + 1):
        e_head, e_tail = cum[:, PITCH_FRAME - lag], cum[:, -1] - cum[:, lag]
        best = np.maximum(best, ac[:, lag] / np.sqrt(np.maximum(e_head * e_tail, 1e-30)))
    return int(((rms >= gate) & (best > PITCH_CORR)).sum()), n


def pitch_share(x: np.ndarray, clips: list[tuple[float, float]]) -> tuple[float, int]:
    """(share of frames with a talking pitch, frames) over the short clips (start, end) of one meeting."""
    y, gate = pitch_prepare(x)
    hit = total = 0
    for s, e in clips:
        a, b = pitched_frames(y, s, e, gate)
        hit, total = hit + a, total + b
    return (hit / total if total else 0.0), total


def sources_ids() -> list[str]:
    """The 16 meetings on disk, by id."""
    return [i for n in ("tune-en", "check-en") for i in sets.SETS[n]] + list(EXTRA)


def _wav(path: Path, x: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(path, x, RATE, subtype="PCM_16")


def make_made(out_dir: Path, seed: int = SEED) -> list[dict]:
    """The 50 made clips: silence, white noise and 50 Hz hum at three levels, 3 s each. The same seed gives the same files."""
    rows, n = [], 0
    for kind, db, count in MADE:
        for j in range(count):
            rng = np.random.default_rng([seed, n])
            t = np.arange(int(CLIP_S * RATE)) / RATE
            if kind == "silence":
                x = np.zeros(len(t), np.float32)
            else:
                rms = 10 ** (db / 20)
                if kind == "white-noise":
                    x = rng.standard_normal(len(t)) * rms
                else:
                    x = np.sin(2 * np.pi * 50 * t + rng.uniform(0, 2 * np.pi)) * rms * np.sqrt(2)
            cid = f"made-{kind}{'' if db is None else f'-{-db}db'}-{j:02d}"
            _wav(out_dir / f"{cid}.wav", np.clip(x, -1, 1).astype(np.float32))
            rows.append({"id": cid, "source": "made", "kind": kind if db is None else f"{kind}-{-db}db", "from_meeting": None, "from_set": "quiet-only",
                         "start": 0.0, "end": CLIP_S, "seconds": CLIP_S, "audio": str(out_dir / f"{cid}.wav"), "language": "en", "seed": seed})
            n += 1
    return rows


def voice_seconds(paths: list[str]) -> list[float]:
    """The app's own measure (rules/voice.ts voiceSeconds, run by Node) for each wav."""
    with tempfile.TemporaryDirectory() as tmp:
        inp, outp = Path(tmp) / "in.json", Path(tmp) / "out.json"
        inp.write_text(json.dumps(paths))
        subprocess.run(["node", "--import", str(HERE / "loader.mjs"), str(HERE / "nonspeech_voice.mjs"), str(inp), str(outp)], check=True, cwd=HERE, timeout=600)
        got = json.loads(outp.read_text())
    if len(got) != len(paths):
        raise RuntimeError(f"voice measure returned {len(got)} values for {len(paths)} clips")
    return got


def _overlap(a, b) -> bool:
    return a[0] < b[1] and b[0] < a[1]


def plan_clips(stretch_list, gaps) -> list[dict]:
    """The clips of every stretch, as {stretch, start, end, kind, judged}. A clip whose span meets a gap mark's span is dropped. A long piece is
    judged; a short clip is judged when no kept long piece of its stretch overlaps it, so no sound is judged twice."""
    out = []
    for stretch in stretch_list:
        pieces = [(s, e, k) for s, e, k in cut(stretch) if not any(gs <= e and ge >= s for gs, ge in gaps or [])]  # a gap mark is speech nobody could make out
        longs = [(s, e) for s, e, k in pieces if k == "long"]
        for s, e, k in pieces:
            out.append({"stretch_start": stretch[0], "start": s, "end": e, "kind": k, "judged": k == "long" or not any(_overlap((s, e), L) for L in longs)})
    return out


def meeting_rows(src: dict, out_dir: Path, x: np.ndarray | None = None, turns=None, words=None, gaps=None) -> tuple[list[dict], int, float]:
    """Plans and writes the clips of one meeting; returns (rows, number of stretches, share of frames with a talking pitch in its short clips). A
    meeting over PITCH_MAX_SHARE gets no clip and nothing is written. `x` and `turns` default to the meeting's files on disk."""
    if x is None:
        x = common.load_audio(src["audio"])
    if turns is None:
        turns = common.load_rttm(src["rttm"])
    if words is None:
        words, gaps = manual_marks(src["id"])
    found = meeting_stretches(src["id"], turns, words)
    plan = plan_clips(found, gaps)
    share, _ = pitch_share(x, [(c["start"], c["end"]) for c in plan if c["kind"] == "short"])
    if share > PITCH_MAX_SHARE:
        return [], len(found), share
    rows = []
    for c in plan:
        s, e, kind = c["start"], c["end"], c["kind"]
        sid = f"{src['id']}-s{round(c['stretch_start'] * 1000):07d}"
        cid = f"{src['id']}-{round(s * 1000):07d}-{round(e * 1000):07d}-{kind}"
        _wav(out_dir / f"{cid}.wav", x[round(s * RATE):round(e * RATE)])
        rows.append({"id": cid, "source": "ami", "kind": kind, "from_meeting": src["id"], "from_set": src["from_set"], "stretch": sid, "start": s,
                     "end": e, "seconds": round(e - s, 3), "audio": str(out_dir / f"{cid}.wav"), "language": "en", "judged": c["judged"],
                     "licence": LICENCE, "origin": ORIGIN})
    return rows, len(found), share


def _count(rows: list[dict], judged_only: bool = False) -> int:
    return sum(r["voice_seconds"] >= VOICE_MIN_S for r in rows if r["judged"] or not judged_only)


def _meeting_entry(src: dict, rows: list[dict], n: int, speakers, share: float) -> dict:
    voiced = [r for r in rows if r["voice_seconds"] >= VOICE_MIN_S]
    return {"from_set": src["from_set"], "stretches": n, "clips": len(rows), "judged_clips": sum(r["judged"] for r in rows), "voiced_clips": len(voiced),
            "judged_voiced_clips": _count(rows, True), "voiced_stretches": len({r["stretch"] for r in voiced}), "pitch_share": round(share, 4),
            "speakers": sorted(speakers), "shared_with_later": sorted(set(speakers) & LATER_PEOPLE)}


def _left_out(share: float) -> str:
    return f"talking pitch in {share * 100:.1f}% of the frames of its short clips, over {PITCH_MAX_SHARE * 100:.0f}%"


def build(run: Path | None = None, seed: int = SEED, fetch: bool = True, resume: bool = False) -> dict:
    """Writes the clips, `quiet.jsonl` and `quiet-summary.json` under `run`; returns the summary. Without `resume` the old clips are removed first.
    With `fetch` (the data venv, network) meetings are added by `choose`, one at a time, until FETCH_UNTIL judged clips hold voice."""
    run = run or RUN
    out_dir, parts = run / "data" / "quiet", run / "data" / "quiet-parts"
    if not resume:
        for d in (out_dir, parts):
            shutil.rmtree(d, ignore_errors=True)
    rows, per_meeting, skipped, shares, fetched, stopped = [], {}, {}, {}, [], None

    def add(src, got, n, spk, share):
        shares[src["id"]] = round(share, 4)
        if not got and share > PITCH_MAX_SHARE:
            skipped[src["id"]] = _left_out(share)
            return
        for row, v in zip(got, voice_seconds([r["audio"] for r in got])):
            row["voice_seconds"] = v
        rows.extend(got)
        per_meeting[src["id"]] = _meeting_entry(src, got, n, spk, share)

    for src in sources(run):
        part = parts / f"{src['id']}.json"
        spk = {t[2] for t in common.load_rttm(src["rttm"])}
        if resume and part.is_file():
            d = json.loads(part.read_text())
            got, n, share = d["rows"], d["stretches"], d["share"]
            shares[src["id"]] = round(share, 4)
            if got:
                rows.extend(got)
                per_meeting[src["id"]] = _meeting_entry(src, got, n, spk, share)
            else:
                skipped[src["id"]] = _left_out(share)
            continue
        got, n, share = meeting_rows(src, out_dir)
        add(src, got, n, spk, share)
        parts.mkdir(parents=True, exist_ok=True)
        part.write_text(json.dumps({"rows": [r for r in got if "voice_seconds" in r] if got else [], "stretches": n, "speakers": sorted(spk), "share": share}))
    judged = lambda: sum(m["judged_voiced_clips"] for m in per_meeting.values())  # noqa: E731
    if fetch:
        import nonspeech_fetch as F
        where = F.index(src_dir(run) / "index.json")
        used = set(shares) | {i for s in ("new-en", "reserve-en") for i in sets.SETS[s]}
        chosen, never = choose(list(where), speakers_of_meetings(), used, LATER_PEOPLE)
        skipped.update(never)
        F.use_ledger(run / "data" / "quiet-fetched-bytes.json")
        cache = F.Cache([m for m in chosen if not (resume and (parts / f"{m}.json").is_file())], where, src_dir(run) / "spill")
        for m in chosen:
            if judged() >= FETCH_UNTIL:
                break
            part = parts / f"{m}.json"
            src = {"id": m, "from_set": "quiet-only"}
            d = json.loads(part.read_text()) if resume and part.is_file() else None
            if d and "unusable" not in d:
                got, n, spk, share = d["rows"], d["stretches"], d["speakers"], d["share"]
            elif not d:
                try:
                    x, turns, spk = cache.meeting(m)
                except F.FetchLimit as e:
                    stopped = str(e)
                    break
                except F.Unusable as e:
                    d = {"unusable": str(e)}
                    parts.mkdir(parents=True, exist_ok=True)
                    part.write_text(json.dumps({"rows": [], **d}))
                    cache.done(m)
            if d and "unusable" in d:
                skipped[m] = d["unusable"]
                fetched.append(m)
                continue
            if not d:
                words, gaps = manual_marks(m)
                got, n, share = meeting_rows(src, out_dir, x, turns, words, gaps)
                del x
                for row, v in zip(got, voice_seconds([r["audio"] for r in got])):
                    row["voice_seconds"] = v
                write_rttm(src_dir(run) / f"{m}.rttm", m, turns)
                parts.mkdir(parents=True, exist_ok=True)
                part.write_text(json.dumps({"rows": got, "stretches": n, "speakers": sorted(spk), "share": share}))
                cache.done(m)
            shares[m] = round(share, 4)
            fetched.append(m)
            if not got and share > PITCH_MAX_SHARE:
                skipped[m] = _left_out(share)
                continue
            rows.extend(got)
            per_meeting[m] = _meeting_entry(src, got, n, spk, share)
        cache.clear()
        fetch_bytes = F.fetched_bytes()
    else:
        fetch_bytes = 0
    made = make_made(out_dir, seed)
    for row, v in zip(made, voice_seconds([r["audio"] for r in made])):
        row["voice_seconds"] = v
        row["judged"] = True
        row["licence"], row["origin"] = "none, generated", "made by nonspeech.py with a saved seed"
    rows += made
    (run / "data").mkdir(parents=True, exist_ok=True)
    (run / "data" / "quiet.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
    summary = summarise(rows, per_meeting, seed)
    summary.update({"fetched": [m for m in fetched if m in per_meeting], "evaluated": fetched, "left_out": skipped, "pitch_share": shares, "fetched_bytes": fetch_bytes, "stopped_by_fetch_limit": stopped})
    common.write_json(run / "data" / "quiet-summary.json", summary)
    return summary


def kind_group(row: dict) -> str:
    return "made" if row["source"] == "made" else row["kind"]


def summarise(rows: list[dict], per_meeting: dict, seed: int) -> dict:
    by = {g: [r for r in rows if kind_group(r) == g] for g in ("short", "long", "made")}
    counts = {g: len(v) for g, v in by.items()}
    voiced = {g: sum(r["voice_seconds"] >= VOICE_MIN_S for r in v) for g, v in by.items()}
    judged_voiced = {g: sum(r["voice_seconds"] >= VOICE_MIN_S for r in v if r["judged"]) for g, v in by.items()}
    ami = [r for r in rows if r["source"] == "ami"]
    shortfall = [f"{g}: {counts[g]} clips, the brief expects about {WANT[g]}" for g in ("short", "long", "made") if counts[g] < WANT[g]]
    if (total := sum(judged_voiced.values())) < WANT["voiced"]:
        shortfall.append(f"voiced: {total} judged clips hold {VOICE_MIN_S:g} s of voice or more, at least {WANT['voiced']} are needed")
    return {"seed": seed, "margin_s": MARGIN_S, "min_stretch_s": MIN_S, "clips": counts, "judged_clips": {g: sum(r["judged"] for r in v) for g, v in by.items()},
            "voiced_clips": {**voiced, "all": sum(voiced.values())}, "judged_voiced_clips": {**judged_voiced, "all": total},
            "voiced_stretches": len({r["stretch"] for r in ami if r["voice_seconds"] >= VOICE_MIN_S}),
            "stretch_ids": len({r["stretch"] for r in ami}), "voice_min_s": VOICE_MIN_S,
            "quiet_minutes": round(sum(r["seconds"] for r in by["short"]) / 60, 2), "stretches": sum(m["stretches"] for m in per_meeting.values()),
            "meetings": per_meeting, "shortfall": shortfall}


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "extract":
        extract()
    elif cmd == "build":  # data venv: it fetches meetings. --no-fetch builds from the meetings on disk only; --resume reuses fetched meetings
        print(json.dumps(build(fetch="--no-fetch" not in sys.argv, resume="--resume" in sys.argv), indent=1))
    else:
        sys.exit("usage: nonspeech.py extract | build [--no-fetch] [--resume]")
