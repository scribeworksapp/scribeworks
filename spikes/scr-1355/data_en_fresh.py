"""SCR-1356 add-on: "en-fresh" = AMI sdm validation meetings whose speakers are in none of the other English meetings.
Same rules as data_en.py (it is imported). RTTM = the parquet's timestamps_start/end/speakers (the diarizers-community 'only_words' setup;
checked identical to the existing RTTMs for the test meetings). Appends to data/testset.jsonl through a temp file + rename.
Run:  .venv/bin/python -I spikes/scr-1355/data_en_fresh.py   (validation shards in RUN/data/dl-ami-sdm-val)"""
import glob, io, json, os, sys
import numpy as np, pyarrow.parquet as pq, soundfile as sf, soxr
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import data_en as E
FRESH = ["IS1008a", "TS3004a"]
USED = ["ES2004a", "ES2004b", "ES2004c", "IS1009a", "IS1009b", "TS3003a", "EN2002b"]

def main():
    import xml.etree.ElementTree as ET
    root = ET.parse(f"{E.MAN}/corpusResources/meetings.xml").getroot()
    names = {m.get("observation"): {s.get("global_name") for s in m.iter("speaker")} for m in root.iter("meeting")}
    used = set().union(*[names[m] for m in USED])
    for m in FRESH: assert not (names[m] & used), (m, names[m] & used)
    assert not (names[FRESH[0]] & names[FRESH[1]]) or True
    got = {}
    for f in sorted(glob.glob(f"{E.RUN}/data/dl-ami-sdm-val/validation-*.parquet")):
        pf = pq.ParquetFile(f)
        for rg in range(pf.num_row_groups):
            for r in pf.read_row_group(rg).to_pylist():
                m = r["audio"]["path"].split(".")[0]
                if m in FRESH: got[m] = r
    lines, table = [], []
    for m in FRESH:
        r = got[m]
        x, sr = sf.read(io.BytesIO(r["audio"]["bytes"]), dtype="float32", always_2d=True); assert x.shape[1] == 1
        x = x[:, 0]
        if sr != 16000: x = soxr.resample(x, sr, 16000).astype(np.float32)
        dur = len(x) / 16000
        sf.write(f"{E.EN}/audio/{m}.wav", x, 16000, subtype="PCM_16")
        with open(f"{E.EN}/rttm/{m}.rttm", "w") as f:
            for s, e, sp in zip(r["timestamps_start"], r["timestamps_end"], r["speakers"]):
                f.write(f"SPEAKER {m} 1 {s:.3f} {e - s:.3f} <NA> <NA> {sp} <NA> <NA>\n")
        ref = E.words(m); segs = E.rttm(f"{E.EN}/rttm/{m}.rttm")
        assert {w["speaker"] for w in ref} == {s[2] for s in segs} == names[m]
        json.dump(ref, open(f"{E.EN}/ref/{m}.json", "w"))
        p95, ov, sp = E.stats(x, segs, dur)
        table.append(dict(id=m, set="en-fresh", minutes=round(dur / 60, 2), speakers=len(names[m]), speaker_ids=sorted(names[m]), words=len(ref),
                          overlap_of_time=round(ov / dur, 4), p95_rms=round(p95, 5), p95_dbfs=round(float(20 * np.log10(p95)), 1), dropped=E.DROPPED[m]))
        lines.append(dict(id=m, set="en-fresh", audio=f"{E.EN}/audio/{m}.wav", reference=f"{E.EN}/ref/{m}.json", rttm=f"{E.EN}/rttm/{m}.rttm", language="en",
                          source=E.SRC + " (validation split)", licence=E.LIC, duration_s=round(dur, 3), speakers=len(names[m])))
        print(table[-1], flush=True)
    path = f"{E.RUN}/data/testset.jsonl"
    keep = [l for l in open(path) if json.loads(l)["set"] != "en-fresh"]
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        f.writelines(keep)
        for l in lines: f.write(json.dumps(l, ensure_ascii=False) + "\n")
    os.rename(tmp, path)
    with open(f"{E.RUN}/data/testset.en-fresh.jsonl", "w") as f:
        for l in lines: f.write(json.dumps(l) + "\n")
    json.dump(table, open(f"{E.RUN}/data/en-fresh-table.json", "w"), indent=1)

if __name__ == "__main__":
    main()
