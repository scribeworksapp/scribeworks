# SCR-1133 mock-ups: denser phone screens, tap feedback and transitions

Every phone screen redrawn on one type scale, at a real phone width, plus the pressed, busy and transition rules. Colours, fonts and the overall look stay the same; sizes, row structure and the number of blocks change.

Open [`scr-1133-phone-density-mockups.html`](scr-1133-phone-density-mockups.html) for every screen with its notes and a light/dark toggle. The PNGs in `png/` are the same screens at 2×, in light and dark. `before-*.jpg` are screenshots of today's recording page on an Android phone, used as the "before" frames.

![The recording page while transcribing](png/p4-recording-transcribing-light.png)

## What changes

- **Frames.** Mock-ups are drawn at 412 × 892 dp (Android) and 393 × 852 (iPhone), not the old 340 px frame, so numbers carry straight into code (D14).
- **One type scale** in `theme/tokens.ts`: caption 11/14, meta 12/16, small 13/18, body 15/20, transcript 16/22, title 18/24, screen 22/28, display 44/52. A lint rule stops screens setting their own `fontSize`. Chrome caps font scaling at 1.2; body and transcript text scale fully.
- **Recording page.** The title and ⋯ sit in the nav bar, the meta line carries the state pill, a 56 dp mini-player docks at the bottom (D1), and the three-step timeline becomes one status line that opens the full steps in a sheet. At most one notice banner shows, chosen by priority (D3). 24 transcript lines are visible on first open at default size (18 with speakers), against 1 today.
- **Lists and Settings.** Rows are 58 dp (two lines) or 48 (one line). Recordings shows 8 rows above the fold, against 4. Settings shows the server host only, on one line, and keeps today's order until SCR-1132 (D10).
- **Taps.** One shared `Tappable` gives every control pressed, busy and disabled states, and key moments get a haptic (D8).
- **Transitions.** Each kind of move has one rule: drill-in (platform push), task (modal, slides up), tab (150 ms fade, D6) and sheet (one shared bottom sheet, `@gorhom/bottom-sheet`, D7). The native back button replaces the custom `BackButton`, so the iOS swipe and Android predictive back work everywhere.

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
|  | Interaction | `interaction-*` |
| P1 | Sign in | `p1-sign-in-*` |
| P13 | Shared recording | `p13-shared-recording-*` |
| P14 | Voice profile | `p14-voice-profile-*` |
| P14B | Reading a part | `p14b-reading-a-part-*` |
| P16 | Lock screen start | `p16-lock-screen-start-*` |
| P17 | Buttons and shortcuts | `p17-buttons-and-shortcuts-*` |
| P2 | Recordings | `p2-recordings-*` |
| P3 | New recording | `p3-new-recording-*` |
| P4 | Recording transcribing | `p4-recording-transcribing-*` |
| P4A | First frame of the push | `p4a-first-frame-of-the-push-*` |
| P4B | Synced server still finding speakers | `p4b-synced-server-still-finding-speakers-*` |
| P4C | Synced with speakers playing | `p4c-synced-with-speakers-playing-*` |
| P4D | Summary tab | `p4d-summary-tab-*` |
| P4E | Tap the status line | `p4e-tap-the-status-line-*` |
| P4F | A notice that needs an action | `p4f-a-notice-that-needs-an-action-*` |
| P4G | Font size 1 3 phone set large | `p4g-font-size-1-3-phone-set-large-*` |
| P5 | Sources | `p5-sources-*` |
| P6 | Settings first screen | `p6-settings-first-screen-*` |
| P6B | Settings scrolled | `p6b-settings-scrolled-*` |
| P7 | Vocabulary | `p7-vocabulary-*` |
| P7C | Connect a recorder | `p7c-connect-a-recorder-*` |
| P8 | Recorder | `p8-recorder-*` |
| P9 | Shared in from another app | `p9-shared-in-from-another-app-*` |
| S1 | Shared sheet a menu | `s1-shared-sheet-a-menu-*` |
| S2 | Shared sheet options | `s2-shared-sheet-options-*` |
| S3 | Shared sheet a form with the keyboard | `s3-shared-sheet-a-form-with-the-keyboard-*` |
|  | Scale | `scale-*` |
|  | Strips | `strips-*` |
|  | Transitions | `transitions-*` |

## Decisions

Recorded on SCR-1133 in ShipLean on 12 Dec 2026.

| # | Question | Answer |
|---|---|---|
| D1 | Where does the player go on the recording page? | A mini-player docked at the bottom, 56 dp (P4) |
| D2 | Where does the speaker's name go in the transcript? | Tinted name starting the turn's first line, inside the text (P4c) |
| D3 | How many notices show at once? | One banner: failed, then needs you, then suggestion; +N opens the rest in the sheet |
| D4 | Clean-up isn't set up, and a member can't fix it. What shows? | A quiet label in the tab row; tap for the reason |
| D5 | How are transcript times written? | m:ss under an hour, h:mm:ss over it; the column fits the longest (44 or 56 dp) |
| D6 | Switching tabs? | 150 ms cross-fade |
| D7 | Which bottom sheet replaces the 11 Modals? | @gorhom/bottom-sheet on reanimated: one look on both platforms; reanimated comes in for motion anyway |
| D8 | Haptics? | On, with an app switch (Settings › Recording) |
| D9 | Continuity animations (row title flies into the header, record button grows into Record)? | A follow-up Feature, only if smooth on the test phone while transcribing |
| D10 | Settings structure, given SCR-1132's grouped Settings? | Keep today's order until SCR-1132 |
| D11 | Where does the mobile-design guidance live, so this doesn't drift again? | Repo skill .claude/skills/mobile-design + AGENTS.md pointer + an SCR project prompt telling planners to load it for phone work Also in the ShipLean planning guide. Its own Feature, SCR-1134, not part of SCR-1133. |
| D12 | Record timer size? | 44 mono (P3) |
| D13 | Build order with SCR-1132? | SCR-1133's tokens, Tappable and BottomSheet first; SCR-1132 builds on them |
| D14 | Mock-up frames from now on? | 412 × 892 for Android and 393 × 852 for iPhone, in every phone mock-up and design-parity shot Also in the ShipLean guidance (SCR-1134). |
| D15 | The one-line wording in the table above? | Use it as drawn |

The one-line wording that replaces longer text (D15) is listed in the page's Decisions section.

## Regenerating

The page is generated; edit it and re-run the screenshots:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell> node /tmp/pw/shoot-mockups.mjs design/scr-1133-phone-density/scr-1133-phone-density-mockups.html
```
