# Processing while recording

Today the phone starts on a recording after you press Stop. With **Start while recording** on, it does part of that work during the recording. This page covers what happens while you record and after Stop, the extra audio copy, when the early work runs, how Android and iPhone differ, what stays on the phone and what is missing. It ends with the device-check script for testers. The lock-screen side of the work after Stop is in `docs/locked-sync.md`, and the speaker finder is in `docs/speakers-on-phone.md`.

**The switch is off by default and has not been checked on a phone yet.** Everything below describes the code. Nothing here was measured on a phone. The only timing in this page is from a laptop: with Parakeet, an hour of audio takes about 6 minutes after Stop today. The device checks below decide whether the switch ships on. We call the early work the head start.

## What happens, in order

While you record:

1. The recorder writes its normal m4a, as always. It can't be opened until Stop.
2. Next to it, a second recorder writes a readable copy of the same audio (see The readable copy).
3. Each time another 30 seconds of the copy can be read, the app is told. When 5 minutes are ready, it finds the speakers in them (one window of 5 minutes). When the window is saved, it transcribes those 5 minutes, cut at the speaker turns.
4. Each result is saved on the phone as it is made, in one file per recording. Nothing shows on screen and nothing is uploaded.
5. Work for the next 5 minutes starts when they are ready. One job runs at a time, so the speaker finder and the speech model never compete.

When you press Stop:

1. The copy is closed and its length is compared with the finished m4a. If they are more than 500 ms apart, the copy ends as `drifted` and the head start is thrown away.
2. The recording is saved. The copy is deleted, because the m4a is the recording. No new early job starts after Stop. A speaker window that is running at Stop finishes first, and Finding speakers after Stop waits for it. Stop itself waits at most 500 ms, for the copy and its length check. A transcription job stops after the phrase it is on.
3. **Finding speakers** takes the saved windows, then finds the rest in the usual 10 minute windows. The two lengths mix: 5 minute windows from the recording, then 10 minute ones. The join over all windows is the usual one, with the fold (see `docs/speakers-on-phone.md`). While recording, the join leaves out the fold, so a person with little speech isn't merged into somebody else before their lines are decoded. It does keep similar voices apart, as the usual join does, so two people who both talk for a while in one window get their own names. For GigaSpeech 2 Thai and Parakeet the phone also makes a second join without that rule, again without the fold, and cuts there (see **Where the audio is cut** in `docs/speakers-on-phone.md`). The work after Stop does the same for the rest of the recording.
4. **Transcribing** uses the saved pieces and decodes the recording from the switch-over point to the end (see Where the switch-over falls). Every piece goes through the same steps after decoding as any other line.
5. Upload, clean-up and the summary follow as they do today.

The progress bar goes by time covered, so a run can start part of the way along it.

## The readable copy

- What it is: A plain WAV file: 16-bit mono at 16 kHz. It is about 115 MB an hour.
- Where it is. In the app's own `live` folder, named by the recording's id, next to a small JSON file with the start time. The app's backup excludes it on iPhone.
- Why. The recorder's m4a can't be read before Stop. The copy can, from the first 30 seconds on.
- Time. The copy follows the main recording's clock: position 0 is the moment the main recorder was running, and pauses are not in it. Where the copy's microphone starts late, or after a pause, the gap is filled with silence. The copy is within 300 ms of the m4a.
- It never touches the recording. The copy starts after the main recorder runs. If anything goes wrong with the copy, it ends and the recording carries on.
- When it is deleted. After Stop, once the recording is saved. On discard, before the app shows idle. If it ended early, at once.
- Space. Under 500 MB free at the start: no copy. Under 200 MB free while recording: the copy ends.

### How a copy can end

| Ending                                                                                       | What happens                                                                                                                                                                                                                             | Heading to read                  |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Finished with Stop                                                                           | The copy is closed, its length is checked, and the recording is saved. The copy is deleted. The head start is used.                                                                                                                      | What happens, in order           |
| `drifted`                                                                                    | At Stop the copy and the m4a are more than 500 ms apart, or the check isn't done within 500 ms. The copy and the head start are deleted and the recording is processed as today. It is told before the recording is reported as stopped. | How a copy can end               |
| `failed`                                                                                     | The copy's microphone or file failed. On iPhone this also covers a queue that gets into trouble again after its one restart, and a reset of the media services. It is deleted and the recording carries on.                              | How a copy can end               |
| `silent`                                                                                     | The system silenced one of the two captures and not the other. The copy ends so the main recording keeps the microphone: at once on Android, after about 2 to 3 seconds on iPhone.                                                       | Android and iPhone               |
| `noSpace`                                                                                    | Under 200 MB free while recording.                                                                                                                                                                                                       | The readable copy                |
| Discard                                                                                      | The copy is deleted before the app shows idle.                                                                                                                                                                                           | What happens, in order           |
| Stop or discard before the microphone opened                                                 | The copy never opens it.                                                                                                                                                                                                                 | The readable copy                |
| Switch off, under 500 MB free at the start, Android 9 or older, or a phone that can't run it | No copy is made. The copy needs Android 10 (API 29) or later.                                                                                                                                                                            | When it runs and when it doesn't |
| The app is killed                                                                            | The copy stays and becomes the recording (see After a kill).                                                                                                                                                                             | After a kill                     |

Every ending except the first leaves the recording itself whole and unchanged. A head start is never counted as a try and never shows an error. The app shows nothing when a copy ends, but it writes one log line with the recording's id and the reason, for example `Head start copy of <id> ended: drifted`. On Android, read it with `adb logcat -s ReactNativeJS`. Without the log, a tester sees only that the transcript took as long as with the switch off.

## After a kill

Today a killed app loses the recording in progress. With a copy, the copy becomes the recording.

- The next time the app starts, it looks for copies that no saved recording and no pending stop holds. A copy under 1 second, or whose recording is saved already, is deleted.
- Any other copy is made an ordinary pending stop: its start time and how it was started come from the JSON file. The file is repaired and moved to the recordings folder as `<id>.wav`, and the broken m4a is deleted.
- The recording is then saved like any other. It has the usual title for its start time and no bookmarks.
- **A recovered recording is a WAV, not an m4a.** It is about 115 MB an hour, so it is much bigger.
- A recovered recording keeps its head start. The WAV is the copy itself, so the times of the early work fit it exactly, and the rest is done after Stop as for any other recording. This also holds when the kill came in the middle of the recovery and the next start finished it.
- On iPhone, what a stopping queue hands back at Stop is no longer written, so the copy ends up to about 100 ms earlier than the m4a. That is inside the 500 ms limit but uses some of it. How close the two are on a real phone is not measured.
- A kill between Stop and the check of the copy's length throws the head start of the m4a away: the copy may have drifted from the file, so the recording is processed in full after Stop, as today. The same happens, only slower, when a stop made while no part of the app was running is found at the next start.
- If the app is killed right at Stop, the recording is kept and only takes longer to process.
- If the kill came between the two steps of the recovery, the next start finishes the move. A recording that was saved is never recovered a second time.

## When it runs and when it doesn't

The early work runs only when all of these are true. They are checked before each job, again once the job has its turn, and after every piece.

1. The switch is on. Settings › Processing & upload › Start while recording.
2. The model allows it. Parakeet, SenseVoice and GigaSpeech 2 Thai do. Whisper doesn't: it may not keep up.
3. The phone has the memory. A phone that reports under 5 GB of memory can't turn it on. The row says so. A phone that doesn't report its memory isn't blocked.
4. The speech model is on the phone already. The head start never starts a download. A speech model that isn't downloaded means no head start.
5. The phone, not the server, will transcribe. With Transcribe on your server on, the early work doesn't run, and neither does the copy.
6. The battery is at 20% or more, or the phone is charging.
7. The phone isn't hot.
8. With **Only while charging** on, it needs the phone to be charging.
9. In the background: on Android, only when **While the phone is locked** is on. On iPhone never. On iPhone only the app state `active` counts as open, because `inactive` comes just before a lock.

The battery is read again before each job, because battery events don't reach an app that is in the background. A speaker window can't be stopped once it runs, so it always finishes. If a rule stops the early work, it carries on from the audio at the next 30 second step, once the rules allow it.

It ignores **Upload audio**, **Use mobile data** and the Wi-Fi rules: it uploads nothing. It follows no setting of its own for battery. If speakers are off or their models aren't on the phone, the early work only transcribes, in blocks of 5 minutes without cutting at speaker turns.

Native keeps its own copy of the switch, so a recording started from the lock screen with no app running knows it. On Android 9 and older no copy is made at all. It is off for a recording when the switch is off, when the model blocks it, or when the server will transcribe. The copy is only written when it is on, and on Android only from Android 10 on.

## Where the switch-over falls

The copy and the m4a can be 300 ms apart, so the app doesn't switch at the exact end of the early work. After Stop the transcribe stage:

- Takes the last piece that starts at least 600 ms after the piece before it ends (the start of the recording counts as a piece ending at 0).
- Drops that piece and all later pieces, and switches in the middle of that gap.
- Looks back at most 2 minutes from where the early work reached.
- With no such gap there, keeps every piece and switches 150 ms before where the early work reached, never before 0.
- With no pieces at all, starts at 0.
- Drops the pieces from the first one whose languages differ from the row's languages now. It then goes on from the end of the last piece kept (or 0), so phrases that gave no text in between are decoded again in the new language.

A head start is also thrown away whole when it was made with another model than the one selected now, when it was cut at speaker turns and speakers are now off (or the other way), or when it reaches further than the recording plus 500 ms.

When a transcription goes on from a head start, it first feeds the phrase finder's noise level the 10 seconds before the switch, without cutting phrases from them. Without this the finder starts cold in the middle of speech and can lose a word.

**No promise that no word is lost.** When nobody pauses for 0.6 seconds in the last 2 minutes, a short sound near the switch can be transcribed twice, or up to about 160 ms of speech can be missing. If the early work pauses in the middle of a phrase (a hot phone, or an iPhone that was locked) and carries on later, a little speech can be missed until the next short dip in sound. The two open questions about this are D18 and D19 on SCR-1131. The device checks look for it.

## Android and iPhone

|                                  | Android                                                                                                                                                              | iPhone                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The copy                         | A second `AudioRecord` on its own thread, written as it reads.                                                                                                       | An input `AudioQueue`, written on its own queue.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Early work with the phone locked | Yes, when **While the phone is locked** is on.                                                                                                                       | No. Only while ScribeWorks is on the screen.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| The two captures                 | The system's own signal for a silenced capture (Android 10 and later) ends the copy at once. It is also checked 1 second after the copy starts and every 30 seconds. | iOS gives no such signal. The loudness of the two captures is compared in windows of 1 second. When one is at digital silence and the other is clearly audible in two windows in a row, the copy ends as `silent`. So a silent copy, or a silenced main recording, is noticed after 2 to 3 seconds. A copy that gets no sound at all has no windows to compare, so it is not noticed before Stop.                                                                    |
| A call, Siri or a route change   | Both captures are silenced alike. Lost samples make the copy unusable at Stop (`drifted`), which the tester sees only as a slow transcript.                          | When the system stops the copy's queue or refuses a buffer, the copy waits 300 ms (a call gets its own pause first), then makes one new queue. The gap is filled with silence. One restart waits at a time. If the queue gets into trouble again before the new one has handed back a good buffer, the copy ends as `failed`. While paused, nothing restarts: the broken queue is noted and Resume makes the new one. A pause call that fails is noted the same way. |
| Pause                            | The copy's microphone stops and the gap is filled at Resume.                                                                                                         | The queue pauses. At Resume only the gap since the last buffer is filled, so a slow microphone clock is not turned into silence.                                                                                                                                                                                                                                                                                                                                     |
| A reset of the media services    | Not handled specially.                                                                                                                                               | The copy ends once as `failed`. The main recorder is handled as it was before this feature.                                                                                                                                                                                                                                                                                                                                                                          |
| At Stop                          | The copy is told to stop before the recorder finishes, then it waits at most 500 ms for the copy and its length check.                                               | The copy's microphone is closed at once, before the recorder stops, so the time of the write is not recorded. Then one wait of at most 500 ms covers closing the file and reading the m4a's length. During that wait Stop holds the recorder's lock, so a new recording can't start and a status read can block for up to 500 ms. The pending stop is hidden until just before `onStopped`, so the app sees the copy's end first.                                    |
| At Discard                       | The copy is gone from the list before the app shows idle.                                                                                                            | The copy waits at most 500 ms for the queue to stop, then deletes its files, before idle.                                                                                                                                                                                                                                                                                                                                                                            |
| Recovering after a kill          | Yes, as a WAV.                                                                                                                                                       | Yes, as a WAV. A copy shorter than its header is deleted. A copy whose JSON is missing or unreadable is still recovered: its start time comes from the file's creation date, and it counts as started from the app. A killed m4a that a finished recovery left behind is deleted at the next start.                                                                                                                                                                  |

On iPhone the copy keeps writing while the phone is locked, but the early work waits. It carries on from the audio at the next 30 second step after the app is on the screen again, and what is left is done after Stop. Whether iOS ends the app when it works hard in the background is not known. A tester's try on 23 Dec (the answer to Q2 on SCR-1131) imported an hour-long file and recorded while the app worked on it. The app kept running, and a hot phone paused the work and let it carry on later. The recording in that try was 54 seconds, not 10 locked minutes, and the whole recording was not confirmed. The checks below do that.

## What stays on the phone

Everything, until Stop. The copy, the speaker windows, their centroids, the transcribed pieces and the head start file stay in the app's own folders. Nothing is uploaded, no text leaves the phone, and no card or notification shows a title, a name or text. After Stop the usual rules apply: the transcript goes up with the usual upload, and audio goes only when **Upload audio** says so. Discarding a recording deletes its copy and its head start. Deleting a saved recording deletes its head start too.

## Known gaps

These are built this way for now. Don't report them as faults.

- The app shows nothing when a copy ends. The reasons `failed`, `silent`, `drifted` and `noSpace` are in the log only: one line with the recording's id and the reason (on Android, `adb logcat -s ReactNativeJS`).
- A kill between Stop and the check of the copy's length throws the head start of an m4a away, so that recording takes as long as with the switch off.
- A recovered recording is a WAV, not an m4a, and has no bookmarks.
- The server takes a recording of at most 500 MB, which is about 4.5 hours of that WAV. A longer recovered recording can't be uploaded as it is.
- Speed and battery use on a phone are not measured. The numbers in this Feature's plan come from a laptop.
- The file reader that follows the growing copy was tested only against a mock. The device checks are its first real test.
- Early work on a locked iPhone isn't built. It waits for the checks below.
- Whisper isn't supported. Server transcription isn't either.
- Speakers are found first, then the audio is cut at their turns. A transcript that is already there isn't given speakers by word time; that is a later step.
- The switch-over loses a little speech or repeats a short sound in some recordings (see Where the switch-over falls).
- A recording whose head start is thrown away costs as much as it does today after Stop.

## Device-check script

Run the Android part on a Samsung phone and the iPhone part on a TestFlight build, both with the switch off until step 1 turns it on. Turn on a secure lock (PIN or biometrics) first. Settings for the whole script: **Only while charging** off. On Android, **While the phone is locked** on, except in step 16, which says otherwise. Steps with an unplugged phone need Only while charging off. Download the Parakeet speech model and the speaker models before you start. Each step says what you should see. Write down any step that differs, with the phone model and OS version. Each step names a ShipLean key in brackets. Report on that item, or on SCR-1131 if you can't tell which.

For a recording made "with the switch on" and one "with it off", say the same thing at the same speed, so the two transcripts can be compared. A counted sentence works well: read the numbers 1 to 100 out loud with a clap before each ten.

On Android, take battery and heat from the laptop before and after a long step:

```sh
adb shell dumpsys battery | grep -E "level|temperature"
adb shell dumpsys thermalservice | grep -E "Thermal Status"
```

On iPhone read the battery level in Settings › Battery, and say if the phone felt hot.

### Android (Samsung phone)

1. [SCR-1708] Turn on Start while recording, pick Parakeet. Expected: the row shows the switch on and its text, `Results are ready sooner after you stop. Uses more battery while you record.` With Whisper selected, the switch is greyed out and the row says `Not available with` and the model's name, then `Pick another speech model to use it.`
2. [SCR-1708] **Both captures have sound.** Record 3 minutes of speech. Play back the recording after Stop. Then lock the phone and record 3 more minutes locked from start to end, and play that one back. Expected: both recordings have your voice from start to end. Then record the same counted sentence with the switch off and compare its transcript with the one made with the switch on. Expected: the same words, and the same speakers. Write down any word that differs.
3. [SCR-1708] **60 minutes, app open.** Plug the phone in. Record 60 minutes of speech with ScribeWorks on the screen, then press Stop. Write down the time from Stop to a finished transcript, the battery used during the recording, and whether the phone got hot. Repeat with the switch off. Expected: the switch on is faster after Stop.
4. [SCR-1708] **60 minutes, locked and unplugged.** Unplug the phone, lock it and record 60 minutes without touching it. Stop from the card. Write down the same three things, with the switch on and with it off. Expected: with While the phone is locked on, the early work runs while locked, and the transcript finishes sooner than with the switch off.
5. [SCR-1708] **A word across the end.** Speak a counted sentence with a clap every 10 numbers, for 7 minutes 30 seconds, and press Stop at 7:30 with the sentence still running. Expected: every number is in the transcript exactly once, none twice, none missing. Write down the numbers around the 5 minute mark and around Stop.
6. [SCR-1708] **Pause.** Record, pause for a minute, then carry on for a few minutes. Expected: the recording is whole, and the transcript has your words from before and after. Then pause and resume at least 10 times quickly. Compare the recording's length with the time you recorded. Write down any difference over half a second.
7. [SCR-1708] **A phone call.** Record, take a call in the middle (call the phone from another one), end it and carry on. Expected: the recording keeps the words from before and after the call. Write down whether the time after Stop was as long as with the switch off.
8. [SCR-1708] **A Bluetooth headset.** Record. Connect a headset in the middle, talk for a minute, then disconnect it. Expected: the recording is whole. Lost samples can make the head start unusable, which shows only as a transcript that took as long as with the switch off. Write down which.
9. [SCR-1708] **Start from the lock screen.** Turn on Start from the lock screen. Start a recording from the tile with the phone locked, and open the app 12 minutes later. Expected: the recording is running, and its time is right. After Stop the transcript is whole.
10. [SCR-1708] **Kill at 12 minutes.** Record, and at 12 minutes force stop the app from Settings › Apps. Open ScribeWorks again. Expected: the recording comes back with the usual title and no bookmarks, about 12 minutes long, and transcribes in full. Write down its length and whether it is a WAV.
11. [SCR-1708] **Stop right after a 5 minute mark.** Record 5 minutes 5 seconds and press Stop. Expected: the recording is saved, and Stop waits at most about half a second for the copy. Write down how long Stop took. Repeat from the card.
12. [SCR-1708] **Discard while it works.** Record 11 minutes, so a window is being found. Discard the recording. Expected: it goes at once and the app shows idle. Nothing is left in the list.
13. [SCR-1708] **Stop and start again at once.** Press Stop and start a new recording at once, from the tile and from the watch if you have one. Expected: the first recording is saved whole and the second starts. Write down any error.
14. [SCR-1708] **Stop on a 3 hour recording.** Record 3 hours. Press Stop from the app, then do it again from the card in another recording. Write down the time from Stop to idle. Expected: the app doesn't hang.
15. [SCR-1708] **The offset.** Record a clap at second 5 and again at second 60. This step is for a developer, on a build that allows `adb run-as`. The copy is deleted once the recording is saved, so pull it from the app's `live` folder before you press Stop, and the m4a after. Write down how far the claps are apart in the two files. Expected: within 300 ms.
16. [SCR-1708] **A pause for heat or a lock in the middle of talk.** Record for 25 minutes of steady talk. Turn While the phone is locked off for this step. Lock the phone while someone is speaking, and unlock it a few minutes later. Locking pauses the early work then; with the setting on it doesn't. Let it go on, and turn the setting back on after. Expected: the transcript has the words from that moment. Write down any missing words, and when in the recording.

17. [SCR-1708] **Largest text size.** In the phone's display settings, set the font size to its largest (on Samsung, also turn on Bold font if you use it). Open Settings › Processing & upload and look at the "When it runs" card, then run setup again (Settings › About & help › Run setup again) and open its When it runs step. Expected: every row, its text and its switch can be read in full, the long text of Start while recording wraps, and nothing is cut off or overlaps. Do it with the switch on and with it off, and with a model that blocks it. Write down any row that is cut off, with a screenshot.

### iPhone (TestFlight)

1. [SCR-1710] Turn on Start while recording, pick Parakeet. Expected: the row shows its switch on and its text, `Results are ready sooner after you stop. Works while ScribeWorks is on the screen.`
2. [SCR-1710] **Both recorders have sound at once.** Record 3 minutes with the app open and play it back after Stop. Then lock the phone at the start and record 3 minutes locked until the end. Play that one back. Expected: your voice is there from start to end in both. Compare the transcript with one made with the switch off. Expected: the same words. A copy that is silent, or a main recording that lost its sound when the copy opened, restarted or ended, shows here. Write down which recording was silent.
3. [SCR-1710] **60 minutes, app open.** Plug in, record 60 minutes with ScribeWorks open, press Stop. Write down the time from Stop to a finished transcript, the battery used and whether the phone got hot. Repeat with the switch off.
4. [SCR-1710] **60 minutes, locked.** Record 60 minutes locked from the start, unplugged. Write down the same things with the switch on and off. Expected: no early work while locked, so the time after Stop is about the same as with the switch off. Write down any difference.
5. [SCR-1710] **A word across the end.** As Android step 5: 7 minutes 30 seconds, Stop at 7:30. Expected: every number once.
6. [SCR-1710] **Calls, Siri and headphones, with and without a pause.** Do each of these in the middle of a recording, once with no pause around it and once with you pausing the recording just before it and resuming just after it: a phone call (call the phone from another one, answer, talk, hang up), "Hey Siri" and a question, plugging wired headphones in and out, and connecting and disconnecting a Bluetooth headset. Then pause for a minute and carry on. Expected: the recording is whole each time, with your voice before and after. Write down which cases cut the recording or left a gap, and whether the time after Stop was as long as with the switch off.
7. [SCR-1710] **10 or more quick pauses**, and a pause right after Start. Compare the recording's length with the time you recorded. Write down any difference over half a second.
8. [SCR-1710] **Start from the lock screen.** With the phone unlocked once since its restart, start a recording from the lock screen (Action button, Control Center or Siri) and open the app 12 minutes later. Expected: the recording is running, and its time is right.
9. [SCR-1710] **Stop from the app and from the card.** Stop one recording in the app and another from the card. Expected: the transcript after Stop is faster than with the switch off. Write down how long Stop took. Repeat after a recording of 1 to 3 hours, and again with a Bluetooth headset connected. Expected: Stop takes about a second, and a good copy is not thrown away, so the transcript is still faster than with the switch off. Write down any recording where the head start didn't help.
10. [SCR-1710] **Kill at 12 minutes.** Record, and at 12 minutes swipe the app away from the app switcher. Open ScribeWorks again. Expected: the recording comes back at the next start, about 12 minutes long, with the usual title and no bookmarks. Write down its length.
11. [SCR-1710] **Stop right after a 5 minute mark**, then **Discard while it works** (11 minutes in). Expected: as on Android steps 11 and 12.
12. [SCR-1710] **Lock at 6 minutes for 10 minutes.** Record. At 6 minutes lock the phone. Leave it 10 minutes. Unlock and stop. Expected: the app is still running and the recording is whole, 16 minutes or more. Say if the phone got hot or the recording paused for heat. Say if the early work carried on after you unlocked.
13. [SCR-1710] **Music in another app.** Play music in another app, then record, then press Stop. Expected: the music comes back after Stop. Play music again, record, then Discard. Expected: the music comes back after Discard too. Write down if it does not.
14. [SCR-1710] **Largest text size.** In Settings › Accessibility › Display & Text Size › Larger Text, turn on Larger Accessibility Sizes and set the slider to the largest. Open Settings › Processing & upload and look at the "When it runs" card, then run setup again (Settings › About & help › Run setup again) and open its When it runs step. Expected: every row, its text and its switch can be read in full, the long text of Start while recording wraps, and nothing is cut off or overlaps. Write down any row that is cut off, with a screenshot.

## When something fails

Send the step number, the ShipLean key in its brackets, the platform and OS version, and what you saw, to that item. The table says what to collect.

### Reading the iPhone log

Only a developer can. Connect the phone to a Mac, open Console.app, choose the phone and search for `Head start copy of`. The app writes that line when a copy ends, with the recording's id and the reason (`failed`, `silent`, `drifted` or `noSpace`). It has not been checked that a TestFlight (release) build passes JavaScript logs to the device log, so the line may be missing there. The native copy also writes its own lines under subsystem `app.scribeworks.mobile`, category `live-copy`, each starting `live copy:` with a system status number. They exist for a file or queue that fails to open or start, a refused buffer (`re-enqueue`), a failed `restart`, `pause` or `resume`, and a queue that won't stop or dispose. Several `re-enqueue` or `restart` lines near a call or a headset mean the copy had trouble there. A TestFlight tester can't read any of these, so testers report what the first rows of the table below say.

| Symptom                                                                | Likely cause                                                                                                                                                           | What to collect                                                                                                                                                       |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The transcript after Stop took as long as with the switch off          | A rule stopped the early work (locked iPhone, battery under 20%, hot phone, Only while charging), or the head start was thrown away                                    | The settings, the battery level, whether the phone was locked, and the recording's length. Whether it was a short or a long recording                                 |
| The head start didn't help after a call, a headset or a long recording | The copy may have ended: `drifted` (the two files more than 500 ms apart at Stop), `silent` or `noSpace`. The app says nothing, but the log has a line with the reason | What you did in the recording, its length, the free space, the phone model, and the log line `Head start copy of … ended` (Android: `adb logcat -d -s ReactNativeJS`) |
| No copy on Android                                                     | Android 9 or older, under 500 MB free at the start, or the switch is off                                                                                               | The Android version and the free space on the phone                                                                                                                   |
| A word is missing or doubled near the 5 minute marks or near Stop      | The switch-over or a pause in the middle of a phrase (D18, D19)                                                                                                        | The recording, the numbers around the point, and the times                                                                                                            |
| A recording is missing after a kill                                    | The app was killed before the copy had 1 second                                                                                                                        | How long the recording ran before the kill                                                                                                                            |
| A recovered recording won't upload                                     | It is a WAV over 500 MB                                                                                                                                                | Its length                                                                                                                                                            |
| Stop took longer than a second or two                                  | Stop waits at most 500 ms for the copy and its length check, so something else is slow                                                                                 | How long, the recording's length, and whether you stopped from the app or the card                                                                                    |
| Nothing seems to happen for up to a minute after Stop                  | A speaker window was still running at Stop, and Finding speakers waits for it                                                                                          | How long, and the recording's length                                                                                                                                  |
| The speakers in a transcript differ from the switch off                | The join while recording leaves out the fold                                                                                                                           | The two transcripts and the number of speakers                                                                                                                        |
| The phone is hot or the battery is low after a recording               | The speaker finder and speech model run while you record                                                                                                               | Battery before and after, and the length                                                                                                                              |
