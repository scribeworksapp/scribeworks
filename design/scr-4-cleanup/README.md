# SCR-4 mockups: clean-up and custom vocabulary

A clean-up pass on the server turns the raw transcript into readable text in one of three modes and keeps the raw text and every timestamp. A vocabulary per person and per server fixes names and jargon, and the phone uses it as hotwords when it transcribes.

Open [`scr-4-cleanup-mockups.html`](scr-4-cleanup-mockups.html) in a browser for every screen with its notes and a light/dark toggle. The PNGs in `png/` are the same screens at 2×, in light and dark. They follow the brand kit in [`../brand`](../brand/README.md) and extend the settled v1 screens in [`../scr-2-v1`](../scr-2-v1/README.md).

![W2 with the clean transcript](png/w6-w2-with-the-clean-transcript-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| W6 | W2 with the clean transcript | `w6-w2-with-the-clean-transcript-*` |
| W7 | Show changes, and the mode menu | `w7-show-changes-and-the-mode-menu-*` |
| W8 | Add a word from the transcript | `w8-add-a-word-from-the-transcript-*` |
| W9 | Your vocabulary | `w9-your-vocabulary-*` |
| W10 | The server's vocabulary, importing a CSV | `w10-the-server-s-vocabulary-importing-a-csv-*` |
| W11 | Clean-up settings and the default mode | `w11-clean-up-settings-and-the-default-mode-*` |
| P10 | Settings (P6) | `p10-settings-p6-*` |
| P11 | Vocabulary on the phone | `p11-vocabulary-on-the-phone-*` |
| P12 | A recording on the phone (P4) | `p12-a-recording-on-the-phone-p4-*` |
| P13 | Write as… on the phone | `p13-write-as-on-the-phone-*` |
|  | How it fits together (diagram) | `overview-*` |
|  | States | `states-*` |

## Decisions

These were settled on 2026-12-05 in the Lavish review, and they are recorded on the Feature in ShipLean.

### SCR-4 D1 to D10

| # | Question | Answer |
|---|---|---|
| D1 | Which clean-up mode is the default? | Light |
| D2 | What does a recording open in? | Clean when there is one, with a per-person setting |
| D3 | What does search look in: clean, raw or both? | Both, showing the hit in the view you're on |
| D4 | When does clean-up run? | After every upload, with a per-person switch |
| D5 | Your vocabulary and the server's: who edits which, and who wins? | Both apply, yours wins on a clash, admins edit the server list |
| D6 | After a vocabulary change, what happens to recordings already cleaned? | Offer it, only for recordings whose raw text has the heard-as form |
| D7 | How does the phone use the vocabulary, and does it transcribe old recordings again? | Sync the merged list and use it as hotwords for new transcriptions only |
| D8 | Can people edit the clean text by hand? | Not in SCR-4: use the vocabulary and clean up again |
| D9 | Can one recording use a different mode from your default? | Yes: the mode menu runs it again for that recording |
| D10 | Where does clean-up run? | On the server only, with its AI model |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-4-cleanup/scr-4-cleanup-mockups.html
```
