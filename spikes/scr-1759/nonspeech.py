"""K11: clips in which nobody speaks (`<run>/data/quiet/*.wav`, `<run>/data/quiet.jsonl`, `<run>/data/quiet-summary.json`).

    python -I nonspeech.py extract   # data venv: audio and speaker times of the nine extra AMI meetings -> <run>/data/quiet-src/
    python -B nonspeech.py build     # cuts the clips, makes the 50 made ones, measures the voice in each

Stretches: where the hand-made reference has no word and no speaker turn, with MARGIN_S of distance on both sides (the start and the
end of the recording are not speech). A stretch of at least MIN_S is cut into clips of about 3 s; a stretch of LONG_S or more is also
kept whole, so the long clips overlap the short clips of the same stretch. The seven meetings of `tune-en` and `check-en` use their words
and their rttm; the nine extra meetings (`quiet-only`) use the speaker times of the corpus only. Nothing here transcribes or scores.
`voice_seconds` is the app's own measure (rules/voice.ts through Node), taken on the saved wav.
"""
import json
import math
import subprocess
import sys
import tempfile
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
CLIP_S = 3.0
SEED = 1759
LEVELS_DB = (-60, -45, -30)  # rms, dB below full scale
MADE = (("silence", None, 8),) + tuple((kind, db, 7) for kind in ("white-noise", "hum-50hz") for db in LEVELS_DB)  # 8 + 21 + 21 = 50
EXTRA = ("TS3003b", "TS3003c", "TS3003d", "IS1009c", "IS1009d", "EN2002a", "EN2002c", "EN2002d", "ES2004d")
FROM_SETS = ("tune-en", "check-en", "quiet-only")
VOICE_MIN_S = 1.0  # a clip "holds voice" from here
LATER_PEOPLE = {p for n in ("new-en", "new-th", "reserve-en", "reserve-th") for i in sets.SETS[n] for p in sets.PEOPLE[i].split()}
WANT = {"short": 600, "long": 120, "made": 50, "voiced": 150}  # "about 700 short and 130 long"; the brief's minimums


class EmptyReference(Exception):
    """A meeting's reference has no speaker turn (or no word although it came with words); the message starts with the meeting's name."""


def src_dir(run: Path | None = None) -> Path:
    return (run or RUN) / "data" / "quiet-src"


def stretches(turns, words, duration: float, margin: float = MARGIN_S, min_len: float = MIN_S) -> list[tuple[float, float]]:
    """Quiet stretches (start, end) in seconds: the gaps between the busy time (turns and words, merged), pulled in by `margin` where a
    gap meets speech. A stretch shorter than `min_len` is left out."""
    busy = sorted([(s, e) for s, e, *_ in turns] + [(w["start"], w["end"]) for w in words or []])
    merged: list[list[float]] = []
    for s, e in busy:
        if merged and s <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    out = []
    edge = 0.0
    for i, (s, e) in enumerate(merged + [[duration, duration]]):
        lo = edge + (margin if i > 0 else 0.0)
        hi = s - (margin if i < len(merged) else 0.0)
        lo, hi = math.ceil(lo * 1000 - 1e-6) / 1000, math.floor(hi * 1000 + 1e-6) / 1000  # inward to the millisecond, never outward
        if hi - lo >= min_len:
            out.append((lo, hi))
        edge = e
    return out


def cut(stretch: tuple[float, float]) -> list[tuple[float, float, str]]:
    """The clips of one stretch: pieces of about CLIP_S (equal length), and the whole stretch too when it is LONG_S or more."""
    s, e = stretch
    n = max(1, round((e - s) / CLIP_S))
    size = (e - s) / n
    clips = [(round(s + i * size, 3), round(s + (i + 1) * size, 3), "short") for i in range(n)]
    if e - s >= LONG_S:
        clips.append((s, e, "long"))
    return clips


def meeting_stretches(name: str, turns, words, duration: float) -> list[tuple[float, float]]:
    """Raises EmptyReference naming the meeting when there is nothing to keep clear of: an empty reference would call the whole recording quiet."""
    if not turns:
        raise EmptyReference(f"{name}: the reference has no speaker turn")
    if words is not None and not words:
        raise EmptyReference(f"{name}: the reference has no word")
    return stretches(turns, words, duration)


def extract(run: Path | None = None) -> None:
    """Data venv: audio (16 kHz mono) and speaker times of the nine extra meetings, from the AMI shards read by spikes/scr-1355/data_en.py."""
    import glob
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
                with open(out / f"{m}.rttm", "w") as fh:
                    for s, e, sp in zip(r["timestamps_start"], r["timestamps_end"], r["speakers"]):
                        fh.write(f"SPEAKER {m} 1 {s:.3f} {e - s:.3f} <NA> <NA> {sp} <NA> <NA>\n")
                got.add(m)
    if missing := sorted(set(EXTRA) - got):
        raise FileNotFoundError(f"not found in the test shards: {missing}")


def sources(run: Path | None = None) -> list[dict]:
    """The meetings the clips come from: id, from_set, audio, rttm, words (a list, or None for the nine extra meetings)."""
    out = []
    for name in ("tune-en", "check-en"):
        for r in sets.recordings(name):
            out.append({"id": r["id"], "from_set": name, "audio": r["audio"], "rttm": r["rttm"], "words": json.loads(Path(r["reference"]).read_text())})
    for m in EXTRA:
        d = src_dir(run)
        for ext in ("wav", "rttm"):
            if not (d / f"{m}.{ext}").is_file():
                raise FileNotFoundError(f"{m}: {d / (m + '.' + ext)} is missing; run `extract` with the data venv first")
        out.append({"id": m, "from_set": "quiet-only", "audio": str(d / f"{m}.wav"), "rttm": str(d / f"{m}.rttm"), "words": None})
    return out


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


def meeting_rows(src: dict, out_dir: Path) -> tuple[list[dict], int]:
    """Writes the clips of one meeting; returns their rows and the number of stretches."""
    x = common.load_audio(src["audio"])
    turns = common.load_rttm(src["rttm"])
    found = meeting_stretches(src["id"], turns, src["words"], len(x) / RATE)
    rows = []
    for stretch in found:
        for s, e, kind in cut(stretch):
            cid = f"{src['id']}-{round(s * 1000):07d}-{kind}"
            _wav(out_dir / f"{cid}.wav", x[round(s * RATE):round(e * RATE)])
            rows.append({"id": cid, "source": "ami", "kind": kind, "from_meeting": src["id"], "from_set": src["from_set"], "start": s, "end": e,
                         "seconds": round(e - s, 3), "audio": str(out_dir / f"{cid}.wav"), "language": "en"})
    return rows, len(found)


def build(run: Path | None = None, seed: int = SEED) -> dict:
    """Writes the clips, `quiet.jsonl` and `quiet-summary.json` under `run`; returns the summary."""
    run = run or RUN
    out_dir = run / "data" / "quiet"
    rows, per_meeting = [], {}
    for src in sources(run):
        got, n = meeting_rows(src, out_dir)
        rows += got
        per_meeting[src["id"]] = {"from_set": src["from_set"], "stretches": n, "clips": len(got),
                                  "speakers": (spk := sorted({t[2] for t in common.load_rttm(src["rttm"])})),
                                  "shared_with_later": sorted(set(spk) & LATER_PEOPLE)}
    rows += make_made(out_dir, seed)
    for row, v in zip(rows, voice_seconds([r["audio"] for r in rows])):
        row["voice_seconds"] = v
    (run / "data").mkdir(parents=True, exist_ok=True)
    (run / "data" / "quiet.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
    summary = summarise(rows, per_meeting, seed)
    common.write_json(run / "data" / "quiet-summary.json", summary)
    return summary


def kind_group(row: dict) -> str:
    return "made" if row["source"] == "made" else row["kind"]


def summarise(rows: list[dict], per_meeting: dict, seed: int) -> dict:
    by = {g: [r for r in rows if kind_group(r) == g] for g in ("short", "long", "made")}
    counts = {g: len(v) for g, v in by.items()}
    voiced = {g: sum(r["voice_seconds"] >= VOICE_MIN_S for r in v) for g, v in by.items()}
    shortfall = [f"{g}: {counts[g]} clips, the brief expects about {WANT[g]}" for g in ("short", "long", "made") if counts[g] < WANT[g]]
    if (total := sum(voiced.values())) < WANT["voiced"]:
        shortfall.append(f"voiced: {total} clips hold {VOICE_MIN_S:g} s of voice or more, at least {WANT['voiced']} are needed")
    return {"seed": seed, "margin_s": MARGIN_S, "min_stretch_s": MIN_S, "clips": counts, "voiced_clips": {**voiced, "all": sum(voiced.values())},
            "voice_min_s": VOICE_MIN_S, "quiet_minutes": round(sum(r["seconds"] for r in by["short"]) / 60, 2),
            "stretches": sum(m["stretches"] for m in per_meeting.values()), "meetings": per_meeting, "shortfall": shortfall}


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "extract":
        extract()
    elif cmd == "build":
        print(json.dumps(build(), indent=1))
    else:
        sys.exit("usage: nonspeech.py extract | build")
