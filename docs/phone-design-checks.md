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
server that is empty: no AI provider, and sign-in with Google. Have an OpenRouter key ready for 11.

### Wizard

1. Fresh install, first sign-in. Install the build and sign in. The wizard opens straight after sign-in, on Welcome,
   without a trip through Recordings first. It lists Languages, Permissions, Upload and privacy and a test recording.
2. Not now. On Welcome, tap "Not now". You land on Recordings with no question asked. Run setup again (see 17) before
   you go on.
3. Welcome, then Set up. Tap "Set up". The progress moves one step at a time. Every step before
   the last has "Skip" and a close cross. The last step has "Later" and no cross.
4. Languages. The language is pre-picked when the phone's language is one Whisper has, and Skip puts Detect back if you
   didn't change it. "Best fit" marks Whisper small. Pick a language other than English: Parakeet is greyed with
   "English only".
5. Model download carries on. Leave "Download now" on, tap Next, and carry on to the end of the wizard. The download
   keeps going after the wizard closes. Its progress shows in Settings › Languages & transcription. Recording works
   meanwhile. Turn the phone's Wi-Fi off before tapping Next on a second run: the download doesn't start, and the
   "Finish setting up" card on Recordings has a Speech model row that starts it.
6. Closing midway and reopening. On a fresh run, set a language, tap Next to reach Permissions, then swipe the app
   away in the app switcher and reopen it. You land on Recordings, not in the wizard. The language you set is still
   set. Permissions and Upload and privacy are on the "Finish setting up" card as Recommended, with the optional steps
   under them. Languages isn't on it.
7. Closing with the cross. On a fresh run, tap the cross on Permissions. A "Stop setting up?" sheet offers "Keep going"
   and "Stop for now". Keep going returns to the step. Stop for now goes to Recordings with the unreached steps on the
   card. Android: the back button does the same as the cross.
8. Permissions, the system prompts. Android 15 or newer: Allow on Microphone and Notifications opens the system prompt
   for each, after the step has explained it. iPhone: the same two prompts, and no "Run in the background" row. Allow
   both: the rows read "Allowed".
9. Permission refused for good. Uninstall and start again. Refuse the microphone prompt (Android: twice, so the system
   stops asking). The row reads "Not allowed" with an "Open settings" button. Tap it: the system's settings page for the
   app opens. Allow the microphone there and return. The row reads "Allowed" without you leaving the step. Next works
   whichever way a permission is set. Repeat with Notifications. If the microphone stays refused, the "Finish setting up"
   card keeps a Permissions item, and Record explains why it can't start.
10. Battery setting (Android only). On "Run in the background", tap Allow. The system's battery-optimisation page opens.
    Allow ScribeWorks there and come back. The row reads "Allowed". Turn it off in the system page and come back: the
    row has its "Allow" button again. n/a on iPhone.
11. Upload and privacy. Both switches ("Upload audio", "Use mobile data") move at once. Change one here, then open
    Settings › Processing & upload: it shows the same value. Change it there and run setup again: the step shows the
    new value.
12. The test recording. On the last step tap "Record a test" and talk. The Record screen says "Test · stops at 0:30" and
    stops by itself at 30 seconds. The recording is called "Test recording", it's transcribed like any other, and you can
    delete it. On another run tap "Later": the wizard closes and nothing is recorded.
13. Back on "You're set up". Android: press back on the last step. Setup finishes without a question and you land on
    Recordings. n/a on iPhone, which has no back button.
14. Back during the test recording. Android: press back while the test recording runs. You return to the wizard and
    "Stop setting up?" doesn't open.
15. A real recording is already running. Start a real recording and leave the Record screen. Run setup again, go to the
    last step and tap "Record a test". The Record screen shows the real recording, without the "Test" line, and it
    carries on past 30 seconds. Stop it: it's saved under its own name.

### Existing installs and Run setup again

16. Update over an existing install. On a phone that already has a signed-in older build, install this build over it.
    No wizard opens. The "Finish setting up" card shows on Recordings only if a core step is unset (no speech model,
    microphone not allowed, no language), and lists only those items.
17. Run setup again. Settings › About & help › Run setup again. Every step opens showing your current values, and nothing
    is reset. The cross closes it without the "Stop setting up?" sheet. The card on Recordings doesn't change. A
    "Finish setting up" row in the same place brings the card back after you dismissed it.

### Admin steps

Sign in as an admin on the empty server.

18. Seven steps. The wizard has seven: Welcome, Languages, Permissions, Upload and privacy, AI provider, Who can join,
    and the last step. An ordinary account on the same server gets five.
19. Check key. On the AI provider step choose OpenRouter, paste a real key and tap "Check key". A wrong key shows an
    error and leaves the form editable. A good key succeeds. After it succeeds the form is locked, and it says where to
    change the provider (on the web). Next moves on. Settings › Clean-up & summaries shows the provider.
20. Who can join, from a Google account. The step offers the sign-up choices (people you approve, or only people you
    invite) and Add a domain. Sign in as an admin whose address is on a company domain: "Add" plus your domain is a suggestion
    you tap, and Next saves only what you added. Sign in as an admin with a gmail.com address: there is no
    "Add gmail.com" suggestion. Settings › Account & server shows the same choices.
21. Skipped on an environment-set server. On a server whose environment already sets the AI provider or the sign-up
    mode, that step is left out and the wizard has fewer than seven.

### Settings

22. Search. In Settings type a word from a row (for example "charging" or "language") in "Search settings". Matching
    rows appear with the match highlighted. Flip a switch in a result: it moves at once, and the group shows the same
    value. Tap a result's name: it opens the group at that row.
23. Needs attention. Refuse the microphone for good, or leave out the speech model. The group's summary line on the
    Settings screen turns red ("Microphone not allowed", "No speech model yet") and a dot shows on the Settings tab.
    Fix it and the dot goes. With nothing to fix there is no dot and no badge.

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
