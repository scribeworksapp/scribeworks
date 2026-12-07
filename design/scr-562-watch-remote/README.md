# SCR-562 mockups: watch remote for a running recording

While the phone records, a watch shows that it's still going and can pause, bookmark or stop it. On Android this is a Wear OS app with an app screen, a Tile and an ongoing activity. On iPhone it's an Apple Watch app, and the iPhone's Live Activity gets a small layout of its own for the watch's Smart Stack. The watch never starts a recording. It shows only "Recording" or "Paused", the time and the number of bookmarks, never a title, people or transcript. This Feature belongs to the SCR-557 epic (what you can do on a locked phone).

Open [`scr-562-watch-remote-mockups.html`](scr-562-watch-remote-mockups.html) in a browser to see every screen with its notes and a light/dark toggle. The PNGs in `png/` show the same screens at 2×, in light and dark. Watch apps on both platforms use a black background, so the toggle changes only the page around each watch, and a watch screen looks the same in its light and dark PNG. The colours come from the brand kit in [`../brand`](../brand/README.md), and the buttons and words follow SCR-556's lock-screen card in [`../scr-560-lock-screen`](../scr-560-lock-screen/README.md).

![The Wear OS app while recording](png/w1-app-recording-light.png)

The watches are drawn at their real size: Wear OS on a 225 dp round display (450 px at 2×) and Apple Watch at 208×248 pt, the 45/46 mm size (416×496 px at 2×). Watch faces, Recents and the Smart Stack around our card are drawn roughly, only to show where our parts go.

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| W1 | Wear OS app, recording | `w1-app-recording-*` |
| W2 | Wear OS app, paused | `w2-app-paused-*` |
| W3 | Wear OS Stop confirm | `w3-stop-confirm-*` |
| W4 | Wear OS bookmark added | `w4-bookmark-added-*` |
| W5 | Wear OS app, not recording | `w5-app-not-recording-*` |
| W6 | Wear OS phone not connected (a) and couldn't reach (b) | `w6-phone-not-connected-couldn-t-reach-{a,b}-*` |
| W7 | Wear OS Tile, recording | `w7-tile-recording-*` |
| W8 | Wear OS Tile, not recording | `w8-tile-not-recording-*` |
| W9 | Wear OS ongoing activity on the watch face (a) and in Recents (b) | `w9-ongoing-activity-watch-face-and-recents-{a,b}-*` |
| A1 | Apple Watch app, recording | `a1-app-recording-*` |
| A2 | Apple Watch app, paused | `a2-app-paused-*` |
| A3 | Apple Watch Stop confirm | `a3-stop-confirm-*` |
| A4 | Apple Watch bookmark added | `a4-bookmark-added-*` |
| A5 | Apple Watch app, not recording | `a5-app-not-recording-*` |
| A6 | Apple Watch iPhone not connected (a) and couldn't reach (b) | `a6-iphone-not-connected-couldn-t-reach-{a,b}-*` |
| A7 | Smart Stack, the Live Activity's `.small` layout, recording | `a7-smart-stack-recording-*` |
| A8 | Smart Stack, paused | `a8-smart-stack-paused-*` |
|  | How the watch talks to the phone (diagram) | `how-*` |
|  | States S1 to S6 | `states-*` |

## How it works

- **Android and Wear OS.** The phone's recorder service stays the only source of truth. It writes its state (recording, paused or idle, the start time and the bookmark count) to a DataClient item at `/scribeworks/recorder/state` on every change. The Data Layer syncs it to the watch and keeps it while the watch is away. The Wear app sends `pause`, `resume`, `bookmark` or `stop` with MessageClient on `/scribeworks/recorder/command`, and the new state comes back the same way. With our Wear app installed, the phone's recording notification isn't bridged to the watch, and the Wear app posts its own ongoing activity instead.
- **iPhone and Apple Watch.** The iPhone app sends its state with `updateApplicationContext`, which keeps only the latest. The watch app sends a command with `sendMessage` and a reply handler. `sendMessage` wakes the iPhone app in the background, so a command works while the iPhone is locked.
- **Smart Stack.** watchOS shows a paired iPhone's Live Activity in the Smart Stack without any watch code. We add a `.small` layout with `.supplementalActivityFamilies([.small])`. Its buttons run the same `LiveActivityIntent`s as on the iPhone Lock Screen, in the iPhone app's process. The Live Activity's state gains the bookmark count.
- **Timers.** Both watch apps and the Tile count the time on the watch from the start time, so the phone doesn't send a message every second. While paused the time is fixed.

## Decisions

These are recorded on SCR-562 in ShipLean.

| # | Question | Answer |
|---|---|---|
| D1 | What do we build for watches? | Full watch apps on both platforms: a Wear OS app (app screen, a Tile and an ongoing activity while recording) and an Apple Watch app. On Apple Watch the iPhone's Live Activity also gets a custom `.small` Smart Stack layout with buttons |
| D2 | Which buttons? | Pause/Resume, Bookmark and Stop, everywhere: the watch apps, the Tile and the Smart Stack layout |
| D3 | Start from the watch? | No. With nothing recording the watch shows "Not recording" and "Start on your phone" |
| D4 | What the watch shows, and how the buttons answer | Only "Recording" or "Paused", the time and the bookmark count; never a title, people or transcript. Pause/Resume and Bookmark act at once with a short haptic and show what happened ("Bookmark 3 added"). Stop in the watch apps asks "Stop and save?" first, and Stop always saves. The Smart Stack button stops at once |
| D5 | How is the Wear OS side built? | A Wear OS app in Kotlin and Compose: Tile, app screen and ongoing activity |
| D6 | Android phone to watch transport | The Wearable Data Layer: DataClient for state, MessageClient for commands |
| D7 | The phone's card on a Wear OS watch | With our Wear app installed it isn't forwarded. The watch shows our own ongoing activity (an icon on the watch face and an entry in Recents), and a tap opens the app |
| D8 | How is the Apple Watch side built? | A SwiftUI watchOS app over WatchConnectivity, with no complication |
| D9 | Shipping the Wear app | The Wear bundle is built in CI and goes out in the same Play listing as the phone app |
| D10 | Device checks | After merge: Joel on a Galaxy Watch with Wear OS 7, an older Galaxy Watch on an older Wear OS, and a Pixel Watch. TestFlight testers for Apple Watch |
| D11 | The phone can't be reached | "Phone not connected" with the buttons off. A send that fails shows "Couldn't reach your phone" for a few seconds, with no retry |
| D12 | CI for the native builds | Native jobs don't cancel each other |
| D13 | Stop on the Wear OS Tile | It stops and saves at once, with no "Stop and save?". A Tile has no way to ask, so it works like the Smart Stack button. Only the app screens (W3, A3) confirm |
| D14 | Tapping the Smart Stack card outside its buttons | The system's own full-screen view of the Live Activity, with Open on iPhone. Opening our watch app would need the Live Activity's attributes compiled into the watch target too |

### Choices made while drawing

These weren't asked. Each one is easy to change.

- Bookmark feedback stays on the same screen: the line under the timer says "Bookmark 3 added" for 2 s. A full-screen confirmation would block a second quick tap.
- Resume uses the mic icon, as on SCR-556's card.
- With no connection the time shows dashes, because the watch can't know about a pause it didn't see.
- "Couldn't reach your phone" shows for about 3 s. After a stop the watch shows "Saved" for 2 s, then "Not recording".
- On Apple Watch the words say "iPhone": "Start on your iPhone", "iPhone not connected", "Couldn't reach your iPhone".
- On the Smart Stack card the three buttons are icon-only capsules, about 54×36 pt each, in one row under the time. Apple advises one control in this layout, so it's tight, but all three fit. Tapping the card outside the buttons shows the system's own full-screen view of the Live Activity (D14).

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram (`section#how`) and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-562-watch-remote/scr-562-watch-remote-mockups.html
```
