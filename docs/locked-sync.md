# Locked sync

After you stop a recording, ScribeWorks can carry on while the phone stays locked: it transcribes on the phone and uploads the result to your server. This page says what happens on each platform, what limits apply, which settings control it, and has the device-check script for Android testers and TestFlight testers (iPhone). The card while recording is in `docs/lock-screen-card.md`.

Agents prove only that both platforms compile in CI. The device checks below happen after merge, by Android testers and by TestFlight testers on iPhone (D11).

## What happens after Stop

One card on the lock screen follows a recording from Record to Synced. The words, counts and percentages come from the app's JavaScript, and the native side only shows them.

### Android

- The same notification carries on after Stop. At the hand-over it reads `Saving…` until the app's JavaScript sends its first words. Then the title reads `Transcribing 42%` with `1 of 2 · then uploads to <your server>` under it and a progress bar (the first number counts the recordings still waiting, so one recording reads `1 of 1`), then `Uploading` with `1 of 2 · to <your server>`, then `Synced` with `Goes away in a minute.`. `Synced` stays for about a minute and goes away with no sound or vibration. The words come from the app (`src/lockedSync/presenter.ts`). The native side shows them as given and draws the bar.
- The card is public (SCR-572 D1). Its words and buttons show even when the phone hides lock-screen content. It never holds a title, a name or transcript text.
- The work runs in a foreground service of type `dataSync`. Android gives that type a budget of about 6 hours in 24. When it runs out, the card reads `Paused` with `Carries on later` under it and no button. A window about an hour later, or opening the app, resumes the work. You can't force this in a test, since the budget is 6 hours of service time. If you see that card, the budget ran out. It is not a fault. One case does not show it (D21, see Known gaps).
- When the work has to wait, the service stops and the card becomes a silent one you can swipe away. The waits and their words:
    - `1 waiting for Wi-Fi` with `Transcribed. Uploads when you're on Wi-Fi.` and a **Use mobile data** button. Tapping it sends the recordings waiting at that moment, once. The setting stays as it was, and the choice isn't stored.
    - `Couldn't reach <your server>` with `Will try again.` and a **Try again** button.
    - `Waiting for approval` with `Carries on once the server approves it.`, no button, and a window about an hour later.
    - `Sign in to upload` with `Opens ScribeWorks to sign in.`, no button and no window.
- A WorkManager worker watches for what the wait needs (Wi-Fi, any network, charging, or a delay). When it holds, the worker starts the app's JavaScript with no screen, even if you swiped the app away, and runs the pipeline for up to about 9 minutes. Opening the app also resumes the work.
- **A window that got nothing done (SCR-885).** The next one waits 1 minute, then 2, 4 and so on, up to an hour (`src/lockedSync/windowWork.ts`). This covers every reason for waiting. Android can report a network or a charger while the work still can't go on, for example when the server refuses a recording, and without the wait the windows would follow each other all day. If a window got a recording further than before, the next one opens as soon as Android sees what it waits for. Opening the app or tapping the card's button starts the waits over at 1 minute.
- While a worker window runs there is no foreground service behind the card. The card still updates, but it can be swiped away, and the next update puts it back, silently. Tapping a button during a worker window doesn't remove the card. It stays, or reads `Saving…` until the next update.
- **A window that ends with work left (SCR-784).** When a window closes at its 9 minute limit, or WorkManager stops it early (for example because the phone was unplugged), and the presenter still says there is work, the app schedules the next window 60 seconds later (`LIMIT_RESCHEDULE_MS` in `src/lockedSync/host.ts`). This is Android only. It doesn't happen after `done`, `budget` or `stopped` closes. It also doesn't happen when the presenter already asked for a window of its own (Wi-Fi, charging, a delay). So a 30 minute transcription carries on across windows with about a minute's gap each time, without you opening the app. The card says `Transcribing` again when the next window starts.
- A phone below 20% battery that isn't charging shows `Paused · battery NN%` with `Carries on above 20% or when charging.`, and a charging window starts when you plug in. A hot phone (Android thermal status Severe) pauses and resumes from the last finished chunk. The card then reads `Paused · phone hot` with `1 of 2 at 42%. Carries on when it cools down.` and keeps its bar.
- **Only while charging (SCR-580).** With that setting on and the phone unplugged, the card is a silent one you can swipe away: `Waits for charging` with `Carries on when you plug in.` and no button. Plugging in opens a worker window that starts the work. Android only.

### iPhone, iOS 26 and later

- Stop ends our Live Activity, and the system's progress card takes over. It shows `Saving…` at the hand-over, then `Transcribing` with `ScribeWorks · 1 of 2 · then uploads` and a progress bar, then `Uploading` with `ScribeWorks · 1 of 2`. Only one card is ever on screen. The title has no percent on iPhone. The system draws the bar.
- The work runs as a `BGContinuedProcessingTask`. The app asks for it at Stop, and when the app leaves the front with transcription or upload left. The system can refuse, and then the Live Activity keeps `Saved · syncs when you open ScribeWorks` for 15 minutes and the recording syncs when you open the app. If the app asks for it when you leave the front, a refusal shows nothing.
- The app also asks when the app only goes inactive: Control Center, Notification Center, a call or the app switcher. The system card can then appear with the app still on screen. This is accepted (D16).
- While transcribing, the system card's bar never goes back down, so after the first recording it can sit full while the next one transcribes. At `Uploading` it starts again from empty and stays empty, because uploads report no progress.
- Uploads are ordinary requests inside that task. The task's progress covers both transcribing and uploading.
- The × on the system card stops the work. The rest syncs when you open the app. iOS gives no way to tell × from the system ending the task, so the app treats both the same (`expired`).
- A hot phone (thermal state Serious) pauses and resumes from the last finished chunk. The 20% battery rule applies here too.
- Two lock-screen widgets show counts and a time, never a title. The rectangular one reads `ScribeWorks`, `N to sync` and `synced HH:MM`, or `All synced · HH:MM`. When the sync is waiting, the headline says why instead of `ScribeWorks`: `Wi-Fi wait`, `Can't reach server`, `Needs charging`, `Sign in to upload`, `Waiting for approval` or `Paused`, with `N to sync · synced HH:MM` under it. The round one shows the number, or a check mark. When the app has no file to read, which is before the first unlock after a restart, they say `Unlock once to see status` (round: a dash and `locked`). They never show an old number. Tapping a widget opens the app.

### iPhone, iOS 17 to 25

Nothing runs while the phone is locked. The recording transcribes and uploads the next time you open ScribeWorks. The Live Activity says `Saved · syncs when you open ScribeWorks`. There is no audio-only upload step.

## Limits

- **Android:** about 6 hours of foreground-service time in 24, and worker windows under 10 minutes each. A window ends the pipeline, and the next one resumes from the last finished transcription segment (60 seconds later when work is left, see above). An upload that was cut off starts again from its beginning.
- **iPhone:** iOS 26 and later only. The system decides whether to run the task and may end it.
- **Stalled upload (Android):** after two retry windows in a row end with no progress, Android stops retrying until you open the app or tap the button on the card. This stops a dead server or a too-big upload from re-sending the same bytes all day.
- **Wi-Fi or a charger that comes late (Android):** after several windows that got nothing done, the next can be up to an hour away even if you join Wi-Fi or plug in sooner. Opening the app starts the work at once.
- **Speed:** the model runs on the CPU, the same one as in front, so a long recording takes a while. Locked, the phone may run it slower.
- **After a restart:** nothing runs before the first unlock. The phone's data is not readable until then, on both platforms.

## Known gaps

These are built this way for now. Don't report them as faults.

- **D21 / SCR-777, Android:** if the 6 hour budget is already used up when a Stop hands over (or the card's button starts the service), Android refuses `startForeground`. The card is cleared and the recording is saved as pending. It syncs at the next worker window or when you open the app. The `Paused` / `Carries on later` card does not show in this one case, because the native side has no way to tell the app.
- **SCR-785, iPhone:** the Stop hand-over asks for the system task even when Settings › Processing & upload › While the phone is locked is off or nothing is left to do. With the setting off, an iOS 26 Stop ends the Live Activity at once and shows a `Saving…` system card, which closes as soon as the app sees the setting is off (at once while the app is running). You never see `Saved`. The same happens when Only while charging is on and the phone isn't charging.
- **SCR-705:** an upload in flight is not cancelled when its window closes. The request is abandoned and may still finish. This is safe to repeat. The server ignores a second create with the same recording id, and the audio file is written once per recording. Two creates at the very same moment can return an error to the phone, and the retry then succeeds.

## Settings

Settings › Processing & upload has these rows:

- **While the phone is locked** ("Transcribe and upload without unlocking") is on by default. Off means nothing runs after Stop until you open the app, and no card stays behind.
- **Only while charging** ("Saves battery; waits for a charger") is off by default. When on, locked sync runs only if the phone is charging. On Android, if it is unplugged the card reads `Waits for charging` and plugging in starts the work. On iPhone nothing is scheduled, and the recording syncs when you open the app.
- **Start while recording** (Settings › Processing & upload, off by default) is the head start in `docs/process-while-recording.md`. It obeys **Only while charging**, the 20% battery rule and the heat pause. It obeys **While the phone is locked** on Android: with that off, Android does the early work only while the app is on the screen. On iPhone it ignores **While the phone is locked** and never works in the background. It ignores **Upload audio** and **Use mobile data**, because it uploads nothing.
- **Lock-screen card** is in Settings › Recording. It is a read-only row that says whether the system lets us show it: Notifications on Android, Live Activities on iPhone. Tap it to open the system setting.

ScribeWorks asks for notification permission the first time you record. When it's off, the Record screen shows a banner, and recording still works.

## What the lock screen never shows

No card, notification, widget or system card shows a recording's title, a person's name or any transcript text. Only the stage, counts, a percentage and times appear. Android's notification is public, so its words and buttons stay when you hide lock-screen content.

## Setup: the App Group (SCR-730)

The iPhone widgets and the app share data through an App Group, `group.app.scribeworks.mobile`. Do this once before the first iOS build with this Feature:

1. In the Apple developer portal, create the App Group `group.app.scribeworks.mobile`.
2. Add the group to the app's identifier (`app.scribeworks.mobile`) and to the widget extension's identifier, under App Groups in each.
3. Refresh the credentials in EAS: `npx eas-cli credentials --platform ios`, and let it regenerate the provisioning profiles for both targets.
4. Run one `eas build --platform ios` and check that it signs both targets.

`docs/lock-screen-card.md` has the earlier widget setup and `docs/mobile-release.md` the one-time Apple setup. A signing error about a missing profile or entitlement is this step, not a code fault.

## Device-check script

Run the Android part on a Samsung phone and the iPhone parts on a TestFlight build. Turn on a secure lock (PIN or biometrics) first. Each step says what you should see. Write down any step that differs, with the phone model and OS version. Each step names a ShipLean key in brackets. Report on that item, or on SCR-560 if you can't tell which.

### Android (Samsung phone)

1. [SCR-762] Record for 2 minutes, lock the phone, then tap Stop on the lock-screen card. Expected: the same card shows `Saving…`, then `Transcribing NN%` with `1 of 1 · then uploads to <your server>`, then `Uploading`, then `Synced` for about a minute, then goes away with no sound. With one recording the count reads `1 of 1`. Hide lock-screen content in the system settings and repeat. Expected: the card still shows its words (the buttons are checked on the waiting cards in steps 2 and 3, also with content hidden).
2. [SCR-762] Turn Wi-Fi off, and leave "Use mobile data" off in the app. Record, stop and lock. Expected: the card may show `Transcribing` first, then reads `1 waiting for Wi-Fi` with a **Use mobile data** button. Tap it while locked. Expected: the recording uploads, and the setting stays off.
3. [SCR-762] Turn the server off, then record, stop and lock. Expected: the card reads `Uploading` for about 5 to 10 minutes while the app tries, then `Couldn't reach <your server>` with **Try again**. Within a minute or so it starts trying again by itself, and the card goes back to `Uploading`. When you see Try again, turn the server on and tap it while locked. Expected: the card may read `Syncing…` for a moment, then the recording uploads.
4. [SCR-766] Record, stop, and swipe the app away from Recents while a recording waits for Wi-Fi. Turn Wi-Fi on while the phone is locked. Expected: it uploads within a few minutes. This is a worker window starting with the app closed. Look at the lock screen while it runs. Expected: the card updates (`Uploading`), and you can swipe it away. [SCR-779] If you tap a button during the window, the card must not vanish. It stays, or reads `Saving…` until the next update.
5. [SCR-703] Turn the server off, record, stop and lock. Wait for `Couldn't reach <your server>` (about 5 to 10 minutes, `Uploading` until then), then swipe the app away. Turn the server on, and don't touch the phone. Expected: within about 10 minutes (one retry round) the failed upload is tried again and the recording uploads, with no tap and the app never opened. This shows the app counts as "in the background" when it starts with no screen. If it only uploads after you tap **Try again** or open the app, say so.
6. [SCR-560] Turn off Settings › Processing & upload › While the phone is locked, then record and stop. Expected: nothing runs until you open the app, and no card stays behind.
7. [SCR-560] With the battery below 20% and not charging, record and stop. Expected: the card says `Paused · battery NN%`. Plug in. Expected: it carries on while locked.
8. [SCR-784] Same as step 7, but record for 30 minutes first, and keep the phone locked after you plug it in. Keep Wi-Fi or mobile data on: the next window needs a network (any network). The recording must take longer than one 9 minute window to transcribe and upload. Expected: transcription starts in a worker window. After about 9 minutes that window ends, and a new one starts about a minute later with no tap and the app closed. The card says `Transcribing` again with a higher percentage, and the recording uploads in the end. If it stops after the first window and waits until you open the app, the 60 second reschedule failed. Say so. If the recording uploads before 9 minutes have passed, the step didn't test the reschedule. Repeat it with a longer recording (60 minutes or more) and say how long the first window ran.
9. [SCR-762] The 6 hour budget card (`Paused`, `Carries on later`, no button) can't be forced. If you ever see it, note the time and say what you were doing. Don't try to reach it. A Stop that is refused because the budget is used up shows no such card (D21), only a cleared card.
10. [SCR-580] Turn on Settings › Processing & upload › Only while charging, and unplug the phone. Record, stop and lock. Expected: the card reads `Waits for charging` with `Carries on when you plug in.`, with no button, and you can swipe it away. Plug in the phone while it stays locked. Expected: within a minute or so the work starts (`Transcribing NN%`) and the recording uploads. Then turn the setting off again. On iPhone the same setting only means the recording syncs when you open the app.
11. [SCR-885] You can't force this one without a server that refuses a recording. If a recording you just stopped ends at `Upload failed` in the list, leave the phone locked for 15 minutes. Expected: the app tries again about 1, 3, 7 and 15 minutes after the first failure. With adb, `adb logcat -d | grep -c "Worker result SUCCESS.*SyncWindowWorker"` counts the tries. Hundreds means the windows are following each other again.

### iPhone, iOS 26 and later (TestFlight)

1. [SCR-772, SCR-731] **Check Stop before installing a speech model.** On a fresh install without a speech model, record a short clip and tap Stop. The app should stay open. Reopen ScribeWorks and play the saved clip. Then install a speech model, record again, tap Stop, and lock the phone at once. Check that the system progress card appears. If you see `Saved · syncs when you open ScribeWorks` instead, open the app and check that the recording syncs. Report which card you saw.
2. [SCR-786] `Continued_StopInAppThenLock`. Record for 2 minutes, tap Stop in the app, and lock the phone at once. Expected: the system card shows `Transcribing` with a bar, then `Uploading`, then ends. The recording is on the server.
3. [SCR-786] `Continued_StopFromLiveActivityLocked`. Record and tap Stop on the Live Activity while locked. Expected: the same as step 2. If it doesn't, say what you saw. This is unconfirmed: Apple may not let a locked button start the task. If it is refused, `Saved` stays and the recording syncs when you open the app.
4. [SCR-786] `Continued_RefusedResolvesFalse`. Stop a recording, and while its system card is showing, record and stop a second one. Expected: still one card, no crash, and both recordings sync, the second one in this task or when you open the app.
5. [SCR-786] `Continued_XStopsAndResumesOnOpen`. Record, stop and lock the phone as in step 2, and while the system card shows, tap its ×. Expected: the work stops, and it finishes when you open the app.
6. [SCR-786] `Continued_ExpiredEmits`. You can't force this. If the system ends the card by itself, say when and what was left. Expected: the card goes, and the rest syncs when you open the app.
7. [SCR-786] With a recording waiting and the app in front, pull down Control Center, or take a call. Expected: the system card may appear with the app still on screen. This is known (D16). Say what you see.
8. [SCR-576] Add both lock-screen widgets (`Widgets_CountAndTime`). Expected: they show `N to sync`, then the time of the last sync, and `All synced` when nothing is left. Tap one (`Widgets_TapOpensApp`). Expected: the app opens. Restart the phone and look before you unlock (`Widgets_PlaceholderBeforeFirstUnlock`). Expected: `Unlock once to see status`, never an old number.
9. [SCR-786] Record for about 30 minutes, stop, and lock the phone straight away. Expected: transcription, then upload, finish while the phone is locked. Look at the card from time to time and confirm it showed `Transcribing` for 10 minutes or more while the phone stayed locked. A fast iPhone can finish 30 minutes of audio in under 10 minutes. Then the upload would start before the 10 minute mark, and the check wouldn't show that the app can still read the signed-in session after the phone has been locked for a long time. If that happens, use a longer recording. The bar may sit full during the upload. That is known.
10. [SCR-785] Turn off Settings › Processing & upload › While the phone is locked, then record, lock the phone and tap Stop on the Live Activity. Expected today: the Live Activity ends at once, and a `Saving…` system card may flash up and closes within a second or two. You never see `Saved`. This is the known gap SCR-785. Report it only if something else happens, for example the system card stays.

### iPhone, iOS 17 to 25

1. [SCR-560] Record, tap Stop, then lock the phone. Expected: nothing syncs while it's locked, and the Live Activity says `Saved · syncs when you open ScribeWorks`.
2. [SCR-560] Open ScribeWorks. Expected: the recording transcribes and uploads.

## When something fails

Send the step number, the ShipLean key in its brackets, the platform and OS version, and a screenshot of the lock screen to that item, or to the Feature, SCR-560 in ShipLean.
