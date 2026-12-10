# SCR-556 + SCR-560 mockups: one lock-screen card, from Record to Synced

In a meeting the phone is face-down and locked. These mockups draw one card on the lock screen that follows a recording. It shows the timer while recording (SCR-556). After Stop it shows transcribing and uploading (SCR-560). Once nothing is left to do, a lock-screen widget says when it last synced (from SCR-561, now part of SCR-560). The card never shows a title, people or transcript text (SCR-557 D3). The background work uses Android and iOS system features only, and uploads go only to your server.

Open [`scr-560-lock-screen-mockups.html`](scr-560-lock-screen-mockups.html) in a browser to see every screen with its notes and a light/dark toggle. The PNGs in `png/` are the same screens at 2×, in light and dark. They follow the brand kit in [`../brand`](../brand/README.md) and extend the settled v1 screens in [`../scr-2-v1`](../scr-2-v1/README.md) (P3 Record, P6 Settings). The research behind them (iOS, Android, Samsung) is attached to epic SCR-557 in ShipLean.

![The card's life, Android and iPhone](png/lifecycle-light.png)

## Screens

| Screen | Feature | Name | PNG (light / dark) |
|---|---|---|---|
|  | all | The card's life: each moment, which Feature builds it, side branches | `lifecycle-*` |
| A1 | SCR-556 | Android: recording, locked (Live Update chip, Now Bar) | `a1-recording-locked-*` |
| A2 | SCR-560 | Android: after Stop, transcribing on the same card | `a2-after-stop-transcribing-*` |
| A3 | SCR-560 | Android: waiting for Wi-Fi, with "Use mobile data" | `a3-waiting-with-a-locked-sync-now-*` |
| I1 | SCR-556 | iPhone: recording Live Activity and Dynamic Island | `i1-recording-locked-*` |
| I2 | SCR-560 | iPhone: after Stop on iOS 26+, the system progress card | `i2-after-stop-on-ios-26-*` |
| I3 | SCR-560 | iPhone: after Stop on iOS 17–25 | `i3-after-stop-on-ios-17-25-*` |
| I4 | SCR-560 (was SCR-561) | iPhone: lock-screen widgets at rest | `i4-lock-screen-widgets-at-rest-*` |
| P10 | SCR-556 | Record, with notifications off | `p10-record-with-notifications-off-*` |
| P11 | SCR-560 | Settings › While the phone is locked | `p11-settings-while-the-phone-is-locked-*` |
|  | both | States S9–S16 and the new pills | `states-*` |

## Decisions

These were settled on 2026-12-06 in the Lavish review. Each one is the recommended answer, and they are recorded on the Features in ShipLean.

### SCR-560 D1 to D9

| # | Question | Answer |
|---|---|---|
| D1 | How do SCR-556, SCR-560 and SCR-561 split? | One design. SCR-556 (the card while recording) ships first, then SCR-560 (the same card after Stop). SCR-561 is folded into SCR-560, and its widget Record button moves to SCR-558 |
| D2 | What does the first cut of locked sync do? | Android and iOS 26+ transcribe and upload while locked. iOS 17–25 uploads the audio and transcribes when the app is next opened |
| D3 | What does the card say after Stop? | The stage, counts and a percentage only ("Transcribing 42% · 1 of 2"), never a title |
| D4 | What happens when everything is synced? | The card says "Synced" for a minute, then goes away, with no sound |
| D5 | A locked "Sync now"? | Android: a button on the silent waiting card, either "Use mobile data" (once, setting unchanged) or "Try again". iPhone: none; the widget opens the app |
| D6 | Heat, battery and the model while locked? | The same model. Pause when the phone is hot and resume from the last finished chunk. Keep the 20% battery rule |
| D7 | Settings and the notification permission? | "Transcribe and upload" is on by default and "Only while charging" is off. Ask for notifications at the first Record, and show a banner if they're off |
| D8 | At-rest status? | iPhone lock-screen widgets only. Android uses the waiting card |
| D9 | iPhone: our Live Activity at Stop? | It ends, and the system `BGContinuedProcessingTask` card takes over |

### SCR-556 D1 to D3

| # | Question | Answer |
|---|---|---|
| D1 | How does SCR-556 relate to SCR-560 and SCR-561? | One design (this folder). SCR-556 builds the card while recording and ships first |
| D2 | iPhone: the Live Activity at Stop? | It ends. On iOS 26+ the system card takes over. On iOS 17–25 it shows "Saved · transcribes when you open ScribeWorks" for 15 minutes |
| D3 | When is notification permission asked? | At the first Record. If it's off, the Record screen shows a banner, and recording still works |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the lifecycle strip and the states in both themes:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-560-lock-screen/scr-560-lock-screen-mockups.html
```
