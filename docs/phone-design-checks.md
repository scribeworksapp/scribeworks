# Phone design checks

What the phone app's design rules promise, and how to check each one by hand on an Android phone and an iPhone. Jest and
the browser parity shots prove layout, wording and behaviour. They can't prove touch timing, haptics, native
transitions or gestures, so those are checked here, on a real build.

Use a TestFlight or Play internal build, or a development build if you have no store build yet. Do the whole script once per
platform after any change to `src/ScribeWorks.Mobile/src/theme/`, `routeRules.ts` or a screen's layout.

## Before you start

- Sign in to a server with at least one finished recording that has a transcript and two speakers, one recording
  that is still transcribing, and one that failed.
- Settings › Recording › Haptics is on.
- The phone's font size is the default and Reduce Motion (Android: Remove animations; iPhone: Reduce Motion) is off.
- Keep the mock-ups open next to the phone: `design/scr-1133-phone-density/png/` has each screen at 412 × 892 dp.

## First-run setup

The setup wizard and the grouped Settings screen (SCR-1132). Do this on both phones: an Android 15 or newer phone and an
iPhone on a TestFlight build. Write pass or fail beside each line, with a note for a fail. Mark a line "n/a" and say why
if the platform doesn't have it. A fail becomes a bug under SCR-1132.

This script doesn't use the "Before you start" list. You need a build with no stored app data and no earlier sign-in
(uninstall it, or on Android clear storage), two accounts on a self-hosted server (one admin, one ordinary), and a second
server that is empty: no AI provider, and sign-in with Google. Have an OpenRouter key ready for 20.

### Wizard

1. Fresh install, first sign-in. Install the build and sign in. The wizard opens straight after sign-in, on Welcome,
   without a trip through Recordings first. It lists Languages, Permissions, Upload and privacy and a test recording.
2. Not now. On Welcome, tap "Not now". You land on Recordings with no question asked. Run setup again (see 18) before
   you go on.
3. Welcome, then Set up. Tap "Set up". The progress moves one step at a time. Every step before
   the last has "Skip" and a close cross. The last step has "Later" and no cross.
4. Languages. On a first run the list holds the phone's own language, switched on. Skip puts the list back to exactly
   what it was when the step opened, which is an empty list on a fresh install. Next keeps what you did. The wizard
   shows no speech model here: that is the next step.
5. Speech model. The step asks "Which speech model should this phone use?". With Thai then English in the list,
   "Best fit" marks Whisper small, and GigaSpeech 2 Thai shows "Suggested for Thai" with a line that English words may
   come out wrong. The step never suggests Whisper small as the thing to switch to. With only Thai in the list, the
   Thai model is "Best fit" and is picked when the step opens for the first time. Go back and reopen the step: your
   choice stays. Skip puts back the model that was selected when you opened the step.
6. Model download carries on. Leave "Download now" on, tap Next, and carry on to the end of the wizard. The download
   keeps going after the wizard closes. Its progress shows in Settings › Languages & transcription. Recording works
   meanwhile. Turn the phone's Wi-Fi off before tapping Next on a second run: the download doesn't start, and the
   "Finish setting up" card on Recordings has a Speech model row that starts it.
7. Closing midway and reopening. On a fresh run, set a language, tap Next twice to reach Permissions, then swipe the
   app away in the app switcher and reopen it. You land on Recordings, not in the wizard. The language you set is still
   set. Permissions and Upload and privacy are on the "Finish setting up" card as Recommended, with the optional steps
   under them. Languages and Speech model aren't on it.
8. Closing with the cross. On a fresh run, tap the cross on Permissions. A "Stop setting up?" sheet offers "Keep going"
   and "Stop for now". Keep going returns to the step. Stop for now goes to Recordings with the unreached steps on the
   card. Android: the back button does the same as the cross.
9. Permissions, the system prompts. Android 15 or newer: Allow on Microphone and Notifications opens the system prompt
   for each, after the step has explained it. iPhone: the same two prompts, and no "Run in the background" row. Allow
   both: the rows read "Allowed".
10. Permission refused for good. Uninstall and start again. Refuse the microphone prompt (Android: twice, so the system
   stops asking). The row reads "Not allowed" with an "Open settings" button. Tap it: the system's settings page for the
   app opens. Allow the microphone there and return. The row reads "Allowed" without you leaving the step. Next works
   whichever way a permission is set. Repeat with Notifications. If the microphone stays refused, the "Finish setting up"
   card keeps a Permissions item, and Record explains why it can't start.
11. Battery setting (Android only). On "Run in the background", tap Allow. The system's battery-optimisation page opens.
    Allow ScribeWorks there and come back. The row reads "Allowed". Turn it off in the system page and come back: the
    row has its "Allow" button again. n/a on iPhone.
12. Upload and privacy. Both switches ("Upload audio", "Use mobile data") move at once. Change one here, then open
    Settings › Processing & upload: it shows the same value. Change it there and run setup again: the step shows the
    new value.
13. The test recording. On the last step tap "Record a test" and talk. The Record screen says "Test · stops at 0:30" and
    stops by itself at 30 seconds. The recording is called "Test recording", it's transcribed like any other, and you can
    delete it. On another run tap "Later": the wizard closes and nothing is recorded.
14. Back on "You're set up". Android: press back on the last step. Setup finishes without a question and you land on
    Recordings. n/a on iPhone, which has no back button.
15. Back during the test recording. Android: press back while the test recording runs. You return to the wizard and
    "Stop setting up?" doesn't open.
16. A real recording is already running. Start a real recording and leave the Record screen. Run setup again, go to the
    last step and tap "Record a test". The Record screen shows the real recording, without the "Test" line, and it
    carries on past 30 seconds. Stop it: it's saved under its own name.

### Existing installs and Run setup again

17. Update over an existing install. On a phone that already has a signed-in older build, install this build over it.
    No wizard opens. The "Finish setting up" card shows on Recordings only if a core step is unset (no speech model,
    microphone not allowed, no language switched on), and lists only those items. A phone that finished the old
    combined step doesn't get Languages or Speech model back on the card. A phone that had one language set now has a
    list with that language switched on. A phone that had Detect has an empty list, which still means any language.
18. Run setup again. Settings › About & help › Run setup again. Every step opens showing your current values, and nothing
    is reset. The cross closes it without the "Stop setting up?" sheet. The card on Recordings doesn't change. A
    "Finish setting up" row in the same place brings the card back after you dismissed it.

### Admin steps

Sign in as an admin on the empty server.

19. Eight steps. The wizard has eight: Welcome, Languages, Speech model, Permissions, Upload and privacy, AI provider,
    Who can join, and the last step. An ordinary account on the same server gets six.
20. Check key. On the AI provider step choose OpenRouter, paste a real key and tap "Check key". A wrong key shows an
    error and leaves the form editable. A good key succeeds. After it succeeds the form is locked, and it says where to
    change the provider (on the web). Next moves on. Settings › Clean-up & summaries shows the provider.
21. Who can join, from a Google account. The step offers the sign-up choices (people you approve, or only people you
    invite) and Add a domain. Sign in as an admin whose address is on a company domain: "Add" plus your domain is a suggestion
    you tap, and Next saves only what you added. Sign in as an admin with a gmail.com address: there is no
    "Add gmail.com" suggestion. Settings › Account & server shows the same choices.
22. Skipped on an environment-set server. On a server whose environment already sets the AI provider or the sign-up
    mode, that step is left out and the wizard has fewer than eight.

### Settings

23. Search. In Settings type a word from a row (for example "charging" or "language") in "Search settings". Matching
    rows appear with the match highlighted. Flip a switch in a result: it moves at once, and the group shows the same
    value. Tap a result's name: it opens the group at that row.
24. Needs attention. Refuse the microphone for good, or leave out the speech model. The group's summary line on the
    Settings screen turns red ("Microphone not allowed", "No speech model yet") and a dot shows on the Settings tab.
    Fix it and the dot goes. With nothing to fix there is no dot and no badge.

## Recording languages and speech models

The language list, the chips on the Record screen, the speech models and Transcribe again (SCR-1128). Do this on both
phones, an Android 15 or newer phone and an iPhone, on a build from the pull request. Write pass or fail beside each
line, with a note for a fail, and mark a line "n/a" with the reason when the platform doesn't have it. A fail becomes a
bug under SCR-1128.

What you need first:

- A build with the Whisper small, GigaSpeech 2 Thai and SenseVoice Small models downloaded (Settings › Languages &
  transcription), or a good connection to download them.
- A signed-in server with the web page open on a computer, and automatic summaries on.
- Someone who speaks Thai and English, or recordings of Thai and English you can play next to the phone's microphone.
  Item 42 needs Mandarin or Cantonese.
- A 30 minute Thai recording, and a note of the time you start and finish.

The numbers below carry on from the first-run script.

### The list

25. Fresh install through both steps. Do items 1 to 7 again with the phone set to a language other than English. The
    Languages step starts with the phone's language on. Add Thai with "Add a language" and Next. The speech model step
    follows, and Settings › Languages & transcription shows both choices. The selected model never changes by itself:
    open Settings after adding Thai and check the model is the one you picked.
26. Add and remove. In Settings › Languages & transcription tap "Add a language". The sheet has a search box that
    matches the English and the native name, and languages already in the list say "Added". Pick Japanese: it lands at
    the end, switched off, and the sheet closes. Swipe a row to the left: Remove appears. Remove Japanese. Recordings
    you made before don't change. Remove every language: the list says "No languages yet" and explains that Whisper
    works out the language of each phrase.
27. Dragging, with haptics. Turn Haptics on. Touch and hold a row, or the grip at its left: the row lifts with a
    selection tap. Drag it two places and let go. The rows settle without a jump or a flicker, and the new order stays
    after you leave the screen and come back. Let go in the same place: the row slides back. Turn Haptics off and repeat:
    nothing vibrates.
28. Dragging, with Reduce Motion. Turn Reduce Motion on (Android: Remove animations). Drag a row: the rows jump to
    their new places instead of sliding.
29. TalkBack and VoiceOver. With TalkBack (Android) or VoiceOver (iPhone) on, a row offers "Move up", "Move down" and
    "Remove" as actions, and the first row has no "Move up". Each does what it says and saves the order once. Remove
    isn't reachable by swiping through the screen until you've opened the row.
30. The default language. The first language that's switched on says "On at the start · used when unsure". Switch it
    off: the next one on takes the line.

### Recording

31. Chips during a real recording. Start a recording with English and Thai on. Under the source chip the Record screen
    shows "LANGUAGES" and one chip per language in list order, ticked when on, and "Tap to change. It applies from now
    on." for your first three recordings. The two "Lock the phone" notes are gone while the chips show. Speak English for
    half a minute, tap Thai off, speak, tap it on again. After the first change a line under the chips reads for
    instance "English only from 0:32". The timer and Stop stay in view with the phone at font size 1.3 times the default
    and a long list.
32. Undo, and what stays free. Tap a chip. A message names the change ("Thai off from 0:32") with the line "The part
    before keeps English and Thai" and an Undo button. While it shows, Pause, Resume, Bookmark and Stop all work on the
    first tap, and the message doesn't block them. Tap Undo within 3 seconds: both the chip and the line under the chips
    go back. Turn a chip off and on again within 10 seconds: the line under the chips doesn't appear, because the two
    changes merge. Switch everything off while paused: the line reads "Any language" and "each phrase is detected".
33. A start from the lock screen. With the phone locked, start a recording from the lock-screen card or the quick-start
    tile. Don't touch the chips. Unlock, open the app and open the Record screen: it shows the chips with your list's
    defaults, and a change works as in item 31. Stop it. Open Details on the recording: it has the defaults as one set,
    not a mix. Repeat with the recording started and stopped without ever opening the app.
34. Models that don't know a language. In Settings select Parakeet with Thai in the list. The Thai row is greyed with
    "Parakeet doesn't know Thai", its switch still works, and a line under the list says "Your list is kept for the other
    models." The Record screen shows Thai as a dashed chip you can't press, and "Parakeet doesn't know Thai." Select
    GigaSpeech 2 Thai: the Record screen shows one dashed chip, "Thai · GigaSpeech 2 Thai", and "This model writes
    everything as Thai." for the first three recordings.

### Models that fit

35. A model that doesn't know your default language. Put English first and Thai second, then select GigaSpeech 2 Thai.
    The English row stays in full colour with "On at the start · used when unsure", and no line about the list being
    kept shows. The model row reads "On this phone · 157 MB · Thai only". Under it Settings shows "GigaSpeech 2 Thai
    doesn't know English", the line that the model writes everything as Thai, and the button "Use Whisper small". The group's summary says "Model doesn't know English" in red. Tap the button: the
    notice and the red text go. Nothing else switches the model.
36. Suggestions. With Thai then English and Whisper small selected, Settings shows a row "Suggested for Thai:
    GigaSpeech 2 Thai" with "See". "See" opens the "Speech model" sheet with every model, its size, and "Not
    downloaded" or "On this phone". Remove Thai from the list: the row goes. With GigaSpeech 2 Thai selected and Thai
    then English in the list, there is no suggestion row: the app doesn't offer Whisper small as a suggestion.
37. Speech model credits. Settings › About & help › "Speech model credits" opens docs/speech-models.md on GitHub in the
    browser, and each licence link on that page loads.

### Transcribing

38. Mixed English and Thai with Whisper small. Select Whisper small, switch English and Thai on, and record two minutes
    that alternate English and Thai sentences. Stop and wait for the transcript. Thai lines come out complete, not cut
    off mid-sentence. The line under the title lists "English, Thai" with the larger share first, and the Thai lines
    carry a small TH tag after their text. English lines carry none. Open Details: "Languages" names both, then "Heard:
    English 81% · Thai 19% of the words" with your own numbers, and the Summary row says "Written in English, the main
    language". There is no bar, because both languages were on the whole time. Now record again and tap Thai off half-way:
    Details shows a bar with an "EN + TH" part and an "English" part, and the times under it. A recording that is all one
    language shows no tags.
39. The same Thai recording with GigaSpeech 2 Thai, next to each other. Take a Thai recording with one speaker. Save a
    screenshot of its transcript, select GigaSpeech 2 Thai in Settings, and use Transcribe again with "The same for the
    whole recording" and Thai. Put the two screenshots side by side. Write down which words differ and which one reads
    better. Accuracy isn't measured yet (SCR-1130), so this is a first look: note a Thai speaker's
    judgement, not a number. Then say a Thai sentence with English words in it. GigaSpeech 2 Thai is expected to write
    the English as Thai letters or leave it out. Note what each model does with it.
40. A 30 minute Thai recording with Whisper small. With Thai the only language that's on, record or import 30 minutes of
    Thai speech and transcribe it with Whisper small. Write down how long it took, whether the phone got hot, and
    whether the battery saver stopped it. Whisper cuts a phrase short when it reaches 6 tokens per second of audio, and
    the app then decodes that phrase once more with silence added, which takes two to four times as long. The retry runs
    only for a phrase that reaches the limit exactly or goes over it, once per phrase, and never for a phrase of 28
    seconds or more. The app doesn't count how often it runs. Compare the total time with the recording's length, and
    read the transcript for sentences that stop early, since a high ratio with whole sentences means the retry ran
    often and a low ratio with cut sentences means it didn't run.
41. Vocabulary and the Thai model. Add a Thai word to Settings › Languages & transcription › Vocabulary, as a heard-as
    form with a write-as, then say a sentence with it with GigaSpeech 2 Thai selected. Do the same with Whisper small.
    Write down whether the Thai model writes your word and whether the vocabulary changes anything else. Whisper small
    can't use it: it takes the clean-up on the server only.
42. Chinese or Cantonese with SenseVoice. Select SenseVoice Small and switch Chinese and Cantonese on. Say a Mandarin
    sentence and a Cantonese sentence. The lines carry ZH and YUE tags. With only Chinese on, say a Mandarin
    sentence and then a Cantonese one: the Cantonese line keeps its text and is tagged YUE, the language SenseVoice
    heard. SenseVoice doesn't know Thai: Thai speech comes out as Chinese characters, which is expected.

### Transcribe again

43. On an uploaded recording. Open a recording that is already on the server and choose Transcribe again in its menu.
    A sheet opens with the text "The summary is made again afterwards. Which languages?", "As recorded" picked and
    the languages it was recorded in, "The same for the whole recording" with "Pick them here", and the button
    "Transcribe again". Close the sheet without tapping the button: nothing changes. Open it again, pick Thai only and
    tap the button.
    For a recording that hasn't uploaded yet, the sheet leaves out the sentence about the summary. When the selected
    model isn't the one used before, a line says "With GigaSpeech 2 Thai this time."
44. The web page after it. Wait for the phone to finish and upload. On the web, reload the recording: the transcript is
    the new one, the summary is made again from the new lines (and the clean-up too, if the recording had one), and
    speaker names you typed are still there. After Thai only, the label under the title says "Thai", and no line has a
    tag, because Thai is now the main language. Then use Transcribe again with English and Thai: the label says both, it
    opens a pop-up with "Heard: …", and the lines not in the main language carry a tag. Search for a phrase from the old
    transcript: it isn't found. Search for one from the new transcript: it is. A person you shared the recording with
    sees the same. No webhook fires: the receiver sees no new `transcript.ready`.
45. Offline. Turn the phone's network off, use Transcribe again on an uploaded recording, and wait for it to finish.
    Turn the network on: the new transcript reaches the server on the next upload, without a second tap.

## 1. Pressed states

Tap and hold each of these and look for a visible change on touch-down, within about 100 ms (a screen recording
stepped frame by frame shows it):

- a recording row, a Settings row, a Sources row;
- a button (Record, Save), an icon button in a header, a chip;
- a tab in the tab bar and a tab on the recording page;
- a row in a bottom sheet.

Slide your finger off before releasing: the press should cancel and nothing should fire.

## 2. Busy actions

Start a slow action (Sign in, Retry on a failed recording, Save with the server throttled or in a slow network) and tap
the control again while it works. The control shows it is busy and the second tap does nothing. A toggle moves at once;
switch the server off and flip one, and it should move back and show a toast with the error.

## 3. Haptics

- With Haptics on: starting a recording, stopping it, and picking a tab, a chip or a sheet option each give a light
  tap. A failure gives the error pattern.
- Turn Haptics off in Settings › Recording and repeat. Nothing should vibrate.
- Turn it on again and check it persists after you close and reopen the app.
- Look at the Haptics row on the Recording group of Settings. Its description is clamped to one line, so "A light tap
  when you start, stop or pick something" is cut off. Note how much of it shows. This is a known limit of
  `SettingsRow`.

## 4. Transitions

For each kind, check the motion looks like the rule and nothing flashes white or jumps.

| Kind     | Try                                                                                 | Expect                                                          |
| -------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Drill-in | open a recording, Vocabulary, Buttons and shortcuts, a recorder, a shared recording | the platform push; the header title is there on the first frame |
| Task     | tap Record, open Sign in, Connect a recorder, a shared file                         | slides up from the bottom, closes with the ✕                    |
| Tab-root | switch between Recordings, Sources and Settings                                     | a 150 ms cross-fade, no slide                                   |
| Handoff  | finish sign-in                                                                      | no screen of its own; you land on Recordings                    |
| Sheet    | open any sheet                                                                      | rises over a dimmed backdrop, one look on both platforms        |

Open a recording from a list row: the header should already show the title, date, length and source before the
transcript loads, with grey placeholders for the rest.

## 5. Back gestures

On every stack screen (every drill-in and task route in `src/navigation/routeRules.ts`):

- iPhone: swipe back from the left edge returns to the previous screen. On a task screen, the ✕ closes it.
- Android: with gesture navigation on and predictive back enabled in developer options, a slow back swipe previews the
  previous screen and finishing it goes back. The back button does the same.
- Cancelling a swipe halfway leaves you where you were.

## 6. Sheets

For every sheet (recording actions, share, speakers, webhook, language, and the rest):

- drag it down and it closes;
- tap the backdrop and it closes;
- Android: the back button closes the sheet and doesn't leave the screen;
- a sheet that has a text field moves above the keyboard.

## 7. Reduce Motion

Turn Reduce Motion on (Android: Remove animations). Repeat sections 4 and 6. Pushes and slides become a fade and sheets
appear without travelling.

## 8. Font size

- At the largest default font size: every screen stays usable, body and transcript text grows, and chrome text (headers,
  pills, buttons, tab labels, chips) grows by at most 20%. Nothing overlaps or is cut off in the tab bar, the mini-player
  or a banner.
- One notch above the largest default (Android: the "Display size and text" extra-large steps; iPhone: Larger
  Accessibility Sizes, first step): the recording page and Settings still scroll to everything and no button is
  unreachable.

## 9. Density

Compare the Recordings list (P2) and the recording page (P4) with their mock-ups, in light and dark.

- Recordings: count the rows visible without scrolling on a 412 × 892 dp phone (a phone with a different height shows
  more or fewer). It should match the mock-up's count, and each row is a title and one meta line.
- Recording page: the header, tab row and the first lines of transcript should all fit above the 56 dp mini-player.
  Count the transcript lines visible and compare with the mock-up. The speaker's name starts the first line of the
  turn. Timestamps read m:ss, or h:mm:ss over an hour.
- At most one banner shows at a time. If two notices apply, a "+N" opens the rest in a sheet.

Write down any difference with the screen, platform and phone model (in your own notes, not in the repo), and fix it or
file it as a bug.
