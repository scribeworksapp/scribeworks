# SCR-14 mock-ups: your own voice profile

Each person can make a voice profile of their own voice, once, so ScribeWorks labels them as You in their own recordings. The server uses it after it finds the speakers in an uploaded recording, and the person's own phones use it to label their lines before upload. It's opt-in per person, and it's off on the server until an admin turns it on.

Open [`scr-14-voice-profile-mockups.html`](scr-14-voice-profile-mockups.html) in a browser to see every screen with its notes, and switch between light and dark. The PNGs in `png/` are the same screens at 2×, in both themes. They follow the brand kit in [`../brand`](../brand/README.md). They extend the screens that are already built: the web settings nav (You / This server), the recording page's Speakers card and turn headers from [SCR-5](../scr-5-speakers/README.md), and the phone Settings screen.

![Your voice profile, made, with where it is (W5)](png/w5-your-voice-profile-made-where-it-is-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| W1 | Your voice profile: not made | `w1-your-voice-profile-not-made-*` |
| W2 | Consent | `w2-consent-*` |
| W3 | Read a passage (recording, step 2 of 3) | `w3-read-a-passage-recording-step-2-of-3-*` |
| W4 | From my recordings: pick clips | `w4-from-my-recordings-pick-clips-*` |
| W5 | Your voice profile: made, where it is | `w5-your-voice-profile-made-where-it-is-*` |
| W6 | Delete confirmation | `w6-delete-confirmation-*` |
| W7 | Recording page with you matched and a suggestion | `w7-recording-page-with-you-matched-and-a-suggestion-*` |
| W8 | Admin: voice profiles switch (on) | `w8-admin-voice-profiles-switch-on-*` |
| W9 | Admin: switch off + delete all confirmation | `w9-admin-switch-off-delete-all-confirmation-*` |
| P1 | Settings with Voice profile row | `p1-settings-with-voice-profile-row-*` |
| P2 | Consent sheet | `p2-consent-sheet-*` |
| P3 | Read a passage (a: reading, b: a part failed) | `p3-read-a-passage-a-*`, `p3-read-a-passage-b-*` |
| P4 | Profile ready + test it | `p4-profile-ready-test-it-*` |
| P5 | Your voice profile: made | `p5-your-voice-profile-made-*` |
| P6 | Recording kept on the phone with You lines | `p6-recording-kept-on-the-phone-with-you-lines-*` |
|  | How it works (diagram) | `how-*` |
|  | States S1–S6 | `states-*` |

## What each shows

- **W1:** the new Settings › Voice profile page under You. It says what a profile does and what it isn't, and has a Create button and a "From my recordings instead" link. Below them is the retention line, with links to "Voice profiles and the law" and, when the admin set one, the server's retention policy.
- **W2 and P2:** the consent text. It is Joel's text, with "voice print", "biometric data", the server's name and the retention period. There's one "I agree, create my profile" button, and Not now.
- **W3 and P3:** three short passages, one per screen. The bar fills with accepted seconds of speech (0–30 s), and a mark shows the 20 s minimum. A part that fails a check isn't counted, and the screen gives one plain reason.
- **W4:** from my recordings, on the web only. Pick recordings you own whose audio is on the server, then pick the speaker that is you. Play the proposed clips and untick any that aren't only you. "34 s from 3 recordings · ready" leads to a 10-second live check.
- **W5 and P5:** when and how the profile was made, and the consent record, which you can download. "Where it is" lists the server and each signed-in phone with its last sync. Below are Test it, Make it again and Delete.
- **W6:** "Deletes it from the server now and from your 2 phones at their next sync. Names already in transcripts stay."
- **W7:** a Matched chip next to the existing You pill, with the tooltip "Recognised from your voice profile". A second cluster of Joel's voice asks "Is this you? Yes, it's me / No". The row menu adds "Not me".
- **W8 and W9:** the admin page under This server. It has the switch (built in the Agent access pattern), "Delete profiles after [12] months without signing in", an optional retention policy link, and "4 people have a voice profile" without saying who. Delete all needs DELETE typed.
- **P1:** a Voice profile row in a new Speakers group. Its value is On, Not set up, or Off on this server.
- **P4:** Voice profile ready, then Test it, with the result in words.
- **P6:** a recording whose audio stayed on the phone. Your lines show as You and the rest as "Not identified", with "Upload the audio to find the other speakers". The states section also shows the same recording on the web.
- **States:** S1 is the six reasons a part fails. S2 is switched off by the admin, with and without a profile kept. S3 is needs making again after a model change, including "remake from your recordings". S4 is "12 s more needed, from at least 1 more recording". S5 is the Test it results Strong / OK / Weak. S6 is a recording with no audio on the server, which can't give clips.

No match score is shown as a number on any screen a person sees.

## Decisions drawn (SCR-14 D21–D39)

| # | Question | Drawn as |
|---|---|---|
| D21 | Whose profiles are matched | Only the recording owner's own profile; others are named by hand |
| D22 | Phone labels its owner | Yes, in a later wave; the server's result wins when it has the audio |
| D23 | Server switch default | Off; the admin turns it on and can add a retention-policy link |
| D24 | Server-side transcription | Not in SCR-14 |
| D25 | Embedding model | CAM++ zh_en; a profile from another model must be made again (S3) |
| D26 | Where the print is made | On the server, for web and phone; each part's audio is deleted at once |
| D27 | Read a passage | 3 parts, about 10 s each, 30 s in all, 20 s at least; one reason when a part fails |
| D28 | From my recordings | Web only; 3 s+ clips, 30 s from 2+ recordings, then a 10-second live check |
| D29 | Matching | Matched, or "Is this you?" when less sure; scores not stored or shown |
| D30 | What a match changes | Names unnamed speakers only; "Not me" is kept |
| D31 | Updates itself | No; make it again |
| D32 | Retention | 12 months without signing in (1–24); phones drop it on sign-out, delete, switch-off, or 30 days without a sync |
| D33 | Switch off | Stops making, matching and phone copies; profiles stay until deleted or Delete all |
| D34 | Protection | Encrypted at rest, hard-deleted; secure storage on the phone |
| D35 | Consent | One "I agree" button; consent record kept after delete |
| D36 | What admins see | A count and Delete all, never who |
| D37 | Phone matching | Lines of 1.5 s+ that match are You; hints go up with the upload |
| D38 | Evaluation | Not drawn (a tool, no screen) |
| D39 | Legal docs | Linked from consent and the admin page; the pages themselves aren't drawn |

SCR-14's earlier D2–D4 differ in three places: switching off deletes every print, consent needs a typed name, and pick-clips waits for a later version. These screens follow the newer D33, D35 and D28 instead.

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram and the states in both themes:

```bash
npm i --prefix /tmp/pw playwright-core@1 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-14-voice-profile/scr-14-voice-profile-mockups.html
```
