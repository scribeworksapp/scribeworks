# SCR-1557 mockups: transcribe on your server, with bigger and hosted models

Server transcription is off by default. Once the server's admin turns it on and offers at least one model, a person can turn it on for themselves on the phone. Their phone then uploads the audio, and the server transcribes it. The model can be a bigger one running on the server (Whisper large-v3-turbo, Cohere Transcribe, Parakeet), or a cloud one reached through OpenAI or OpenRouter. Speakers, clean-up and the summary then run as they do for a phone transcript.

Open [`scr-1557-server-transcription-mockups.html`](scr-1557-server-transcription-mockups.html) in a browser to see every screen with its notes, in light or dark. The PNGs in `png/` show the same screens at 2×, in both themes. They were drawn from `main` at 6edbe5cd. Names, words and figures are made up. The memory each model needs (the Needs column in W1 and W2) is a guess until the spike measures it.

The research and decisions D1 to D22 are on SCR-1557 in ShipLean. Cohere Transcribe 2 running on the server is phase two, SCR-1560.

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
|  | How it works | `how-*` |
| P1 | Settings › Languages & transcription, with the new switch | `p1-settings-languages-transcription-*` |
| P2 | Turned on | `p2-turned-on-*` |
| P3 | Picking a model on the server | `p3-picking-a-model-on-the-server-*` |
| P4 | Picking a cloud model (consent) | `p4-picking-a-cloud-model-*` |
| P4b | The same through OpenRouter | `p4b-the-same-through-openrouter-*` |
| P10 | What leaves this phone | `p10-what-leaves-this-phone-*` |
| P5 | Recordings, with the new pills | `p5-recordings-*` |
| P6 | The recording page while the server works | `p6-the-recording-page-while-the-server-works-*` |
| P7 | The server couldn't transcribe it | `p7-the-server-couldn-t-transcribe-it-*` |
| P8 | Done, with Details | `p8-done-*` |
| P9 | Transcribe again, with Where | `p9-transcribe-again-*` |
| W1 | Settings › Transcription on a big server (admins) | `w1-settings-transcription-on-a-big-server-*` |
| W2 | The same on a 1.5 GB server | `w2-the-same-on-a-1-5-gb-server-*` |
| W3 | Allowing cloud models | `w3-allowing-cloud-models-*` |
| W4 | Cloud models allowed | `w4-cloud-models-allowed-*` |
| W5 | Adding a cloud model | `w5-adding-a-cloud-model-*` |
| W6 | Settings › AI shows what each provider is used for | `w6-settings-ai-shows-what-each-provider-is-used-for-*` |
| W7 | Removing a model | `w7-removing-a-model-*` |
| W8 | Settings › Usage | `w8-settings-usage-*` |
| W9 | A recording the server transcribed | `w9-a-recording-the-server-transcribed-*` |
| W10 | Transcribing | `w10-transcribing-*` |
| W11 | Waiting its turn | `w11-waiting-its-turn-*` |
| W12 | Failed | `w12-failed-*` |
|  | States S1 to S6 | `states-*` |
|  | Decisions D13 to D22 | `decisions-*` |

## Decisions drawn

D1 to D12 were settled before the mockups. D13 to D22 came from them, and were all answered as recommended on 18 Dec 2026.

| # | Question | Drawn as |
|---|---|---|
| D1 | Who turns it on? | Each person, on the phone. Off by default (P1, P2) |
| D2 | Who chooses the model? | The admin offers models and picks a default. Each person picks one of them (P3, W1) |
| D5 | How is the audio cut? | Into phrases first, for every model, so every model gives the same kind of lines |
| D6 | Where do models live? | This instance's disk, then the S3 bucket, then Hugging Face (W1, W2) |
| D7, D8 | Cloud models | Through the providers in Settings › AI, behind "Allow cloud speech models", which is off by default (W3 to W6) |
| D9 | When do speakers, clean-up and the summary run? | After the server's lines land (P6, P8, W9 to W11) |
| D11 | Models too big for the server | Greyed, with the reason (W2) |
| D13 | Off for the whole server until an admin turns it on? | Yes, and phones show no row until then (S6) |
| D14 | Does the phone still need its own model? | No. It's downloaded only for Transcribe on this phone (S4) |
| D15 | When the server can't transcribe | One retry by itself, then Failed with Try again and Transcribe on this phone (P7, W12) |
| D16 | Use mobile data | Followed as today (P5) |
| D17 | Transcribe an older recording on the server | Yes, from Transcribe again on the phone (P9) |
| D18 | Where the admin sets it up | A new Settings › Transcription page (W1) |
| D19 | Downloads | Only when the admin presses Download (W1) |
| D20 | Cloud models | Added one by one (W4, W5) |
| D21 | Cloud costs | In Settings › Usage, per person (W8) |
| D22 | A model picker on the Record screen | No, only in Settings |

## Not drawn

- Cohere Transcribe 2 running on the server: SCR-1560. Here it appears only as a cloud model through OpenRouter.
- The setup wizard, which doesn't change (D10).
- Changes to `docs/speech-models.md`, `docs/ai-models.md` and the privacy policy. All three say audio never leaves the phone to be transcribed.
