# SCR-1132 mockups: first-run setup wizard and grouped Settings

This Feature makes two linked changes on the phone:

- **Grouped Settings.** Settings stops being one long scroll. Its first screen lists the groups, and each group has a one-line summary of how it's set.
- **First-run wizard.** After the first sign-in on a phone, a short wizard walks through the settings that matter. Every step can be skipped.

Each wizard step shows one section of one Settings group, using the same rows. What the wizard sets is then exactly what Settings shows, and a test can check that both write the same setting.

Open [`scr-1132-setup-wizard-mockups.html`](scr-1132-setup-wizard-mockups.html) in a browser to see every screen with its notes and a light/dark toggle. The PNGs in `png/` show the same screens at 2×, in light and dark. They follow the brand kit in [`../brand`](../brand/README.md). They start from the Settings screen as it is on main, which was P6 in [`../scr-2-v1`](../scr-2-v1/README.md) and has grown since.

![Which Settings group each wizard step shows](png/how-light.png)

These screens are covered by other Features. The languages list belongs to SCR-1128 (several recording languages), and here it appears only as the Settings list it's read from. The voice-profile screens belong to SCR-1027. The web app's Settings don't change.

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| G1 | Settings, first screen: the account card, groups with summaries, and search | `g1-settings-first-screen-*` |
| G2 | A group opened: Languages & transcription | `g2-a-group-opened-languages-transcription-*` |
| G3 | Processing & upload: When it runs, and Upload & storage | `g3-processing-upload-*` |
| G4 | Searching Settings | `g4-searching-settings-*` |
| G5 | About & help, with Run setup again | `g5-about-help-*` |
| P1 | Wizard: Welcome | `p1-welcome-*` |
| P2 | Wizard: languages and speech model | `p2-languages-and-speech-model-*` |
| P3 | Wizard: permissions (Android) | `p3-permissions-android-*` |
| P4 | Android's notification prompt | `p4-android-s-notification-prompt-*` |
| P5 | Wizard: upload and privacy | `p5-upload-and-privacy-*` |
| P6 | Wizard: done, with a test recording | `p6-done-*` |
| P7 | The "Finish setting up" card on Recordings | `p7-the-finish-setting-up-card-*` |
| P8 | An optional step opened from the card (Clean-up) | `p8-an-optional-step-opened-from-the-card-*` |
| P9 | Closing setup early | `p9-closing-setup-early-*` |
| P10 | Admin step: AI provider | `p10-ai-provider-admins-*` |
| P11 | Admin step: who can join | `p11-who-can-join-admins-*` |
| P12 | Done, for an admin | `p12-done-for-an-admin-*` |
|  | Wizard steps mapped to Settings groups (diagram) | `how-*` |
|  | States S1 to S9 | `states-*` |

## Settings groups

| Group | Holds |
|---|---|
| Account card | Server, account, role, shared with you, this phone, sign out. Admins also get Who can join (D12) |
| Languages & transcription | Languages (SCR-1128), speech model, vocabulary |
| Speakers & voice | Find speakers on this phone, speaker models, your voice |
| Clean-up & summaries | Clean up new recordings, default mode, show first, AI on your server (admins can change it, D13) |
| Recording | Permissions (D6), start from the lock screen, buttons, lock-screen card |
| Processing & upload | When it runs (when to transcribe, while locked, only while charging; D5), upload audio, mobile data, keep audio on phone |
| Connections | Agents, webhooks |
| About & help | Run setup again, finish setting up, guides, feedback, version |

## Decisions

The two questions on the Feature, and D1 to D11, were settled in the 2026-12-12 review. D12 to D14 came from the D11 answer and are still open, so the answers shown are the recommended ones. All of them are recorded on the Feature in ShipLean.

| # | Question | Answer |
|---|---|---|
| Q1 | Which steps does the wizard always show? | Welcome → Languages and model → Permissions → Upload and privacy → Done. Clean-up, Speakers and your voice, Vocabulary, Quick start and When it runs wait on the card |
| Q2 | Is regrouping web Settings in scope? | No, only the phone. Web Settings stays as it is |
| D1 | Languages and model: one step or two? | One step. The languages go on top, and the model is chosen from them below |
| D2 | When does the wizard show? | Once per phone, after the first sign-in. "Run setup again" is in About & help |
| D3 | A search box in Settings? | Yes, in v1. It searches on the phone, over a list that each row registers |
| D4 | How does the group list look? | An account card on top, 6 groups with summary lines, then About & help on its own |
| D5 | Move "When to transcribe"? | Yes, into a "When it runs" section of Processing & upload |
| D6 | Where do permissions live in Settings? | In a Permissions section at the top of Recording |
| D7 | Ask for permissions in the wizard, or when first needed? | In the wizard, and each one is explained first. A skipped one is still asked when it's first needed |
| D8 | A test recording at the end? | Yes. It's optional, lasts 30 seconds, and is kept like any recording |
| D9 | Where do the optional steps wait? | On a card at the top of Recordings. The card can be dismissed, and About & help brings it back |
| D10 | What do existing users see? | No wizard. They see the card only if a core step is unset |
| D11 | Does the first admin get server steps on the phone? | Yes: AI provider and who can join |
| D12 (open) | How can the phone change sign-up when the environment sets it today? | The server stores the sign-up mode and allowed domains, and admins can change them. The environment variables give the starting value, and when they're set they lock the setting, as with AI providers. The web People page gets the same control |
| D13 (open) | How much of the AI setup goes on the phone? | The provider type, the key or address, and the privacy switch. The server picks recommended models for Clean-up and Summary. Picking and testing models stay on the web |
| D14 (open) | Which admins get the server steps? | Any admin while the server has no AI provider. Who can join shows only with Google sign-in, and a step is left out when the environment already sets it |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram (`section#how`) and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-1132-setup-wizard/scr-1132-setup-wizard-mockups.html
```
