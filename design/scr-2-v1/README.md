# SCR-2 v1 mockups

These mockups show the first usable ScribeWorks: the phone app and the web UI, in light and dark, drawn with the brand kit in [`../brand`](../brand/README.md). They are the reference for building SCR-2. Decisions D6 to D16 were settled on SCR-2 on 2026-12-05.

Open [`scr-2-v1-mockups.html`](scr-2-v1-mockups.html) in a browser to see every screen with notes. It has a light/dark toggle, and on the web recording page you can click a transcript line to seek. The PNGs in `png/` are the same screens at 2×.

![Phone: recordings home](png/phone-p2-recordings-home-light.png)

## The idea: audio comes from sources

ScribeWorks isn't tied to one recorder or one use (D6). Audio comes in through sources. Each source hands the phone the same thing: an audio file plus when it was recorded, its length, the source's name and an external id. Every source then goes through the same pipeline: copy to the phone, transcribe on the phone, upload, read on the web. The generic unit is a recording (D7), and nothing in v1 is meeting-specific.

| v1 source | How |
|---|---|
| Phone microphone | Record in the app |
| Audio file | File picker, or "Share to ScribeWorks" from any app |
| Plaud | Direct Bluetooth pull, with no Plaud cloud after a one-time unlock (D5). This is the first device source |

Later sources, such as other recorders, a watched folder or cloud accounts, are new adapters behind the same contract.

![How it fits together](png/overview-sources-light.png)

## Screens

| Screen | PNG (light / dark) | Decisions |
|---|---|---|
| P1 Phone sign-in | `phone-p1-sign-in-*` | D3, D14 |
| P2 Recordings (home) | `phone-p2-recordings-home-*` | D7, D8, D16 |
| P3 Record with the phone mic | `phone-p3-record-with-the-phone-mic-*` | D11 |
| P4 A recording on the phone | `phone-p4-a-recording-on-the-phone-*` | |
| P5 Sources | `phone-p5-sources-*` | D6 |
| P6 Settings | `phone-p6-settings-*` | D1, D12 |
| P7 Connect a Plaud | `phone-p7-connect-a-plaud-*` | D5 |
| P8 The Plaud device | `phone-p8-the-device-*` | D9, D10 |
| P9 Shared in from another app | `phone-p9-shared-in-from-another-app-*` | D16 |
| W1 Recordings | `web-w1-recordings-*` | D13, D16 |
| W2 A recording | `web-w2-a-recording-*` | D15 |
| W3 Sign in | `web-w3-sign-in-*` | D14 |
| W4 Empty state | `web-w4-empty-state-*` | |
| W5 Settings (phones, people) | `web-w5-settings-*` | D14 |
| Pipeline states and failures | `states-*` | D10, D12, D14 |

## Decisions

| # | Decision |
|---|---|
| D6 | Generic: sources feed one pipeline, and a recording can be anything |
| D7 | The unit is a Recording (API `/recordings`) |
| D8 | Phone home: one list for all sources, source filter chips, and a device card on top while a device is nearby |
| D9 | Deleting from the Plaud after a copy is off by default, with a switch per device |
| D10 | The Plaud copy runs in the background whenever the device is in range, using an Android foreground service and the iOS `bluetooth-central` background mode |
| D11 | No live transcript: transcribe after Stop, with a level meter while recording |
| D12 | Transcribe right away, pausing below 20% battery unless charging |
| D13 | The web lists only recordings that are on the server |
| D14 | Sign-in works the way SlideWorks does it: `SCRIBEWORKS_ADMIN_EMAIL` makes the first admin (honoured only while no admin exists), and everyone else waits until an admin approves them in Settings › People |
| D15 | Web recording page: player on top, then the transcript, with a details side panel |
| D16 | Default title "Plaud · 5 Dec 07:15", which can be renamed any time on the phone or the web |

D1 to D5 are also on SCR-2: audio is uploaded by default (D1), the phone mic is in v1 (D2), sign-in is with Google (D3), the app lives in this repo (D4), and the Plaud is read with a direct BLE pull (D5).

## Rules the screens follow

- Brand: one signal (vermilion) per screen, used for the record button or the screen's main action. Destructive actions use `danger`, never signal. Pipeline states use tinted pills with words, never colour alone. See [`../brand/README.md`](../brand/README.md).
- Web density: rows are about 34 px, text uses the system sans, and monospace is only for numbers (lengths, word counts, timestamps).
- Placeholders: device names, people and recordings are made up. The model (Whisper small) and the Bluetooth speed stay provisional until the speech-to-text benchmark and the BLE spike settle them.

## Regenerating the PNGs

`shoot.mjs` renders each phone and browser frame, the diagram and the states panel in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/scr-2-v1/shoot.mjs /tmp/pw/
MOCKUP_DIR=$PWD/design/scr-2-v1 CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot.mjs
```
