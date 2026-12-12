# SCR-1128 mock-ups, part 2: languages first, then a speech model that fits them

The setup wizard's "Languages and speech model" step becomes two steps. The first asks for the languages. The second shows the speech models that know them, with the best fit picked and others suggested. Settings shows the same suggestions and never switches models by itself.

Open [`scr-1128-speech-models-mockups.html`](scr-1128-speech-models-mockups.html) in a browser to see every screen with its notes, in light or dark. The PNGs in `png/` show the same screens at 2×, in both themes. Part 1, the language list and the Record screen's chips, is in [`../scr-1128-recording-languages`](../scr-1128-recording-languages/README.md).

![The wizard's speech model step with Thai as the default language (M2)](png/m2-wizard-model-step-thai-first-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
|  | What each model does with the languages | `how-*` |
| M1 | Wizard, step 2 of 6: languages | `m1-wizard-languages-step-*` |
| M2 | Wizard, step 3 of 6: speech model, Thai first with English | `m2-wizard-model-step-thai-first-*` |
| M3 | The same step with only Thai | `m3-wizard-model-step-only-thai-*` |
| M4 | The same step with English and German | `m4-wizard-model-step-european-languages-*` |
| M5 | Settings › Languages & transcription, with a suggestion | `m5-settings-with-a-suggestion-*` |
| M6 | The speech model sheet | `m6-speech-model-sheet-*` |
| M7 | The picked model doesn't know the default language | `m7-model-without-the-default-language-*` |
| M8 | Parakeet with Thai in the list | `m8-parakeet-with-thai-in-the-list-*` |
| M9 | Recording with the Thai-only model | `m9-recording-with-the-thai-only-model-*` |
| M10 | Recording with Parakeet | `m10-recording-with-parakeet-*` |
| M11 | The "Finish setting up" card with both steps | `m11-finish-setting-up-card-*` |
| M12 | Speech model credits in About | `m12-speech-model-credits-*` |
|  | States S1–S8 | `states-*` |

## What these replace

| Earlier mock-up | Now |
|---|---|
| SCR-1132 P2 (one step for both) | M1 and M2 |
| Part 1's P1 and P2 (a Languages row that opens a page) | M5: the list sits in the group. The rows are P2's |
| Part 1's P5 and R5 (Parakeet as English only) | M7, M8, M9 and M10 |

Part 1's P3, P4, R1–R4, A1–A3 and W1 are still current.

## The models

| Model | Size | Languages | Says which language it heard |
|---|---|---|---|
| Whisper small | 375 MB | All 33 in the list, Cantonese as Chinese | Yes |
| GigaSpeech 2 Thai (Zipformer) | 157 MB | Thai | No, every line is Thai |
| SenseVoice Small | 240 MB | Chinese, Cantonese, English, Japanese, Korean | Yes |
| Parakeet TDT 0.6B v3 | 671 MB | 25 European languages | No |

Parakeet's files are the ones the app already downloads. Only its language list was wrong.

## Decisions drawn

Q1–Q3 were answered on 12 Dec 2026. D11 onward are the plan's proposals, recorded on SCR-1128, and stand unless they are changed there.

| # | Question | Drawn as |
|---|---|---|
| Q1–Q3 | Which models, and when is the Thai one suggested? | The Thai model first, then Parakeet v3 and SenseVoice. The Thai model is suggested only when Thai is the default language, with a warning about English words |
| D11 | What happens when Whisper stops early on Thai? | The phrase is decoded once more with silence added (S6) |
| D12 | Which model is Best fit? | Whisper small, except when Thai is the only language that's on (M3) |
| D13 | Which SenseVoice build? | The original SenseVoiceSmall of July 2024, credited in About (M12) |
| D14 | Which languages can be added? | 33: the 15 there are today, Cantonese, and 17 more that Parakeet knows |
| D16 | What about models that can't say what they heard? | With the Thai model every line is Thai. With Parakeet there are no tags when several languages are on |
| D17 | What about a language the model doesn't know? | Greyed in Settings, dashed on the Record screen, and a warning when it's the default (M7–M10) |
| D23 | What if setup was finished before the split? | It counts as done for both steps (S1) |
| D24 | Where does the list live? | In the Settings group itself (M5) |

## Regenerating the PNGs

```sh
CHROME=<chromium-headless-shell> node design/shoot-mockups.mjs design/scr-1128-speech-models/scr-1128-speech-models-mockups.html
```
