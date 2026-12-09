# The watch remote

While the phone records, a watch can show that it is still going and can pause or resume it, add a bookmark and stop it. This page says what each watch shows, how the parts talk to each other, and holds the script Android testers (with Wear OS watches) and TestFlight testers (Apple Watch) follow after a build with this feature reaches their devices.

Agents prove only that the code compiles and that the pure logic passes its tests in CI (`mobile-android-build` and `mobile-ios-build`). Nobody has run any of this on a real watch before merge (D10). Every row in the device-check tables below is unverified until someone fills in its Result column.

## What a watch shows and does

- It shows "Recording" or "Paused", the elapsed time and the number of bookmarks. With nothing recording it shows "Not recording" and "Start on your phone" (on Apple Watch, "Start on your iPhone").
- It has three buttons: Pause or Resume, Bookmark and Stop (D2). Pause, Resume and Bookmark act at once. Stop in the watch apps asks "Stop and save?" first, because wrist taps are easy to make by accident (D4). Stop always saves. If the recording ends, or another one starts, while the prompt is open, the prompt closes and Stop and save never stops a different recording. Stop on the Wear OS Tile and on the Smart Stack card acts at once, since neither can ask (D13, D4).
- It never starts a recording (D3). Android 14 and later refuse to start a microphone foreground service from a Data Layer message, and a watch-triggered start on a locked iPhone is unconfirmed. If a command arrives while nothing is recording, the phone drops it.
- It never shows a title, a person's name or transcript text (SCR-557 D3, D4). The message from the phone has no field for any of them.
- When the phone can't be reached it shows "Phone not connected" (Apple Watch: "iPhone not connected"), the time as dashes, and the buttons off. A command that fails to send shows "Couldn't reach your phone" (Apple Watch: "iPhone") for 3 seconds. Nothing is retried, because a late Stop or Bookmark would land at the wrong moment (D11).
- The bookmark line under the time reads "Bookmark N added" and the Apple Watch shows "Saved" after a stop. Both appear only once the phone has confirmed: on Apple Watch when the phone replies and its next state shows the new count or the idle phase.

The design is in `design/scr-562-watch-remote/`: screens W1 to W9 for Wear OS and A1 to A8 for Apple Watch. Open `scr-562-watch-remote-mockups.html` in a browser. The W9 PNGs are committed next to the HTML. The HTML shows all screens in one page.

## What runs where

### Android phone with a Wear OS watch

- The phone's recorder service stays the only source of truth. On every change it writes its state to a Data Layer item at `/scribeworks/recorder/state`: phase, recording id, elapsed time, the time it was sent and the bookmark count. The Data Layer keeps the latest value while the watch is away.
- The Wear app sends `pause`, `resume`, `bookmark` or `stop` as a message at `/scribeworks/recorder/command`. The phone's `WatchCommandService` drops a command that is stale, a duplicate, for a different recording, or that arrives while nothing is recording. Otherwise it sends the command through the same recorder actions the lock-screen card's buttons use.
- The Wear app has three surfaces: an app screen, a Tile and an ongoing activity while recording (a status on the watch face and an entry in Recents; a tap opens the app).
- With our Wear app installed, the app turns off bridging of the phone's notifications to the watch, so the phone's recording card is not shown a second time as a Live Update (D7). Without the Wear app nothing changes.
- The Tile, the app screen and the ongoing activity keep the time themselves from the start time, so the phone doesn't send a message every second. Each new state from the phone restarts the count at `min(now, sentAtMs) - elapsedMs` on the watch's clock, so the time shown is never below the state's `elapsedMs`, even when the watch clock runs behind the phone's. A background listener on the watch keeps the Tile and the ongoing activity current when the app is closed.
- Minimum Wear OS 3 (API 30). The Wear app has the same application id as the phone app.

### iPhone with an Apple Watch

- The iPhone app sends its state with `updateApplicationContext`, which keeps only the latest. The watch app sends a command with `sendMessage` and waits for the iPhone's `ok` reply. A command wakes the iPhone app in the background, so it works while the iPhone is locked. The command goes through the same intent notification the Live Activity buttons use, and the recorder checks the recording id.
- The iPhone replies `ok` to every command, including a stale or duplicate one it drops. The new state reaches the watch by application context.
- The Apple Watch app installs with the iPhone app. It needs watchOS 10 or later. It has no complication in v1.
- The Live Activity gets a second layout for the Smart Stack on Apple Watch (`.small`): the state, the time and three icon buttons. It needs iOS 18 on the iPhone. On older iOS the Smart Stack shows the Live Activity without buttons. Tapping the card outside the buttons shows the system's own full-screen view with Open on iPhone (D14). The buttons run the same intents as the iPhone Lock Screen, in the iPhone app's process.
- CarPlay also uses the `.small` layout and disables its buttons. The layout still has to read correctly without them.

## Install

- **Wear OS.** The Wear app is in the same Play listing as the phone app. When the phone app is installed from Play, the Wear app installs on a paired watch by itself. The watch's own Play Store can install it too. Until a Wear build is on a Play track the tester can reach, the watch can't get it (see [Releasing the Wear app](mobile-release.md#releasing-the-wear-app)).
- **Apple Watch.** It installs with the iPhone app from TestFlight. In the Watch app on the iPhone, make sure the switch for ScribeWorks under Available Apps is on.

## Before the first iOS build with the watch app

The Apple Watch app is a new signed target in the app, like the lock-screen widget (see [lock-screen-card.md](lock-screen-card.md#before-the-first-ios-build-with-the-widget-for-joel)). It lives in `src/ScribeWorks.Mobile/targets/watch`, set up by `@bacons/apple-targets` (type `watch`). Apple and EAS need to know about it before a signed build works. CI builds for the simulator without signing and cannot catch this.

1. The watch app's bundle id is `app.scribeworks.mobile.watchkitapp`. The target's config has `.watchkitapp`, which `@bacons/apple-targets` appends to the app's `app.scribeworks.mobile` id. Check it against the prebuilt Xcode project or the first EAS build log before you register it.
2. Register that bundle id in the Apple developer portal. Run `npx eas-cli credentials --platform ios` from `src/ScribeWorks.Mobile` and let it create a provisioning profile for the watch target. [mobile-release.md](mobile-release.md#expo) has the one-time Apple setup it builds on. The widget target needs the same step if it hasn't been done.
3. If `@bacons/apple-targets` asks for an Apple team id, put in the one for the team that owns the app. This page doesn't know it.
4. No App Group is needed. The watch and the iPhone talk over WatchConnectivity.
5. Run one `eas build --platform ios` and check that it signs all three targets: the app, the widget and the watch app. If it does, send it to TestFlight with the usual release.

Until this is done, treat an iOS build error about a missing profile or bundle id as this setup and not as a code fault.

## Guards that unit tests cover

Two earlier device checks (the recorder's recording id check and the idle guard) can't be run by hand. A Smart Stack tap carries no recording id and always acts on the current recording, and an idle watch shows no command buttons. These unit tests cover them instead:

- Android, recording id: `RecorderStateTest` in `modules/lock-card/android/src/test/java/expo/modules/lockcard/` has `an action for a different recording id does nothing` and `after a stop and a new start an action carrying the old id does nothing` (both call `RecorderState.matches`), and `nothing matches a recording id when idle`.
- Android, idle: `WatchCommandServiceTest` in `.../lockcard/watch/` has `nothing starts while not recording`, which fails if the `isRecording` check is removed from the command handler.
- iPhone, recording id: `WatchCommandGateTests` in `swift-tests/Tests/WatchLogicTests/` has `testACommandForAnotherRecordingDoesNotMatch`, `testACommandWhenIdleDoesNotMatch`, `testTheRunningRecordingMatches` and `testTheCardsButtonsSendNoIdAndAlwaysMatch`. They test the rule `Recorder.handleCardIntent` applies.
- Staleness (a command more than 5000 ms from the phone clock): Android `CommandGateTest` (`a command more than 5000 ms from the phone clock is dropped`, `a command within 5000 ms either way acts`) and `WatchCommandServiceTest` (`a stale command starts nothing`); iPhone `WatchCommandGateTests` (`testOldCommandIsStale`, `testFutureCommandIsStale`).

SCR-770 stays open.

## Device-check script

Each step says what you should see. Write down any step that differs, with the phone and watch models and OS versions. The Result column is empty on purpose: the person who runs the check fills it in with pass, fail or a note. Turn on a secure lock (PIN or biometrics) on the phone first where a step says "locked".

### Android: Samsung phone with each Wear OS watch

Run the whole table once per watch: a Galaxy Watch on Wear OS 7, an older Galaxy or Wear OS watch, and a Pixel Watch, each paired to the Samsung phone. Note the watch and Wear OS version in each Result.

The app screen has Pause (Resume while paused) and Bookmark side by side, with a wide Stop button under them. Pause, Resume, Bookmark and Stop and save buzz the watch. The first Stop tap and Cancel don't. The clock at the top of the screen is the watch's own.

| # | Step | Expected | Result |
|---|---|---|---|
| W1 | Install the phone build and the Wear build. Open ScribeWorks on the watch with nothing recording. On a watch with Wear OS 4 or later (Android 13+), the first open also asks to allow notifications: allow it. | "Not recording" and "Start on your phone", with no buttons. The permission prompt appears once, on the first open only. A refusal changes nothing on the screen (it only stops the ongoing activity, see W18). | |
| W2 | Start a recording on the phone. Look at the watch app. | A coral dot and "Recording" in coral, a ticking time, and under the time "1 bookmark" or "N bookmarks" (nothing at all while the count is 0). Pause, Bookmark and a wide Stop button. No title or name. | |
| W3 | Tap Pause on the watch. | A short haptic. The title turns amber and reads "Paused" and the time freezes, once the phone confirms. The Pause button becomes Resume. The phone's card shows "Paused". Wait 10 seconds and check it stayed put. There is no "Paused" notice line: the bookmark count stays under the time. | |
| W4 | Tap Resume. | A short haptic. The title returns to "Recording" and the time ticks on from the frozen value with no jump. | |
| W5 | Tap Bookmark twice, a few seconds apart. | A short haptic on each tap. The line under the time reads "Bookmark 1 added", then "Bookmark 2 added", each for 2 seconds with a green check and a green outline on the Bookmark button, then goes back to the bookmark count (now "2 bookmarks"). If you tap again before the count updates, the same number can show twice; say if it does. | |
| W6 | Tap Stop on the watch. | No haptic yet. A "Stop and save?" prompt with the time and bookmark count (for example "0:42 · 2 bookmarks") and two round buttons, Cancel (a cross) and Stop and save (a check). Tap the check: a short haptic, and the watch shows "Not recording" with a green "Saved" for 2 seconds, then "Start on your phone". On the phone the recording is in the list once with its real length. | |
| W7 | Start another recording on the phone. Tap Stop on the watch, then tap Cancel on the prompt. | No haptic. The screen goes back to the controls and the recording carries on. Tap Stop again and stop the recording from the phone instead: the prompt closes. Start a new recording: the watch shows the controls, not the prompt. | |
| W8 | Lock the phone, then repeat W3 to W6 from the watch. | Every command works with the phone locked, with the same haptics and notices. The phone stays locked. | |
| W9 | Add the ScribeWorks Tile on the watch. With nothing recording, look at it. | "ScribeWorks" at the top, the app icon, "Not recording" and a phone icon with "Start on your phone". No buttons. | |
| W10 | Start a recording. Look at the Tile. | "ScribeWorks" at the top, a red dot and "Recording", a ticking time and a bookmark icon beside the count. Tap the time: the watch app opens. Pause the recording: the dot goes, and the title reads "Paused". Two round icon buttons, Pause and Bookmark, and a wide Stop button labelled "Stop" below them. No recording title. The icons are legible, and the Stop button is fully visible and tappable on a round screen. | |
| W11 | Let a recording run past one hour, then look at the Tile and the app. | The time reads `h:mm:ss` (for example `1:02:03`), not total minutes such as `62:03`, and doesn't wrap to 0 at 24 hours. | |
| W12 | On the Tile, tap Pause, then Resume, then Bookmark. | Each acts once and the Tile redraws. The paused time is frozen. Two deliberate taps on Bookmark send two bookmarks. | |
| W13 | On the Tile, tap Stop. | The recording stops and saves at once, with no prompt (D13). | |
| W14 | Cold Tile tap (SCR-797). Start a recording, then end the ScribeWorks process on the watch with `adb shell am kill app.scribeworks.mobile` (the Wear app uses the same application id as the phone app), or wait for the system to reclaim it. Don't use Force stop, which leaves the app in a stopped state that a normal Tile request never meets. Without opening the app, tap Bookmark on the Tile. | The bookmark reaches the phone. This is the case no unit test can cover: a Tile request in a process that has no collector. If it fails, say whether the Tile showed "Phone not connected" or did nothing. | |
| W15 | Start a recording and look at the watch face and Recents. | An ongoing activity on the face with "Recording" and a ticking time, and an entry in Recents. Tapping it opens the app. No title. | |
| W16 | Pause. | The activity reads "Paused" with the time frozen. | |
| W17 | Stop. | The activity goes away. | |
| W18 | Turn off notification permission for ScribeWorks on the watch (Settings, Apps, ScribeWorks, Notifications), then start a recording. | No ongoing activity appears and nothing crashes. The Tile and the app screen still update. Turn the permission back on afterwards. | |
| W19 | D7: with the Wear app installed, start a recording and look at the watch's notifications and Recents. | The phone's own recording card is not shown on the watch as a second entry or as a Live Update. Only our ongoing activity shows. On the Wear OS 7 watch, look for a second entry especially. | |
| W20 | D7 control: uninstall the Wear app from the watch and start a recording. | Nothing changes for the phone. The watch may now show the phone's own card. This confirms the bridging switch belongs to our Wear app. Reinstall it afterwards. | |
| W21 | Out of range: start a recording, take the phone out of Bluetooth range, then look at the watch. | "Phone not connected" with a crossed-out phone icon, the time as "--:--", "Controls are off" under it, and the three buttons dimmed and not tappable. Bring the phone back. The time and buttons return. | |
| W22 | Out of range, then tap a button the instant the link drops (turn off the phone's Bluetooth, tap Pause within a second). | A haptic on the tap, then "Couldn't reach your phone" in red with a warning icon for 3 seconds, in place of the bookmark count. The phone is not paused later when the link returns. | |
| W23 | No retry (staleness itself is covered by unit tests). Start a recording, turn on airplane mode on the watch, tap Pause, wait 6 seconds, then turn airplane mode off. | The watch showed an error for the tap. When the link returns the phone is not paused: the failed command is not sent again. Say what happens. | |
| W24 | Watch clock: on a watch that took its time from the phone, check the time on the watch against the phone. | They agree within a few seconds. If the watch is far ahead or behind, say by how much and what the time shows. | |

### iPhone: TestFlight build with an Apple Watch

Use an iPhone with iOS 18 or later and an Apple Watch with watchOS 10 or later. Say if the iPhone is on iOS 17: the Smart Stack buttons need iOS 18.

| # | Step | Expected | Result |
|---|---|---|---|
| A1 | Install the TestFlight build. Open the Watch app on the iPhone and check ScribeWorks is installed. | The ScribeWorks app is on the watch. | |
| A2 | Open the watch app with nothing recording. | "Not recording" and "Start on your iPhone". | |
| A3 | Start a recording on the iPhone. Open the watch app. | "Recording", a ticking time, the bookmark count, and Pause, Bookmark and Stop. No title. | |
| A4 | Tap Pause on the watch. | A haptic tap. The watch shows "Paused" with the time frozen. The iPhone's Live Activity shows "Paused". | |
| A5 | Tap Resume. | The time ticks on from the frozen value. | |
| A6 | Tap Bookmark twice. | A haptic on each tap. The line reads "Bookmark 1 added", then "Bookmark 2 added", only after the iPhone has confirmed. It doesn't appear when the iPhone is out of reach. | |
| A7 | Tap Stop. | A "Stop and save?" prompt. Confirm. The watch shows "Saved" for 2 seconds, then "Not recording", and only once the iPhone has confirmed. On the iPhone the recording is in the list once. | |
| A8 | Start another recording on the iPhone. Tap Stop on the watch, then cancel. | The recording carries on. | |
| A9 | Lock the iPhone and leave the ScribeWorks app suspended (open another app, then lock). Repeat A4 to A7 from the watch. | Every command works. The command wakes the app (SCR-795). If a command shows "Couldn't reach your iPhone" while the iPhone is nearby, say how long the app had been suspended. | |
| A10 | Send a command with the iPhone's Bluetooth off, or with the iPhone out of range. | The watch shows "iPhone not connected" and the buttons are off. | |
| A11 | Tap a button as the link drops. | "Couldn't reach your iPhone" for 3 seconds. Nothing is delivered later. | |
| A12 | No retry (staleness itself is covered by unit tests). Put the watch in airplane mode, tap Pause, wait 6 seconds, then turn airplane mode off. | The iPhone does not pause when the link returns. | |
| A13 | Switch to a second watch paired to the same iPhone, if you have one. | The watch app works on the new watch after the iPhone re-activates the session. Skip this without a second watch. | |
| A14 | Smart Stack, iPhone unlocked: start a recording, raise the watch and scroll to the Smart Stack. | The Live Activity shows "Recording", the time and three icon buttons (Pause, Bookmark and Stop), with no title. | |
| A15 | Tap Pause, Bookmark and Stop on the Smart Stack card, one recording each time, with the iPhone unlocked. | Each acts on the iPhone recording. Stop stops at once with no prompt. | |
| A16 | Repeat A15 with the iPhone locked. | Each button acts on the iPhone recording. If a button asks the iPhone to be unlocked, say so. | |
| A17 | Does the Smart Stack timer tick? Watch the card for 10 seconds. | The time counts up by itself. This is unconfirmed: the research found no answer for the `.small` layout. Say plainly whether it ticks or stays frozen. | |
| A18 | CarPlay: connect the iPhone to CarPlay and start a recording. | The card shows its state and the time. The buttons are disabled. | |
| A19 | Tap the Smart Stack card outside its buttons. | The system's full-screen view of the Live Activity with Open on iPhone (D14). | |
| A20 | Pause from the Smart Stack, then look at the watch app. | The watch app shows "Paused" too. | |

## When something fails

Send the step number, the platform, the phone and watch models, their OS versions and a screenshot of the watch to the Feature, SCR-562 in ShipLean. If a recording shows 0:00 or appears twice, also say whether the phone app was running when you stopped it.

## Not built or not checked yet

- The `wear-screenshots` CI artifact has the app screen (W1 to W6) and the Tile (W7, W8) as Robolectric renders. The Tile renders are cropped, so the Stop button is cut off, and they draw rounded shapes with square corners (SCR-875). Check the Tile on a watch with W10.
