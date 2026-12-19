"""SCR-1356 step 2: Thai test set (LOTUSDIS full sessions, JBL mic) -> wav, reference json, rttm, testset.th.jsonl.
Run with the run-folder venv:  .venv/bin/python -I spikes/scr-1355/data_th.py
Inputs (read only): TextGrids in RUN/data/lotus-textgrid/textgrid, JBL wavs fetched by data_gdrive_zip.py into RUN/data/lotus-wav-raw.
Sessions: the dataset's own test split (HF nectec/LOTUSDIS test = S010..S020), speaker trios chosen so tune and check share nobody."""
import collections, json, os, sys
import numpy as np, soundfile as sf, soxr
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import data_th_lib as L

RUN = os.path.expanduser("~/_REPOS/scr-1355-run")
TG = f"{RUN}/data/lotus-textgrid/textgrid"
RAW = f"{RUN}/data/lotus-wav-raw"
OUT = f"{RUN}/data/th"
MIC = "JBL"
SESSIONS = {  # id -> set
    "Hijack_S011_T051": "th-tune", "Hijack_S012_T073": "th-tune", "Hijack_S013_T014": "th-tune", "Hijack_S014_T018": "th-tune",
    "Hijack_S016_T008": "th-check", "Hijack_S019_T044": "th-check"}
SRC = "LOTUSDIS (nectec/LOTUSDIS, full sessions from the dataset's Google Drive archives), JBL tabletop mic at 2 m, stereo 24 kHz downmixed to mono 16 kHz; TextGrid transcripts"
LIC = "CC BY-SA 4.0"

def frames_p95(x):
    fr, hop = 400, 160
    n = 1 + (len(x) - fr) // hop
    idx = np.arange(fr)[None, :] + hop * np.arange(n)[:, None]
    return float(np.percentile(np.sqrt((x[idx].astype(np.float64) ** 2).mean(axis=1)), 95))

def main():
    for d in ("audio", "ref", "rttm"): os.makedirs(f"{OUT}/{d}", exist_ok=True)
    lines, table, speakers_by_set = [], [], collections.defaultdict(set)
    for sid, st in SESSIONS.items():
        n_tiers, xmax, iv = L.read_textgrid(f"{TG}/{sid}_Con123.TextGrid")
        assert n_tiers == 1
        # session speakers = ids that carry at least 20 utterances in a clean prefix
        cnt = collections.Counter(i for _, _, t in iv for ids in [L.split_prefix(t)[0]] if ids and len(ids) == 1 for i in ids)
        sess_spk = {k for k, v in cnt.items() if v >= 20}
        ref, rt, tagc = [], [], collections.Counter()
        stat = collections.Counter()
        for a, b, t in iv:
            ids, body = L.split_prefix(t)
            text, th_only, c = L.clean_body(body)
            tagc.update(c); stat["intervals"] += 1
            if ids:
                keep = [i for i in ids if i in sess_spk]
                if len(keep) < len(ids): stat["speaker ids dropped (not in session)"] += len(ids) - len(keep)
                ids = keep or None
            has_unk = c["<unk>"] > 0
            if not text and not has_unk:
                stat["noise-only intervals dropped"] += 1; continue
            if not ids:
                stat["intervals with speech but no usable speaker id"] += 1
                spk, spks = "UNK", []
            else:
                spk, spks = ids[0], ids
                for i in ids: rt.append((a, b - a, i))
            if text:
                ref.append({"start": round(a, 3), "end": round(b, 3), "text": text, "text_thai_only": th_only, "speaker": spk, "speakers": spks or [spk],
                            "n_unk": c["<unk>"], "n_codeswitch": c["[cs]"], "overlap": len(spks) > 1})
            else:
                stat["<unk>-only intervals (in rttm, not in reference)"] += 1
        ref.sort(key=lambda r: (r["start"], r["end"]))
        spk_all = {i for r in ref for i in r["speakers"] if i != "UNK"}
        speakers_by_set[st] |= spk_all
        json.dump(ref, open(f"{OUT}/ref/{sid}.json", "w"), ensure_ascii=False)
        with open(f"{OUT}/rttm/{sid}.rttm", "w") as f:
            for s, d, i in sorted(rt): f.write(f"SPEAKER {sid} 1 {s:.3f} {d:.3f} <NA> <NA> {i} <NA> <NA>\n")
        x, sr = sf.read(f"{RAW}/{sid}_{MIC}.wav", dtype="float32", always_2d=True)
        x = x.mean(axis=1)
        y = soxr.resample(x, sr, 16000).astype(np.float32)
        sf.write(f"{OUT}/audio/{sid}.wav", y, 16000, subtype="PCM_16")
        dur = len(y) / 16000
        ev = np.zeros(int(dur * 100) + 2, dtype=np.int16)
        for s, d, i in rt: ev[int(s * 100): int((s + d) * 100)] += 1
        ov, sp = float((ev >= 2).sum() / 100), float((ev >= 1).sum() / 100)
        p95 = frames_p95(y)
        chars = sum(len(r["text"].replace(" ", "")) for r in ref)
        table.append(dict(id=sid, set=st, minutes=round(dur / 60, 2), textgrid_xmax_s=round(xmax, 3), wav_s=round(dur, 3), speakers=len(spk_all), speaker_ids=sorted(spk_all),
                          utterances=len(ref), characters=chars, overlap_of_time=round(ov / dur, 4), overlap_of_speech=round(ov / sp, 4), p95_rms=round(p95, 5),
                          p95_dbfs=round(float(20 * np.log10(p95)), 1), tags=dict(tagc), stats=dict(stat)))
        lines.append(dict(id=sid, set=st, audio=f"{OUT}/audio/{sid}.wav", reference=f"{OUT}/ref/{sid}.json", rttm=f"{OUT}/rttm/{sid}.rttm", language="th", source=SRC,
                          licence=LIC, duration_s=round(dur, 3), speakers=len(spk_all)))
        print(table[-1], flush=True)
    assert not (speakers_by_set["th-tune"] & speakers_by_set["th-check"]), speakers_by_set
    with open(f"{RUN}/data/testset.th.jsonl", "w") as f:
        for l in lines: f.write(json.dumps(l, ensure_ascii=False) + "\n")
    json.dump(table, open(f"{RUN}/data/th-table.json", "w"), indent=1, ensure_ascii=False)
    print({k: sorted(v) for k, v in speakers_by_set.items()})

if __name__ == "__main__":
    main()
