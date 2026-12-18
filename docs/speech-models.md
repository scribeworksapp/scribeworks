# Speech model credits

ScribeWorks turns speech into text on your phone. By default the model runs on the phone, so a recording never leaves it to be transcribed, and only the finished transcript is uploaded to your server (and the audio, if you turned Upload audio on). Two choices change that. With OpenRouter as the speech model, the audio goes to OpenRouter from the phone ([Transcribing with OpenRouter](#transcribing-with-openrouter)). With "Your server's speech model", it goes to your server, which sends it to the provider an admin picked ([Transcribing on your server](#transcribing-on-your-server)).

The model files do not ship inside the app. The app downloads them once from Hugging Face, from a fixed revision, and checks each file's checksum. The page also explains how the language list and the models work together. It names who made each model, the licence it is under, where the app gets it, how big it is and which languages it knows. Each licence was read from the model's own page on the date given at the end, and the link beside it is where it was read. Where a page doesn't state a licence, this page says so.

The language lists are the languages ScribeWorks lets you turn on for the model. No model here has been measured for accuracy yet, so this page makes no claim about it.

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

A language the selected model doesn't know is greyed in Settings and dashed on the Record screen. Your list isn't changed, and the app tells you when the model doesn't know your default language. The setup wizard picks the best fit the first time its Speech model step opens, and you can change it there. After setup nothing switches the model for you: where another model fits your languages better, Settings suggests it and you choose.

The language a recording gets is the one with the most words. Thai, Chinese and Japanese don't put spaces between words, so the phone counts them by characters, the same rule the server uses for speech length. That main language goes in the recording's existing language field, so the summary, MCP and webhooks work as before. Lines not in the main language show a small tag such as TH, but only when the recording has more than one language.

Transcribe again on a recording opens a sheet. "As recorded" keeps its languages, and "The same for the whole recording" replaces them with one set you pick. After a recording is on the server, the new transcript replaces the old one there, the summary is made again, and speaker names stay. Webhooks don't fire again.

Your vocabulary: only GigaSpeech 2 Thai uses it as hints while transcribing. See [cleanup.md](cleanup.md#on-the-phone).

## Transcribing with OpenRouter

Instead of downloading a model, you can have OpenRouter transcribe on your own OpenRouter account. It is off until you turn it on, and the app doesn't suggest it.

Turn it on in Settings › Speech model › Change model › Whisper large v3 on OpenRouter. The phone first shows what leaves it and asks for your OpenRouter key. Saving the key is what turns it on. The same sheet, opened from the OpenRouter key button, replaces the key or removes it. Removing the key puts the phone back on the first downloaded model.

What leaves the phone:

- Each phrase of the recording, up to 15 seconds, as a WAV file. It goes to OpenRouter, which passes it to a host that runs Whisper large v3. The phone asks for hosts that don't collect data (`data_collection: deny`). If no host of the model qualifies, OpenRouter refuses and the recording fails with its message. OpenRouter and the host still receive the audio.
- Your server isn't in this path. What it receives from the phone is the same as with a downloaded model, and the audio still follows Upload audio.
- Settings › Processing & upload › What leaves this phone changes its text while OpenRouter is the speech model.

The key:

- It is kept in the phone's secure storage, readable while the phone is locked so locked sync works. It is sent only to `openrouter.ai`, never to your ScribeWorks server. Each person uses their own key and account on their own phone, and an admin can't see or set it.

What you pay:

- OpenRouter bills the account for the seconds of audio, at the rate of the host it picks. ScribeWorks shows no price and sets no limit. Check the model's page on OpenRouter, and set a spending limit on the key there.
- Transcribe again sends the audio again and is billed again.

How it works with the rest of the app:

- The phone still cuts the audio into phrases and knows when each starts, so line timings, the scrubber and speaker windows work as with a downloaded model. They don't depend on what OpenRouter sends back. Speakers on the phone use their own models, which are downloaded under Settings › Speakers & voice.
- Languages: with one language on, it is sent as the hint. With none or several on, the host detects the language. If it names one that is off, the phone asks again with the first language that is on. If the host names none, the line has no language tag.
- Your vocabulary isn't sent. Whisper small ignores it too.
- It needs a connection. A dropped connection, a 429 and a 5xx are tried three times, with a pause of 1 and then 2 seconds. After that the recording fails with the reason, and keeps the lines it has. A refused key and an account out of credit fail at once with their own message.
- The phone never switches model by itself: not to a downloaded model when OpenRouter fails, and never the other way round.

Not checked: OpenRouter lists Whisper large v3 with 99+ languages and doesn't say which. This page was written without testing Thai or any other language against it, so try your languages before you rely on it. Which hosts keep audio is OpenRouter's claim for each host, not something ScribeWorks can check.

## Transcribing on your server

The other cloud choice needs no key on the phone. Settings › Speech model › Change model › Your server's speech model has the phone send each phrase to your ScribeWorks server, which forwards it to the speech provider an admin set under Settings › AI › Transcription ([how the server does that](ai-models.md#transcription-for-phones)). It is off until you pick it, and the app doesn't suggest it.

- The row can only be chosen when the server has a speech model. Otherwise the sheet says "Your server has no speech model yet. An admin sets one in Settings › AI." and the phone keeps its current model.
- What leaves the phone: each phrase, as a WAV, goes to your server and then to the provider, whatever Upload audio says. The server keeps the audio only if Upload audio is on. Settings › Processing & upload › What leaves this phone changes its text while this model is chosen.
- Signed out, the phone can't use it: the recording fails with a message to sign in again.
- It needs a connection to the server and, past the server, to the provider. A dropped connection, a 408, a 429 and a 5xx are tried three times, with a pause of 1 and then 2 seconds. A key or credit problem at the provider fails at once and names the cause.
- The cost lands on the server's provider account and shows in Settings › Usage under the person who recorded. The phone shows no price.
- Languages, vocabulary and phrase timing work as with OpenRouter. The languages depend on the model the admin chose.
- The recording's engine reads `server:server-transcription`.

## Speech models

### Whisper small

- Made by: OpenAI. The files the app downloads are the model exported for sherpa-onnx by the sherpa-onnx community (csukuangfj on Hugging Face).
- Licence: the download page doesn't state one. It has no description at all, so it doesn't name OpenAI either: [huggingface.co/csukuangfj/sherpa-onnx-whisper-small](https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small). OpenAI's own repository for Whisper carries the MIT licence: [github.com/openai/whisper](https://github.com/openai/whisper/blob/main/LICENSE). That is where the licence was read, not the download page.
- Downloaded from: [huggingface.co/csukuangfj/sherpa-onnx-whisper-small](https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small)
- Size: 375 MB.
- Languages: all 33 that ScribeWorks offers. Whisper has no Cantonese, so it is given Chinese when Cantonese is on.
- Can't do: it takes one language at a time, so with several on the app detects each phrase and transcribes it again when the detected language isn't on. It takes no vocabulary hints. On Thai the engine stops a phrase early at its limit of tokens per second of audio, which is why the app decodes such a phrase a second time.

### Whisper large v3 on OpenRouter

- Made by: OpenAI. OpenRouter passes the audio to hosts that run it. DeepInfra, Together and Groq were the hosts it listed for the model on 14 December 2026.
- Licence: not read for this page. ScribeWorks downloads and ships nothing for it: the host runs the model.
- Sent to: OpenRouter, at [openrouter.ai/openai/whisper-large-v3](https://openrouter.ai/openai/whisper-large-v3).
- Size: nothing to download.
- Languages: all 33 that ScribeWorks offers. OpenRouter says 99+. Whisper has no Cantonese, so it is given Chinese when Cantonese is on.
- Can't do: work without a connection. The audio leaves the phone. It takes no vocabulary hints from ScribeWorks.

### Your server's speech model

- Made by: whoever made the model the admin picked in Settings › AI › Transcription.
- Sent to: your ScribeWorks server, then the provider of that model.
- Size: nothing to download.
- Languages: all 33 that ScribeWorks offers are allowed. What the model understands is up to the model.
- Can't do: work without a connection to the server, or before an admin has set a model. The audio leaves the phone. It takes no vocabulary hints from ScribeWorks.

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

Read on 12 December 2026. The OpenRouter parts were written on 14 December 2026 from OpenRouter's documentation and its model list.
