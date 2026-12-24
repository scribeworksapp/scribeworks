"""K1: prepares the 13 English meetings nobody has tested on (`new-en`, `reserve-en`).

    python -I prepare_en.py new-en                          # writes <run>/data/en/ and <run>/data/manifest-new-en.jsonl
    SCR1759_RESERVE=1 python -I prepare_en.py reserve-en    # same for the reserve, written under <run>/reserve/ (the manifest stays where sets.py looks)

Follows spikes/scr-1355 data_en.py and data_en_fresh.py rule for rule (both are imported, never run, never edited): the audio is the one
distant microphone (Array1-01) of the AMI meeting, resampled to 16 kHz if needed and written as 16-bit mono; the reference is the AMI
manual words under data_en.words(); the rttm is the parquet's own speaker timestamps in the layout data_en_fresh.py writes.
All 13 meetings are in the validation shards already on this host. Nothing is downloaded. Nothing here transcribes or scores.
A meeting missing from the shards stops the run with its name, and no manifest is written.
"""
import glob
import io
import json
import os
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import soundfile as sf

# soxr and pyarrow are installed in the data venv only; put that folder last on the path so the model venv's own numpy still wins.
SITE = Path(os.environ.get("SCR1759_DATA_SITE", Path.home() / "_REPOS/scr-1355-run/.venv-data/lib/python3.12/site-packages"))
try:
    import soxr
    import pyarrow.parquet as pq
except ImportError:
    sys.path.append(str(SITE))
    import soxr
    import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "scr-1355"))
sys.path.insert(0, str(HERE))
import data_en as E  # noqa: E402  (spikes/scr-1355, imported and never edited; importing it writes nothing)
import sets  # noqa: E402

SOURCE = E.SRC + " (validation split)"
LICENCE = E.LIC
LICENCE_SOURCE = "AMI Meeting Corpus, CC BY 4.0; " + SOURCE
SHARDS = Path(E.RUN) / "data/dl-ami-sdm-val"
SET_NAMES = ("new-en", "reserve-en")


class MeetingMissing(Exception):
    """A meeting is not in the parquet shards; the message starts with its name."""


class PeopleDisagree(Exception):
    """The people of a meeting, as the AMI metadata and the audio's timestamps name them, differ from each other or from sets.py."""


def people_of(meeting: str, man: str | None = None) -> set[str]:
    """Global speaker names of a meeting, from the AMI metadata."""
    root = ET.parse(f"{man or E.MAN}/corpusResources/meetings.xml").getroot()
    for m in root.iter("meeting"):
        if m.get("observation") == meeting:
            return {s.get("global_name") for s in m.iter("speaker")}
    raise MeetingMissing(f"{meeting}: not in the AMI metadata")


def read_shards(wanted: list[str], shards: Path = SHARDS) -> dict[str, dict]:
    """Reads only the meetings in `wanted` from the shards. Raises MeetingMissing naming every one that is not there."""
    got: dict[str, dict] = {}
    for f in sorted(glob.glob(f"{shards}/*.parquet")):
        pf = pq.ParquetFile(f)
        for rg in range(pf.num_row_groups):
            for r in pf.read_row_group(rg).to_pylist():
                m = r["audio"]["path"].split(".")[0]
                if m in wanted:
                    got[m] = r
    if absent := [m for m in wanted if m not in got]:
        raise MeetingMissing(f"{', '.join(absent)}: not in {shards}")
    return got


def make(meeting: str, row: dict, out: Path, set_name: str) -> dict:
    """Writes the audio, reference and rttm of one meeting under `out` and returns its manifest row (K1) and its numbers."""
    x, sr = sf.read(io.BytesIO(row["audio"]["bytes"]), dtype="float32", always_2d=True)
    if x.shape[1] != 1:
        raise ValueError(f"{meeting}: want one channel, got {x.shape[1]}")
    x = x[:, 0]
    if sr != 16000:
        x = soxr.resample(x, sr, 16000).astype(np.float32)
    dur = len(x) / 16000
    for sub in ("audio", "ref", "rttm"):
        (out / sub).mkdir(parents=True, exist_ok=True)
    sf.write(out / "audio" / f"{meeting}.wav", x, 16000, subtype="PCM_16")
    with open(out / "rttm" / f"{meeting}.rttm", "w") as f:
        for s, e, sp in zip(row["timestamps_start"], row["timestamps_end"], row["speakers"]):
            f.write(f"SPEAKER {meeting} 1 {s:.3f} {e - s:.3f} <NA> <NA> {sp} <NA> <NA>\n")
    ref = E.words(meeting)
    segs = E.rttm(str(out / "rttm" / f"{meeting}.rttm"))
    names = people_of(meeting)
    if not ({w["speaker"] for w in ref} == {s[2] for s in segs} == names):
        raise PeopleDisagree(f"{meeting}: the words, the rttm and the AMI metadata name different people")
    if names != set(sets.PEOPLE[meeting].split()):
        raise PeopleDisagree(f"{meeting}: the people found differ from the table in sets.py; stop and report, edit neither")
    (out / "ref" / f"{meeting}.json").write_text(json.dumps(ref))
    p95, overlap, speech = E.stats(x, segs, dur)
    manifest = dict(id=meeting, set=set_name, audio=str(out / "audio" / f"{meeting}.wav"), reference=str(out / "ref" / f"{meeting}.json"),
                    rttm=str(out / "rttm" / f"{meeting}.rttm"), language="en", source=LICENCE_SOURCE, licence=LICENCE,
                    duration_s=round(dur, 3), speakers=len(names), group=sets.group_of(meeting), heard_before=sets.heard_before_of(meeting))
    table = dict(id=meeting, set=set_name, minutes=round(dur / 60, 2), people=len(names), words=len(ref), overlap_of_time=round(overlap / dur, 4),
                 overlap_of_speech=round(overlap / speech, 4), group=manifest["group"], heard_before=manifest["heard_before"], dropped=E.DROPPED[meeting])
    return {"manifest": manifest, "table": table}


def prepare(set_name: str, run: Path | None = None, shards: Path = SHARDS) -> list[dict]:
    """Prepares every meeting of a set and writes its manifest. Nothing is written to the manifest unless all of them worked."""
    if set_name not in SET_NAMES:
        raise ValueError(f"{set_name!r}: use one of {SET_NAMES}")
    sets._require_unlocked(set_name)
    run = Path(run or sets.RUN)
    ids = sets.SETS[set_name]
    got = read_shards(ids, shards)
    out = run / ("reserve/data/en" if set_name.startswith("reserve") else "data/en")
    made = [make(m, got[m], out, set_name) for m in ids]
    path = run / "data" / f"manifest-{set_name}.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text("".join(json.dumps(m["manifest"]) + "\n" for m in made))
    tmp.rename(path)
    (out / f"table-{set_name}.json").write_text(json.dumps([m["table"] for m in made], indent=1))
    return made


if __name__ == "__main__":
    for made in prepare(sys.argv[1]):
        print(made["table"], flush=True)
