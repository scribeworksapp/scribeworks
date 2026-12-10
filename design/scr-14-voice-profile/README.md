# SCR-14 mock-ups: your own voice profile

Each person can make a voice profile of their own voice, once, by reading a short passage. ScribeWorks then labels them as You in their own recordings. The server does it after it finds the speakers in an uploaded recording, and the person's own phones show You on their lines. It's opt-in per person, and it needs their signed consent. The server switch is off until an admin publishes a retention policy and turns it on. Turning it off deletes every voice print.

Open [`scr-14-voice-profile-mockups.html`](scr-14-voice-profile-mockups.html) in a browser to see every screen with its notes, and switch between light and dark. The PNGs in `png/` are the same screens at 2×, in both themes. They follow the brand kit in [`../brand`](../brand/README.md). They extend the screens that are already built: the web settings nav (You / This server), the recording page's Speakers card and turn headers from [SCR-5](../scr-5-speakers/README.md), and the phone Settings screen.

![Consent (W2)](png/w2-consent-light.png)

## Screens

v1 is lean (D4), so read a passage is the only way to make a profile. W4 (pick clips from recordings), S4 and S6 belonged to that path and are left out, and the other ids keep their numbers.

| Screen | Name | PNG (light / dark) |
|---|---|---|
| W1 | Your voice profile: not made | `w1-your-voice-profile-not-made-*` |
| W2 | Consent | `w2-consent-*` |
| W3 | Read a passage (recording, step 2 of 3) | `w3-read-a-passage-recording-step-2-of-3-*` |
| W5 | Your voice profile: made, where it is | `w5-your-voice-profile-made-where-it-is-*` |
| W6 | Delete confirmation | `w6-delete-confirmation-*` |
| W7 | Recording page with you matched and a suggestion | `w7-recording-page-with-you-matched-and-a-suggestion-*` |
| W8 | Admin: voice profiles switch (a: turning on, b: on) | `w8-admin-voice-profiles-switch-on-a-*`, `w8-admin-voice-profiles-switch-on-b-*` |
| W9 | Admin: turn off and delete all voice prints | `w9-admin-turn-off-and-delete-all-voice-prints-*` |
| P1 | Settings with Voice profile row | `p1-settings-with-voice-profile-row-*` |
| P2 | Consent sheet | `p2-consent-sheet-*` |
| P3 | Read a passage (a: reading, b: a part failed) | `p3-read-a-passage-a-*`, `p3-read-a-passage-b-*` |
| P4 | Profile ready + test it | `p4-profile-ready-test-it-*` |
| P5 | Your voice profile: made | `p5-your-voice-profile-made-*` |
| P6 | Recording kept on the phone with You lines | `p6-recording-kept-on-the-phone-with-you-lines-*` |
|  | How it works (diagram) | `how-*` |
|  | States S1, S2, S3, S5, S7 | `states-*` |

## What each shows

- **W1:** the new Settings › Voice profile page under You. It says what a profile does and what it isn't, and has one Create button. Below it is the retention line, with links to "Voice profiles and the law" and the server's retention policy. The policy link is always there, because the switch can't be turned on without one.
- **W2 and P2:** the consent screen (D3). It says "voice print" and "biometric identifier", the one purpose, and where the print is kept (the server by name and your phones). It also says how long (until you delete it, or 12 months after you last sign in), that it's never sold or shared, and how to delete it. Under the text is a tick box, "I agree to ScribeWorks making and keeping my voice print as described", and a "Type your full name to sign" field. "Sign and create my profile" works only when both are done.
- **W3 and P3:** three short passages, one per screen. The bar fills with accepted seconds of speech (0–30 s), and a mark shows the 20 s minimum. A part that fails a check isn't counted, and the screen gives one plain reason.
- **W5 and P5:** when and how the profile was made, and "Download your consent record". "Where it is" lists the server and each signed-in phone with its last sync. Then comes the expiry line, "Deleted on 6 Dec 2027 if you don't sign in before then" (D11), and Test it, Make it again and Delete.
- **W6:** "Deletes it from the server now and from your 2 phones at their next sync. Names already in transcripts stay."
- **W7:** a Matched chip next to the existing You pill, with the tooltip "Recognised from your voice profile". A second cluster of the owner's voice asks "Is this you? Yes, it's me / No". The row menu adds "Not me".
- **W8:** the admin page under This server (D2).
  - (a) Off, with the form to turn it on: a required retention-policy URL, three operator ticks ("We have published the retention policy above", "People here can't be made to create a profile", "We've read Voice profiles and the law") and "Delete a profile after [12] months without signing in (1–24)". Turning on is logged.
  - (b) On: the same fields, and "4 people have a voice profile" without saying who. There is no separate Delete all.
- **W9:** "Turn off and delete all voice prints", which needs DELETE typed. Prints go from the server at once and from phones at their next sync.
- **P1:** a Voice profile row in a new Speakers group. Its value is On, Not set up, or Off on this server.
- **P4:** Voice profile ready, then Test it, with the result in words.
- **P6:** a recording whose audio stayed on the phone. Your lines show as You and the rest as "Not identified", with "Recognised on this phone from your voice profile. Upload the audio to find the other speakers." These labels aren't uploaded (D15), so there's no web version.
- **States:**
  - S1: the six reasons a part fails.
  - S2: switched off by the admin, and "Your voice profile was deleted" after a switch-off.
  - S3: needs making again after a model change.
  - S5: the Test it results, Strong / OK / Weak.
  - S7: consent needed again. Matching is paused until "Review and sign again".

No match score is shown as a number on any screen a person sees.

## Decisions drawn

Where they differ, the settled D1–D4 win over the later D21–D39. Switching off deletes every print (D2, not D33). Consent is a tick plus a typed name (D3, not D35). v1 is read-a-passage only (D4, not D28).

| # | Question | Drawn as |
|---|---|---|
| D2 | The server switch | Off by default. Turning on needs a published retention-policy URL and three operator ticks, logged. Turning off deletes every voice print after DELETE is typed (W8, W9, S2) |
| D3 | Consent | Voice print, biometric identifier, purpose, where, how long, never sold or shared, how to delete. A tick and a typed full name sign it. The record is kept and can be downloaded. Changed text means signing again (W2, P2, W5, S7) |
| D4 | Size of v1 | Read a passage on web and phone; picking clips from recordings comes later |
| D11 | Retention | 12 months after the last sign-in (admin sets 1–24), warned 30 days before. Phones drop it on sign-out or after 30 days without a sync (W5, W8) |
| D15 | Phone You labels | Shown on the phone only, not uploaded (P6) |
| D21 | Whose profiles are matched | Only the recording owner's own profile (W7) |
| D22 | Phone labels its owner | Yes, in a later wave (P6) |
| D25 | Embedding model | CAM++ zh_en; a profile from another model must be made again (S3) |
| D26 | Where the print is made | On the server, for web and phone; each part's audio is deleted at once |
| D27 | Read a passage | 3 parts, about 10 s each, 30 s in all, 20 s at least; one reason when a part fails (W3, P3, S1) |
| D29 | Matching | Matched, or "Is this you?" when less sure; scores not stored or shown (W7) |
| D30 | What a match changes | Names unnamed speakers only; "Not me" is kept (W7) |
| D31 | Updates itself | No; make it again |
| D34 | Protection | Encrypted at rest, hard-deleted; secure storage on the phone |
| D36 | What admins see | A count, never who (W8) |
| D39 | Legal docs | Linked from consent and the admin page; the pages themselves aren't drawn |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram and the states in both themes:

```bash
npm i --prefix /tmp/pw playwright-core@1 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-14-voice-profile/scr-14-voice-profile-mockups.html
```
