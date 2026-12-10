# SCR-5 mockups: speaker identification

The server finds speakers in the uploaded audio, and the W2 page shows them as turns. People name them by hand, with suggestions from voice profiles, and the names carry into summaries and action items. Self-enrolled voice profiles that phones download are a separate Feature, SCR-14.

Open [`scr-5-speakers-mockups.html`](scr-5-speakers-mockups.html) in a browser for every screen with its notes and a light/dark toggle. The PNGs in `png/` are the same screens at 2×, in light and dark. They follow the brand kit in [`../brand`](../brand/README.md) and extend the settled v1 screens in [`../scr-2-v1`](../scr-2-v1/README.md).

![A recording, with speakers (W2 extended)](png/w6-a-recording-with-speakers-w2-extended-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| W6 | A recording, with speakers (W2 extended) | `w6-a-recording-with-speakers-w2-extended-*` |
| W7 | Name a speaker | `w7-name-a-speaker-*` |
| W8 | Merge two speakers | `w8-merge-two-speakers-*` |
| W9 | Move lines to another speaker | `w9-move-lines-to-another-speaker-*` |
| W10 | Split a line between two speakers | `w10-split-a-line-between-two-speakers-*` |
| W11 | How names reach the summary | `w11-how-names-reach-the-summary-*` |
| W12 | Settings › Voice profiles (W5 extended) | `w12-settings-voice-profiles-w5-extended-*` |
| P10 | A recording on the phone, with speakers (P4 extended) | `p10-a-recording-on-the-phone-with-speakers-p4-extended-*` |
| P11 | Name a speaker on the phone | `p11-name-a-speaker-on-the-phone-*` |
| P12 | Phone settings, with Speakers (P6 extended) | `p12-phone-settings-with-speakers-p6-extended-*` |
| P13 | Audio kept on the phone (state S12) | `p13-audio-kept-on-the-phone-state-s12-*` |
|  | How it fits together (diagram) | `overview-*` |
|  | States | `states-*` |

## Decisions

These were settled on 2026-12-05 in the Lavish review, and they are recorded on the Feature in ShipLean.

### SCR-5 D1 to D9

| # | Question | Answer |
|---|---|---|
| D1 | Where does diarization run? | On the server, from the uploaded audio |
| D2 | Is the number of speakers asked up front, or detected? | Detected, with an optional count when you identify again |
| D3 | Are voice profiles on or off by default? | Off, offered once the first time you name someone |
| D4 | Do suggestions apply on their own above a confidence, or always ask? | Apply at 90% and above, marked "Matched"; suggest from 60%; hide below |
| D5 | Whose is a voice profile? | Per user, private to the person who saved it |
| D6 | How do we handle consent for other people's voice prints? | An account switch with a consent note, and a "Remember this voice" tick each time you name someone |
| D7 | How many speakers before grouping becomes noise? | No cap: six tints, then grey avatars with a number, and flag very short speakers |
| D8 | What can you do with speakers on the phone? | See and name them; merge, move lines and split on the web |
| D9 | Do your fixes survive when speakers are identified again? | Kept by default, with Start over as a choice |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-5-speakers/scr-5-speakers-mockups.html
```
