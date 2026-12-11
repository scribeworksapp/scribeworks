# Phone design checks

What the phone app's design rules promise, and how to check each one by hand on an Android phone and an iPhone. Jest and
the browser parity shots prove layout, wording and behaviour. They can't prove touch timing, haptics, native
transitions or gestures, so those are checked here, on a real build.

Use a release-like build: a development build or a TestFlight or Play internal build. Do the whole script once per
platform after any change to `src/ScribeWorks.Mobile/src/theme/`, `routeRules.ts` or a screen's layout.

## Before you start

- Sign in to a server with at least one finished recording that has a transcript and two speakers, one recording
  that is still transcribing, and one that failed.
- Settings › Recording › Haptics is on.
- The phone's font size is the default and Reduce Motion (Android: Remove animations; iPhone: Reduce Motion) is off.
- Keep the mock-ups open next to the phone: `design/scr-1133-phone-density/png/` has each screen at 412 × 892 dp.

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

Turn Reduce Motion on (Android: Remove animations). Repeat sections 4 and 6. Pushes and slides become a fade, sheets
appear without travelling, and nothing bounces or slides.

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
