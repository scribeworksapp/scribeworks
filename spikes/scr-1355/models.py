"""The four speech models and the two speaker models, loaded the way the app's binding loads them.

Options come from react-native-sherpa-onnx 0.4.4 with the app's patch (SherpaOnnxSttHelper.kt buildRecognizerConfig,
SherpaOnnxSpeakerHelper.kt diarize) and what speech/createSherpaDecoder.ts passes. Three differ from Python's defaults:
Whisper tail_paddings 1000 (Python -1), SenseVoice use_itn true (Python false), and diarization min on/off 0.3/0.5 s.
"""
import hashlib, re

import sherpa_onnx

from common import APP, B861, CACHE, DATA, PROOF, write_json
from server_models import DIR as SERVER

SERVER_MODELS = ("whisper-large-v3-turbo", "whisper-large-v3", "cohere-transcribe-v1")

THREADS = 4  # STT_THREADS
SPEAKER_THREADS = 2  # diarizeStage.ts THREADS

FILES = {
    # SCR-1570: the baselines and the speaker models are read from the server-models folder (links to the pinned phone files).
    "whisper-small": {"encoder": SERVER / "whisper-small/small-encoder.int8.onnx", "decoder": SERVER / "whisper-small/small-decoder.int8.onnx", "tokens": SERVER / "whisper-small/small-tokens.txt"},
    "parakeet": {"encoder": SERVER / "parakeet/encoder.int8.onnx", "decoder": SERVER / "parakeet/decoder.int8.onnx", "joiner": SERVER / "parakeet/joiner.int8.onnx", "tokens": SERVER / "parakeet/tokens.txt"},
    "whisper-large-v3-turbo": {"encoder": SERVER / "whisper-large-v3-turbo/turbo-encoder.int8.onnx", "decoder": SERVER / "whisper-large-v3-turbo/turbo-decoder.int8.onnx", "tokens": SERVER / "whisper-large-v3-turbo/turbo-tokens.txt"},
    "whisper-large-v3": {"encoder": SERVER / "whisper-large-v3/large-v3-encoder.int8.onnx", "decoder": SERVER / "whisper-large-v3/large-v3-decoder.int8.onnx", "tokens": SERVER / "whisper-large-v3/large-v3-tokens.txt"},
    "cohere-transcribe-v1": {"encoder": SERVER / "cohere-transcribe-v1/encoder.int8.onnx", "decoder": SERVER / "cohere-transcribe-v1/decoder.int8.onnx", "tokens": SERVER / "cohere-transcribe-v1/tokens.txt"},
    "sensevoice": {"model": PROOF / "sensevoice/model.int8.onnx", "tokens": PROOF / "sensevoice/tokens.txt"},
    "thai": {"encoder": PROOF / "thai/encoder-epoch-12-avg-5.int8.onnx", "decoder": PROOF / "thai/decoder-epoch-12-avg-5.int8.onnx", "joiner": PROOF / "thai/joiner-epoch-12-avg-5.int8.onnx", "tokens": PROOF / "thai/tokens.txt"},
}
# Parakeet before int8, from huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3: an upper bound, not for a phone.
FLOAT = DATA / "models/parakeet-float"
SPEAKER_FILES = {"segmentation": SERVER / "speakers/segmentation.onnx", "embedding": SERVER / "speakers/embedding.onnx"}
CATALOG_LIST = {"whisper-small": "whisperFiles", "parakeet": "parakeetFiles", "sensevoice": "senseVoiceFiles", "thai": "gigaspeechFiles"}
LANGUAGES = {"whisper-small": ("en", "th"), "parakeet": ("en",), "sensevoice": ("en",), "thai": ("th",),
             "whisper-large-v3-turbo": ("en",), "whisper-large-v3": ("en",), "cohere-transcribe-v1": ("en",)}


def is_whisper(model: str) -> bool:
    return model.startswith("whisper-")
# What changes a decode, so it goes in the cache key.
OPTIONS = {
    "whisper-small": {"task": "transcribe", "tail_paddings": 1000},
    "parakeet": {"decoding": "greedy_search"},
    "sensevoice": {"language": "", "use_itn": True},
    "thai": {"decoding": "greedy_search"},
    "whisper-large-v3-turbo": {"task": "transcribe", "tail_paddings": 1000},
    "whisper-large-v3": {"task": "transcribe", "tail_paddings": 1000},
    "cohere-transcribe-v1": {"use_punct": True, "use_itn": True},
}


def catalog_hashes() -> dict:
    """{model: {role: (bytes, sha256)}} read from the app's two catalogs."""
    entry = re.compile(r"role: '(\w+)'.*?bytes: (\d+),\s*sha256: '(\w{64})'", re.S)
    source = (APP / "models/modelCatalog.ts").read_text()
    out = {m: {r: (int(b), h) for r, b, h in entry.findall(re.search(rf"const {name}: .*?\n\];", source, re.S)[0])}
           for m, name in CATALOG_LIST.items()}
    out["speakers"] = {r: (int(b), h) for r, b, h in entry.findall((APP / "models/speakerModelCatalog.ts").read_text())}
    return out


def verify(log=print, only=None) -> bool:
    """`only` names the models to check; the verified marker is written only when all were."""
    wanted, ok, seen = catalog_hashes(), True, {}
    for model, files in {**FILES, "speakers": SPEAKER_FILES}.items():
        if (only and model not in only) or model in SERVER_MODELS:
            continue
        for role, path in files.items():
            with open(path, "rb") as f:
                got = (path.stat().st_size, hashlib.file_digest(f, "sha256").hexdigest())
            same = got == wanted[model][role]
            ok &= same
            seen[f"{model}/{role}"] = got[1]
            log(f"{'same' if same else 'DIFFERENT'}  {model} {role} {got[0]} bytes {got[1][:12]}")
    if ok and not only:
        write_json(CACHE / "models-verified.json", seen)
    return ok


def load_speech(model: str, language: str, threads: int = THREADS, weights: str = "int8"):
    f = {k: str(v) for k, v in FILES[model].items()}
    if weights == "float":
        f = {k: str(FLOAT / ("tokens.txt" if k == "tokens" else f"{k}.onnx")) for k in f}
    R = sherpa_onnx.OfflineRecognizer
    if model == "cohere-transcribe-v1":
        return R.from_cohere_transcribe(**f, language=language, num_threads=threads, **OPTIONS[model])
    if is_whisper(model):
        # One language on: the app sets Whisper to it before the first phrase.
        return R.from_whisper(**f, language=language, num_threads=threads, **OPTIONS[model])
    if model == "sensevoice":
        return R.from_sense_voice(**f, num_threads=threads, **OPTIONS[model])
    kind = "nemo_transducer" if model == "parakeet" else "transducer"
    return R.from_transducer(**f, num_threads=threads, model_type=kind, decoding_method="greedy_search")


def load_diarizer(threads: int = SPEAKER_THREADS):
    return sherpa_onnx.OfflineSpeakerDiarization(sherpa_onnx.OfflineSpeakerDiarizationConfig(
        segmentation=sherpa_onnx.OfflineSpeakerSegmentationModelConfig(
            pyannote=sherpa_onnx.OfflineSpeakerSegmentationPyannoteModelConfig(model=str(SPEAKER_FILES["segmentation"])),
            num_threads=threads),
        embedding=sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=str(SPEAKER_FILES["embedding"]), num_threads=threads),
        clustering=sherpa_onnx.FastClusteringConfig(num_clusters=-1, threshold=0.5),
        min_duration_on=0.3, min_duration_off=0.5))


def load_embedder(threads: int = SPEAKER_THREADS):
    return sherpa_onnx.SpeakerEmbeddingExtractor(
        sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=str(SPEAKER_FILES["embedding"]), num_threads=threads))
