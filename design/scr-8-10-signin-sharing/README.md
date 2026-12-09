# SCR-8 and SCR-10 mockups: sign-in, sharing and the identity proxy

SCR-8 builds on SCR-2's Google sign-in with admin approval (D3, D14). It adds the phone's browser handoff in detail, invite-only mode and invite links, roles, and sharing a recording with people or by a link on the server. SCR-10 puts the server behind a company identity proxy.

Open [`scr-8-10-signin-sharing-mockups.html`](scr-8-10-signin-sharing-mockups.html) in a browser for every screen with its notes and a light/dark toggle. The PNGs in `png/` are the same screens at 2×, in light and dark. They follow the brand kit in [`../brand`](../brand/README.md) and extend the settled v1 screens in [`../scr-2-v1`](../scr-2-v1/README.md).

![Confirm this phone, in the browser](png/p10-confirm-this-phone-in-the-browser-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| P10 | Confirm this phone, in the browser | `p10-confirm-this-phone-in-the-browser-*` |
| P11 | Back in the app | `p11-back-in-the-app-*` |
| P12 | Sign-in didn't finish | `p12-sign-in-didn-t-finish-*` |
| W6 | Sign-in, by sign-up mode | `w6-sign-in-by-sign-up-mode-*` |
| W8 | Settings › People, with roles and invites | `w8-settings-people-with-roles-and-invites-*` |
| W9 | Invite people | `w9-invite-people-*` |
| W7 | Accept an invite | `w7-accept-an-invite-*` |
| W10 | Share dialog, on W2 | `w10-share-dialog-on-w2-*` |
| W11 | Recordings, shared with me | `w11-recordings-shared-with-me-*` |
| W12 | A shared recording, as a viewer | `w12-a-shared-recording-as-a-viewer-*` |
| W13 | No access | `w13-no-access-*` |
| P13 | Shared recordings on the phone | `p13-shared-recordings-on-the-phone-*` |
| P14 | Phone sign-in through the proxy | `p14-phone-sign-in-through-the-proxy-*` |
| P15 | Phone settings, behind a proxy | `p15-phone-settings-behind-a-proxy-*` |
| W14 | The web behind a proxy | `w14-the-web-behind-a-proxy-*` |
| W15 | Settings › Sign-in (admins) | `w15-settings-sign-in-admins-*` |
| W16 | Check headers, when something's wrong | `w16-check-headers-when-something-s-wrong-*` |
| W17 | No identity arrived | `w17-no-identity-arrived-*` |
|  | States | `states-*` |

## Decisions

These were settled on 2026-12-05 in the Lavish review, and they are recorded on the Feature in ShipLean.

### SCR-8 D1 to D10

| # | Question | Answer |
|---|---|---|
| D1 | What happens when someone new signs in? | They wait for approval by default. SIGNUP_ENABLED=false makes it invite only |
| D2 | Let one email domain straight in? | Yes: SCRIBEWORKS_ALLOWED_DOMAINS approves them at once, and everyone else follows Q1 |
| D3 | Google only, or email and password too? | Google only, plus the identity proxy (SCR-10). No passwords |
| D4 | How does an invite reach someone? | A one-time link per email that the admin copies and sends |
| D5 | Who can open a shared link? | People added, or anyone signed in to this server. No public links in SCR-8 |
| D6 | View only, or view and edit? | View only in SCR-8. Can edit arrives with transcript editing |
| D7 | Can viewers hear and download the audio? | They can play it, but only the owner downloads it. Transcript downloads are allowed |
| D8 | Which roles? | Admin and Member only |
| D9 | Does the phone show recordings shared with you? | Yes, under a Shared chip. They play from the server and aren't copied to the phone |
| D10 | Move the v1 token's data to the first user? | Drop it from SCR-8 if D21 is accepted. There's nothing to move |

### SCR-10 D1 and D2

| # | Question | Answer |
|---|---|---|
| D1 | Behind a proxy, is a new person let in on their first visit? | Yes, approved on first visit, with a setting to make them wait |
| D2 | How does the phone's API traffic get past the proxy? | The phone uses its own path, /api/app/, which the proxy lets through. That path accepts only the phone's key |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-8-10-signin-sharing/scr-8-10-signin-sharing-mockups.html
```
