"""Read only the text columns (sentence, speaker_id, mic, duration) of nectec/LOTUSDIS parquet shards, no audio.
Gives each HF utterance its split and global speaker_id, to find which full sessions are in the dataset's own test split.
Usage: data_lotus_hfmeta.py OUT.json [GLOB e.g. test-*]"""
import json, sys, pyarrow.parquet as pq
from huggingface_hub import HfFileSystem
fs = HfFileSystem(); rows = []
for f in sorted(fs.glob("datasets/nectec/LOTUSDIS/data/" + (sys.argv[2] if len(sys.argv) > 2 else "*") + ".parquet")):
    split = f.split("/")[-1].split("-")[0]
    with fs.open(f, "rb") as fh:
        t = pq.ParquetFile(fh).read(columns=["sentence", "speaker_id", "mic", "duration"]).to_pydict()
    for i in range(len(t["sentence"])):
        rows.append([split, t["sentence"][i], t["speaker_id"][i], t["mic"][i], t["duration"][i]])
    print(f, len(t["sentence"]), flush=True)
json.dump(rows, open(sys.argv[1], "w"), ensure_ascii=False)
