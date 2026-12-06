# The lock-screen card

While the phone mic records, ScribeWorks shows a card on the lock screen with the time and three buttons: Pause or Resume, Bookmark and Stop. They work without unlocking. This page says what shows where, and holds the script Joel (Android) and TestFlight testers (iOS) follow after a build with this feature reaches a phone.

Agents prove only that both platforms compile in CI (`mobile-android-build` and `mobile-ios-build`). Nobody checks a real phone before merge (D10).

## How it works

Our own recorder lives in the local Expo module `src/ScribeWorks.Mobile/modules/lock-card`. It is a Kotlin `MediaRecorder` in a microphone foreground service on Android and an `AVAudioRecorder` on iPhone (D6). The file format is the same as before: AAC in `.m4a`, mono, 16 kHz, 64 kbps. expo-audio now plays recordings back and no longer records. The mic permission is still asked through expo-audio's permission functions, and its background recording option is off (D15).

Native code owns the recording state, so a button on the lock screen works while the app's JavaScript is asleep. Every stop, from the app or from the card, is first written to a small pending-stops file. The app reads that file at every start, whenever a stop happens and after the in-app Stop, saves each entry to the recordings list and then marks it done (D7). A stop is saved once, even when the app is killed halfway through saving.

Bookmarks are marks at a point in the recording. The phone keeps them with the recording and sends them with the upload as `bookmarksMs`, and the server stores them (D4, D11). Nothing shows them on a transcript yet. That comes in a later Feature with its own mock-ups.

The design is on screens A1, I1 and P10 of `design/scr-560-lock-screen/`, shared with the Feature that carries the card on after Stop (D1).

## What shows where

### Android

- The card is a notification from a foreground service. It shows "Recording" or "Paused", the time, and the buttons Stop, Pause or Resume, and Bookmark. The buttons work on a locked phone.
- On Android 16 and later the system promotes the notification to a Live Update, a card at the top of the lock screen. On the S25 Ultra (Android 17, One UI 9) this needs no developer setting.
- Below Android 16 it stays a plain notification with the same text and buttons.
- Samsung's Now Bar does not show it. The Now Bar only lists apps on a Samsung allowlist, and ScribeWorks is not on it. One UI also shows no status-bar chip. Both are expected, not faults.
- Pausing switches the ticking clock off and the card reads "Paused" with the time frozen. Resume starts it again from that time.
- Android keeps recording through a phone call, as it does today (D14).
- No time limit. A recording can run as long as the phone has space.

### iPhone

- The card is a Live Activity on the Lock Screen and in the Dynamic Island. It needs iOS 17 or later. On iOS 16.x there is no card, and recording works in the app as usual.
- The clock ticks by itself with no updates from the app. Pause freezes it.
- A phone call or Siri pauses the recording and the card shows "Paused". Nobody resumes it for you. Resume from the card or in the app (D14).
- What the card does after Stop depends on the iOS version, and `docs/locked-sync.md` covers it: iOS 26 and later hand over to the system's progress card, and iOS 17 to 25 show "Saved · syncs when you open ScribeWorks".
- iOS removes any Live Activity after 8 hours. The recording carries on, and the app and the system mic indicator still show it. ScribeWorks does not restart the card (D9).

### Privacy

No lock-screen surface ever shows a title, a person's name or transcript text. While recording, the notification, the Live Activity and the Dynamic Island say only "Recording", "Paused" or "Saved", the time and the bookmark count. The card after Stop (Transcribing, Uploading, Synced, the waiting text and its buttons) is in `docs/locked-sync.md` and never shows a title either. On Android the notification is public, so the buttons stay even when the person hides lock-screen content.

### Permission and the banner

ScribeWorks asks for notification permission the first time someone records (D3). On iPhone there is no prompt, since Live Activities are a setting. When notifications (Android) or Live Activities (iPhone) are off, the Record screen shows a banner with a Turn on button, and recording still works.

The Record screen has a ⋯ button in its header with one item, "Name this recording" (D5). Under the mic chip it reads "Lock the phone if you like. Stop works from the lock screen." (D13). D13, D14 and D15 were still open when this page was written, with the answers above as the recommendation. If one changes, change the matching line here and its check below.

## Before the first iOS build with the widget (for Joel)

The Live Activity is drawn by a widget extension in `src/ScribeWorks.Mobile/targets/lock-card`, set up by `@bacons/apple-targets`. It is a second target in the app, so Apple and EAS need to know about it before a signed build works. CI builds for the simulator without signing and cannot catch this.

1. Find the widget's bundle id. It comes from the target's configuration and the app's `app.scribeworks.mobile` id. Read it from the prebuilt Xcode project (`npx expo prebuild --platform ios` in a scratch copy) or from the first EAS build log. Don't guess it.
2. Register that bundle id in the Apple developer portal and add it to the EAS credentials: run `npx eas-cli credentials --platform ios` and let it create a provisioning profile for the new target. `docs/mobile-release.md` has the one-time Apple setup it builds on.
3. If `@bacons/apple-targets` asks for an Apple team id, put in the one for the team that owns the app. This page doesn't know it.
4. No App Group is needed for the recording card (D12). The locked-sync Feature adds one; `docs/locked-sync.md` lists that step.
5. Run one `eas build --platform ios` and check that it signs both targets. If it does, send it to TestFlight with the usual release.

Until this is done, treat an iOS build error about a missing profile or bundle id as this setup and not as a code fault.

## Device-check script

Run the Android part on the S25 Ultra and the iOS part on a TestFlight build on an iPhone with iOS 17 or later. Turn on a secure lock (PIN or biometrics) first, since the lock screen is the point. Each step lists what you should see. Write down any step that differs, with the phone model and OS version.

### Android (S25 Ultra)

1. Start a recording in the app. The mic permission and the notification permission are asked the first time. Expected: you see both prompts once, and recording starts.
2. Lock the phone. Expected: a card at the top of the lock screen reads "Recording" with a ticking time. It shows Stop, Pause and Bookmark buttons. It shows no title.
3. Look for a Now Bar entry and a status-bar chip. Expected: neither shows. This is normal.
4. Tap Pause on the card, without unlocking. Expected: "Paused · m:ss" with the time frozen. Wait 10 seconds and check it stayed put.
5. Tap Resume. Expected: the time ticks on from the frozen value, with no jump.
6. Tap Bookmark twice. Expected: the card shows 2 marks, or the count goes up twice, and the phone stays locked.
7. Tap Stop on the locked card. Expected: the phone stays locked. What the card shows next (transcribing, uploading, synced) is checked in `docs/locked-sync.md`.
8. Unlock and open ScribeWorks. Expected: the recording is in the list, once, with its real length (not 0:00). The Record screen no longer shows RECORDING.
9. Open the recording and check the length matches what you recorded.
10. Record again and tap Stop in the app. Expected: the same result as step 8.
11. Turn notifications off for ScribeWorks in system settings, then open the Record screen. Expected: a banner with Turn on. Start recording anyway. Expected: recording works and the clock runs. Tap Turn on and check it opens the settings. Turn notifications back on.
12. Start a recording, then force-kill the app from the recent apps list. Expected: the recording and the card carry on. Lock the phone and tap Stop on the card. Reopen ScribeWorks. Expected: the recording is in the list exactly once, with its real length.
13. Start a recording and call the phone from another phone. Question for the tester: does recording carry on while you talk, and what does the card show? Expected: it keeps recording (D14). Say what you see.
14. In Settings, hide content on the lock screen, then record and lock the phone. Expected: the card still says only "Recording" and the time, with its buttons. Put the setting back.
15. On Android 15 or lower, if you have a phone, repeat steps 2 to 8. Expected: a plain notification with the same buttons. Skip this if you have no such phone.

### iPhone (TestFlight)

1. Start a recording in the app. Expected: the mic prompt appears the first time, and recording starts. There is no notification prompt.
2. Lock the phone. Expected: a Live Activity on the Lock Screen reads "Recording" with a ticking time and Pause, Bookmark and Stop buttons. It shows no title. On an iPhone with a Dynamic Island, the island shows the time too.
3. Tap Pause on the card. Expected: "Paused" with the time frozen. Wait 10 seconds and check it stayed put.
4. Tap Resume. Expected: the time ticks on from the frozen value.
5. Tap Bookmark twice. Expected: the count on the card goes up each time, and the phone stays locked. If a button asks you to unlock first, say so.
6. Tap Stop on the locked card. Expected on iOS 26 and later: the Live Activity ends at once and the system's progress card takes over (checked in `docs/locked-sync.md`). If the system refuses the card, the Live Activity stays with `Saved · syncs when you open ScribeWorks` for 15 minutes, as on iOS 17 to 25. Expected on iOS 17 to 25: the Live Activity stays and shows "Saved · syncs when you open ScribeWorks" for 15 minutes (SCR-556 D8).
7. Unlock and open ScribeWorks. Expected: the recording is in the list once, with the real length (not 0:00).
8. Record again and tap Stop in the app. Expected: the same result as step 7.
9. Turn Live Activities off for ScribeWorks in Settings, then open the Record screen. Expected: a banner with Turn on. Start recording anyway. Expected: recording works. Turn Live Activities back on.
10. Start a recording and force-quit the app from the app switcher. Question for the tester: does the recording carry on, and does the card stay? Then tap Stop on the card and reopen ScribeWorks. Expected: the recording is in the list exactly once, with its real length.
11. Start a recording and call the phone from another phone, or ask Siri something. Expected: the recording pauses and the card shows "Paused" (D14). When the call ends it does not resume by itself. Resume from the card and check the time continues.
12. Optional, long: record for 8 hours with the phone plugged in. Expected: the card disappears at 8 hours and the recording carries on. Stop it in the app and check it saved (D9).
13. On an iPhone with iOS 16.x, if you have one, record in the app. Expected: no card, and recording and saving work.

## When something fails

Send the step number, the platform and OS version, and a screenshot of the lock screen to the Feature, SCR-556 in ShipLean. If a recording shows 0:00 or appears twice, also say whether the app was running when you stopped it.
