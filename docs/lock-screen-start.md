# Start a recording without unlocking

With "Start from the lock screen" turned on, one tap on a locked phone starts a recording and the phone stays locked. On Android the tap is on a Record tile in Quick Settings. On iPhone it is a ScribeWorks control on the Lock Screen, in Control Center or on the Action button, or a Siri phrase. A second tap on the same tile or control stops and saves the recording. This page says how to turn it on, how it works and what each message means. It also holds the device-check scripts for Android testers and TestFlight testers (iPhone).

Agents prove only that both platforms compile in CI (`mobile-android-build` and `mobile-ios-build`). Nobody checks a real phone before merge.

## The risk

Anyone holding your phone can start a recording. The mic dot and the recording notification always show, so a recording can't start silently. Stopping always saves. The setting is off by default.

No lock-screen surface ever shows a title, a person's name or transcript text. The tile, the control, Siri and any notification this feature adds say only "Record", "Recording", "Paused", "Unlock to record", "Unlock once to record", "Already recording" or a generic reason.

## Turning it on

Open Settings › Recording › Start from the lock screen and switch it on. A setup page opens. It shows the risk line and a readiness list: the microphone, and notifications (Android) or Live Activities (iPhone). A row that isn't ready says why and has a button to fix it.

### Android

- On Android 13 and later, tap "Add tile". Android asks "Add tile to Quick Settings?". Tap "Add tile" again.
- On older versions the button reads "How to add". Open the Quick Settings edit screen and drag the "Record" tile (ScribeWorks underneath) into the panel by hand.
- To start from the side key or a Quick Tap gesture, see "Buttons and shortcuts" below.

### iPhone (iOS 18 and later)

- Lock Screen: touch and hold the Lock Screen, tap Customise, tap the minus on a bottom button, then the plus, and pick "ScribeWorks · Record". iOS asks for a press and hold on Lock Screen buttons.
- Control Center: open edit mode and add the same control. One tap is enough there.
- Action button and Back Tap: the setup page has an Action button row that opens a guide. See "Buttons and shortcuts" below.
- Siri: say "Start a recording in ScribeWorks" or "Record with ScribeWorks". No setup is needed.
- On an older iPhone the Settings row says "Needs iOS 18" (D11).

## Buttons and shortcuts

A hardware button can start the same recording as the tile. Android phones need one extra step, because the maker's shortcut can only open an app. iPhone needs no new setup in ScribeWorks.

### Android: the Record entry

1. Open Settings › Recording › Start from the lock screen › Side key and Quick Tap. This opens the Buttons and shortcuts page.
2. Turn on "Show Record in the app list". It is off by default. This adds a second app-list entry called Record, with the ScribeWorks icon and a red dot.
3. Map your phone's shortcut to Record, using the steps for your phone below. The app shows your maker's steps first and folds the others under "Other phones". A phone from an unknown maker gets the generic steps first.
4. Lock the phone and try it. A Galaxy asks you to unlock first; see "Samsung's side key" below.

The "Open Settings" button on the page opens the Settings app on every Android phone. It doesn't jump to a maker's own page, because no such link has been checked on a device.

If microphone permission or notifications aren't allowed yet, the page shows "Finish the checks on Lock screen start first" above the steps. A missing Record tile doesn't trigger that line.

The steps below are the app's text, word for word. The Samsung steps were checked on a Galaxy S25 Ultra with One UI 9. The Pixel, Motorola and Nothing wording still needs a check on each phone.

**Samsung · Side key, double press**

1. Open **Settings** › **Advanced features** › **Side button**.
2. Turn on **Double press** and pick **Open app**.
3. Pick **Record**.

**Pixel · Quick Tap, double tap the back**

1. Open **Settings** › **System** › **Gestures** › **Quick Tap to start actions**.
2. Turn it on and pick **Open app**.
3. Pick **Record**.

**Motorola · Quick Launch, double tap the back**

1. Open **Settings** › **Gestures** › **Quick Launch**.
2. Turn it on and pick **Open an app**.
3. Pick **Record**.

**Nothing · Essential Key**

1. Open **Settings** › **Essential Key**.
2. Pick **Open an app**.
3. Pick **Record**.

**Other Android phones**

If your phone has a button or gesture that opens an app, pick **Record**.

The Samsung guide ends with "On a locked phone, Samsung asks you to unlock first. The Record tile starts without unlocking." The others end with "Then lock the phone and try it."

### Samsung's side key

On a locked Galaxy, One UI holds back any app the side key opens until the phone is unlocked. Double-press the key, unlock, and the recording starts. An app can't change this. To record without unlocking, use the Quick Settings tile. On an unlocked phone a double press starts the recording straight away, and another one stops it.

One UI's app picker lists one entry per app. While "Show Record in the app list" is on, Record takes the place of ScribeWorks there. If the side key already opens ScribeWorks, Record is greyed out: pick any other app, go back in and pick Record.

### What Record does

Opening Record does what the tile does.

- A locked phone stays locked, except from a Galaxy's side key, which asks for the unlock first. One vibration on start (D6).
- Opening Record again while recording stops and saves it, with two vibrations (D7).
- On an unlocked phone it starts silently. The app doesn't open (D6).
- The recording gets the Lock screen tag (D10).
- With "Start from the lock screen" off, Record asks to unlock and then starts (S17).
- Before the first unlock after a restart, nothing records (S20).

Turning "Show Record in the app list" off removes Record from the app list straight away. What the phone's shortcut does after that isn't confirmed (S19). A Galaxy may fall back to its own setting, usually Quick launch camera. That is a device check.

### Android: the risk of Record

Record is exported so the maker's shortcut can open it. That also means another app on screen could open it. The limits (D9):

- Record exists only while the switch is on.
- It records without an unlock only while "Start from the lock screen" is on.
- The mic dot, the notification and the vibration always happen.

### iPhone: Action button and Back Tap

The Action button row on the setup page opens a guide. The Action button part shows only on iPhones that have one (iPhone 15 Pro and later). Other iPhones get one line, "This iPhone has no Action button. Back Tap works on any iPhone.", and then the Back Tap steps.

**Action button, above the volume buttons**

1. Open **Settings** › **Action button**.
2. Swipe to **Controls** and tap **Choose a Control**.
3. Pick **ScribeWorks · Record**.

Or swipe to **Shortcut** and pick **Start a recording in ScribeWorks**.

**Back Tap**

1. Open **Settings** › **Accessibility** › **Touch** › **Back Tap**.
2. Pick **Double Tap**, then **Start a recording in ScribeWorks**.

We haven't checked Back Tap on a locked iPhone yet. It may ask for Face ID first.

### Not supported

- Volume keys, Bluetooth shutter remotes and headset buttons. They would need an Accessibility service.
- Samsung's lock-screen shortcuts (the two bottom corners). One UI asks for the PIN before it opens Record there, whatever the app's settings say. Only apps Samsung allows can skip that. The Quick Settings tile doesn't ask.
- The S Pen. Recent Galaxy S Ultra S Pens have no Bluetooth.
- Camera Control and the XCover key.

## How it works

### Android

The tile opens a start screen for a moment. The screen is marked `showWhenLocked`, isn't exported and shows nothing. It starts the recorder foreground service (type microphone) and closes. From Android 14 the microphone can only start from a visible screen, a notification tap or a widget tap, so the tile never starts the mic itself. `showWhenLocked` is never set on the main app screen. Android 17 would also allow a direct start from the tile, but the start screen is the path on 14 to 16 and works on 17 too.

### iPhone

The control and the Siri phrase run an intent in the app's own process. Apple doesn't say whether the audio session can start on a locked iPhone without Face ID, and forum reports say it can fail. So the intent tries the locked start first. If the audio session or recorder refuses, it asks to continue in the foreground: iOS shows "Unlock to record", asks for Face ID, then starts (D6, D9). There is no build-time switch. The first iPhone check below records which path a real phone takes.

### Setting off, vibrations and the tag

- **Setting off (D2).** The tile and the control can stay on the panel after the setting is turned off. Using them, or Siri, asks to unlock (Face ID on iPhone) and then starts recording. The tile's second line says "Unlock to record".
- **Vibrations (D3).** One short vibration on start and two on stop, from the tile and the control. No sound.
- **Running recording (D1).** The tile or control shows "Recording" and the time. A tap stops and saves, also for a recording started in the app. Paused shows "Paused" and the time.
- **Lock screen tag (D5, D10).** A recording started from the Android tile, the iPhone control, Siri or the Action button gets a small "Lock screen" tag on the list row and in the details, on the phone and the web. It counts whether or not the phone was locked at the tap. The server stores how the recording started.
- **Space (D12).** A locked start refuses under 200 MB free. The in-app Record button has no such check.
- **Not included (D4).** No "Ready to record" notification and no home-screen widget.

### States

| State                                       | What happens                                                                                                                                      | What the person sees                                                                                                                                                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S9 Setting off, tile or control used        | Asks to unlock (Face ID on iPhone), then starts.                                                                                                  | "Unlock to record", and "Turn on 'Start from the lock screen' in ScribeWorks to skip this."                                                                                                                                                       |
| S10 Before the first unlock after a restart | Storage is locked, so nothing is recorded. The iPhone control and Siri answer the same way.                                                       | "Unlock once to record", and "Needed after the phone restarts."                                                                                                                                                                                   |
| S11 Microphone busy                         | A call or another app has the mic. No recording starts, and ScribeWorks doesn't retry. The tile goes back to Record.                              | A notification: "Couldn't start recording. The microphone is in use by a call."                                                                                                                                                                   |
| S12 Microphone permission taken away        | No recording starts. The setup page shows the Microphone row as not ready.                                                                        | A notification: "Microphone not allowed. Open ScribeWorks to allow it."                                                                                                                                                                           |
| S13 Already recording                       | One recording at a time. A tap on the tile or control stops and saves it.                                                                         | The tile shows "Recording" and the time. Siri's "Start a recording" replies "Already recording".                                                                                                                                                  |
| S14 Notifications off (Android)             | The recording couldn't show on the lock screen, so a locked start is refused.                                                                     | The tile shows "Unlock to record". The setup page marks Notifications as not ready, with a fix button.                                                                                                                                            |
| S15 Not enough space                        | A locked start is refused under 200 MB free.                                                                                                      | "Not enough space to record"                                                                                                                                                                                                                      |
| S16 Signed out or offline                   | Recording doesn't need the server, so a locked start works the same. Transcription and upload wait as usual.                                      | Nothing different.                                                                                                                                                                                                                                |
| S17 Record opened, lock-screen setting off  | Record stays in the app list. The phone asks to unlock, then recording starts. Nothing starts while it stays locked.                              | The unlock request, then the recording.                                                                                                                                                                                                           |
| S18 Record opened while recording           | Stops and saves the recording, wherever it started. Nothing opens on screen. To pause, use the card.                                              | Two short vibrations, and the card goes away.                                                                                                                                                                                                     |
| S19 Record turned off                       | Record leaves the app list at once. A shortcut that pointed at it has no app to open. What a shortcut does once Record is gone is a device check. | The app says: "Record is no longer in the app list. Your side key goes back to Samsung's setting, usually Quick launch camera. Pick another app in Settings › Side button if you want." (the Galaxy fallback is the app's wording, not confirmed) |
| S20 Before the first unlock after a restart | Same as S10. Storage is locked, so Record can't start. Nothing is recorded.                                                                       | Nothing recorded.                                                                                                                                                                                                                                 |
| S21 Phone already unlocked                  | The recording starts. The app doesn't open and what was on screen stays there.                                                                    | One vibration, the notification and the mic dot. Tap the notification to see the recording.                                                                                                                                                       |
| S22 Phone maker not recognised              | The guide's first group is "On this phone". Every named maker stays under "Other phones".                                                         | "If your phone has a button or gesture that opens an app, pick Record."                                                                                                                                                                           |
| S23 Not ready                               | The refusals of S11, S12, S14 and S15, with the same notifications.                                                                               | "Finish the checks on Lock screen start first" above the steps, while microphone or notifications aren't allowed.                                                                                                                                 |

## Device checks

Turn on a secure lock (PIN or biometrics) first, since the lock screen is the point. Each step lists what you should see. Write down any step that differs, with the phone model and OS version. Post results on SCR-558 in ShipLean.

Some wording comes from the system or from native code, so check it as you go: the Siri reply, the S11 and S12 notification text, and the iPhone dialog text. Say what you actually saw.

### Android (Samsung phone, release or dev build)

1. Add the tile. Open the setup page and tap "Add tile", or add "Record" by hand from the Quick Settings edit screen. Expected: the page's Record tile row turns to a tick, and "Record" with ScribeWorks underneath is in the panel.
2. Switch the setting on, lock the phone, swipe down twice and tap Record. Expected: one short vibration, the SCR-556 card shows "Recording" with a ticking time, the phone stays locked, and nothing flashes on screen for more than a moment.
3. Pull the panel down again while recording. Expected: the tile is on and shows "Recording" and the time.
4. Tap the tile again. Expected: two vibrations, and the recording stops and saves. Unlock and open ScribeWorks. Expected: the list shows the recording with a "Lock screen" tag, and its details show the tag too. Open the web app. Expected: the same tag on the row and in the details.
5. Switch the setting off, lock the phone and tap the tile. Expected: "Unlock to record" on the tile and a request to unlock. Unlock. Expected: recording starts.
6. Switch the setting on, restart the phone and don't unlock it. Tap the tile. Expected: "Unlock once to record", and nothing is recorded.
7. Turn notifications off for ScribeWorks in system settings, then lock and tap the tile. Expected: the start is refused with "Unlock to record". Open the setup page. Expected: Notifications is marked not ready, with a fix button. Turn notifications back on.
8. Take the microphone permission away in system settings, then lock and tap the tile. Expected: the S12 notice, "Microphone not allowed". Give the permission back.
9. Call the phone from another phone and answer, then tap the tile. Expected: the S11 notice, "Couldn't start recording", and the tile goes back to Record. End the call.
10. Start a recording inside the app, lock the phone and open the panel. Expected: the tile shows "Recording" and the time (D1). Tap it. Expected: two vibrations, and the recording saves.
11. Record 3 seconds from the tile, unlock and check the length in the list. Expected: a real length, not 0:00.
12. Open Settings › Recording › Start from the lock screen › Side key and Quick Tap and turn on "Show Record in the app list". Expected: Record, with the red-dot icon, is in the app list. Write down where it sorts, since it may not sit right next to ScribeWorks.
13. Map Settings › Advanced features › Side button › Double press › Open app to Record. Write down the exact menu wording you see. Switch the lock-screen setting on, lock the phone and double-press the side key. Expected: One UI asks to unlock. Unlock. Expected: one vibration, and the card shows "Recording". Double-press again. Expected: two vibrations, and the recording saves with the Lock screen tag.
14. Switch the lock-screen setting off, lock the phone and double-press. Expected: it asks to unlock, then starts (S17). Stop and save the recording, then switch the setting back on.
15. Unlock the phone and double-press. Expected: one vibration and the notification. The app doesn't open.
16. Turn "Show Record in the app list" off, then double-press. Write down what the Galaxy does (S19 is unconfirmed).
17. Turn Record back on, restart the phone and double-press before the first unlock. Expected: nothing records. Write down what the phone shows: Record may not be offered at all, or Android may ask to unlock.
18. If you have a Pixel, Motorola or Nothing phone, follow its steps in the app and note any wording that differs.
19. On a Galaxy, tap "Open Settings" on the Buttons and shortcuts page. Expected: the Settings app opens.

### iPhone (TestFlight testers, iOS 18 or later)

1. **The locked-start spike.** Switch the setting on. Add the ScribeWorks control to the Lock Screen (see the steps above). Lock the iPhone, press and hold the control, and write down which of these happened:
    - (a) It recorded with no Face ID.
    - (b) Face ID was asked, then it recorded.
    - (c) Nothing happened, or an error showed.

    Post the answer, the iPhone model and the iOS version on SCR-558. (a) and (b) are both acceptable (D6, D9). Only (c) is a fault.

2. After (a) or (b), look at the Lock Screen. Expected: the SCR-556 Live Activity shows "Recording" with a ticking time, the orange mic dot shows, and you felt one short vibration. The control now shows "Recording".
3. Press the control again. Expected: two vibrations, and the recording stops and saves. Unlock and open ScribeWorks. Expected: the list shows the recording with a "Lock screen" tag. The web shows it too.
4. Open Control Center while locked, with the control added. Expected: one tap starts a recording and another stops it.
5. If you have an iPhone with an Action button, set it to the ScribeWorks control and press it while locked. Expected: the same as step 1.
6. While locked, say "Start a recording in ScribeWorks" to Siri. Expected: a short reply such as "Recording. Stop it from the Lock Screen." The recording runs. Say "Record with ScribeWorks" and check it works too.
7. While a recording runs, ask Siri again. Expected: "Already recording", and no second recording.
8. Switch the setting off, lock the iPhone and use the control. Expected: "Unlock to record", Face ID, then a recording starts.
9. Restart the iPhone and don't unlock it. Use the control. Expected: "Unlock once to record", and nothing is recorded.
10. On an iPhone with iOS 17 or earlier, if you have one, open Settings › Recording. Expected: the row says "Needs iOS 18".
11. On an iPhone with an Action button, open the Action button guide from the setup page. Expected: the Action button part shows. On an iPhone without one, expected: one line, and then Back Tap.
12. Make sure "Start from the lock screen" is on again and no recording is running. On an iPhone with an Action button, follow the guide's steps, lock the iPhone and press the Action button. Expected: the same as step 1 (a recording starts and the control shows "Recording"). Say whether step 5 already covered it.
13. Set Back Tap › Double Tap to "Start a recording in ScribeWorks", lock the iPhone and double-tap the back. Write down which happened: (a) it recorded with no Face ID, (b) it asked for Face ID, then recorded, (c) nothing.

## When something fails

Send the step number, the platform and OS version, and a screenshot of the lock screen to the Feature, SCR-558 in ShipLean. If a recording shows 0:00 or appears twice, also say whether the app was running when you stopped it.
