# SCR-559 mockups: start recording with a hardware button

A button press can start a recording with the phone still in a pocket. On Android, most phones let a key or gesture open an app: the Samsung side key (double press), Pixel Quick Tap, Motorola Quick Launch and the Nothing Essential Key. ScribeWorks adds an opt-in second entry to the app list, called Record, that any of them can pick. Opening Record starts a recording through SCR-558's lock-screen start path, so the phone stays locked. On iPhone nothing new is built: the Action button and Back Tap can already run SCR-558's control or shortcut, so the app gets a short guide. This Feature belongs to the SCR-557 epic (what you can do on a locked phone).

Open [`scr-559-hardware-buttons-mockups.html`](scr-559-hardware-buttons-mockups.html) in a browser to see every screen with its notes and a light/dark toggle. The PNGs in `png/` show the same screens at 2×, in light and dark. They follow the brand kit in [`../brand`](../brand/README.md) and extend the SCR-558 setup pages in [`../scr-558-lock-screen-start`](../scr-558-lock-screen-start/README.md) (P11 and P13).

![The Android guide, on a Galaxy](png/p16-buttons-and-shortcuts-on-a-galaxy-light.png)

The lock-screen card with Pause, Bookmark and Stop belongs to SCR-556. On these screens it's a placeholder marked "SCR-556". The app list, Samsung's settings and the lock screen are drawn roughly, only to show where the ScribeWorks parts go. Menu names change between One UI and Android versions, so the guide's wording needs checking on a Samsung phone and a Pixel before it ships. S Pen, volume keys, Bluetooth shutters, headset buttons, Camera Control and the XCover key aren't supported.

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| P15 | Setup on Android, with the side key row live | `p15-setup-on-android-side-key-row-live-*` |
| P16 | Buttons and shortcuts guide, on a Galaxy | `p16-buttons-and-shortcuts-on-a-galaxy-*` |
| P17 | Setup on iPhone, with the Action button row live | `p17-setup-on-iphone-action-button-row-live-*` |
| P18 | Action button and Back Tap guide | `p18-action-button-and-back-tap-guide-*` |
| H1 | Android: the app list with Record next to ScribeWorks | `h1-the-app-list-with-record-next-to-scribeworks-*` |
| H2 | Samsung: Side button, double press opens Record | `h2-samsung-side-button-double-press-opens-record-*` |
| H3 | Android: locked, after a side key double press | `h3-locked-after-a-side-key-double-press-*` |
|  | How a key press starts a recording (diagram) | `how-*` |
|  | States S17 to S23 | `states-*` |

## How it works

- **Android.** The phone maker's shortcut can only open an app from the app list. Record is a second launcher entry: an exported `activity-alias` whose target is SCR-558's start screen (`StartActivity`, `showWhenLocked`, shows nothing). The alias is disabled until the person turns on "Show Record in the app list" on P16. Opening it runs `LockStart.begin`, which starts the recorder service and closes the screen. Everything after the alias comes from SCR-558 (C3) and SCR-556. If "Start recording from the lock screen" is off, or the phone hasn't been unlocked since a restart, it asks to unlock first (S17, S20). If a recording is running, it stops and saves it (D7).
- **iPhone.** No new native code. The Action button (iPhone 15 Pro and later, all 16 and 17) can run SCR-558's Record control or the "Start a recording in ScribeWorks" shortcut. Back Tap can run the shortcut. Whether Back Tap works on a locked iPhone hasn't been checked, and P18 says so.

## Decisions

D1 to D3 are settled on SCR-559: SCR-558 re-lands on main first (PR #58), Android gets the opt-in Record entry, and the guides get these mockups. The questions below are proposed for the maintainer. The screens are drawn with the recommended answer.

| # | Question | Recommended | Alternatives |
|---|---|---|---|
| D4 | Label and icon of the app-list entry | "Record", with the ScribeWorks icon and a white badge holding a red record dot | "ScribeWorks Record" (sorts next to ScribeWorks, but launchers cut labels at about 12 characters). "SW Record". Samsung's app picker sorts by label, so the label also decides where it's listed |
| D5 | Where the Record switch lives, and its default | On the P16 guide, off by default. Turning the lock-screen setting off keeps Record, and SCR-558 D2 applies: it asks to unlock, then starts | A switch on P15 itself. One switch that turns on both. Remove Record when the lock-screen setting goes off (breaks the key mapping without warning) |
| D6 | On an unlocked phone, what does Record do? | Start silently, like the tile: one vibration and the notification. The app doesn't open | Open the app's recording screen (P3). Ask first |
| D7 | Record opened again while recording | Stop and save, two vibrations, like SCR-558 D1 | Do nothing. Pause or resume |
| D8 | One guide, or a guide per maker? | Detect the maker from the phone's maker name and show its steps first. Others are folded under "Other phones". Unknown makers get generic steps first | One list of every maker, the same on every phone |
| D9 | Record is exported, so another app could open it and start a recording. Accept it? | Accept, with limits: Record exists only when turned on, it records without an unlock only while the lock-screen setting is on, and the mic dot, notification and vibration always happen | Not exported (maker shortcuts stop working, which undoes D2). Always ask to unlock when opened from Record |
| D10 | Does a start from Record get the Lock screen tag? | Yes, the same tag and `startedFrom: lockScreen` as the tile (SCR-558 D10) | A new `button` value with its own tag. No tag |
| D11 | Does the guide have a button that opens the right settings page? | Yes, "Open Settings": the maker's page where Android allows it, otherwise the Settings app. The steps stay on screen | Steps only. A button only where the deep link has been checked |
| D12 | iPhone guide: show the Action button part on every iPhone? | Only on iPhones that have one, found from the model name. Others get one line and the Back Tap steps | Always show both, with "iPhone 15 Pro and later" under the heading |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram (`section#how`) and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-559-hardware-buttons/scr-559-hardware-buttons-mockups.html
```
