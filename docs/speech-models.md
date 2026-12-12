# Speech model credits

ScribeWorks turns speech into text on your phone. Recordings never leave the phone to be transcribed: the model runs on the phone, and only the finished transcript is uploaded to your server (and the audio, if you turned Upload audio on).

The model files do not ship inside the app. The app downloads them once from Hugging Face, from a fixed revision, and checks each file's checksum. This page names who made each model, the licence it is under, where the app gets it, how big it is and which languages it knows. Each licence was read from the model's own page on the date given at the end, and the link beside it is where it was read. Where a page doesn't state a licence, this page says so.

The language lists are the languages ScribeWorks lets you turn on for the model. No model here has been measured for accuracy yet, so this page makes no claim about it.

## Speech models

### Whisper small

- Made by: OpenAI. The files the app downloads are the model exported for sherpa-onnx by the sherpa-onnx community (csukuangfj on Hugging Face).
- Licence: the download page doesn't state one. It has no description at all, so it doesn't name OpenAI either: [huggingface.co/csukuangfj/sherpa-onnx-whisper-small](https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small). OpenAI's own repository for Whisper carries the MIT licence: [github.com/openai/whisper](https://github.com/openai/whisper/blob/main/LICENSE). That is where the licence was read, not the download page.
- Downloaded from: [huggingface.co/csukuangfj/sherpa-onnx-whisper-small](https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small)
- Size: 375 MB.
- Languages: all 33 that ScribeWorks offers. Whisper has no Cantonese, so it is given Chinese when Cantonese is on.
- Can't do: it can be set to one language at a time, so with several on the app detects each phrase and transcribes it again when the detected language isn't on. On Thai, the engine stops a phrase early when it reaches its limit of tokens per second of audio.

### Parakeet TDT 0.6B v3

- Made by: NVIDIA. The sherpa-onnx project exported it from NVIDIA's checkpoint.
- Licence: CC-BY 4.0, as the model page states in its header: [huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8). Licence text: [creativecommons.org/licenses/by/4.0](https://creativecommons.org/licenses/by/4.0/). The weights are NVIDIA's parakeet-tdt-0.6b-v3, converted to int8 for the phone.
- Downloaded from: [huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8)
- Size: 671 MB.
- Languages: 25 European languages: Bulgarian, Croatian, Czech, Danish, Dutch, English, Estonian, Finnish, French, German, Greek, Hungarian, Italian, Latvian, Lithuanian, Maltese, Polish, Portuguese, Romanian, Russian, Slovak, Slovenian, Spanish, Swedish and Ukrainian.
- Can't do: it doesn't say which language it heard, so with several languages on, lines get no language tag.

### GigaSpeech 2 Thai

- Made by: the icefall recipe published by yfyeung on Hugging Face, trained on the GigaSpeech 2 data.
- Licence: Apache 2.0, as the model page states in its header: [huggingface.co/yfyeung/icefall-asr-gigaspeech2-th-zipformer-2024-06-20](https://huggingface.co/yfyeung/icefall-asr-gigaspeech2-th-zipformer-2024-06-20). Licence text: [apache.org/licenses/LICENSE-2.0](https://www.apache.org/licenses/LICENSE-2.0).
- Downloaded from: [huggingface.co/yfyeung/icefall-asr-gigaspeech2-th-zipformer-2024-06-20](https://huggingface.co/yfyeung/icefall-asr-gigaspeech2-th-zipformer-2024-06-20), the int8 files.
- Size: 157 MB.
- Languages: Thai.
- Can't do: other languages. English words inside Thai speech may come out wrong. It doesn't say which language it heard, so every line is Thai.

### SenseVoice Small

- Made by: the FunAudioLLM team (Alibaba, through FunASR). This is the original SenseVoiceSmall, converted for sherpa-onnx and packaged on 2024-07-17.
- Licence: the FunASR Model Open Source License Agreement. The download page's LICENSE file only says to see FunASR's licence: [huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17](https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/blob/main/LICENSE). The agreement itself, version 1.1, is at [github.com/modelscope/FunASR](https://github.com/modelscope/FunASR/blob/main/MODEL_LICENSE). It lets you use, copy, modify and share the model, and asks you to attribute the source and author and to keep the model's name. This page does both: the model is SenseVoice Small from FunAudioLLM and Alibaba's FunASR, converted from [github.com/FunAudioLLM/SenseVoice](https://github.com/FunAudioLLM/SenseVoice), and ScribeWorks shows it under that name.
- Downloaded from: [huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17](https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17), the int8 file.
- Size: 240 MB.
- Languages: Chinese, Cantonese, English, Japanese and Korean.
- Can't do: other languages.

## Speaker models

These find who spoke when, on the phone. They are downloaded together, 34 MB in all. See [speakers-on-phone.md](speakers-on-phone.md).

### pyannote segmentation 3.0

- Made by: the pyannote project (CNRS), converted for sherpa-onnx by csukuangfj.
- Licence: MIT. The download page carries the MIT licence text in its LICENSE file, copyright 2022 CNRS: [huggingface.co/csukuangfj/sherpa-onnx-pyannote-segmentation-3-0](https://huggingface.co/csukuangfj/sherpa-onnx-pyannote-segmentation-3-0/blob/main/LICENSE).
- Downloaded from: [huggingface.co/csukuangfj/sherpa-onnx-pyannote-segmentation-3-0](https://huggingface.co/csukuangfj/sherpa-onnx-pyannote-segmentation-3-0), 6 MB.
- Languages: it works on voices, not words, so it has no language list.
- Can't do: tell people apart by itself. It finds where speech changes speaker, and the embedding model below says who is who.

### CAM++ speaker embedding

- Made by: the file name (`3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx`) points to the 3D-Speaker project from Alibaba's speech lab. The download page doesn't say so.
- Licence: the download page doesn't state one. It has no description: [huggingface.co/csukuangfj/speaker-embedding-models](https://huggingface.co/csukuangfj/speaker-embedding-models). The 3D-Speaker repository says it is released under Apache 2.0: [github.com/modelscope/3D-Speaker](https://github.com/modelscope/3D-Speaker/blob/main/README.md). That is where the licence was read, and it is the repository's licence, not a statement about this file.
- Downloaded from: [huggingface.co/csukuangfj/speaker-embedding-models](https://huggingface.co/csukuangfj/speaker-embedding-models), 28 MB.
- Languages: the name says Chinese and English. It works on voices, so there is no language list.
- Can't do: it turns a stretch of voice into numbers. It doesn't transcribe. The numbers stay on the phone.

Read on 12 December 2026.
