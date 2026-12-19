"""Phrases from Silero's voice detector, run by sherpa-onnx 1.12.35: the `silero` cutter.

react-native-sherpa-onnx 0.4.4 doesn't give the app a detector (src/vad/index.ts only throws), though the native library
it ships has one. Every option is sherpa-onnx's default except the pause, which is the run's `pause_ms`, and the longest
phrase: the detector's own limit is off, and the cap cuts at the quietest point as the app does.
"""
import hashlib

import numpy as np
import sherpa_onnx

from common import DATA, RATE
from cutter import FRAME, Phrase, apply_gain, frame_levels, quietest

MODEL = {
    "url": "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx",
    "bytes": 643854,
    "sha256": "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6",
}
PATH = DATA / "models/silero_vad.onnx"
WINDOW = 512


def detect(x: np.ndarray, pause_ms: int) -> list[tuple[int, int, str]]:
    """[(first sample, sample after the last, pause or flush)]"""
    if hashlib.sha256(PATH.read_bytes()).hexdigest() != MODEL["sha256"]:
        raise ValueError(f"{PATH} isn't the published model")
    config = sherpa_onnx.VadModelConfig(
        sherpa_onnx.SileroVadModelConfig(model=str(PATH), min_silence_duration=pause_ms / 1000, max_speech_duration=100_000),
        sample_rate=RATE, num_threads=1)
    detector = sherpa_onnx.VoiceActivityDetector(config, buffer_size_in_seconds=600)
    found = []

    def take(why):
        while not detector.empty():
            found.append((detector.front.start, detector.front.start + len(detector.front.samples), why))
            detector.pop()

    for at in range(0, len(x), WINDOW):
        detector.accept_waveform(x[at : at + WINDOW])
        take("pause")
    detector.flush()
    take("flush")
    return found


def silero(x: np.ndarray, cap_s: float, pause_ms: int, gain: float) -> list[Phrase]:
    levels = frame_levels(x).tolist()
    cap = int(cap_s * RATE) // FRAME
    out: list[Phrase] = []
    for first, after, why in detect(apply_gain(x, gain) if gain != 1.0 else x, pause_ms):
        start = max(first // FRAME, out[-1].end if out else 0)
        end = min(-(-after // FRAME), len(levels))
        while end - start > cap:
            at = quietest(levels, start, start + cap)
            out.append(Phrase(start, at, "cap"))
            start = at
        if end > start:
            out.append(Phrase(start, end, why))
    return out
