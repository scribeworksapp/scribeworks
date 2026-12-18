# SCR-806 mockups: suggested titles and shared summaries

Two answers given on SCR-806 (7 Dec 2026) needed screens before they could be planned:

- **Q2, suggested titles.** A recording keeps the name the phone gave it ("Plaud NOTE · 3 Dec 10:00") until someone renames it. The summary's model call also proposes a title, and the web recording page offers it.
- **Q1, shared summaries.** Someone a recording is shared with sees its summary too, read-only, on the web and the phone (this replaces SCR-3 D32, where viewers saw no card).

Open [`scr-806-design-gaps-mockups.html`](scr-806-design-gaps-mockups.html) for every screen with its notes and a light/dark toggle. The PNGs in `png/` are the same screens at 2×, in light and dark. They extend [`../scr-3-summaries`](../scr-3-summaries/README.md) (W6, P10) and [`../scr-8-10-signin-sharing`](../scr-8-10-signin-sharing/README.md) (P13).

![A recording with a suggested title](png/w17-a-recording-with-a-suggested-title-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| W17 | A recording with a suggested title | `w17-a-recording-with-a-suggested-title-*` |
| W18 | Editing the suggestion before using it | `w18-editing-the-suggestion-before-using-it-*` |
| W19 | After using it | `w19-after-using-it-*` |
| W20 | A shared recording's summary, read-only | `w20-a-shared-recording-s-summary-read-only-*` |
| P15 | A shared recording's summary on the phone | `p15-a-shared-recording-s-summary-on-the-phone-*` |
|  | When the suggestion shows | `states-*` |

## Decisions

Recorded on SCR-806 in ShipLean on 7 Dec 2026 as recommended, for the maintainer to confirm there.

| # | Question | Answer |
|---|---|---|
| D16 | What does a viewer see of the summary (Q1)? | The summary, read-only, on the web (W20) and the phone (P15). Copy (and Share on the phone) only. No edit, regenerate, history, summarise, suggested title or details block. No card when there is no summary |
| D17 | Suggested titles (Q2) | In SCR-806, on the web recording page (W17–W19) |
| D18 | Which recordings get a suggestion? | Only ones whose title was never changed since upload |
| D19 | What does "Not now" do? | Hides it for that recording for good, on every device |
| D20 | Suggestions on the phone? | Not in SCR-806. The web first, the phone as a follow-up |
| D21 | Suggest, or rename by itself? | Suggest. Nothing is renamed without a click. Changed by SCR-1604 (2026-12-18): a recording that still has its automatic name takes the title by itself; any other name still only gets the suggestion |
| D22 | Where does the title come from? | The same model call as the summary, in the transcript's language, at most 80 characters, stored with the summary version |

## Regenerating the PNGs

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-806-design-gaps/scr-806-design-gaps-mockups.html
```
