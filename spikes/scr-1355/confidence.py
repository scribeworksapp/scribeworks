"""Per-token confidence for the app's two speech models, SCR-1555.

decode_with_conf(model, x) -> {"text", "tokens", "times", "durations", "log_probs"}; x is float32 16 kHz samples.

parakeet:      sherpa-onnx 1.12.35's own result already carries `ys_log_probs` (one per emitted token, the TDT token head's
               log softmax at the chosen id), `timestamps` and `durations`. So this is the normal decode, no extra cost.
whisper-small: sherpa's result has no log probs and no timestamps, so this re-runs sherpa's greedy decoder by hand on the same
               int8 encoder/decoder ONNX files with onnxruntime (needs `pip install onnxruntime`; use the venv in
               ~/_REPOS/scr-1355-run/.venv-ort). `log_probs` is the log softmax of the chosen token. `times`/`durations` are [].
Run it as a script for the check: python confidence.py [phrases_per_model] [audio.wav]
"""
import base64, sys, time

import numpy as np

from common import PROOF, RATE, load_audio
from models import FILES, load_speech

TAIL_PADDINGS = 1000  # as the app: models.OPTIONS["whisper-small"]
_N_FFT, _HOP, _N_MELS, _CHUNK = 400, 160, 80, 30 * RATE
_cache = {}


def _recognizer(model):
    if ("rec", model) not in _cache:
        _cache["rec", model] = load_speech(model, "en", 4)
    return _cache["rec", model]


# ---- parakeet -----------------------------------------------------------------------------------------------------
def _parakeet(x):
    r = _recognizer("parakeet")
    s = r.create_stream()
    s.accept_waveform(RATE, x)
    r.decode_stream(s)
    res = s.result
    return {"text": res.text.strip(), "tokens": list(res.tokens), "times": [float(t) for t in res.timestamps],
            "durations": [float(t) for t in res.durations], "log_probs": [float(v) for v in res.ys_log_probs]}


# ---- whisper ------------------------------------------------------------------------------------------------------
def _mel_filters():
    """Slaney-scale, slaney-normalised 80-bin filters, the same as librosa.filters.mel / whisper's mel_filters.npz."""
    def hz2mel(f):
        f = np.asarray(f, float)
        return np.where(f >= 1000, 15 + np.log(np.maximum(f, 1e-9) / 1000) / (np.log(6.4) / 27), f / (200 / 3))

    def mel2hz(m):
        m = np.asarray(m, float)
        return np.where(m >= 15, 1000 * np.exp((np.log(6.4) / 27) * (m - 15)), m * (200 / 3))
    freqs = np.linspace(0, RATE / 2, _N_FFT // 2 + 1)
    pts = mel2hz(np.linspace(hz2mel(0), hz2mel(RATE / 2), _N_MELS + 2))
    fb = np.zeros((_N_MELS, len(freqs)))
    for i in range(_N_MELS):
        lo, mid, hi = pts[i:i + 3]
        fb[i] = np.maximum(0, np.minimum((freqs - lo) / (mid - lo), (hi - freqs) / (hi - mid))) * 2 / (hi - lo)
    return fb.astype(np.float32)


def _log_mel(x):
    """Log-mel as kaldi-native-fbank's WhisperFeatureComputer makes it for sherpa (snip_edges=false: frame i is centred on
    sample 160 i + 80, edges reflected with the edge sample repeated, so (n + 80) // 160 frames), normalised as whisper does."""
    n = (len(x) + _HOP // 2) // _HOP
    start = np.arange(n)[:, None] * _HOP + _HOP // 2 - _N_FFT // 2 + np.arange(_N_FFT)[None, :]
    start = np.where(start < 0, -start - 1, start)
    start = np.where(start >= len(x), 2 * len(x) - 1 - start, start)
    window = (np.hanning(_N_FFT + 1)[:-1]).astype(np.float32)
    power = np.abs(np.fft.rfft(x[start] * window, axis=1)) ** 2
    mel = _mel_filters() @ power.T.astype(np.float32)
    log = np.log10(np.maximum(mel, 1e-10))
    log = np.maximum(log, log.max() - 8.0)
    return ((log + 4.0) / 4.0).astype(np.float32)


class _Whisper:
    def __init__(self, threads=4):
        import onnxruntime as ort
        o = ort.SessionOptions()
        o.intra_op_num_threads, o.inter_op_num_threads = threads, 1
        f = FILES["whisper-small"]
        self.enc = ort.InferenceSession(str(f["encoder"]), o, providers=["CPUExecutionProvider"])
        self.dec = ort.InferenceSession(str(f["decoder"]), o, providers=["CPUExecutionProvider"])
        m = self.enc.get_modelmeta().custom_metadata_map
        ints = lambda k: [int(v) for v in m[k].split(",")]
        langs, toks = m["all_language_codes"].split(","), ints("all_language_tokens")
        self.eot, self.blank = int(m["eot"]), int(m["blank_id"])
        self.prompt = [int(m["sot"]), toks[langs.index("en")], int(m["transcribe"]), int(m["no_timestamps"])]
        self.max_new = int(m["n_text_ctx"]) // 2
        self.vocab = {}
        for line in open(f["tokens"], encoding="utf-8"):
            tok, idx = line.rstrip("\n").rsplit(" ", 1)
            self.vocab[int(idx)] = base64.b64decode(tok)

    def decode(self, x):
        # As sherpa's OfflineRecognizerWhisperImpl::DecodeStream: log-mel of the audio alone (at most 2950 frames), normalised
        # on those frames, then TAIL_PADDINGS zero *frames* (capped at 3000 in all); the encoder gets that many frames, not 3000.
        mel = _log_mel(x)[:, :2950]
        mel = np.pad(mel, ((0, 0), (0, min(mel.shape[1] + TAIL_PADDINGS, 3000) - mel.shape[1])))[None]
        ck, cv = self.enc.run(None, {"mel": mel})
        kc = np.zeros((12, 1, 448, 768), np.float32)
        vc = np.zeros_like(kc)
        tokens, offset, out, lps = list(self.prompt), 0, [], []
        for step in range(self.max_new + 1):
            logits, kc, vc = self.dec.run(None, {"tokens": np.array([tokens], np.int64), "in_n_layer_self_k_cache": kc,
                                                 "in_n_layer_self_v_cache": vc, "n_layer_cross_k": ck, "n_layer_cross_v": cv,
                                                 "offset": np.array([offset], np.int64)})
            lg = logits[0, -1].astype(np.float64)  # sherpa 1.12.35 applies no suppression: plain argmax
            lse = lg.max() + np.log(np.exp(lg - lg.max()).sum())
            tok = int(lg.argmax())
            if tok == self.eot or step == self.max_new:
                break
            out.append(tok)
            lps.append(float(lg[tok] - lse))
            offset += len(tokens)
            tokens = [tok]
            if offset + 1 >= self.max_new * 2 - 1:  # sherpa stops when offset reaches n_text_ctx - 1
                break
        text = b"".join(self.vocab[t] for t in out).decode("utf-8", errors="replace")
        return {"text": text.strip(), "tokens": [self.vocab[t].decode("utf-8", errors="replace") for t in out],
                "times": [], "durations": [], "log_probs": lps}


def decode_with_conf(model, x):
    x = np.ascontiguousarray(x, dtype=np.float32)
    if model == "parakeet":
        return _parakeet(x)
    if model == "whisper-small":
        if "whisper" not in _cache:
            _cache["whisper"] = _Whisper()
        return _cache["whisper"].decode(x)
    raise ValueError(model)


def normal_text(model, x):
    r = _recognizer(model)
    s = r.create_stream()
    s.accept_waveform(RATE, np.ascontiguousarray(x))
    r.decode_stream(s)
    return s.result.text.strip()


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 5
    audio = load_audio(sys.argv[2] if len(sys.argv) > 2 else "/home/joel/_REPOS/scr-1513-run/audio/A.wav")
    starts = [60, 120, 180, 240, 300, 360, 420, 480][:n]
    for model in ("parakeet", "whisper-small"):
        same, t_norm, t_conf, secs = 0, 0.0, 0.0, 0.0
        for a in starts:
            x = audio[a * RATE:(a + 15) * RATE]
            t = time.perf_counter(); want = normal_text(model, x); t_norm += time.perf_counter() - t
            t = time.perf_counter(); got = decode_with_conf(model, x); t_conf += time.perf_counter() - t
            secs += len(x) / RATE
            ok = got["text"] == want
            same += ok
            lp = np.array(got["log_probs"])
            print(f"{model} @{a}s equal={ok} tokens={len(got['tokens'])} mean_lp={lp.mean() if len(lp) else 0:.3f} min_lp={lp.min() if len(lp) else 0:.3f}")
            if not ok:
                print("   normal:", want[:80], "\n   conf:  ", got["text"][:80])
        print(f"{model}: {same}/{len(starts)} equal; normal {t_norm / secs:.3f} s per audio s, with confidence {t_conf / secs:.3f}")
