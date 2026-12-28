# Speakers on the phone

The phone finds who spoke when, then transcribes, and gives each line a speaker before anything uploads. A recording has speakers even offline and even with Upload audio off. This page says what runs and in what order, what leaves the phone, how People works, when the server takes over, the setting and the model download, and has the device-check script. The mock-ups are in `design/scr-861-on-device-speakers/README.md`. The lock-screen side of a long run is in `docs/locked-sync.md`.

Everything below describes the code on the SCR-861 branch. The device checks happen after merge, on a Samsung phone and on an iPhone. Nothing here was measured on a phone yet (see Measured so far).

## What runs, in order

For a new recording the phone runs three stages in one pipeline: Finding speakers, Transcribing, Upload (D5, D10).

1. **Finding speakers** (stage `diarizing`). The diarize stage decodes the audio in 10 minute windows and finds the speaker turns in each (D21). Each window's result is saved to disk as it finishes, so a stop for any reason resumes at the first window not saved.
2. **Transcribing.** The same engines as before. Transcription only starts once speakers are done, skipped or failed (`transcriptionMayStart`). Each phrase is cut at the turn boundaries and every line gets one speaker (D5, D22). Which turns cut depends on the speech model (see **Where the audio is cut** below). The cut is at the middle of the gap between turns of different speakers, and a piece under 1 second joins its neighbour (`MIN_PIECE_MS`). A piece with no overlapping turn takes the nearest one. Whisper's lines aren't divided by word times, because that would need a re-exported model.
3. **Upload.** The transcript goes up with a speaker number on each line, the names, and the turns (see What leaves the phone).

The progress is one bar over the whole run. The list pill, the recording page and the lock-screen card show the stage's name with its own percent, for example `Finding speakers 40%`, then `Transcribing 63%` (D10). A hot phone or a battery under 20% that isn't charging pauses Finding speakers the same way it pauses transcription, and the run resumes from the last saved window.

## Windows and the join

- **Windows found while recording are 5 minutes long** (Start while recording, see [process-while-recording.md](process-while-recording.md)). After Stop the rest is found in 10 minute windows, so the two lengths mix in one recording. The join does not care: it takes every saved window as it is. While recording, the join used for cutting phrases leaves out the fold; after Stop it is the usual one.
- Each 10 minute window is diarized on its own with pyannote segmentation 3.0. Each speaker in a window gets a centroid: the L2-normalised mean of CAM++ embeddings over up to 20 of that speaker's longest turns of 1 second or more.
- When the last window is saved, all the centroids are joined by average-linkage agglomerative clustering at cosine 0.5 (D21). This pass is what fixes the over-splitting of whole-file diarization.
- **Similar voices.** Two voices from one window that each spoke for 45 seconds or more in it are joined only when their likeness (the cosine) is 0.7 or higher. The limit covers whole groups. Once A has joined B, C needs 0.7 to join them if any voice on C's side and any voice on theirs came from the same window and both spoke that long. A pair that may not join is passed over, and the next closest pair can still join. Everything else joins at 0.5. A People count set by hand still wins, because cutting down to that number ignores this limit. The phone uses it while recording and after Stop to decide who each line belongs to. Whether it also decides where the audio is cut depends on the speech model.
- **Older recordings.** A recording that is already done keeps its speakers until someone changes People or uses **Identify again**.
- **The fold (D24, D39).** A cluster with under 2% of the speech or under 10 seconds in total is folded into the speaker whose centroid is nearest, and its turns are relabelled. When People is set, the fold runs first and the remaining clusters are then cut to that number.
- **Speakers with no centroid (D40).** A window speaker with no turn of 1 second or more has no centroid. Each of its turns takes the joined speaker of the nearest turn in time (a gap of 0 for overlap, ties to the earlier turn).
- **Numbering (D25).** Speakers are numbered from 1 in the order of each speaker's first turn, on the phone and on the server alike, so Speaker 2 is the same person in both places.
- The numbers live in one file per side: `src/ScribeWorks.Mobile/src/core/speakers/speakerTuning.ts` and `src/ScribeWorks.WebApi/Features/Speakers/Engine/SpeakerTuning.cs`. `src/contracts/speakers/join-golden.json` pins the join, and both sides pass every case. Where it differs from the plan, the golden wins.
- The saved window results, centroids included, are kept on the phone only, in `speaker-windows/<id>.json` (D27). They are deleted with the audio, by housekeeping or when the recording is deleted.
- The models are the two files the server pins in `src/tools/speaker-models.sha256`: pyannote segmentation 3.0 and CAM++ zh_en advanced, about 34 MB together (D4).

## Where the audio is cut

The similar-voices rule finds more speaker changes, and every cut in the audio gives the Thai model another chance to go silent. So for some models the phone cuts at the turns of the join without the rule, and uses the rule's turns only to name the speakers. The table is in `core/speakers/speakerVersion.ts`.

| Model | Audio cut at | A piece with two of the rule's speakers |
|---|---|---|
| GigaSpeech 2 Thai, Parakeet | the join without the rule | becomes one line for each, split by the model's token times |
| Whisper, SenseVoice, any other | the rule's turns | does not arise |

The rule's turns are the ones stored and uploaded. The turns to cut at are not stored: transcribing joins the saved speaker windows again, with the fold and the People number. If the windows are missing or can't be read, the audio is cut at the stored turns.

A split never falls inside a word or between a Thai letter and its marks. A piece stays one line, with the speaker who talks most in it, when the engine gives no token times, when their number differs from the number of tokens, when a time is earlier than the one before it, or when the tokens don't add up to the text. Each split line keeps the loudness of the whole piece for the noise check.

## What leaves the phone

**Voice embeddings and centroids never leave the phone.** They exist only in the saved windows on the phone, and no request carries them (D7, D27). The one thing about a voice that does leave is the phone's pick of which speaker is its owner: a speaker number, a score and the model's sha256, never a vector (see [voice-profiles.md](voice-profiles.md)).

**Audio follows the person's Upload audio setting.** With it on, the audio goes to the server as it does today. With it off, the audio stays on the phone (unless the person turned on server transcription, which sends every recording's audio to the server whatever this setting says), and only the transcript, the speaker number on each line, the names and the turns go. The phone never uploads audio on its own. The one exception is a person pressing **Upload audio for this one** on a recording (D15).

What the upload carries for speakers (C5): `speakers` with the engine, the People count that was set (or null for Auto), the speaker count, the names, and the turns, plus `segments[].speaker` on each line. The turns carry the joined speaker numbers (D23). The line speakers are authoritative: the server uses them as sent and does not assign by overlap. The phone's name is the existing top-level `phoneName`. The server marks the recording's speakers as found on the phone, with the engine `phone:pyannote-segmentation-3.0` (D35), and queues no job.

The server rejects with 400 `invalid_request` a speaker outside 1 to the count, turns that are out of order by start time, a turn that is empty, a count the turns don't use, a name for an unknown or repeated number, or a name over 100 characters. Turns may overlap, because people talk at the same time.

## People, after the run

Every run starts on Auto. There is no People picker on the Record screen or before processing (D11). The number is changed afterwards on the recording: `Found on this phone · 3 people` with a **Change** button, which opens a sheet with Auto, 1 to 7 and 8+ (D13).

The sheet says where the run happens and what stays. `Runs on this phone. The transcript text stays as it is.` or, when the audio isn't on the phone any more, `Runs on your server. The audio isn't on this phone any more, and the transcript text stays as it is.` Nothing runs until the person confirms.

- **On the phone** (D26): the phone re-joins the saved window results with the new count and re-assigns the lines. It doesn't re-diarize or re-transcribe. This works while the saved windows are there, which is as long as the audio is.
- **Names after a re-run** (D14): each name goes to the new speaker whose turns overlap the old speaker's turns most. If two old names pick the same new speaker, the larger overlap keeps it and the other name is dropped.
- **After upload** (D29): the phone sends the result with `PUT /api/recordings/{id}/speakers/phone`. The line speakers in it are authoritative. The server keeps names and hand fixes (D14). If someone renamed a speaker on the web after the upload, that name wins over the phone's, unless the phone gives the same name to a different speaker, in which case the web name is dropped so no two speakers share it. The phone's names then fill every speaker still unnamed (D41). The call returns 409 while a server run is queued or running, and 400 for the same invalid blocks as the upload.
- **When the audio has left the phone** and isn't on it any more, the sheet runs the server's **Identify again** instead, keeping names and fixes.

## When the server takes over

The server keeps its own speaker job as the fallback (D2). It finds the speakers when:

- the setting is off, the speaker models aren't on the phone, or no engine is available (`skipped` with the reason `off`, `no_models` or `unavailable`). `too_slow` exists, but the minimum phone is set to no minimum, so no phone is turned away;
- the phone failed twice (`failed`, D15, D36). The second try runs inside the same run call, resuming from the saved windows. A process kill counts as a try, and the next run after the app restarts makes the second. A stop, a battery pause or a heat pause doesn't count;
- the person presses **Identify again** on the web, which always runs on the server (D19);
- the audio reaches the server and the phone sent no speakers.

When the phone gave up, transcription goes ahead without speakers and uploads as today, and the server finds the speakers if it gets the audio. The recording page shows `Your server will find the speakers`, says why, and with Upload audio off offers **Upload audio for this one**.

On the web, a recording whose speakers the phone found shows a `Found on phone` tag on the Speakers card and, once the speakers are done, the footer (`FooterLabel`). The details panel has a People row (`PeopleLabel`, for example `Auto · found 4`) next to Speakers. **Identify again** on such a recording opens a dialog titled `Identify speakers again on your server`. It says the server listens to the uploaded audio, finds the speakers again, replaces the phone's result and leaves the transcript text alone. Its People choice (Detect, or a number) starts at what the phone found or the number set on the phone, and the option for the phone's count reads `4 (what the phone found)` (D19). Names and hand fixes are kept by default, as in SCR-5. When the server has no audio for the recording, **Identify again** is greyed out. The server's view carries `Source`, `SourceTag`, `FooterLabel`, `PeopleLabel` and `PeopleCount` (D18, C7).

## The setting

Settings › Speakers & voice has **Find speakers on this phone**, on by default and per phone (D9, D16). Off means the server finds speakers from the uploaded audio. SCR-5's **Identify speakers** stays the account switch and is separate. A **Speaker models** row under it shows `On this phone · 34 MB`, `Downloading NN% of 34 MB`, `Download failed`, or `Not downloaded · 34 MB · Your server finds speakers until it's here`, with Get, Try again and Cancel buttons.

## The model download

The speaker models download with the first transcription model, with no extra prompt (D17). A phone that already has its transcription model gets them once at app start, on Wi-Fi unless **Use mobile data** is on. Until they are there, recordings take the server path (`no_models`) with no prompt. Both files are checked against their sha256 (segmentation `220ad67c…`, embedding `53cab20b…`).

## The server's windowed pass

The server's SCR-5 path got the same algorithm (D21): the audio is read in 10 minute windows, each window is diarized, a centroid is taken for each window speaker, and the centroids are joined at cosine 0.5 with the same fold and the same limit on similar voices (45 seconds, 0.7). `SpeakerJoin.cs` is a port of the phone's join and passes every case in `join-golden.json`. A People count set by **Identify again** becomes the join's cluster count.

The server doesn't cut audio where the speaker changes. It gives each finished line the speaker who talks most in it, so one line can still hold two people. A recording the server has already worked on keeps its speakers until someone changes People or uses **Identify again**.

**The pinned version (D20).** The server's `org.k2fsa.sherpa.onnx` NuGet package is pinned to 1.12.35, the version the phone binding bundles. Move both together when the binding is bumped, and never move the server alone: 1.12.35 and 2.0.3 gave different clusters on a real meeting (84 against 42 on a 25 minute AMI meeting), though they agreed on the short test clips. The server code compiled at 1.12.35 with no API change. A real multi-window run (over 10 minutes) on the server wasn't covered by the tests.

## Measured so far

These are emulator numbers (Android 36, x86_64, 8 GB, 4 cores), taken with a debug build. They are not phone numbers. The AMI meetings have 4 speakers.

| Audio | Mode | Diarize RTF | Speakers after join and fold | Process peak |
|---|---|---|---|---|
| 10 min | windows, Auto | 0.125 | 4 | 956 MB |
| 60 min | windows, Auto | 0.164 | 4 | 1,278 MB |
| 60 min | windows, People = 4 | 0.162 | 3 (measured before the fold-first rule, D39) | 1,276 MB |
| 120 min | windows, Auto | 0.164 | 4 | 1,363 MB |

The debug app sits at about 505 MB before a run. Laptop DER with windows and the join: 9.1% at 60 min and 10.5% at 120 min, against 53.8% and 72.7% for whole-file diarization. The numbers for a real phone (speed, heat, battery, kills) are what the checks below are for.

## Known gaps

Don't report these as faults.

- **No Try again for speakers.** The notice offers **Upload audio for this one** only. A failed recording goes to the server path, and a person who wants another go uses **Change** on the recording once it has speakers. The mock-ups drew a Try again button (D15 says the phone offers one).
- **A space where nobody changed.** Two neighbouring cuts or split lines can end up with the same speaker. They are then joined into one line, sometimes with a space between them, which shows in Thai text.
- **Debug-build numbers only.** Phone speed, heat, battery and memory kills are open until the checks below are done.

## Device-check script

Spike C's runs 1 to 7 (SCR-868), redone with the release build instead of the spike's debug build, with the recording going through the real pipeline inside the locked-sync window, and in phone-free blocks (the SCR-804 lesson: a check that you watch can't show what the phone does when left alone). A **phone-free block** means: start the step, lock the phone, put it down and don't touch it for the stated time. Don't look at the screen, don't plug it in or out unless the step says so. Check afterwards.

Run the Android part on a Samsung phone and the iPhone part on a TestFlight build. Both need a secure lock, the speaker models downloaded (Settings › Speakers & voice shows `On this phone`), Find speakers on this phone on, and Only while charging off. Use the AMI recordings from Spike B (SCR-861): the 10, 60 and 120-minute AMI test sets (`set10.wav`, `set60.wav` and `set120.wav`, 4 speakers each). Import each into the app, so the run starts from the phone's own pipeline. Each step says what you should see. Write down any step that differs, with the phone model and OS version. Each step names a ShipLean key in brackets. Report on that item, or on SCR-861 if you can't tell which.

On Android, for the memory column, run this from the laptop in a second terminal during each step and keep the highest `TOTAL PSS` (package `app.scribeworks.mobile`):

```sh
while true; do adb shell dumpsys meminfo app.scribeworks.mobile | grep -E "TOTAL PSS|Native Heap"; sleep 10; done
adb shell dumpsys thermalservice | grep -E "Thermal Status|Temperature\{" | head   # before and after
adb shell dumpsys battery | grep -E "level|temperature"                            # before and after
adb logcat -s ActivityManager lowmemorykiller | grep -iE "scribeworks|kill"        # a kill shows here
```

On the iPhone read the same facts from the recording page, and look for a `JetsamEvent-*` entry in Settings › Privacy & Security › Analytics & Improvements › Analytics Data if the app dies.

### Android (Samsung phone) and iPhone

1. [SCR-868] **Run 1: 10 minutes, Auto, screen on.** Import `set10.wav`, and leave the screen on. Expected: the pill reads `Finding speakers NN%`, then `Transcribing NN%`, then the recording shows `Found 4 speakers` and `On this phone`. Note the time Finding speakers took.
2. [SCR-868] **Run 2: 60 minutes, Auto, phone-free block of 20 minutes.** Import `set60.wav`, check the pill says `Finding speakers`, lock the phone and leave it for 20 minutes. Expected: on Android the lock-screen card reads `Finding speakers NN%` with a rising bar, with no tap. Write down the time Finding speakers took in total and whether it finished. Compare with the emulator (about 11 minutes for 60 minutes on 4 threads, debug build). Expected result: 4 speakers.
3. [SCR-868] **Run 3: 120 minutes, Auto, phone-free blocks of 30 minutes.** Import `set120.wav`, lock the phone and leave it for 30 minutes at a time, noting after each block the stage and the percent. Expected: memory stays flat from window 2 on (the emulator held about 1.0 GB), the phone isn't killed, and the run ends with 4 speakers. Write down the thermal status and battery before and after. If the phone pauses for heat or battery, the card says so (`Paused · phone hot` or `Paused · battery NN%`) and the run carries on from the last saved window when it cools or you plug in.
4. [SCR-868] **Run 4: kill during the run.** Start `set60.wav`. In the first phone-free block, after about 5 minutes, swipe the app away from Recents (on the iPhone, from the app switcher) and leave the phone alone for 10 minutes. Expected: the run carries on from the last saved window when the app starts again (Android: by a worker window, iPhone: when you open the app), and doesn't start from window 1. After a second kill during the same run, the recording shows `Speakers couldn't be found on this phone` and the server takes over, as D15 says. Say which you saw.
5. [SCR-868] **Run 5: Upload audio off.** Turn Upload audio off. Import `set10.wav`, and turn the phone to airplane mode before you start. Expected: the recording shows `Found 4 speakers`, the transcript has a speaker on each line, and speaker names you set are queued. Turn airplane mode off. Expected: the transcript, names and turns upload. The audio doesn't. On the web the recording's speakers are there with no audio. Write down what **Identify again** does there, since it needs the audio. Turn Upload audio back on afterwards.
6. [SCR-868] **Run 6: Change People after the run.** On the 60 minute recording from step 2, tap **Change** next to `Found on this phone`, pick 4 and confirm. Expected: the sheet says `Runs on this phone. The transcript text stays as it is.`, the re-run takes seconds, not minutes, no new transcription starts, names you set stay on the same voices, and the count reads 4. Repeat with 2. Expected: 2 speakers. A result of 3 when you asked for 4 is the old fold-last fault (D39). Say so.
7. [SCR-868] **Run 7: the server takes over.** Turn off Find speakers on this phone, import `set10.wav` with Upload audio on. Expected: no `Finding speakers` stage, the transcript uploads, and the server finds the speakers a little later. On the web the recording's Speakers card shows the server's result, with no `Found on phone` tag. Then press **Identify again** on a recording the phone found speakers for. Expected: the server runs and keeps names and fixes.
To compare with the emulator, send for each step the stage times, the highest `TOTAL PSS` (Android) or `phys_footprint` (iPhone), the thermal status and battery before and after, and whether the app was killed. On the iPhone also say which model it is.

## When something fails

Send the step number, the ShipLean key in its brackets, the platform and OS version, and a screenshot of the recording page to that item, or to the Feature, SCR-861 in ShipLean.
