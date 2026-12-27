# Speech model credits

ScribeWorks turns speech into text on your phone by default. The model runs on the phone, and only the finished transcript is uploaded to your server (and the audio, if you turned Upload audio on). An admin can also let people have the server transcribe instead, with larger models that run on the server or with cloud speech models. That is off until an admin turns it on, and then the audio goes to the server for each person who chooses it. See [server-transcription.md](server-transcription.md).

The model files do not ship inside the app. The app downloads them once from Hugging Face, from a fixed revision, and checks each file's checksum. The page also explains how the language list and the models work together. It names who made each model, the licence it is under, where the app gets it, how big it is and which languages it knows. Each licence was read from the model's own page on the date given at the end, and the link beside it is where it was read. Where a page doesn't state a licence, this page says so.

The language lists are the languages ScribeWorks lets you turn on for the model. The phone models here have not been measured, so this page makes no claim about them. The server models have an agreement figure against reference transcripts of three test meetings, given in [server-transcription.md](server-transcription.md#models).

## Recording languages and speech models

The phone keeps an ordered list of languages in Settings › Languages & transcription. Each language is switched on or off for the start of a recording, and the list stays on the phone. Drag a row to change the order. The first language that is on is the one used when the app is unsure.

While you record, the Record screen shows the list as chips. A tap turns a language on or off from that moment, and the message that follows has an Undo button. Changes less than 10 seconds apart count as one. The recording keeps what was on and when, and sends it to the server with the transcript.

What the phone does with the list depends on the model:

- Whisper small, nothing on: it works out the language of each phrase.
- Whisper small, one language on: that language is the hint.
- Whisper small, two or more on: it detects each phrase's language. If the language it finds isn't on, the phrase is transcribed again with the first language that is on.
- Whisper small on Thai: the engine stops a phrase when it reaches 6 tokens per second of audio, and Thai needs more than that. When a phrase comes back at the limit or over it, the app decodes it once more with silence added, three times its length and at most 28 seconds, with the language it heard as the hint. The longer text is kept. Each phrase is retried once at most, and a phrase of 28 seconds or longer isn't retried. The retry takes two to four times as long as the first decode for those phrases.
- GigaSpeech 2 Thai: every line is Thai.
- SenseVoice Small: it reports the language it heard on each line.
- Parakeet: it doesn't say which language it heard. With one language on, every line gets that language. With several on, lines get no language and no tag, and the first one that is on counts as the main language.
- Parakeet: it sometimes returns no text for a phrase that holds speech. When that happens to a phrase with at least 1 second of voice, the app decodes it once more with silence before and after it: 2 seconds on each side, and more if the whole would be shorter than 8 seconds. This brings back some of these phrases, not all. The server does the same.

A language the selected model doesn't know is greyed in Settings and dashed on the Record screen. Your list isn't changed, and the app tells you when the model doesn't know your default language. The setup wizard picks the best fit the first time its Speech model step opens, and you can change it there. After setup nothing switches the model for you: where another model fits your languages better, Settings suggests it and you choose.

The language a recording gets is the one with the most words. Thai, Chinese and Japanese don't put spaces between words, so the phone counts them by characters, the same rule the server uses for speech length. That main language goes in the recording's existing language field, so the summary, MCP and webhooks work as before. Lines not in the main language show a small tag such as TH, but only when the recording has more than one language.

Transcribe again on a recording opens a sheet. "As recorded" keeps its languages, and "The same for the whole recording" replaces them with one set you pick. After a recording is on the server, the new transcript replaces the old one there, the summary is made again, and speaker names stay. Webhooks don't fire again.

Your vocabulary: only GigaSpeech 2 Thai uses it as hints while transcribing. See [cleanup.md](cleanup.md#on-the-phone).

## Speech models

### Whisper small

- Made by: OpenAI. The files the app downloads are the model exported for sherpa-onnx by the sherpa-onnx community (csukuangfj on Hugging Face).
- Licence: the download page doesn't state one. It has no description at all, so it doesn't name OpenAI either: [huggingface.co/csukuangfj/sherpa-onnx-whisper-small](https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small). OpenAI's own repository for Whisper carries the MIT licence: [github.com/openai/whisper](https://github.com/openai/whisper/blob/main/LICENSE). That is where the licence was read, not the download page.
- Downloaded from: [huggingface.co/csukuangfj/sherpa-onnx-whisper-small](https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small)
- Size: 375 MB.
- Languages: all 33 that ScribeWorks offers. Whisper has no Cantonese, so it is given Chinese when Cantonese is on.
- Can't do: it takes one language at a time, so with several on the app detects each phrase and transcribes it again when the detected language isn't on. It takes no vocabulary hints. On Thai the engine stops a phrase early at its limit of tokens per second of audio, which is why the app decodes such a phrase a second time.

### Parakeet TDT 0.6B v3

- Made by: NVIDIA. The sherpa-onnx project exported it from NVIDIA's checkpoint.
- Licence: CC-BY 4.0, as the model page states in its header: [huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8). Licence text: [creativecommons.org/licenses/by/4.0](https://creativecommons.org/licenses/by/4.0/). The weights are NVIDIA's parakeet-tdt-0.6b-v3, converted to int8 for the phone.
- Downloaded from: [huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8)
- Size: 671 MB.
- Languages: 25 European languages: Bulgarian, Croatian, Czech, Danish, Dutch, English, Estonian, Finnish, French, German, Greek, Hungarian, Italian, Latvian, Lithuanian, Maltese, Polish, Portuguese, Romanian, Russian, Slovak, Slovenian, Spanish, Swedish and Ukrainian.
- Can't do: it doesn't say which language it heard, so with several languages on, lines get no language tag. The app doesn't download the vocabulary file it would need to use your vocabulary as hints.

### GigaSpeech 2 Thai

- Made by: the icefall recipe published by yfyeung on Hugging Face, trained on the GigaSpeech 2 data.
- Licence: Apache 2.0, as the model page states in its header: [huggingface.co/yfyeung/icefall-asr-gigaspeech2-th-zipformer-2024-06-20](https://huggingface.co/yfyeung/icefall-asr-gigaspeech2-th-zipformer-2024-06-20). Licence text: [apache.org/licenses/LICENSE-2.0](https://www.apache.org/licenses/LICENSE-2.0).
- Downloaded from: [huggingface.co/yfyeung/icefall-asr-gigaspeech2-th-zipformer-2024-06-20](https://huggingface.co/yfyeung/icefall-asr-gigaspeech2-th-zipformer-2024-06-20), the int8 files.
- Size: 157 MB.
- Phrases: up to 28 seconds, where the other models get 15, because in tests the longer phrases cut the characters it got wrong from 32.7% to 25.6% on the tuning meetings.
- Languages: Thai.
- Can't do: other languages. English words inside Thai speech may come out wrong: it can write them as Thai letters or leave them out. It doesn't say which language it heard, so every line is Thai. It uses your vocabulary as hints while transcribing.

### SenseVoice Small

- Made by: the FunAudioLLM team (Alibaba, through FunASR). This is the original SenseVoiceSmall, converted for sherpa-onnx and packaged on 2024-07-17.
- Licence: the FunASR Model Open Source License Agreement. The download page's LICENSE file only says to see FunASR's licence: [huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17](https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/blob/main/LICENSE). The agreement itself, version 1.1, is at [github.com/modelscope/FunASR](https://github.com/modelscope/FunASR/blob/main/MODEL_LICENSE). It lets you use, copy, modify and share the model, and asks you to attribute the source and author and to keep the model's name. This page does both: the model is SenseVoice Small from FunAudioLLM and Alibaba's FunASR, converted from [github.com/FunAudioLLM/SenseVoice](https://github.com/FunAudioLLM/SenseVoice), and ScribeWorks shows it under that name.
- Downloaded from: [huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17](https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17), the int8 file.
- Size: 240 MB.
- Languages: Chinese, Cantonese, English, Japanese and Korean.
- Can't do: other languages, and it takes no vocabulary hints.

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

## Models that run on the server

These four are used only when an admin turns on server transcription ([server-transcription.md](server-transcription.md)). The server downloads them from Hugging Face from a fixed revision and checks each file's checksum. Sizes are the int8 files.

### Whisper large-v3-turbo

- Made by: OpenAI. The files are the model exported for sherpa-onnx by the sherpa-onnx community (csukuangfj on Hugging Face).
- Licence: the download page states none. OpenAI's own repository for Whisper carries the MIT licence: [github.com/openai/whisper](https://github.com/openai/whisper/blob/main/LICENSE).
- Downloaded from: [huggingface.co/csukuangfj/sherpa-onnx-whisper-turbo](https://huggingface.co/csukuangfj/sherpa-onnx-whisper-turbo)
- Size: 1.0 GB. Languages: 99.

### Whisper large-v3

- Made by: OpenAI, exported the same way.
- Licence: MIT, as above.
- Downloaded from: [huggingface.co/csukuangfj/sherpa-onnx-whisper-large-v3](https://huggingface.co/csukuangfj/sherpa-onnx-whisper-large-v3)
- Size: 1.8 GB. Languages: 99.

### Cohere Transcribe

- Made by: Cohere. The files are the model converted for sherpa-onnx, as its page says, from [huggingface.co/CohereLabs/cohere-transcribe-03-2026](https://huggingface.co/CohereLabs/cohere-transcribe-03-2026).
- Licence: Apache 2.0, as the original model's page states. The converted files' page states none.
- Downloaded from: [huggingface.co/csukuangfj2/sherpa-onnx-cohere-transcribe-14-lang-int8-2026-04-01](https://huggingface.co/csukuangfj2/sherpa-onnx-cohere-transcribe-14-lang-int8-2026-04-01)
- Size: 2.9 GB. Languages: 14, namely English, French, German, Italian, Spanish, Portuguese, Greek, Dutch, Polish, Chinese (Mandarin), Japanese, Korean, Vietnamese and Arabic.

### Parakeet on the server

The same Parakeet TDT 0.6B v3 files as the phone's, described above (licence CC-BY 4.0). The server offers it as the smallest of its models.
