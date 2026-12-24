"""SCR-1356 step 1: English test set (AMI sdm, Array1-01) -> wav, reference json, rttm, testset.en.jsonl.
Run with the run-folder venv:  .venv/bin/python -I spikes/scr-1355/data_en.py
Inputs (read only): HF parquet shards in RUN/data/dl-ami-sdm, AMI manual words in RUN/data/ami-manual,
RTTMs copied from scr-861-spike-b/data/rttm into RUN/data/en/rttm, set60 from scr-861-spike-b/data/sets."""
import glob, io, json, os, re, sys, xml.etree.ElementTree as ET
import numpy as np, pyarrow.parquet as pq, soundfile as sf, soxr
RUN = os.path.expanduser("~/_REPOS/scr-1355-run")
OLD = os.path.expanduser("~/_REPOS/scr-861-spike-b")
MAN = f"{RUN}/data/ami-manual"
EN = f"{RUN}/data/en"
SETS = {"ES2004a": "en-tune", "IS1009a": "en-tune", "TS3003a": "en-tune", "EN2002b": "en-check", "IS1009b": "en-check"}
SRC = "AMI Meeting Corpus, single distant microphone (Array1-01) via diarizers-community/ami config sdm; words from the AMI manual annotations"
LIC = "CC BY 4.0"
DROPPED = {}

def speaker_map(meeting):
    root = ET.parse(f"{MAN}/corpusResources/meetings.xml").getroot()
    for m in root.iter("meeting"):
        if m.get("observation") == meeting:
            return {s.get("nxt_agent"): s.get("global_name") for s in m.iter("speaker")}
    raise KeyError(meeting)

def words(meeting):
    """Rules: keep <w> elements only (vocalsound, disfmarker, gap elements are not words);
    drop punc="true" tokens, tokens without start or end time, empty text, and truncated fragments (trunc="true")."""
    smap, out = speaker_map(meeting), []
    d = DROPPED[meeting] = {"punc": 0, "no_time": 0, "empty": 0, "trunc": 0}
    for f in sorted(glob.glob(f"{MAN}/words/{meeting}.*.words.xml")):
        agent = f.split(".")[-3]
        for w in ET.parse(f).getroot().iter("w"):
            txt = (w.text or "").strip()
            if w.get("punc"): d["punc"] += 1; continue
            if w.get("starttime") is None or w.get("endtime") is None: d["no_time"] += 1; continue
            if not txt: d["empty"] += 1; continue
            if w.get("trunc"): d["trunc"] += 1; continue
            out.append({"start": float(w.get("starttime")), "end": float(w.get("endtime")), "text": txt, "speaker": smap[agent]})
    out.sort(key=lambda r: (r["start"], r["end"], r["speaker"]))
    return out

def rttm(path):
    return [(float(p[3]), float(p[3]) + float(p[4]), p[7]) for p in (l.split() for l in open(path) if l.strip())]

def stats(x, segs, dur):
    fr = int(0.025 * 16000); hop = int(0.010 * 16000)
    n = 1 + (len(x) - fr) // hop
    idx = np.arange(fr)[None, :] + hop * np.arange(n)[:, None]
    rms = np.sqrt((x[idx].astype(np.float64) ** 2).mean(axis=1))
    p95 = float(np.percentile(rms, 95))
    ev = np.zeros(int(dur * 100) + 2, dtype=np.int16)  # 10 ms grid, speaker count
    for s, e, _ in segs: ev[int(s * 100): int(e * 100)] += 1
    return p95, float((ev >= 2).sum() / 100), float((ev >= 1).sum() / 100)

def main():
    os.makedirs(f"{EN}/audio", exist_ok=True)
    got = {}
    for f in sorted(glob.glob(f"{RUN}/data/dl-ami-sdm/test-*.parquet")):
        pf = pq.ParquetFile(f)
        for rg in range(pf.num_row_groups):
            for a in pf.read_row_group(rg, columns=["audio"]).column("audio").to_pylist():
                m = a["path"].split(".")[0]
                if m in SETS or m in ("ES2004b", "ES2004c"):
                    x, sr = sf.read(io.BytesIO(a["bytes"]), dtype="float32", always_2d=True)
                    assert x.shape[1] == 1, x.shape
                    x = x[:, 0]
                    if sr != 16000: x = soxr.resample(x, sr, 16000).astype(np.float32)
                    got[m] = x
    lines, table = [], []
    for m, st in SETS.items():
        x = got[m]; dur = len(x) / 16000
        sf.write(f"{EN}/audio/{m}.wav", x, 16000, subtype="PCM_16")
        ref = words(m); segs = rttm(f"{EN}/rttm/{m}.rttm")
        spk_w, spk_r = {r["speaker"] for r in ref}, {s[2] for s in segs}
        assert spk_w == spk_r, (m, spk_w, spk_r)
        json.dump(ref, open(f"{EN}/ref/{m}.json", "w"))
        p95, ov, sp = stats(x, segs, dur)
        table.append(dict(id=m, set=st, minutes=round(dur / 60, 2), speakers=len(spk_w), words=len(ref), overlap_of_time=round(ov / dur, 4),
                          overlap_of_speech=round(ov / sp, 4), p95_rms=round(p95, 5), p95_dbfs=round(20 * np.log10(p95), 1), dropped=DROPPED[m]))
        lines.append(dict(id=m, set=st, audio=f"{EN}/audio/{m}.wav", reference=f"{EN}/ref/{m}.json", rttm=f"{EN}/rttm/{m}.rttm", language="en",
                          source=SRC, licence=LIC, duration_s=round(dur, 3), speakers=len(spk_w)))
    # long: existing set60 (headset-mix wav from SCR-867) + references offset as make_sets.py does
    x60, sr = sf.read(f"{OLD}/data/sets/set60.wav", dtype="int16"); assert sr == 16000
    dur60 = len(x60) / 16000; off = 0.0; ref60 = []
    for m in ("ES2004a", "ES2004b", "ES2004c"):
        d_m = len(sf.read(f"{OLD}/data/wav/{m}.wav", dtype="int16")[0]) / 16000
        for r in words(m):
            if r["start"] + off >= dur60: continue
            ref60.append({**r, "start": r["start"] + off, "end": min(r["end"] + off, dur60)})
        off += d_m
    ref60.sort(key=lambda r: (r["start"], r["end"], r["speaker"]))
    os.makedirs(f"{EN}/long", exist_ok=True)
    json.dump(ref60, open(f"{EN}/long/set60.json", "w"))
    sf.write(f"{EN}/long/set60.wav", x60, 16000, subtype="PCM_16")
    open(f"{EN}/long/set60.rttm", "w").write(open(f"{OLD}/data/sets/set60.rttm").read())
    segs = rttm(f"{EN}/long/set60.rttm"); spk = {s[2] for s in segs}
    assert spk == {r["speaker"] for r in ref60}, (spk, {r["speaker"] for r in ref60})
    p95, ov, sp = stats(x60.astype(np.float32) / 32768, segs, dur60)
    table.append(dict(id="set60", set="long", minutes=round(dur60 / 60, 2), speakers=len(spk), words=len(ref60), overlap_of_time=round(ov / dur60, 4),
                      overlap_of_speech=round(ov / sp, 4), p95_rms=round(p95, 5), p95_dbfs=round(20 * np.log10(p95), 1), note="headset mix, from SCR-867"))
    lines.append(dict(id="set60", set="long", audio=f"{EN}/long/set60.wav", reference=f"{EN}/long/set60.json", rttm=f"{EN}/long/set60.rttm", language="en",
                      source="AMI ES2004a+b+c concatenated and cut to 60 min (SCR-867 set60, headset mix), words from the AMI manual annotations", licence=LIC,
                      duration_s=round(dur60, 3), speakers=len(spk)))
    with open(f"{RUN}/data/testset.en.jsonl", "w") as f:
        for l in lines: f.write(json.dumps(l, ensure_ascii=False) + "\n")
    json.dump(table, open(f"{RUN}/data/en-table.json", "w"), indent=1)
    for t in table: print(t)

if __name__ == "__main__":
    main()
