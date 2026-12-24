"""Makes the made-up recording in this folder: tones and noise, no speech. Run: python make.py (rewrites the files here, same bytes every time)."""
import json
from pathlib import Path

import numpy as np
import soundfile as sf

HERE = Path(__file__).parent
RATE = 16000
SECONDS = 60
# (start, end, speaker, tone in Hz). Two voices that take turns, with a pause between lines.
TURNS = [(2.0, 8.0, "spk1", 220), (9.5, 15.0, "spk2", 330), (17.0, 24.0, "spk1", 220), (25.0, 31.0, "spk2", 330),
         (33.0, 41.0, "spk1", 220), (42.5, 49.0, "spk2", 330), (51.0, 58.0, "spk1", 220)]
WORDS = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel"]

rng = np.random.default_rng(1759)
t = np.arange(RATE * SECONDS) / RATE
audio = rng.normal(0, 0.002, t.size)
for start, end, _, hz in TURNS:
    a, b = int(start * RATE), int(end * RATE)
    burst = 0.2 * np.sin(2 * np.pi * hz * t[a:b]) * (0.6 + 0.4 * np.sin(2 * np.pi * 3 * t[a:b]))
    audio[a:b] += burst
sf.write(HERE / "audio.wav", audio.astype("float32"), RATE, subtype="PCM_16")

reference = [{"start": s, "end": e, "speaker": spk, "text": " ".join(WORDS[(i + k) % len(WORDS)] for k in range(6))}
             for i, (s, e, spk, _) in enumerate(TURNS)]
(HERE / "reference.json").write_text(json.dumps(reference, indent=1) + "\n")
(HERE / "reference.rttm").write_text("".join(f"SPEAKER fixture 1 {s:.3f} {e - s:.3f} <NA> <NA> {spk} <NA> <NA>\n" for s, e, spk, _ in TURNS))


def window(index, start_s, end_s, centroids):
    turns = [{"startMs": int(s * 1000), "endMs": int(e * 1000), "local": 0 if spk == "spk1" else 1}
             for s, e, spk, _ in TURNS if start_s <= s and e <= end_s]
    speakers = [{"local": i, "centroid": c, "speechMs": sum(t["endMs"] - t["startMs"] for t in turns if t["local"] == i)}
                for i, c in enumerate(centroids)]
    return {"index": index, "startMs": int(start_s * 1000), "endMs": int(end_s * 1000), "turns": turns, "speakers": speakers}


# Two windows that overlap in the middle; the window-local numbers are swapped in the second one on purpose.
one, two = [1.0, 0.0, 0.0, 0.0], [0.0, 1.0, 0.0, 0.0]
windows = [window(0, 0, 35, [one, two]), window(1, 25, 60, [two, one])]
windows[1]["turns"] = [{**t, "local": 1 - t["local"]} for t in windows[1]["turns"]]
(HERE / "windows.json").write_text(json.dumps(windows, indent=1) + "\n")
