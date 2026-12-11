# SCR-1128 mock-ups: several recording languages, picked when you record

Today the phone's Settings has one optional transcription Language. It shows only for Whisper, and it defaults to Detect. SCR-1128 replaces it with a list of languages, each marked "on at the start". When a recording starts, the Record screen shows the list as chips with those languages on. Changing a chip while recording applies from that moment.

Open [`scr-1128-recording-languages-mockups.html`](scr-1128-recording-languages-mockups.html) in a browser to see every screen with its notes, in light or dark. The PNGs in `png/` show the same screens at 2×, in both themes. They follow the brand kit in [`../brand`](../brand/README.md), and the Record screen is SCR-2's P3 as it is on `main`.

![Record screen with language chips, after a change at 12:47 (R2)](png/r2-changed-halfway-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
|  | How it works | `how-*` |
| P1 | Settings › Transcription, with the Languages row | `p1-settings-transcription-*` |
| P2 | Your languages: ordered, with an "on at the start" switch each | `p2-your-languages-*` |
| P3 | Add a language | `p3-add-a-language-*` |
| P4 | Empty list (everyone who had Detect) | `p4-empty-list-*` |
| P5 | English-only model (Parakeet) in Settings | `p5-english-only-model-*` |
| R1 | Record screen, just started | `r1-just-started-*` |
| R2 | Changed halfway, with Undo | `r2-changed-halfway-*` |
| R3 | Everything off, while paused | `r3-everything-off-while-paused-*` |
| R4 | A longer list | `r4-a-longer-list-*` |
| R5 | English-only model on the Record screen | `r5-english-only-model-*` |
| A1 | Transcript with language tags | `a1-transcript-with-language-tags-*` |
| A2 | Details: which languages, and when | `a2-details-which-languages-when-*` |
| A3 | Transcribe again | `a3-transcribe-again-*` |
| W1 | Web recording page | `w1-web-recording-page-*` |
|  | States S1–S8, moving from the old setting included | `states-*` |

## How it works

- Settings keeps an ordered list of languages on the phone (D10). The first language that's on is the fallback (D2).
- Each recording keeps its own spans, `{ fromMs, codes[] }`, sent with the upload. A change while recording starts a new span. Changes within 10 s of each other merge into one (D3).
- Each transcript line keeps the language Whisper reported for it (D5). Today only the first detected language is kept.
- Transcribing reads the spans one phrase at a time:
  - None on: no hint, the same as Detect today (D4).
  - One on: that language is the hint.
  - Two or more on: Whisper detects the language. If what it finds isn't on, that phrase is transcribed again with the first language that is on (D1).
- The main language is the one with the most words. The existing single `language` field holds it, so summaries, MCP and webhooks don't change (D6). A new `languages` field carries the spans.
- After the update, someone with one language gets a list holding that language, on at the start. Someone with Detect gets an empty list, which works as it does today.

## Decisions drawn

These were settled on 12 Dec 2026 in the Lavish review, each as recommended. They are recorded on SCR-1128.

| # | Question | Drawn as |
|---|---|---|
| D1 | What does Whisper get with two or more languages on? | It detects each phrase's language. If what it finds isn't on, that phrase is transcribed again with the first language that is on |
| D2 | Does the list order matter? | Yes. Drag to reorder. The first language that's on is marked "used when unsure", and the chips follow the order (P2) |
| D3 | How are languages shown on the Record screen? | As chips under the source chip, with the defaults on. A tap applies from then on, with a toast and Undo (R1–R4) |
| D4 | Can every language be turned off? | Yes. None on means any language (R3, P4) |
| D5 | Does each line keep and show its language? | It keeps it. Lines not in the main language get a tag, only on recordings with more than one language (A1, W1) |
| D6 | Which language is the summary of a mixed recording in? | The main language, the one with the most words (A2, W1) |
| D7 | Which languages does Transcribe again use? | A sheet: "As recorded" (picked), or one set for the whole recording (A3) |
| D8 | What about Parakeet, which is English only? | The Languages row is greyed with "English only", and the Record screen has one chip you can't tap. The list is kept (P5, R5) |
| D9 | What about lock-screen starts and imports? | They use the defaults as one span. Transcribe again changes them later (S4, S5) |
| D10 | Where is the list kept? | On the phone, like the model (P1) |

## Regenerating the PNGs

```sh
CHROME=<chromium-headless-shell> node design/shoot-mockups.mjs design/scr-1128-recording-languages/scr-1128-recording-languages-mockups.html
```
