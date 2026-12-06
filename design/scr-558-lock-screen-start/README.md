# SCR-558 mockups: start a recording without unlocking

With "Start recording from the lock screen" turned on in Settings, one tap on a locked phone starts a recording and the phone stays locked. On Android the tap is on a Record tile in Quick Settings. On iPhone it's a ScribeWorks control on the Lock Screen, in Control Center or on the Action button, or a Siri phrase. The setting is off by default. This Feature belongs to the SCR-557 epic (what you can do on a locked phone).

Open [`scr-558-lock-screen-start-mockups.html`](scr-558-lock-screen-start-mockups.html) in a browser to see every screen with its notes and a light/dark toggle. The PNGs in `png/` show the same screens at 2×, in light and dark. They follow the brand kit in [`../brand`](../brand/README.md) and extend the v1 Settings and Recordings screens in [`../scr-2-v1`](../scr-2-v1/README.md).

![The tile on a locked Android phone](png/l1-quick-settings-on-a-locked-phone-light.png)

The lock-screen card with Pause, Bookmark and Stop belongs to SCR-556. On these screens it's a placeholder marked "SCR-556". The side key, Quick Tap and Action button setup belong to SCR-559. Quick Settings, the Lock Screen, Control Center, Siri and Face ID are drawn roughly, only to show where the ScribeWorks parts go.

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| P10 | Settings, with a new Recording group | `p10-settings-new-recording-group-*` |
| P11 | Setup on Android | `p11-setup-on-android-*` |
| P12 | Android's "Add tile" prompt | `p12-android-s-add-tile-prompt-*` |
| P13 | Setup on iPhone | `p13-setup-on-iphone-*` |
| P14 | The recording in the list after unlocking, with a Lock screen tag | `p14-after-unlocking-the-recording-is-already-in-the-list-*` |
| L1 | Android: the Record tile on a locked phone | `l1-quick-settings-on-a-locked-phone-*` |
| L2 | Android: recording, still locked | `l2-recording-still-locked-*` |
| L3 | Android: the tile while recording | `l3-the-tile-while-recording-*` |
| L4 | iPhone: the Lock Screen control | `l4-lock-screen-control-*` |
| L5 | iPhone: recording, still locked | `l5-recording-still-locked-*` |
| L6 | iPhone: Control Center | `l6-control-center-*` |
| L7 | iPhone: Siri | `l7-siri-*` |
| L8 | iPhone: Face ID first, if the spike fails | `l8-fallback-if-the-spike-fails-face-id-first-*` |
|  | How a locked start works (diagram) | `how-*` |
|  | States S9 to S16 | `states-*` |

## How it works

- **Android.** The tile opens a start screen for a moment. It is marked `showWhenLocked`, isn't exported and shows nothing. It starts the recorder foreground service (type microphone) and closes. From Android 14 the microphone can only start from a visible screen, a notification tap or a widget tap, which is why the tile can't start the service itself. `showWhenLocked` is never set on the main React Native activity.
- **iPhone.** The control and the Siri phrase run an intent that adopts `AudioRecordingIntent` and `LiveActivityIntent`, and it runs in the app's own process. Apple doesn't say whether the audio session can start on a locked iPhone without Face ID, and forum reports say it fails. A device spike comes first. If it fails, the control and the intent require authentication, so iOS asks for Face ID and then runs the same intent (D6).

## Decisions

Joel settled these on 2026-12-06 in the Lavish review. They are recorded on the Feature in ShipLean. The mockups also assume the epic's recommended answers D3 to D8 on SCR-557, which are still open.

### SCR-558 D1 to D7

| # | Question | Answer |
|---|---|---|
| D1 | What does the tile or control do while a recording is running? | It shows "Recording" and the time, and a tap stops and saves. This applies to a recording started in the app too |
| D2 | The setting is off and someone uses the tile, the control or Siri. What happens? | It asks to unlock (Face ID on iPhone), then starts recording. The tile's second line says "Unlock to record" |
| D3 | How does the person know it started without looking? | One short vibration on start and two on stop. No sound |
| D4 | Android: also offer a "Ready to record" notification and a home-screen widget? | Neither in this Feature. The Quick Settings tile is enough |
| D5 | Mark recordings that were started from the lock screen? | Yes: a small "Lock screen" tag on the list row and in the details, on the phone and the web. The server stores how the recording started |
| D6 | If the iPhone spike shows a locked start can't work, what ships on iPhone? | It ships with Face ID first, with the same setting and screens. Android isn't affected |
| D7 | What happens when the setting is turned on? | A setup page opens. It shows the risk line and a readiness checklist. Android gets "Add tile" through the system prompt, and iPhone gets the Lock Screen steps |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram (`section#how`) and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-558-lock-screen-start/scr-558-lock-screen-start-mockups.html
```
