# SCR-1027 mock-ups: your own voice profile, re-planned

SCR-1027 re-plans SCR-14 (your own voice profile) on current `main`. Under SCR-1027's D1, the SCR-14 mock-ups in [`../scr-14-voice-profile`](../scr-14-voice-profile/README.md) are still the design, so this folder doesn't redraw them all. It draws only what the re-plan changes or adds:

- The phone now finds the speakers itself ([SCR-861](../scr-861-on-device-speakers/README.md)), picks out its owner and uploads a hint.
- The settings nav and the speaker menu on `main` differ from what SCR-14 drew.
- Three conditions are new: a missing or lost voice-key folder, a retention-policy link that changes while voice profiles are on, and the consent record you can download.

Open [`scr-1027-voice-profile-mockups.html`](scr-1027-voice-profile-mockups.html) in a browser to see every screen with its notes, in light or dark. Each screen is tagged Holds, Changed, New or Replaced, and a changed screen has a "Was in SCR-14" line under it. The PNGs in `png/` are the same screens at 2×, in both themes. They follow the brand kit in [`../brand`](../brand/README.md). The sample data is SCR-14's.

![The phone's owner hint on the web (W10)](png/w10-the-phone-s-owner-hint-on-the-web-light.png)

## Screens

| Screen | Name | Status | PNG (light / dark) |
|---|---|---|---|
|  | How it works (diagram) | Changed | `how-*` |
| W1 | Your voice profile, not made | Changed | `w1-your-voice-profile-not-made-*` |
| W5 | Your voice profile, made, and where it is | Changed | `w5-your-voice-profile-made-where-it-is-*` |
| W7 | Recording page: speakers found on the phone, you Matched, and a suggestion | Changed | `w7-recording-page-speakers-found-on-the-phone-you-matched-and-a-suggestion-*` |
| W7b–e | Speakers card variants | New | `w7b-e-speakers-card-variants-*` |
| W8c | Admin: a Postgres server with no voice-key folder | New | `w8c-admin-a-postgres-server-with-no-voice-key-folder-*` |
| W8d | Admin: saving a new retention-policy link while voice profiles are on | New | `w8d-admin-saving-a-new-retention-policy-link-while-voice-profiles-are-on-*` |
| W10 | The phone's owner hint on the web | New | `w10-the-phone-s-owner-hint-on-the-web-*` |
| W11 | Your consent record (download) | New | `w11-your-consent-record-download-*` |
| P1 | Settings, with the Voice profile row | Changed | `p1-settings-with-the-voice-profile-row-*` |
| P5 | Your voice profile on the phone | Changed | `p5-your-voice-profile-on-the-phone-*` |
| P6 | The phone's You mark on its own speakers (SCR-861 P3) | Replaced | `p6-the-phone-s-you-mark-on-its-own-speakers-scr-861-p3-*` |
|  | States S1, S2, S7 (changed), S8, S9 (new) | | `states-*` |

SCR-14's W2, W3, W6, W8 (a, b), W9, P2, P3, P4, S3 and S5 hold as drawn. W2 and W3 take W1's nav.

## What changed and why

- **How it works:** The phone picks its owner among its own speakers and sends only `{ number, score, modelSha }`. When the audio arrives, the server checks that speaker again under its own rule (D19, D20, D34). Prints are encrypted with their own key ring, kept in a folder and never in the database (D12).
- **W1:** The nav matches `main`. AI and Usage are built, Voice profile comes after Usage, and Voice profiles comes after Server webhooks. Neither has a "New" pill (D33).
- **W5 and P5:**
  - The place labels come from the plan's contract: "Has it", "Gets it at next sync" and "Removes it at next sync".
  - No warning comes before the 12-month deletion (D10).
  - A phone drops its copy when it signs out, after 30 days without a sync, or when the app is reinstalled (D37).
- **W7:** The speakers were found on the phone. The ⋯ menu is `main`'s, "Merge into…" only, with "Not me" added. The "You · Matched from your voice profile" details row is gone (D33).
- **W7b–e:**
  - b: A lone matched speaker shows ⋯ only for "Not me".
  - c: Someone the recording is shared with sees no match state (D27).
  - d: "Not me" clears a name the match gave (D23).
  - e: A hand rename clears the match (D29).
- **W8c:** On Postgres, Turn on stays dimmed until `SCRIBEWORKS_VOICE_KEYS_DIR` points at a mounted folder that every instance shares (D12).
- **W8d:** When the admin saves a new policy link, everyone signs again (D28). A dialog confirms it first and holds the three checklist ticks (D45).
- **W10:** The phone's hint shows as "Is this you?" until the server has the audio, and never as Matched without it (D20). After the check it's Matched or still asks (D34). Nothing marks where the hint came from (D40), and nothing shows while the check runs (D41).
- **W11:** `consent-record.txt` uses the plan's tab-separated format, one line per signed consent.
- **P1:** The Voice profile row sits under Transcription, next to "Find speakers on this phone".
- **P6:** SCR-14's P6 is retired (D32). SCR-861 P3's dashed You mark is the phone's only voice-profile mark in v1 (D42). Renaming the speaker on the phone clears it (D43).
- **States:**
  - S1 has seven reasons ("Too loud" is new), with one wording for web and phone.
  - S2 uses the contract's off wording.
  - S7 covers both a new consent text and a new policy link, with one line (D44).
  - S8 is new: the server can't read a stored print, and the admin page counts the prints it can't read (D36, D46).
  - S9 lists the phone row's five values.

## Decisions drawn

D40–D46 came out of drawing these screens. They were settled on 10 Dec 2026 in the Lavish review, all as recommended. All decisions are recorded on SCR-1027.

| # | Question | Drawn as |
|---|---|---|
| D40 | Does "Is this you?" say the phone suggested it? | No. The "Found on phone" tag already says where the speakers came from (W10) |
| D41 | Does the web show the server checking a hint? | No. The row updates when the check is done (W10) |
| D42 | What does the phone show after the server decides? | Only its own dashed You mark. Matched, "Is this you?" and "Not me" are on the web (P6) |
| D43 | "Not me" on the phone? | No. Renaming that speaker clears the mark (P6) |
| D44 | What does a person read when the consent text or the policy link changes? | "What you agreed to has changed. Matching is paused until you sign again." This replaces the contract's `reconsentLabel` (S7) |
| D45 | Does the admin confirm a new policy link? | Yes, in a dialog with the count and the checklist (W8d) |
| D46 | Is the admin told when prints can't be read? | Yes. `AdminVoiceView` gains `unreadableLabel`, "2 voice prints can't be read", which shows a count, never who (S8) |

D10, D23, D27–D29 and D32–D37 were still open when these were drawn. They are drawn as recommended.

## Regenerating the PNGs

```sh
CHROME=<chromium-headless-shell> node design/shoot-mockups.mjs design/scr-1027-voice-profile/scr-1027-voice-profile-mockups.html
```

`shoot-mockups.mjs` now also accepts ids such as `W8c` and `W7b–e`, and it shoots a screen drawn as cards on a stage, with no phone or browser frame, as that stage.
