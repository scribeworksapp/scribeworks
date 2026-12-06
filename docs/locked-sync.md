# Locked sync

After you stop a recording, ScribeWorks can carry on while the phone stays locked: it transcribes on the phone and uploads the result to your server. This page says what happens on each platform, what limits apply, which settings control it, and holds the device-check script for Joel (Android) and TestFlight testers (iPhone). The card while recording is in `docs/lock-screen-card.md`.

Agents prove only that both platforms compile in CI. The device checks below happen after merge, by Joel on Android and by TestFlight testers on iPhone (D11).

## What happens after Stop

One card on the lock screen follows a recording from Record to Synced. The words, counts and percentages come from the app's JavaScript, and the native side only shows them.

### Android

- The same notification carries on after Stop. It reads `Transcribing 42% · 1 of 2`, then `Uploading`, then `Synced`. `Synced` stays for about a minute and goes away with no sound or vibration.
- The work runs in a foreground service of type `dataSync`. Android gives that type a budget of about 6 hours in 24. When it runs out, the card reads `Paused · carries on later` with no button, and a later window or opening the app resumes the work. You can't force this in a test, since the budget is 6 hours of service time. If you see that card, it is this, and not a fault. One gap: if the budget is already used up when a Stop hands over (or the card's button starts the service), Android refuses `startForeground`. The old card is cancelled or left as it was and JS gets no event, so the "Paused · carries on later" card appears only at the next window or when the app opens. A bare `closed` event with no `open` is ignored by the host, so there is no event to carry it.
- When the work has to wait, the service stops and the card becomes a silent one you can swipe away. Waiting for Wi-Fi reads `1 waiting for Wi-Fi` with a **Use mobile data** button. Tapping it sends the recordings waiting at that moment, once. The setting stays as it was, and the choice isn't stored. Other waits show **Try again**.
- A WorkManager worker watches for what the wait needs (Wi-Fi, any network, charging, or a delay). When it holds, the worker starts the app's JavaScript with no screen, even if you swiped the app away, and runs the pipeline for up to about 9 minutes. Opening the app also resumes the work.
- A phone below 20% battery that isn't charging shows `Paused · battery NN%` and carries on when plugged in. A hot phone (Android thermal status Severe) pauses and resumes from the last finished chunk.

### iPhone, iOS 26 and later

- Stop ends our Live Activity, and the system's progress card takes over. It shows `Transcribing` with a percentage, then `Uploading`. Only one card is ever on screen.
- The work runs as a `BGContinuedProcessingTask`. The app asks for it at Stop, and when the app leaves the front with transcription or upload left. The system can refuse, and then nothing shows and the recording syncs when you open the app.
- Uploads are ordinary requests inside that task. The task's progress covers both transcribing and uploading.
- The × on the system card stops the work. The rest syncs when you open the app.
- A hot phone (thermal state Serious) pauses and resumes from the last finished chunk. The 20% battery rule applies here too.
- Two lock-screen widgets (rectangular and round) show `N to sync` and the time of the last sync. Before the first unlock after a restart they show placeholders. Tapping a widget opens the app.

### iPhone, iOS 17 to 25

Nothing runs while the phone is locked. The recording transcribes and uploads the next time you open ScribeWorks. The Live Activity says `Saved · syncs when you open ScribeWorks`. The server can't take a transcript after the recording is created, so there is no audio-only upload step.

## Limits

- **Android:** about 6 hours of foreground-service time in 24, and worker windows under 10 minutes each. A window ends the pipeline, and the next one resumes from the last finished transcription segment. An upload that was cut off starts again from its beginning.
- **iPhone:** iOS 26 and later only. The system decides whether to run the task and may end it.
- **Speed:** the model runs on the CPU, the same one as in front, so a long recording takes a while. Locked, the phone may run it slower.
- **After a restart:** nothing runs before the first unlock. The phone's data is not readable until then, on both platforms.

## Settings

Settings › While the phone is locked:

- **Transcribe and upload** is on by default. Off means nothing runs after Stop until you open the app, and no card stays behind.
- **Only while charging** is off by default. When on, nothing runs while the phone is locked until it is plugged in. Opening the app still syncs.
- **Lock-screen card** (Android) or **Live Activities** (iPhone) is a read-only row that says whether the system lets us show it.

ScribeWorks asks for notification permission the first time you record. When it's off, the Record screen shows a banner, and recording still works.

## What the lock screen never shows

No card, notification, widget or system card shows a recording's title, a person's name or any transcript text. Only the stage, counts, a percentage and times appear. Android's notification is public, so its buttons stay when you hide lock-screen content.

## Setup for Joel: the App Group

The iPhone widgets and the app share data through an App Group, `group.app.scribeworks.mobile`. Do this once before the first iOS build with this Feature:

1. In the Apple developer portal, create the App Group `group.app.scribeworks.mobile`.
2. Add the group to the app's identifier (`app.scribeworks.mobile`) and to the widget extension's identifier, under App Groups in each.
3. Refresh the credentials in EAS: `npx eas-cli credentials --platform ios`, and let it regenerate the provisioning profiles for both targets.
4. Run one `eas build --platform ios` and check that it signs both targets.

`docs/lock-screen-card.md` has the earlier widget setup and `docs/mobile-release.md` the one-time Apple setup. A signing error about a missing profile or entitlement is this step, not a code fault.

## Device-check script

Run the Android part on the S25 Ultra and the iPhone parts on a TestFlight build. Turn on a secure lock (PIN or biometrics) first. Each step says what you should see. Write down any step that differs, with the phone model and OS version.

### Android (S25 Ultra)

1. Record for 2 minutes, lock the phone, then tap Stop on the lock-screen card. Expected: the same card shows `Transcribing NN%`, then `Uploading`, then `Synced` for about a minute, then goes away with no sound.
2. Turn Wi-Fi off, and leave "Use mobile data" off in the app. Record, stop and lock. Expected: the card may show `Transcribing` first, then reads `1 waiting for Wi-Fi` with a **Use mobile data** button. Tap it while locked. Expected: the recording uploads, and the setting stays off.
3. Make a recording wait for a reason other than Wi-Fi, such as the server being off. Expected: the card shows **Try again**. Turn the server on and tap it while locked. Expected: the recording uploads.
4. Record, stop, and swipe the app away from Recents while a recording waits for Wi-Fi. Turn Wi-Fi on while the phone is locked. Expected: it uploads within a few minutes. This is a worker window starting from cold.
5. Turn off Settings › While the phone is locked › Transcribe and upload, then record and stop. Expected: nothing runs until you open the app, and no card stays behind.
6. With the battery below 20% and not charging, record and stop. Expected: the card says `Paused · battery NN%`. Plug in. Expected: it carries on while locked.

### iPhone, iOS 26 and later (TestFlight)

1. Record for 2 minutes, tap Stop in the app, and lock the phone at once. Expected: the system card shows `Transcribing` with a percentage, then `Uploading`, then ends. The recording is on the server.
2. Record and tap Stop on the Live Activity while locked. Expected: the same as step 1. If it doesn't, say what you saw. This is unconfirmed.
3. Record, stop and lock the phone as in step 1, and while the system card shows, tap its ×. Expected: the work stops, and it finishes when you open the app.
4. Add both lock-screen widgets. Expected: they show `N to sync`, then the time of the last sync. Restart the phone. Expected: they show placeholders until the first unlock.
5. Record for about 30 minutes, stop, and lock the phone straight away. Expected: transcription, then upload, finish while the phone is locked. The upload starts after 10 or more minutes locked, so this shows the signed-in session can be read while locked.

### iPhone, iOS 17 to 25

1. Record, tap Stop, then lock the phone. Expected: nothing syncs while it's locked, and the Live Activity says `Saved · syncs when you open ScribeWorks`.
2. Open ScribeWorks. Expected: the recording transcribes and uploads.

## When something fails

Send the step number, the platform and OS version, and a screenshot of the lock screen to the Feature, SCR-560 in ShipLean.
