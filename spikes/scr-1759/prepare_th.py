"""K1: fetches and prepares the 20 Thai sessions nobody has tested on (`new-th`, `reserve-th`).

    python -I prepare_th.py new-th          # downloads, converts, writes <run>/data/th/ and <run>/data/manifest-new-th.jsonl
    SCR1759_RESERVE=1 python -I prepare_th.py reserve-th   # same for the reserve, written under <run>/reserve/ (the manifest stays where sets.py looks)

Follows spikes/scr-1355/data_th.py rule for rule (it is imported, not edited): the same TextGrid parsing and cleaning (data_th_lib), the
speaker rule widened as session_speakers() says (at least 20 utterances with the id in the prefix), the same JBL 2 m microphone, stereo 24 kHz mixed down to mono and resampled to 16 kHz.
It writes only in the new run folder. Raw wavs come one at a time from the dataset's public archive through data_gdrive_zip.py (which checks
size and crc and refuses a member path that leaves the output folder) into a temporary folder that is removed after each session.
Nothing here transcribes or scores. A wav that is shorter or longer than its TextGrid stops the run with its name and no manifest is written.
"""
import collections
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf

# soxr (the resampler data_th.py uses) is installed in the data venv only; put that folder last on the path so the model venv's own numpy still wins.
SOXR_SITE = Path(os.environ.get("SCR1759_SOXR_SITE", Path.home() / "_REPOS/scr-1355-run/.venv-data/lib/python3.12/site-packages"))
try:
    import soxr
except ImportError:
    sys.path.append(str(SOXR_SITE))
    import soxr

HERE = Path(__file__).resolve().parent
OLD = HERE.parent / "scr-1355"
sys.path.insert(0, str(OLD))
sys.path.insert(0, str(HERE))
import data_th  # noqa: E402  (spikes/scr-1355, imported and never edited; importing it writes nothing)
import data_th_lib as L  # noqa: E402
import sets  # noqa: E402

SOURCE = data_th.SRC
LICENCE = data_th.LIC
LICENCE_SOURCE = "LOTUSDIS (nectec/LOTUSDIS), CC BY-SA 4.0; " + SOURCE
TEXTGRIDS = Path.home() / "_REPOS/scr-1355-run/data/lotus-textgrid/textgrid"
MIC = data_th.MIC
MIN_UTTERANCES = 20  # a speaker of the session carries at least this many clean-prefix utterances (data_th.py)
SLACK_S = 1.0  # a wav may differ from its TextGrid by this much, no more
PAUSES = (5, 15, 45, 120)  # seconds before each of the four retries
SET_NAMES = ("new-th", "reserve-th")


class Truncated(Exception):
    """A wav is shorter or longer than its TextGrid; the message starts with the session's name."""


class FetchFailed(Exception):
    """A raw wav could not be fetched after the retries; the message names the member."""


def member(sid: str) -> str:
    return f"wav/{sid}/{sid}_{MIC}.wav"


def run_folder() -> Path:
    return sets.RUN


def out_folder(set_name: str) -> Path:
    """Where the audio, references and rttms of a set are written. The reserve is kept apart under <run>/reserve/."""
    base = run_folder() / "reserve" / "data" / "th" if set_name.startswith("reserve-") else run_folder() / "data" / "th"
    return base


def session_speakers(intervals):
    """The ids that appear in the prefix of at least MIN_UTTERANCES utterances, alone or with others.
    This differs from data_th.py on purpose: there only one-speaker prefixes count, which loses a person who mostly speaks over others
    (S043_T018, S057_T059 and S076_T062 came out with 2 people, the TextGrids and sets.PEOPLE have 3). On the six older sessions both rules
    give the same people, so their files are unchanged (a test holds S011 to that)."""
    cnt = collections.Counter(i for _, _, t in intervals for ids in [L.split_prefix(t)[0]] if ids for i in ids)
    return {k for k, v in cnt.items() if v >= MIN_UTTERANCES}


def prepare_session(sid: str, set_name: str, raw_wav, out_dir, textgrid_dir=TEXTGRIDS) -> dict:
    """Makes one session from its raw wav and TextGrid, as data_th.main() does, and returns its table row and manifest row.
    Writes <out_dir>/{audio,ref,rttm}/<sid>.*; nothing else. Raises Truncated before writing the audio when the wav and TextGrid disagree."""
    out_dir = Path(out_dir)
    n_tiers, xmax, intervals = L.read_textgrid(f"{textgrid_dir}/{sid}_Con123.TextGrid")
    assert n_tiers == 1, f"{sid}: {n_tiers} tiers"
    sess_spk = session_speakers(intervals)
    ref, rt, tagc, stat = [], [], collections.Counter(), collections.Counter()
    for a, b, t in intervals:
        ids, body = L.split_prefix(t)
        text, th_only, c = L.clean_body(body)
        tagc.update(c)
        stat["intervals"] += 1
        if ids:
            keep = [i for i in ids if i in sess_spk]
            if len(keep) < len(ids):
                stat["speaker ids dropped (not in session)"] += len(ids) - len(keep)
            ids = keep or None
        has_unk = c["<unk>"] > 0
        if not text and not has_unk:
            stat["noise-only intervals dropped"] += 1
            continue
        if not ids:
            stat["intervals with speech but no usable speaker id"] += 1
            spk, spks = "UNK", []
        else:
            spk, spks = ids[0], ids
            for i in ids:
                rt.append((a, b - a, i))
        if text:
            ref.append({"start": round(a, 3), "end": round(b, 3), "text": text, "text_thai_only": th_only, "speaker": spk, "speakers": spks or [spk],
                        "n_unk": c["<unk>"], "n_codeswitch": c["[cs]"], "overlap": len(spks) > 1})
        else:
            stat["<unk>-only intervals (in rttm, not in reference)"] += 1
    ref.sort(key=lambda r: (r["start"], r["end"]))
    spk_all = {i for r in ref for i in r["speakers"] if i != "UNK"}

    x, sr = sf.read(str(raw_wav), dtype="float32", always_2d=True)
    x = x.mean(axis=1)
    got_s = len(x) / sr
    if abs(got_s - xmax) > SLACK_S:
        raise Truncated(f"{sid}: the wav is {got_s:.1f} s, the TextGrid ends at {xmax:.1f} s")
    y = soxr.resample(x, sr, 16000).astype(np.float32)
    for d in ("audio", "ref", "rttm"):
        (out_dir / d).mkdir(parents=True, exist_ok=True)
    json.dump(ref, open(out_dir / "ref" / f"{sid}.json", "w"), ensure_ascii=False)
    with open(out_dir / "rttm" / f"{sid}.rttm", "w") as f:
        for s, d, i in sorted(rt):
            f.write(f"SPEAKER {sid} 1 {s:.3f} {d:.3f} <NA> <NA> {i} <NA> <NA>\n")
    sf.write(str(out_dir / "audio" / f"{sid}.wav"), y, 16000, subtype="PCM_16")

    dur = len(y) / 16000
    ev = np.zeros(int(dur * 100) + 2, dtype=np.int16)
    for s, d, _ in rt:
        ev[int(s * 100): int((s + d) * 100)] += 1
    ov, sp = float((ev >= 2).sum() / 100), float((ev >= 1).sum() / 100)
    table = dict(id=sid, set=set_name, minutes=round(dur / 60, 2), textgrid_xmax_s=round(xmax, 3), wav_s=round(dur, 3), speakers=len(spk_all),
                 speaker_ids=sorted(spk_all), utterances=len(ref), overlap_of_time=round(ov / dur, 4), overlap_of_speech=round(ov / sp, 4), stats=dict(stat))
    row = dict(id=sid, set=set_name, audio=str(out_dir / "audio" / f"{sid}.wav"), reference=str(out_dir / "ref" / f"{sid}.json"),
               rttm=str(out_dir / "rttm" / f"{sid}.rttm"), language="th", source=LICENCE_SOURCE, licence=LICENCE, duration_s=round(dur, 3),
               speakers=len(spk_all))
    if set_name.startswith(("new-", "reserve-")):
        row["group"] = sets.group_of(sid)
        row["heard_before"] = sets.heard_before_of(sid)
    return {"table": table, "row": row}


def fetch(sid: str, into: Path) -> Path:
    """One raw wav from the dataset's public archive, up to 4 retries with growing pauses. Returns its path."""
    into.mkdir(parents=True, exist_ok=True)
    dest = into / f"{sid}_{MIC}.wav"
    cmd = [sys.executable, "-I", str(OLD / "data_gdrive_zip.py"), "fetch", str(into), member(sid)]
    last = ""
    for attempt in range(1 + len(PAUSES)):
        done = subprocess.run(cmd, capture_output=True, text=True, cwd="/")
        if done.returncode == 0 and dest.is_file():
            return dest
        last = (done.stderr or done.stdout)[-300:].strip().replace("\n", " | ")
        print(f"fetch {sid}: attempt {attempt + 1} failed: {last}", file=sys.stderr, flush=True)
        if attempt < len(PAUSES):
            time.sleep(PAUSES[attempt])
    raise FetchFailed(f"{member(sid)}: not fetched after {1 + len(PAUSES)} tries; last error: {last}")


def prepare_set(set_name: str, fetch_fn=fetch) -> list[dict]:
    """Fetches and prepares every session of a set, one at a time, and only then writes the manifest. Any error stops the run: no manifest."""
    if set_name not in SET_NAMES:
        raise ValueError(f"{set_name}: not a set this task prepares")
    if set_name.startswith("reserve-") and os.environ.get("SCR1759_RESERVE") != "1":
        raise sets.ReserveLocked(f"{set_name}: needs SCR1759_RESERVE=1")
    manifest = sets.manifest_path(set_name)
    out = out_folder(set_name)
    tmp = run_folder() / "data" / "th-raw-tmp" / set_name
    results = []
    try:
        for sid in sets.SETS[set_name]:
            raw = fetch_fn(sid, tmp)
            try:
                results.append(prepare_session(sid, set_name, raw, out))
            finally:
                Path(raw).unlink(missing_ok=True)
            t = results[-1]["table"]
            print(f"{sid}: {t['minutes']} min, {t['speakers']} people, overlap {t['overlap_of_time']:.3f} of time, {t['overlap_of_speech']:.3f} of speech", flush=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
        try:
            tmp.parent.rmdir()
        except OSError:
            pass  # another set's raw folder is still there
    manifest.parent.mkdir(parents=True, exist_ok=True)
    part = manifest.with_suffix(".jsonl.part")
    part.write_text("".join(json.dumps(r["row"], ensure_ascii=False) + "\n" for r in results))
    part.rename(manifest)
    json.dump([r["table"] for r in results], open(out / f"table-{set_name}.json", "w"), indent=1, ensure_ascii=False)
    for r in results:
        sets.check_row(r["row"], set_name)
    return results


if __name__ == "__main__":
    names = sys.argv[1:] or sys.exit(__doc__)
    for n in names:
        prepare_set(n)
