# SCR-1425 mockups: correct the transcript on the web, and learn from the corrections

People who join "Help improve transcription" can fix wrong words in their own recordings on the web. The correction changes the stored transcript, so every reader gets it. Each change also goes in a history table that only this server's admins see, on a Corrections page.

Open [`scr-1425-transcript-corrections-mockups.html`](scr-1425-transcript-corrections-mockups.html) in a browser to see every screen with its notes and a light/dark toggle. W5 is interactive. The PNGs in `png/` show the same screens at 2×, in light and dark, and follow the brand kit in [`../brand`](../brand/README.md). They were drawn from `main` at 2ba4e99c. Names, words and figures are made up.

The full design and decisions D1 to D33 are on SCR-1425 in ShipLean.

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| P1 | Setup wizard, step 4: the new row under Upload audio | `p1-setup-wizard-step-4-*` |
| P2 | What you're agreeing to (the five points) | `p2-what-you-re-agreeing-to-*` |
| P3 | Upload audio is off | `p3-upload-audio-is-off-*` |
| P4 | Phone Settings, joined | `p4-phone-settings-joined-*` |
| P5 | Turning Upload audio off later | `p5-turning-upload-audio-off-later-*` |
| P6 | A phone with Upload audio off, the account joined elsewhere | `p6-a-phone-with-upload-audio-off-and-the-account-joined-somewhere-else-*` |
| P7 | What leaves this phone, with the transcription details | `p7-what-leaves-this-phone-*` |
| W1 | Web Settings, not joined | `w1-web-settings-not-joined-*` |
| W2 | Web Settings, joined | `w2-web-settings-joined-*` |
| W3 | Turning it off | `w3-turning-it-off-*` |
| W4 | No audio on the server yet | `w4-no-audio-on-the-server-yet-*` |
| W5 | A recording you can correct | `w5-a-recording-you-can-correct-*` |
| W6 | Start from the wrong word | `w6-start-from-the-wrong-word-*` |
| W7 | Start from the line | `w7-start-from-the-line-*` |
| W8 | The line becomes a text box | `w8-the-line-becomes-a-text-box-*` |
| W9 | Saved, with Undo and the summary notice | `w9-saved-*` |
| W10 | Always write it this way? | `w10-always-write-it-this-way-*` |
| W11 | Raw shows the correction too | `w11-raw-shows-the-correction-too-*` |
| W12 | Changes shows only what clean-up did | `w12-changes-shows-only-what-clean-up-did-*` |
| W13 | The Corrections page (admins) | `w13-the-corrections-page-*` |
| W14 | Add to server vocabulary | `w14-add-to-server-vocabulary-*` |
| W15 | Nothing to show | `w15-nothing-to-show-*` |
| W16 | Export (later, for SCR-1130) | `w16-export-*` |
| W17 | Turning it off for the server | `w17-turning-it-off-for-the-server-*` |
| W18 | Off for the server | `w18-off-for-the-server-*` |
|  | How it works | `how-*` |
|  | States S1 to S8 | `states-*` |
|  | What is kept about each transcription | `kept-*` |
|  | Decisions D21 to D33 | `decisions-*` |

## Regenerating the PNGs

```sh
cd design
CHROME=/opt/pw-browsers/chromium node shoot-mockups.mjs scr-1425-transcript-corrections/scr-1425-transcript-corrections-mockups.html
```
